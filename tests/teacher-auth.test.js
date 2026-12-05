/* Linkora — handler-level tests for the Teacher Portal OTP flow.
   Supabase is mocked at the fetch layer; no network is used.
   Run: node --test tests/ */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert");

process.env.SESSION_SECRET = "unit-test-secret-please-ignore";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key-for-tests";
process.env.ADMIN_EMAILS = "admin@x.org";
delete process.env.SUPABASE_URL; // start unconfigured, flip per test
process.env.SUPABASE_URL = "https://example.supabase.co";

const requestOtp = require("../api/teacher/auth/request-otp");
const verifyOtp = require("../api/teacher/auth/verify-otp");
const overview = require("../api/teacher/overview");
const lib = require("../api/_lib");

/* ---------- tiny req/res doubles ---------- */
function mkRes() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b; }
  };
}
function mkReq(method, opts) {
  opts = opts || {};
  return {
    method, headers: Object.assign({ host: "localhost:3000" }, opts.headers || {}),
    query: opts.query || {}, body: opts.body
  };
}
function json(res) { return res.body ? JSON.parse(res.body) : null; }

/* ---------- fetch mock ---------- */
let calls, store;
function mockFetch(url, init) {
  const u = String(url);
  const method = (init && init.method) || "GET";
  const body = init && init.body ? JSON.parse(init.body) : null;
  calls.push({ u, method, body });
  const ok = (data, status) => Promise.resolve({
    status: status || 200,
    text: () => Promise.resolve(JSON.stringify(data === undefined ? {} : data))
  });

  if (u.includes("/auth/v1/otp")) return ok({ message: "OTP sent" });
  if (u.includes("/auth/v1/admin/users")) return ok({ id: "auth-user" }, 422); // email_exists
  if (u.includes("/auth/v1/verify")) {
    if (body && body.token === "123456") return ok({ user: { id: "auth-uuid-1" }, access_token: "at" });
    return ok({ msg: "Invalid login credentials" }, 400);
  }
  if (u.includes("/rest/v1/auth_otp_meta?email=") && method === "GET") {
    return ok(store.meta ? [store.meta] : []);
  }
  if (u.includes("/rest/v1/auth_otp_meta") && method === "POST") {
    store.meta = Object.assign({}, store.meta, body);
    return ok(body, 201);
  }
  if (u.includes("/rest/v1/auth_otp_meta") && method === "DELETE") {
    store.meta = null; return ok(null, 204);
  }
  if (u.includes("/rest/v1/teachers?email=") && method === "GET") {
    return ok(store.registered ? [{ id: "t-uuid-1", full_name: "Prof Demo",
      department: "CSE", designation: "Guide", email: "prof@pccoepune.org" }] : []);
  }
  if (u.includes("/rest/v1/teachers?id=") && method === "GET") {
    return ok(store.activeTeacher ? [{
      id: "t-uuid-1", full_name: "Prof Demo", email: "prof@pccoepune.org",
      department: "CSE", designation: "Guide", is_active: true, settings: {},
      teacher_class_assignments: []
    }] : []);
  }
  if (u.includes("/rest/v1/audit_logs")) return ok({}, 201);
  if (u.includes("/rest/v1/classes")) return ok([]);
  return ok([]);
}
global.fetch = mockFetch;

beforeEach(() => {
  calls = [];
  store = { meta: null, registered: false, activeTeacher: true };
});

/* ---------------- tests ---------------- */

test("request-otp rejects an unauthorized email before sending anything", async () => {
  const req = mkReq("POST", { body: { email: "stranger@gmail.com", portal: "teacher" } });
  const res = mkRes();
  await requestOtp(req, res);
  assert.equal(res.statusCode, 403);
  assert.equal(json(res).error, "unregistered");
  assert.equal(calls.some(c => c.u.includes("/auth/v1/otp")), false, "no OTP may be sent");
});

test("request-otp sends a code to an authorized teacher and records lifecycle meta", async () => {
  store.registered = true;
  const req = mkReq("POST", { body: { email: "PROF@pccoepune.org", portal: "teacher" } });
  const res = mkRes();
  await requestOtp(req, res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.ok, true);
  assert.equal(d.email, "prof@pccoepune.org");           // normalised
  assert.ok(d.resendAfter >= 40 && d.resendAfter <= 60);
  assert.ok(calls.some(c => c.u.includes("/auth/v1/otp")), "OTP endpoint called");
  assert.ok(store.meta, "meta stored");
  assert.equal(store.meta.attempts, 0);
});

test("request-otp enforces the resend cooldown", async () => {
  store.registered = true;
  store.meta = { sent_at: new Date().toISOString(), expires_at: new Date(Date.now() + 300000).toISOString(),
    attempts: 0, hour_start: new Date().toISOString(), sent_this_hour: 1 };
  const req = mkReq("POST", { body: { email: "prof@pccoepune.org", portal: "teacher" } });
  const res = mkRes();
  await requestOtp(req, res);
  assert.equal(res.statusCode, 429);
  assert.equal(json(res).error, "cooldown");
  assert.ok(json(res).retryAfter > 0);
});

test("verify-otp refuses without a prior request", async () => {
  const req = mkReq("POST", { body: { email: "prof@pccoepune.org", code: "123456", portal: "teacher" } });
  const res = mkRes();
  await verifyOtp(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(json(res).error, "no_otp_requested");
  assert.equal(calls.some(c => c.u.includes("/auth/v1/verify")), false);
});

test("verify-otp counts wrong codes and reports attempts left", async () => {
  store.meta = { email: "prof@pccoepune.org", portal: "teacher",
    sent_at: new Date().toISOString(), expires_at: new Date(Date.now() + 300000).toISOString(),
    attempts: 0, hour_start: new Date().toISOString(), sent_this_hour: 1 };
  const req = mkReq("POST", { body: { email: "prof@pccoepune.org", code: "000000", portal: "teacher" } });
  const res = mkRes();
  await verifyOtp(req, res);
  assert.equal(res.statusCode, 401);
  const d = json(res);
  assert.equal(d.error, "otp_invalid");
  assert.equal(d.attemptsLeft, 4);
  assert.equal(store.meta.attempts, 1);
});

test("verify-otp rejects an expired code", async () => {
  store.meta = { email: "prof@pccoepune.org", portal: "teacher",
    sent_at: new Date(Date.now() - 400000).toISOString(),
    expires_at: new Date(Date.now() - 100000).toISOString(),
    attempts: 0, hour_start: new Date(Date.now() - 400000).toISOString(), sent_this_hour: 1 };
  const req = mkReq("POST", { body: { email: "prof@pccoepune.org", code: "123456", portal: "teacher" } });
  const res = mkRes();
  await verifyOtp(req, res);
  assert.equal(res.statusCode, 400);
  assert.equal(json(res).error, "otp_expired");
});

test("successful verification issues an HttpOnly session cookie", async () => {
  store.registered = true;
  store.activeTeacher = true;
  store.meta = { email: "prof@pccoepune.org", portal: "teacher",
    sent_at: new Date().toISOString(), expires_at: new Date(Date.now() + 300000).toISOString(),
    attempts: 0, hour_start: new Date().toISOString(), sent_this_hour: 1 };
  const req = mkReq("POST", { body: { email: "prof@pccoepune.org", code: "123456", portal: "teacher" } });
  const res = mkRes();
  await verifyOtp(req, res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.ok, true);
  assert.equal(d.role, "teacher");
  assert.equal(d.redirect, "/teacher-dashboard.html");
  const cookie = res.headers["set-cookie"] || "";
  assert.ok(cookie.includes("linkora_tsession="), "session cookie set");
  assert.ok(cookie.includes("HttpOnly"), "cookie is HttpOnly");
  assert.ok(cookie.includes("SameSite=Lax"));
  assert.equal(store.meta, null, "otp meta cleared after success");
});

test("cross-origin POST is rejected", async () => {
  const req = mkReq("POST", { body: { email: "prof@pccoepune.org" },
    headers: { origin: "https://evil.example" } });
  const res = mkRes();
  await requestOtp(req, res);
  assert.equal(res.statusCode, 403);
  assert.equal(json(res).error, "bad_origin");
});

test("teacher data API returns 401 without a session cookie", async () => {
  const req = mkReq("GET", {});
  const res = mkRes();
  await overview(req, res);
  assert.equal(res.statusCode, 401);
  assert.equal(json(res).error, "unauthorized");
});

test("teacher data API works with a valid session (no classes → honest zeros)", async () => {
  store.activeTeacher = true;
  const token = lib.signSession({ role: "teacher", sub: "t-uuid-1",
    email: "prof@pccoepune.org", name: "Prof Demo",
    exp: Math.floor(Date.now() / 1000) + 3600 }, process.env.SESSION_SECRET);
  const req = mkReq("GET", { headers: { cookie: "linkora_tsession=" + token } });
  const res = mkRes();
  await overview(req, res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.emptyReason, "no_classes");
  assert.equal(d.stats.totalStudents, 0);
  assert.equal(d.stats.assignedClasses, 0);
});

test("deactivated teacher (not in DB) is rejected and session cleared", async () => {
  store.activeTeacher = false;
  const token = lib.signSession({ role: "teacher", sub: "t-uuid-1",
    email: "prof@pccoepune.org", name: "Prof Demo",
    exp: Math.floor(Date.now() / 1000) + 3600 }, process.env.SESSION_SECRET);
  const req = mkReq("GET", { headers: { cookie: "linkora_tsession=" + token } });
  const res = mkRes();
  await overview(req, res);
  assert.equal(res.statusCode, 401);
  assert.equal(json(res).error, "session_revoked");
  assert.ok(String(res.headers["set-cookie"] || "").includes("Max-Age=0"), "cookie cleared");
});

test("admin session cannot use teacher data endpoints", async () => {
  store.activeTeacher = true;
  const token = lib.signSession({ role: "admin", sub: "admin@x.org",
    email: "admin@x.org", name: "Administrator",
    exp: Math.floor(Date.now() / 1000) + 3600 }, process.env.SESSION_SECRET);
  const req = mkReq("GET", { headers: { cookie: "linkora_tsession=" + token } });
  const res = mkRes();
  await overview(req, res);
  assert.equal(res.statusCode, 403);
  assert.equal(json(res).error, "forbidden");
});

test("missing env vars produce a 503 naming the exact variables", async () => {
  const saved = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;
  const req = mkReq("POST", { body: { email: "a@b.org" } });
  const res = mkRes();
  await requestOtp(req, res);
  assert.equal(res.statusCode, 503);
  assert.equal(json(res).error, "not_configured");
  assert.ok(json(res).missing.includes("SESSION_SECRET"));
  process.env.SESSION_SECRET = saved;
});
