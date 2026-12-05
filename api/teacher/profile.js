/* GET   /api/teacher/profile → authenticated teacher profile + settings + session info
   PATCH /api/teacher/profile → update notification preferences (teacher's own only) */
const {
  teacherContext, send, fail, method, readBody, requireOrigin, getSession, rest
} = require("../_lib");
const { loadClasses, classSummaries, loadScope } = require("../_data");
const { audit } = require("../_otp");

module.exports = async (req, res) => {
  if (req.method === "PATCH") {
    if (!requireOrigin(req, res)) return;
    const ctx = await teacherContext(req, res);
    if (!ctx) return;
    const body = await readBody(req);
    if (!body || !body.prefs || typeof body.prefs !== "object") {
      return fail(res, 400, "bad_prefs", "Provide a prefs object.");
    }
    const cur = (ctx.teacher.settings && typeof ctx.teacher.settings === "object")
      ? ctx.teacher.settings : {};
    const prefs = {
      inApp: typeof body.prefs.inApp === "boolean" ? body.prefs.inApp : (cur.inApp !== false),
      email: typeof body.prefs.email === "boolean" ? body.prefs.email : (cur.email !== false),
      deadlines: typeof body.prefs.deadlines === "boolean" ? body.prefs.deadlines : (cur.deadlines !== false)
    };
    const r = await rest(ctx.env, "/rest/v1/teachers?id=eq." + encodeURIComponent(ctx.teacher.id), {
      method: "PATCH",
      body: { settings: prefs, updated_at: new Date().toISOString() },
      headers: { "Prefer": "return=representation" }
    });
    if (r.status !== 200) return fail(res, 502, "db_error", "Could not save preferences.");
    await audit(ctx.env, ctx.teacher.email, "profile.prefs", ctx.teacher.id, prefs);
    return send(res, 200, { ok: true, prefs });
  }

  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds, teacher } = ctx;
  const sess = getSession(req) || {};

  const [classRes, scope] = await Promise.all([loadClasses(env, classIds), loadScope(env, classIds)]);
  if (classRes.error) return fail(res, 502, "db_error", classRes.error);
  const summaries = scope.error ? [] : classSummaries(scope, classRes.rows);

  return send(res, 200, {
    teacher: {
      id: teacher.id,
      fullName: teacher.full_name,
      email: teacher.email,
      department: teacher.department || "",
      designation: teacher.designation || "",
      settings: (teacher.settings && typeof teacher.settings === "object")
        ? teacher.settings : { inApp: true, email: true, deadlines: true },
      createdAt: teacher.created_at
    },
    classes: summaries.map(c => ({ id: c.id, name: c.name, division: c.division,
      branch: c.branch, year: c.year_of_study, academicYear: c.academic_year,
      students: c.studentCount })),
    session: { issuedAt: sess.iat || null, expiresAt: sess.exp || null,
      serverTime: Math.floor(Date.now() / 1000) }
  });
};
