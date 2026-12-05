/* ============================================================
   LINKORA — Teacher Portal serverless core (CommonJS, zero deps)
   Shared helpers for every /api/* function:
   - environment validation (exact env var names, server-side only)
   - HMAC-signed HttpOnly session cookies
   - Supabase REST helpers (service-role key never leaves the server)
   - OTP lifecycle rules (cooldown, expiry, attempt cap, hourly cap)
   - RBAC contexts (teacher / admin) with fresh DB permission checks
   - input validation + CSV export helpers
   ============================================================ */
const crypto = require("crypto");

/* ---------- constants (single source of truth) ---------- */
const SESSION_COOKIE = "linkora_tsession";
const SESSION_TTL_SEC = 12 * 60 * 60;   // 12 hours
const OTP_TTL_SEC = 300;                // OTP valid for 5 minutes
const OTP_COOLDOWN_SEC = 45;            // resend cooldown
const OTP_MAX_ATTEMPTS = 5;             // wrong codes before OTP is voided
const OTP_MAX_PER_HOUR = 6;             // OTP requests per email per hour

/* ---------- environment ---------- */
function readEnv() {
  const missing = [];
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const sessionSecret = process.env.SESSION_SECRET || "";
  const adminEmails = (process.env.ADMIN_EMAILS || "")
    .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!url) missing.push("SUPABASE_URL");
  if (!serviceKey) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!sessionSecret) missing.push("SESSION_SECRET");
  return {
    url, serviceKey, sessionSecret, adminEmails,
    missing,
    teacherReady: missing.length === 0,
    adminReady: missing.length === 0 && adminEmails.length > 0
  };
}
function adminEmailConfigured() {
  return (process.env.ADMIN_EMAILS || "").split(",").some(s => s.trim());
}

/* ---------- http helpers ---------- */
function send(res, status, body) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (status >= 500) console.error("[linkora-api]", status, payload);
  res.end(payload);
}
function fail(res, status, error, message, extra) {
  send(res, status, Object.assign({ error, message }, extra || {}));
}
async function readBody(req) {
  if (req.body !== undefined && req.body !== null) return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function method(req, res, allowed) {
  if (!allowed.includes(req.method)) {
    fail(res, 405, "method_not_allowed", "Use " + allowed.join("/"));
    return false;
  }
  return true;
}
/* Same-origin enforcement for state-changing requests (CSRF hardening). */
function originOk(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin GETs / non-browser clients
  try {
    const o = new URL(origin).host;
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    return o === host;
  } catch (e) { return false; }
}
function requireOrigin(req, res) {
  if (!originOk(req)) { fail(res, 403, "bad_origin", "Cross-origin request rejected."); return false; }
  return true;
}

/* ---------- cookies ---------- */
function parseCookiesFromHeader(header) {
  const out = {};
  if (!header) return out;
  String(header).split(";").forEach(p => {
    const i = p.indexOf("=");
    if (i > -1) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
function parseCookies(req) { return parseCookiesFromHeader(req.headers && req.headers.cookie); }
function isSecureReq(req) {
  const proto = req.headers["x-forwarded-proto"];
  if (proto) return String(proto).split(",")[0].trim() === "https";
  return false; // local http testing stays readable
}
function setSessionCookie(res, req, token) {
  const attrs = [SESSION_COOKIE + "=" + token, "Path=/", "HttpOnly", "SameSite=Lax",
    "Max-Age=" + SESSION_TTL_SEC];
  if (isSecureReq(req)) attrs.push("Secure");
  res.setHeader("Set-Cookie", attrs.join("; "));
}
function clearSessionCookie(res, req) {
  const attrs = [SESSION_COOKIE + "=", "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (isSecureReq(req)) attrs.push("Secure");
  res.setHeader("Set-Cookie", attrs.join("; "));
}

/* ---------- HMAC-signed sessions ---------- */
function b64u(buf) { return Buffer.from(buf).toString("base64url"); }
function hmac(secret, data) {
  return crypto.createHmac("sha256", secret).update(data).digest("base64url");
}
function signSession(payload, secret) {
  const body = b64u(JSON.stringify(payload));
  return body + "." + hmac(secret, body);
}
function verifySessionToken(token, secret) {
  if (!token || typeof token !== "string" || token.indexOf(".") < 0) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const expected = hmac(secret, parts[0]);
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); } catch (e) { return null; }
  if (!payload || typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) return null;
  return payload;
}
function getSession(req) {
  const env = readEnv();
  if (!env.teacherReady) return null;
  return verifySessionToken(parseCookies(req)[SESSION_COOKIE], env.sessionSecret);
}
function issueSession(req, res, payload) {
  const env = readEnv();
  const now = Math.floor(Date.now() / 1000);
  const full = Object.assign({ iat: now, exp: now + SESSION_TTL_SEC }, payload);
  setSessionCookie(res, req, signSession(full, env.sessionSecret));
  return full;
}

/* ---------- Supabase REST (service-role, server-side only) ---------- */
async function sb(env, path, opts) {
  const o = opts || {};
  try {
    const r = await fetch(env.url + path, {
      method: o.method || "GET",
      headers: Object.assign({
        "apikey": env.serviceKey,
        "Authorization": "Bearer " + env.serviceKey,
        "Content-Type": "application/json"
      }, o.headers || {}),
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined
    });
    let data = null;
    const txt = await r.text();
    if (txt) { try { data = JSON.parse(txt); } catch (e) { data = { message: txt }; } }
    return { status: r.status, data };
  } catch (e) {
    return { status: 0, data: { message: "Network error reaching Supabase: " + e.message } };
  }
}
/* PostgREST convenience */
function rest(env, path, opts) { return sb(env, path, opts); }
function restGet(env, path) { return sb(env, path, { method: "GET" }); }

/* ---------- RBAC contexts ---------- */
function bearerToken(req) {
  const h = req.headers && req.headers.authorization;
  if (h && /^Bearer\s+/i.test(h)) return h.replace(/^Bearer\s+/i, "").trim();
  return null;
}
/* Verify Supabase-issued access token by asking GoTrue /user (signature checked server-side). */
async function verifySupabaseToken(env, token) {
  const r = await sb(env, "/auth/v1/user", {
    method: "GET",
    headers: { "Authorization": "Bearer " + token }
  });
  if (r.status >= 200 && r.status < 300 && r.data && r.data.id) return r.data;
  return null;
}
function isAdminEmail(env, email) {
  return !!email && env.adminEmails.includes(String(email).toLowerCase());
}
/* Teacher context: role=teacher + teacher still active + fresh class assignments
   (losing a class revokes access to that class immediately — nothing is cached). */
async function teacherContext(req, res) {
  const env = readEnv();
  if (!env.teacherReady) { fail(res, 503, "not_configured", "Backend not configured. Set: " + env.missing.join(", "), { missing: env.missing }); return null; }
  const sess = getSession(req);
  if (!sess) { fail(res, 401, "unauthorized", "Sign in to the Teacher Portal first."); return null; }
  if (sess.role !== "teacher") { fail(res, 403, "forbidden", "A teacher session is required."); return null; }
  const q = "/rest/v1/teachers?id=eq." + encodeURIComponent(sess.sub) +
    "&is_active=eq.true&select=*,teacher_class_assignments(class_id)";
  const r = await restGet(env, q);
  const row = r.data && r.data[0];
  if (r.status !== 200 || !row) {
    clearSessionCookie(res, req);
    fail(res, 401, "session_revoked", "This teacher account is deactivated or removed. Sign in again.");
    return null;
  }
  const classIds = (row.teacher_class_assignments || []).map(a => a.class_id);
  delete row.teacher_class_assignments;
  return { env, teacher: row, classIds, session: sess };
}
async function adminContext(req, res) {
  const env = readEnv();
  if (!env.teacherReady) { fail(res, 503, "not_configured", "Backend not configured. Set: " + env.missing.join(", "), { missing: env.missing }); return null; }
  if (!env.adminReady) { fail(res, 503, "admin_not_configured", "Admin Portal teacher management is disabled. Set the ADMIN_EMAILS environment variable.", { missing: ["ADMIN_EMAILS"] }); return null; }
  const sess = getSession(req);
  if (!sess) { fail(res, 401, "unauthorized", "Sign in to the Admin Portal first."); return null; }
  if (sess.role !== "admin" || !isAdminEmail(env, sess.email)) {
    clearSessionCookie(res, req);
    fail(res, 403, "forbidden", "An authorized admin session is required.");
    return null;
  }
  return { env, session: sess };
}

/* ---------- validation ---------- */
function validateEmail(s) {
  if (typeof s !== "string") return false;
  const v = s.trim();
  if (v.length < 5 || v.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && !/\s/.test(v);
}
function normEmail(s) { return String(s || "").trim().toLowerCase(); }
function cleanText(s, max) {
  const v = String(s === null || s === undefined ? "" : s).trim();
  return v.length > (max || 400) ? v.slice(0, max || 400) : v;
}
function isUuid(s) {
  return typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

/* ---------- OTP lifecycle (pure, unit-tested) ----------
   meta: { sent_at, expires_at, attempts, hour_start, sent_this_hour } (ISO strings | numbers) */
function ts(v) { return typeof v === "number" ? v : Date.parse(v); }
function evaluateOtpSend(meta, now) {
  now = now || Date.now();
  if (meta && meta.sent_at) {
    const sent = ts(meta.sent_at);
    if (!isNaN(sent) && now - sent < OTP_COOLDOWN_SEC * 1000) {
      return { allowed: false, reason: "cooldown",
        retryAfter: Math.ceil((OTP_COOLDOWN_SEC * 1000 - (now - sent)) / 1000) };
    }
    const hourStart = meta.hour_start ? ts(meta.hour_start) : sent;
    const sameHour = !isNaN(hourStart) && (now - hourStart) < 60 * 60 * 1000;
    if (sameHour && (meta.sent_this_hour || 0) >= OTP_MAX_PER_HOUR) {
      const retry = Math.ceil((hourStart + 60 * 60 * 1000 - now) / 1000);
      return { allowed: false, reason: "hour_cap", retryAfter: Math.max(1, retry) };
    }
  }
  return { allowed: true };
}
function evaluateOtpVerify(meta, now) {
  now = now || Date.now();
  if (!meta || !meta.expires_at) return { ok: false, reason: "no_request" };
  if ((meta.attempts || 0) >= OTP_MAX_ATTEMPTS) return { ok: false, reason: "too_many_attempts" };
  const exp = ts(meta.expires_at);
  if (isNaN(exp) || now >= exp) return { ok: false, reason: "expired" };
  return { ok: true };
}

/* ---------- scoping helpers (teacher sees only assigned classes) ---------- */
function studentInScope(student, classIds) {
  return !!student && !!student.class_id && classIds.includes(student.class_id);
}
/* A project belongs to a teacher if the owner OR any member studies in an assigned class. */
function projectInScope(project, studentsById, classIds) {
  if (!project) return false;
  const owner = studentsById[project.owner];
  if (studentInScope(owner, classIds)) return true;
  return (project.members || []).some(m => studentInScope(studentsById[m], classIds));
}

/* ---------- CSV export ---------- */
function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  rows.forEach(r => lines.push(r.map(csvCell).join(",")));
  return lines.join("\r\n");
}

module.exports = {
  SESSION_COOKIE, SESSION_TTL_SEC, OTP_TTL_SEC, OTP_COOLDOWN_SEC,
  OTP_MAX_ATTEMPTS, OTP_MAX_PER_HOUR,
  readEnv, adminEmailConfigured,
  send, fail, readBody, method, originOk, requireOrigin,
  parseCookiesFromHeader, parseCookies, isSecureReq,
  setSessionCookie, clearSessionCookie,
  signSession, verifySessionToken, getSession, issueSession,
  sb, rest, restGet, bearerToken, verifySupabaseToken, isAdminEmail,
  teacherContext, adminContext,
  validateEmail, normEmail, cleanText, isUuid,
  evaluateOtpSend, evaluateOtpVerify,
  studentInScope, projectInScope,
  csvCell, toCsv
};
