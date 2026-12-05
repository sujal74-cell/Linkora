# Linkora — Teacher Portal Setup Guide (beginner-friendly)

This guide takes you from zero to a working, secure Teacher Portal.
Follow the steps **in order**. Nothing is complete until you finish the
testing checklist in step 8.

> The Teacher Portal uses **email OTP (no passwords)**. Students and the
> Admin Portal keep their existing sign-in flows — nothing was removed.

---

## What you will configure (exact names — nothing else is needed)

| Where | Variable | Secret? | Used for |
|---|---|---|---|
| Vercel | `SUPABASE_URL` | no | Your Supabase project URL, e.g. `https://abcdefgh.supabase.co` |
| Vercel | `SUPABASE_SERVICE_ROLE_KEY` | **YES** | Server-only database access (never in browser code) |
| Vercel | `SESSION_SECRET` | **YES** | Signs the login session cookie (random 64+ chars) |
| Vercel | `ADMIN_EMAILS` | no | Comma-separated admin emails allowed to manage teachers |
| Supabase | (dashboard) | **YES** | Google is **not** required — OTP emails are sent by Supabase Auth |

No other environment variables exist in this code. If a variable is missing,
the pages show the exact missing names instead of failing silently.

---

## Step 1 — Create a free Supabase project

1. Go to <https://supabase.com> → **Sign in** (free) → **New project**.
2. Choose:
   - **Name:** `linkora` (any name)
   - **Database password:** generate a strong password and save it somewhere safe
   - **Region:** `South Asia (Mumbai)` or the nearest to you
3. Wait ~2 minutes until the project says **Active**.
4. Open **Project Settings → Data API** and copy:
   - **Project URL** → this is `SUPABASE_URL`
5. Open **Project Settings → API keys** (or *Secrets*) and copy the
   **service_role** key (the *secret* one, **not** the anon key)
   → this is `SUPABASE_SERVICE_ROLE_KEY`.
   Treat it like a password. It must never appear in HTML/JS sent to browsers.

---

## Step 2 — Create the database tables (one-time)

1. In Supabase, open **SQL Editor → New query**.
2. Open the file
   [`supabase/migrations/20261205090000_teacher_portal.sql`](../supabase/migrations/20261205090000_teacher_portal.sql)
   in this repository, copy **everything**, paste it into the editor.
3. Click **Run**. You should see `Success. No rows returned`.
4. What this created (safe to re-run any time):
   - `classes`, `students`, `projects`, `tasks`, `milestones`, `files`,
     `applications` — seeded with the existing Linkora records
   - `teachers`, `teacher_class_assignments` — your faculty directory
   - `auth_otp_meta`, `teacher_notifications`, `coordinator_alerts`,
     `audit_logs` — portal plumbing
   - **Row Level Security enabled on every table with no client policies** —
     browsers can never read/write these tables directly; only the server
     functions (service-role key) can.

> Demo teacher created by the SQL: **`faculty.demo@pccoepune.org`**
> (Prof. S. Deshpande, assigned to `TY-CSE-A` + `TY-CSE-B`).
> Change or delete that row for your real faculty.

---

## Step 3 — Confirm email delivery (OTP sender)

Supabase Auth sends the 6-digit codes:

1. Supabase Dashboard → **Authentication → Providers → Email**.
2. Make sure **Email** is *Enabled*. The built-in mail service works for
   testing but is rate-limited (a few emails per hour on the free plan).
3. For real use with many teachers, configure a custom SMTP on the same
   page (e.g. Resend, Mailgun, Brevo — all have free tiers). This is done
   **inside Supabase only**; no code or Vercel variable changes are needed.

Optional hardening (recommended): **Authentication → Sign In / Providers**
→ disable *Email* sign-ups so only admin-created teacher accounts can ever
receive codes. (The portal already rejects unauthorized emails server-side;
this adds a second lock.)

---

## Step 4 — Environment variables in Vercel

1. Open your Vercel project → **Settings → Environment Variables**.
2. Add exactly these four (values from Steps 1 and below):

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | `https://<your-ref>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | the **service_role** secret key |
   | `SESSION_SECRET` | generate one: run `openssl rand -base64 48` in a terminal (or use any 64+ random characters) |
   | `ADMIN_EMAILS` | e.g. `hod.cse@pccoepune.org,coordinator@pccoepune.org` (comma-separated, no spaces needed) |

3. Mark the two secrets (**SERVICE_ROLE** and **SESSION_SECRET**) as
   *Sensitive* if you wish. Never commit them to GitHub.

---

## Step 5 — Redeploy

1. Push this branch to GitHub (the PR), merge it, **or** import the folder
   in Vercel again.
2. In Vercel: **Deployments → ⋯ → Redeploy** (env vars only apply to new
   deployments).
3. When it finishes, open <https://linkoranew1.vercel.app>.

---

## Step 6 — Authorize teachers (Admin Portal)

**Option A — through the Admin Portal (recommended):**

1. Open <https://linkoranew1.vercel.app/admin.html>.
2. In the **Teacher Portal management** card, enter an email listed in
   `ADMIN_EMAILS` → *Send sign-in code* → enter the 6-digit code.
3. Click **+ Authorize teacher**: name, college email, department,
   designation, tick the classes → **Create teacher**.
4. Assign/change/remove classes or deactivate teachers any time from the
   same table (deactivation ends their sessions on their next request).

**Option B — via SQL** (while finishing setup):

```sql
insert into public.teachers (email, full_name, department, designation)
values ('prof.name@pccoepune.org', 'Prof. Name', 'Computer Engineering', 'Assistant Professor');

insert into public.teacher_class_assignments (teacher_id, class_id)
select id, 'COMP-J' from public.teachers where email = 'prof.name@pccoepune.org';
```

There is **no public teacher registration** anywhere on the site.

---

## Step 7 — First teacher sign-in

1. Go to <https://linkoranew1.vercel.app/teacher-login.html>
   (also reachable from the **Teacher Login** pill in the site navigation
   and from the student login page).
2. Enter the authorized teacher email → **Send sign-in code**.
3. Check the email for the 6-digit code (5-minute expiry, 45-second resend
   cooldown, max 5 wrong attempts).
4. Enter the code → **Verify & open dashboard**.

---

## Step 8 — Testing checklist (do NOT skip)

Run every case. The portal is **not** considered complete until all pass.

### Login
- [ ] Landing page shows a **Teacher Login** link in the navigation → opens `/teacher-login.html`
- [ ] Student login page shows a **Teacher Login** link → opens the same page
- [ ] A random/personal Gmail address → rejected with *"not registered as an active, authorized teacher"*
- [ ] An authorized teacher email → 6-digit OTP arrives
- [ ] Wrong code → *"Invalid code. N attempt(s) remaining…"*
- [ ] 5 wrong codes → code voided, must request a new one
- [ ] Resend within 45 s → blocked with a wait message; after 45 s works
- [ ] Old code after 5 minutes → *"This code has expired"*
- [ ] **No password field exists anywhere in the teacher flow**
- [ ] Successful verification → message shown → `/teacher-dashboard.html` opens

### Dashboard & modules
- [ ] Header shows the teacher's real name, initials, department, assigned classes
- [ ] Greeting matches local time (Morning / Afternoon / Evening)
- [ ] All 6 overview numbers match the database (compare with SQL:
      `select count(*) from students where class_id in ('TY-CSE-A','TY-CSE-B');` etc.)
- [ ] Every sidebar section opens and shows real data or a proper empty state
- [ ] My Classes → click a class → detail opens; class switcher lists only assigned classes
- [ ] Student Directory → search by name ✅ by PRN ✅ filter by class/status/skill ✅
- [ ] Student detail shows profile, projects, team, responsibilities
- [ ] Project Monitoring → filters work; project detail shows roles, members, milestones, tasks
- [ ] Team Management → team detail shows members, PRNs, responsibilities, resources
- [ ] Unassigned Students → list matches SQL reality; suitable projects shown
- [ ] **Alert Class Coordinator** → select students + reason → success message →
      alert appears in Admin Portal → acknowledge → teacher sees the response
- [ ] Progress Tracking → projects without tasks show *"No progress data available"*
- [ ] Reports → each report type loads; **Download CSV** downloads a real file;
      **Download PDF** opens print → Save as PDF
- [ ] Notifications → generated from real events; mark read / mark all work; bell badge counts
- [ ] Profile → preferences save; session expiry shown; **Sign out** works

### Security / permissions
- [ ] Signed out → opening `/teacher-dashboard.html` directly redirects to the login page
- [ ] A **student** email cannot obtain a teacher session (server rejects it)
- [ ] Teacher A assigned only to class X gets **403** if X's data URL is edited to class Y
      (try `#/classes/<other-class-id>` and `?class=<other-class>` in the API URL)
- [ ] Deactivate the teacher in the Admin Portal → their open dashboard stops
      loading data immediately (sign-in required again)
- [ ] `curl -i https://linkoranew1.vercel.app/api/teacher/overview` → `401`
- [ ] Browser DevTools → Network: no secret keys appear in any response
      (`SUPABASE_SERVICE_ROLE_KEY` must never be visible)
- [ ] Supabase → Table Editor: all tables show **RLS enabled** and
      no policies for `anon`/`authenticated`

### Regression (must still work)
- [ ] Student login page, register page, dashboard, notifications, projects,
      matches, team workspace, faculty page and Admin demo all behave as before
- [ ] Mobile width (< 960 px): sidebar becomes a drawer, tables scroll, login card stacks

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Backend not configured" with variable names | Step 4 + Step 5 (redeploy after adding env vars) |
| "Admin Portal sign-in is disabled" | `ADMIN_EMAILS` missing/empty in Vercel |
| OTP never arrives | Check Supabase **Authentication → Emails** (provider enabled, SMTP configured), and the spam folder |
| "Could not verify the teacher record…" | Migration not run, or wrong `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` |
| "This email is not registered…" | Teacher not created yet — use Step 6 |
| Tables missing / query failed | Re-run the SQL migration (it is idempotent) |
| Session dies instantly | `SESSION_SECRET` changed after login — sign in again (also happens if it's empty) |

---

## How the security works (short version)

1. **OTP request** → server checks the email is an *active teacher* (or in
   `ADMIN_EMAILS`) **before** any code is created; cooldown 45 s, max 6/hour.
2. **OTP verify** → the code is verified against Supabase Auth **on the
   server**; expiry 5 min, max 5 wrong attempts (then the code is voided).
3. Only after (1) + (2) the server sets an **HttpOnly, HMAC-signed session
   cookie** (12 h). The secret is `SESSION_SECRET` — never in the browser.
4. **Every** teacher API re-validates the cookie, re-reads the teacher's
   *current* class assignments from the database and filters every query by
   those classes — losing a class revokes that data immediately.
5. **RLS** blocks direct table access from any browser; secrets never ship
   in frontend code.
