/* Linkora — unit tests for the Teacher Portal core library.
   Run: node --test tests/   (zero dependencies) */
const { test } = require("node:test");
const assert = require("node:assert");

process.env.SESSION_SECRET = "unit-test-secret-please-ignore";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key-for-tests";
process.env.ADMIN_EMAILS = " admin1@x.org, admin2@x.org ";

const lib = require("../api/_lib");

/* ---------------- sessions ---------------- */
test("signSession / verifySessionToken round-trip", () => {
  const token = lib.signSession({ role: "teacher", sub: "t1", email: "a@b.org", exp: Math.floor(Date.now() / 1000) + 60 }, "s3cret");
  const p = lib.verifySessionToken(token, "s3cret");
  assert.ok(p, "valid token verifies");
  assert.equal(p.sub, "t1");
  assert.equal(p.role, "teacher");
});

test("tampered signature is rejected", () => {
  const token = lib.signSession({ role: "teacher", sub: "t1", exp: Math.floor(Date.now() / 1000) + 60 }, "s3cret");
  const [body, sig] = token.split(".");
  const forged = body + "." + sig.slice(0, -1) + (sig.slice(-1) === "A" ? "B" : "A");
  assert.equal(lib.verifySessionToken(forged, "s3cret"), null);
  assert.equal(lib.verifySessionToken(token, "wrong-secret"), null);
});

test("expired session is rejected", () => {
  const token = lib.signSession({ role: "teacher", sub: "t1", exp: Math.floor(Date.now() / 1000) - 5 }, "s3cret");
  assert.equal(lib.verifySessionToken(token, "s3cret"), null);
});

test("garbage tokens are rejected", () => {
  assert.equal(lib.verifySessionToken(null, "s"), null);
  assert.equal(lib.verifySessionToken("", "s"), null);
  assert.equal(lib.verifySessionToken("abc", "s"), null);
  assert.equal(lib.verifySessionToken("a.b.c", "s"), null);
});

/* ---------------- email validation ---------------- */
test("validateEmail accepts normal addresses", () => {
  ["a@b.co", "faculty.demo@pccoepune.org", "x+tag@sub.domain.org"].forEach(e =>
    assert.ok(lib.validateEmail(e), e + " should pass"));
});
test("validateEmail rejects malformed addresses", () => {
  ["", "plain", "a@b", "@x.org", "a b@c.org", "a@b@c.org", null, 42].forEach(e =>
    assert.equal(lib.validateEmail(e), false, String(e) + " should fail"));
});

/* ---------------- OTP lifecycle ---------------- */
test("evaluateOtpSend allows the first request", () => {
  const g = lib.evaluateOtpSend(null, Date.now());
  assert.equal(g.allowed, true);
});
test("evaluateOtpSend enforces the 45s cooldown", () => {
  const now = Date.now();
  const g = lib.evaluateOtpSend({ sent_at: new Date(now - 10000).toISOString(),
    hour_start: new Date(now - 10000).toISOString(), sent_this_hour: 1 }, now);
  assert.equal(g.allowed, false);
  assert.equal(g.reason, "cooldown");
  assert.ok(g.retryAfter > 0 && g.retryAfter <= 35);
});
test("evaluateOtpSend allows after cooldown expires", () => {
  const now = Date.now();
  const g = lib.evaluateOtpSend({ sent_at: new Date(now - 60000).toISOString(),
    hour_start: new Date(now - 60000).toISOString(), sent_this_hour: 1 }, now);
  assert.equal(g.allowed, true);
});
test("evaluateOtpSend enforces the hourly cap", () => {
  const now = Date.now();
  const g = lib.evaluateOtpSend({ sent_at: new Date(now - 70000).toISOString(),
    hour_start: new Date(now - 120000).toISOString(), sent_this_hour: 6 }, now);
  assert.equal(g.allowed, false);
  assert.equal(g.reason, "hour_cap");
});
test("evaluateOtpVerify passes a fresh, unused code", () => {
  const now = Date.now();
  const g = lib.evaluateOtpVerify({ expires_at: new Date(now + 60000).toISOString(), attempts: 0 }, now);
  assert.equal(g.ok, true);
});
test("evaluateOtpVerify rejects expired codes", () => {
  const now = Date.now();
  const g = lib.evaluateOtpVerify({ expires_at: new Date(now - 1000).toISOString(), attempts: 0 }, now);
  assert.equal(g.ok, false);
  assert.equal(g.reason, "expired");
});
test("evaluateOtpVerify locks after 5 wrong attempts", () => {
  const now = Date.now();
  const g = lib.evaluateOtpVerify({ expires_at: new Date(now + 60000).toISOString(), attempts: 5 }, now);
  assert.equal(g.ok, false);
  assert.equal(g.reason, "too_many_attempts");
});
test("evaluateOtpVerify rejects when no code was requested", () => {
  assert.equal(lib.evaluateOtpVerify(null, Date.now()).reason, "no_request");
});

/* ---------------- scoping ---------------- */
test("studentInScope respects class assignments", () => {
  const s = { id: "u1", class_id: "COMP-J" };
  assert.equal(lib.studentInScope(s, ["COMP-J"]), true);
  assert.equal(lib.studentInScope(s, ["IT-O"]), false);
  assert.equal(lib.studentInScope({ id: "u2", class_id: null }, ["COMP-J"]), false);
  assert.equal(lib.studentInScope(null, ["COMP-J"]), false);
});
test("projectInScope matches owner or members", () => {
  const byId = {
    u1: { id: "u1", class_id: "COMP-J" },
    u9: { id: "u9", class_id: "IT-O" },
    uX: { id: "uX", class_id: null }
  };
  assert.equal(lib.projectInScope({ owner: "u1", members: [] }, byId, ["COMP-J"]), true);
  assert.equal(lib.projectInScope({ owner: "uX", members: ["u9"] }, byId, ["IT-O"]), true);
  assert.equal(lib.projectInScope({ owner: "uX", members: ["uX"] }, byId, ["COMP-J"]), false);
});

/* ---------------- CSV ---------------- */
test("csvCell escapes quotes and commas", () => {
  assert.equal(lib.csvCell("plain"), "plain");
  assert.equal(lib.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(lib.csvCell("a,b"), '"a,b"');
  assert.equal(lib.csvCell(null), "");
});
test("toCsv builds header + rows", () => {
  const csv = lib.toCsv(["A", "B"], [["1", "x,y"], ["2", null]]);
  assert.equal(csv, 'A,B\r\n1,"x,y"\r\n2,');
});

/* ---------------- cookies ---------------- */
test("parseCookiesFromHeader parses the session cookie", () => {
  const c = lib.parseCookiesFromHeader("foo=1; linkora_tsession=abc.def; bar=zz");
  assert.equal(c.linkora_tsession, "abc.def");
  assert.equal(c.foo, "1");
});
test("readEnv reports missing variables by exact name", () => {
  const saved = { u: process.env.SUPABASE_URL, k: process.env.SUPABASE_SERVICE_ROLE_KEY, s: process.env.SESSION_SECRET };
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; delete process.env.SESSION_SECRET;
  const e = lib.readEnv();
  assert.deepEqual(e.missing, ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SESSION_SECRET"]);
  assert.equal(e.teacherReady, false);
  assert.equal(e.adminReady, false);
  process.env.SUPABASE_URL = saved.u; process.env.SUPABASE_SERVICE_ROLE_KEY = saved.k; process.env.SESSION_SECRET = saved.s;
});
test("admin emails are normalised and parsed", () => {
  const e = lib.readEnv();
  assert.deepEqual(e.adminEmails, ["admin1@x.org", "admin2@x.org"]);
  assert.equal(lib.isAdminEmail(e, "ADMIN1@x.org"), true);
  assert.equal(lib.isAdminEmail(e, "nobody@x.org"), false);
});
