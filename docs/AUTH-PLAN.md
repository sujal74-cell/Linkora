# Linkora — Google OAuth + Existing Password Second Factor

**Status:** plan only. No authentication code has been changed yet.
**Scope of this document:** the audit, the target architecture, the file inventory, the generated SQL/API assets, the manual configuration steps, and the test matrix — for approval before implementation.

---

## 1. Audit — how authentication works today

Linkora is a **static site** (16 HTML pages, no build step, `vercel.json` with `outputDirectory: "."`). There is no server code, no `package.json`, no environment variables and no backend.

| Location | Current behaviour |
| --- | --- |
| `login.html` → `submitLogin()` | Validates `^[^\s@]+@pccoepune\.org$`, finds a user by email / PRN / name, then only checks `password.length >= 6`. **No password is ever verified.** |
| `login.html` → `submitRegister()` | Pushes a user object **without any password field** — the chosen password is discarded. |
| `assets/js/app.js` → `loginAs(id)` | Writes `db.user = "u1"` into `localStorage` key `linkora_db_v2`. That is the whole "session". |
| `assets/js/app.js` → `requireAuth()` | **Auto-signs everyone in as demo student `u1`** on every private page. No redirect, no gate. |
| `assets/js/app.js` → `logout()`, `me()` | `localStorage` writes / reads. |
| `assets/js/data.js` | The "database": 10 seeded students (PRN, name, email, division, year, branch, skills, interests, roles) plus projects, applications and settings, all in `localStorage`. |
| Root `app.js`, `data.js`, `styles.css`, `gf.css` | Dead duplicates — no page references them. |

**Implication:** there is no password material to retain. The "existing password system" is a length check, so the second factor must be provisioned before it can be verified. Everything described as existing is built for real in this change.

**Exposure today:** 11 private pages are open to anyone, and all "student data" is fictional seed data in a public JS file.

---

## 2. Target flow

```
login.html  ──"Continue with Google"──►  Supabase Auth (GoTrue, OAuth 2.0 + PKCE)
                                              │  Google consent → id_token
                                              ▼
                              BEFORE INSERT trigger on auth.users
                              rejects anything but @pccoepune.org
                                              │
                    auth-callback.html  ◄─────┘  exchangeCodeForSession()
                                              │
                         GET /api/session ────►│ domain + email_confirmed_at + students row?
                                              ▼
                     login.html?step=2  ── existing password form (same card, same branding)
                                              │
                      POST /api/verify-password   (Authorization: Bearer <supabase access token>)
                                              │  1. GoTrue /auth/v1/user  → identity from the token
                                              │  2. RPC verify_second_factor() → bcrypt crypt() in Postgres
                                              ▼
                        session_verifications row (8h TTL)  ──►  dashboard.html
```

Invariants:

- The password is **never** compared in JavaScript and never stored in plaintext — bcrypt (`pgcrypto`, cost 12) compared inside a `SECURITY DEFINER` function.
- The API never accepts a student id from the client; identity comes from the verified JWT.
- Reading any private row requires **both** an authorised student record **and** a live `session_verifications` row (RLS), so a Google session alone yields nothing.

---

## 3. Database (generated, copy-paste ready)

`supabase/migrations/0001_schema.sql`

```sql
create extension if not exists pgcrypto;

create table public.students (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  prn           text unique not null,
  full_name     text not null,
  email         text unique not null
                check (lower(email) ~ '^[a-z0-9._%+-]+@pccoepune\.org$'),
  division      text,
  year          text,
  branch        text,
  role          text not null default 'student'
                check (role in ('student','faculty','admin')),
  created_at    timestamptz not null default now()
);

create table public.student_credentials (
  student_id      uuid primary key references public.students(id) on delete cascade,
  password_hash   text not null,                 -- crypt(password, gen_salt('bf',12))
  must_change     boolean not null default true,
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  updated_at      timestamptz not null default now()
);

create table public.session_verifications (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  verified_at  timestamptz not null default now(),
  expires_at   timestamptz not null,
  ip           inet,
  user_agent   text
);

create table public.auth_events (
  id           bigserial primary key,
  auth_user_id uuid,
  student_id   uuid,
  event        text not null,   -- google_login | domain_rejected | 2fa_ok | 2fa_fail | locked | logout
  detail       text,
  ip           inet,
  created_at   timestamptz not null default now()
);
```

`0002_functions.sql` — key pieces:

- `before insert on auth.users` trigger: raise exception unless `lower(email)` matches the college domain and the email is confirmed → **non-college accounts cannot exist**, not merely "cannot log in".
- `after insert on auth.users` trigger: link to `public.students` by email, set `auth_user_id`; no match ⇒ no link ⇒ every RLS policy denies.
- `is_college_email(text)`, `current_student_id()`, `is_authorized_student()`, `is_second_factor_ok()`.
- `verify_second_factor(p_auth_user uuid, p_password text)` `SECURITY DEFINER`: lookup by `auth_user_id`, honour `locked_until`, `crypt()` compare, increment/clear counters, upsert `session_verifications` with TTL, write `auth_events`. Returns `{ok, reason}` — never the hash.
- `change_second_factor_password(p_auth_user uuid, p_current text, p_new text)`.
- `provision_temp_password(student)` — generates a random password, stores only its hash, returns the plaintext **once** for distribution.

`0003_rls.sql` — RLS enabled on all four tables:

- `students`: select own row; classmates' non-sensitive fields via a scoped view; faculty/admin read all. Update allowed only on `availability, exp, bio, skills, interests, roles` **and** only when `is_second_factor_ok()`. Identity columns (`prn`, `full_name`, `email`, `division`, `year`, `branch`, `role`) are not updatable by students.
- `session_verifications`: select own row.
- `student_credentials`: no direct access; reached only through the `SECURITY DEFINER` functions.
- `auth_events`: insert via functions, read for admins.

`0004_provision_students.sql` — generated from `data.js` `SEED.users` by `scripts/gen-students-sql.mjs`, `insert … on conflict (email) do nothing` (idempotent, never overwrites).

---

## 4. Serverless API (zero npm dependencies, Node 20 `fetch`)

| Route | Purpose | Failure modes |
| --- | --- | --- |
| `GET /api/config` | returns `{supabaseUrl, supabaseAnonKey}` from env | 500 if unset |
| `GET /api/session` | `{authenticated, secondFactorOk, student, expiresAt}` for page bootstrap | 401 |
| `POST /api/verify-password` | verify Bearer JWT via GoTrue → domain + `email_confirmed_at` → `verify_second_factor` RPC | 401 no/invalid token · 403 domain or no student record · 423 locked · 429 rate-limited · 400 wrong password · 200 ok |
| `POST /api/change-password` | `change_second_factor_password` RPC | 400/401/403 |

`SUPABASE_SERVICE_ROLE_KEY` is used **only** in these functions; the browser receives the publishable key from `/api/config`. Same-origin only (no CORS headers), `Origin` checked against `ALLOWED_ORIGIN`.

---

## 5. Files

**Changed**

- `login.html` — auth card becomes: step 1 "Continue with Google" + domain notice; step 2 the existing password form. Logo, colours, fonts, footer and right-hand stat panel preserved.
- `assets/js/app.js` — real `requireAuth()` guard (demo auto-login removed); `loginAs`/`logout`/`me` rewired to Supabase.
- `assets/js/data.js` — unchanged datasets, adds an auth-user cache slot.
- `profile.html` — identity fields render from Supabase (already read-only since PR #7); adds "Change second-factor password".
- `register.html` — depends on decision 2.
- `vercel.json` — security headers + CSP for the Supabase origin.
- 11 private pages — one added `<script src="assets/js/auth.js">` tag each (scripted edit).
- `README.md` — auth section.

**New**

`assets/js/auth.js` · `assets/vendor/supabase-js.umd.js` (pinned, vendored) · `auth-callback.html` · `api/config.js` · `api/session.js` · `api/verify-password.js` · `api/change-password.js` · `supabase/migrations/0001…0004.sql` · `scripts/gen-students-sql.mjs` · `tests/auth.test.mjs` · `tests/E2E-CHECKLIST.md` · `docs/AUTH-SETUP.md` · `.env.example` · `.gitignore` additions.

---

## 6. Manual steps (the only unavoidable ones)

1. **Create the Supabase project** → Project URL, publishable key, secret key.
2. **Google Cloud** → OAuth consent screen (External; scopes `openid email profile`) → OAuth Client ID (Web application):
   - Authorised redirect URI: `https://<SUPABASE_PROJECT_REF>.supabase.co/auth/v1/callback`
   - Authorised JS origin: `https://<SUPABASE_PROJECT_REF>.supabase.co`
3. **Supabase → Auth → Providers → Google**: enable, paste Client ID + Secret.
4. **Supabase → Auth → URL Configuration**: Site URL `https://linkoranew1.vercel.app`; redirect allowlist:
   - `https://linkoranew1.vercel.app/auth-callback.html`
   - `http://localhost:8000/auth-callback.html`
   - `https://*.vercel.app/auth-callback.html` (optional, previews)
5. **Run migrations `0001`–`0004`** in the SQL editor (copy-paste).
6. **Run the provisioning query**, copy the one-time passwords from the result, distribute them (shown once; nothing secret is committed).
7. **Vercel → Settings → Environment Variables** (Production + Preview):

   | Variable | Value | Exposure |
   | --- | --- | --- |
   | `SUPABASE_URL` | `https://<ref>.supabase.co` | client (via `/api/config`) |
   | `SUPABASE_ANON_KEY` | `sb_publishable_…` | public by design |
   | `SUPABASE_SERVICE_ROLE_KEY` | `sb_secret_…` | **server only** |
   | `SECOND_FACTOR_TTL_MINUTES` | `480` | optional |
   | `ALLOWED_ORIGIN` | `https://linkoranew1.vercel.app` | optional |

8. **Redeploy.** No secret ever enters the repo; `.env*` is gitignored.

---

## 7. Preserving existing student records

- `0004` seeds every record from `data.js` `SEED.users` — PRN, full name, college email, division, year, branch, skills, interests, roles — with the original values.
- `on conflict (email) do nothing` keeps re-runs safe; nothing is deleted from `data.js` or `localStorage`.
- `students.auth_user_id` is unique and linked at first sign-in ⇒ no duplicate profiles, no cross-student access.
- Real registrations that exist only in a student's browser `localStorage` cannot be read from here — shipped instead with a CSV importer (`students_import` table + one query).

---

## 8. Security checklist

`email_confirmed_at` / `email_verified` required · domain enforced in three layers (auth trigger, DB check constraint, API) · `hd` query param sent as UX hint only, never trusted · service key server-only · JWT re-verified via GoTrue on every API call · no client-supplied identity · bcrypt cost 12 · attempt counter + exponential lockout · 8h second-factor window cleared on logout · IP/UA recorded · `auth_events` audit trail · CSP + `frame-ancestors 'none'` · same-origin API · PKCE only.

**Known limit:** static pages can be viewed with JavaScript disabled. The real boundary is that no private data ships in the page and all data sits behind RLS/API. Today's demo data is fictional and already public, so Phase 1 leaks nothing new; genuinely private data must move to Supabase (Phase 2).

---

## 9. Test matrix

| Case | Expected |
| --- | --- |
| Valid `@pccoepune.org` Google account + authorised student | step 2 shown, then dashboard |
| Personal Gmail / Outlook | rejected at sign-up by the auth trigger, plus 403 from the API |
| Other-domain account (`@othercollege.edu`) | same rejection |
| Unverified Google email | 403 `email_not_verified` |
| Authorised student record | linked once, `auth_user_id` set |
| Unknown student (domain valid, no record) | 403 `no_student_record` — no data readable |
| Correct second-factor password | `session_verifications` row, dashboard access |
| Incorrect password | 400, attempt counter incremented |
| Missing password | 400, stays on step 2 |
| Session persistence | refresh keeps Supabase session; TTL expires the second factor |
| Logout | session + verification row cleared, back to `login.html` |
| Direct `/dashboard.html` without both factors | guard redirects to step 2 / login; no rows readable via RLS |

Automated offline: domain matcher, API handlers against a mocked GoTrue/PostgREST, page inventory checks (guard present on all 11 private pages), secret scanning, JSON/CSP validity. Real OAuth runs need your Supabase + Google credentials — `tests/E2E-CHECKLIST.md` will list each step with expected output.

---

## 10. Phases

- **Phase 1 (this PR, once approved):** everything above.
- **Phase 2 (separate PR):** migrate projects, applications, notifications and workspace data into Supabase under the same RLS; admin provisioning UI; faculty role mapping.

---

## 11. Open decisions

1. **Second-factor provisioning** — generated one-time passwords (recommended) / documented default + forced change / coordinator-set.
2. **Self-registration** — claim-by-email-match (recommended) / coordinator approval queue / disable.
3. **Scope** — auth + identity only (Phase 1, recommended) / include full data migration.
4. **Domain confirmation** — is `pccoepune.org` a Google Workspace domain (for the `hd` hint), and should Vercel preview URLs be allowed in the redirect list?
