/* GET  /api/teacher/auth/session — returns the current session (teacher profile + class scope).
   POST /api/teacher/auth/logout  — revokes the browser session cookie. */
const {
  readEnv, send, fail, method, getSession, clearSessionCookie, rest, requireOrigin
} = require("../../_lib");
const { audit } = require("../../_otp");

module.exports = async (req, res) => {
  if (req.method === "GET") {
    const env = readEnv();
    if (!env.teacherReady) {
      return send(res, 200, { authed: false, configured: false, missing: env.missing });
    }
    const sess = getSession(req);
    if (!sess) return send(res, 200, { authed: false, configured: true });
    const now = Math.floor(Date.now() / 1000);

    if (sess.role === "admin") {
      if (!env.adminReady || !require_admin(env, sess)) {
        clearSessionCookie(res, req);
        return send(res, 200, { authed: false, configured: true, reason: "forbidden" });
      }
      return send(res, 200, { authed: true, role: "admin", email: sess.email, name: sess.name, exp: sess.exp, now });
    }
    if (sess.role !== "teacher") return send(res, 200, { authed: false, configured: true });

    const r = await rest(env, "/rest/v1/teachers?id=eq." + encodeURIComponent(sess.sub) +
      "&is_active=eq.true&select=id,full_name,email,department,designation,settings,teacher_class_assignments(class_id)");
    const row = r.data && r.data[0];
    if (r.status !== 200 || !row) {
      clearSessionCookie(res, req);
      return send(res, 200, { authed: false, configured: true, reason: "revoked" });
    }
    const classIds = (row.teacher_class_assignments || []).map(a => a.class_id);
    delete row.teacher_class_assignments;
    return send(res, 200, {
      authed: true, role: "teacher", exp: sess.exp, now,
      teacher: row, classIds
    });
  }

  if (req.method === "POST") {
    if (!requireOrigin(req, res)) return;
    const env = readEnv();
    const sess = getSession(req);
    if (sess) await audit(env, sess.email, "session.logout", sess.role, {});
    clearSessionCookie(res, req);
    return send(res, 200, { ok: true });
  }
  return fail(res, 405, "method_not_allowed", "Use GET or POST.");
};

function require_admin(env, sess) {
  return sess.role === "admin" && env.adminEmails.includes(String(sess.email || "").toLowerCase());
}
