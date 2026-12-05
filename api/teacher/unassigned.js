/* GET  /api/teacher/unassigned              → unassigned students + suitable projects
   GET  /api/teacher/unassigned?student=<id> → suitability detail for one student
   GET  /api/teacher/unassigned?alerts=1     → this teacher's coordinator alerts
   POST /api/teacher/unassigned              → submit an "Alert Class Coordinator" action */
const {
  teacherContext, send, fail, method, readBody, requireOrigin,
  validateEmail, cleanText, isUuid, rest
} = require("../_lib");
const {
  loadScope, loadClasses, buildUnassigned, suitableProjectsFor, todayISO
} = require("../_data");
const { audit } = require("../_otp");

function brief(s, classById) {
  return {
    id: s.id, name: s.name, prn: s.prn, email: s.email,
    classId: s.class_id || "", className: (classById[s.class_id] || {}).name || "—",
    division: (classById[s.class_id] || {}).division || "",
    branch: s.branch || "", year: s.year || "",
    skills: s.skills || [], interests: s.interests || [], roles: s.roles || [],
    availability: s.availability || ""
  };
}
function suggestion(s, scope) {
  return suitableProjectsFor(scope, s).map(x => ({
    projectId: x.project.id, title: x.project.title, domain: x.project.domain,
    score: x.score, matchingSkills: x.matchingSkills, interestMatch: x.interestMatch,
    openRoles: x.openRoles.map(r => ({ role: r.role, skills: r.skills || [] }))
  }));
}

module.exports = async (req, res) => {
  if (req.method === "POST") return submitAlert(req, res);
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds, teacher } = ctx;
  const q = req.query || {};

  if (q.alerts === "1") {
    const r = await rest(env, "/rest/v1/coordinator_alerts?teacher_id=eq." +
      encodeURIComponent(teacher.id) + "&order=created_at.desc&select=*");
    if (r.status !== 200) return fail(res, 502, "db_error", "Could not load alerts.");
    const alerts = (r.data || []).map(a => {
      let students = [];
      try { students = JSON.parse(a.student_ids_json || "[]"); } catch (e) { students = []; }
      return {
        id: a.id, classId: a.class_id, studentIds: students,
        reason: a.reason, message: a.message || "", status: a.status,
        response: a.response || "", createdAt: a.created_at, respondedAt: a.responded_at
      };
    });
    /* enrich student names */
    if (alerts.length) {
      const scope2 = await loadScope(env, classIds);
      if (!scope2.error) {
        alerts.forEach(a => {
          a.students = a.studentIds.map(id => {
            const s = scope2.allStudentsById[id];
            return s ? { id, name: s.name, prn: s.prn } : { id, name: "—", prn: "—" };
          });
        });
      }
    }
    return send(res, 200, { alerts });
  }

  if (!classIds.length) return send(res, 200, { students: [], classes: [] });
  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const classById = {}; (classRes.rows || []).forEach(c => { classById[c.id] = c; });
  const today = todayISO();
  const un = buildUnassigned(scope, today);

  if (q.student) {
    const s = un.students.find(x => x.id === q.student);
    if (!s) {
      const known = scope.students.find(x => x.id === q.student);
      if (known) return send(res, 200, { student: brief(known, classById), assigned: true, suitable: [] });
      return fail(res, 403, "student_not_assigned", "Student not in your assigned classes.");
    }
    return send(res, 200, {
      student: brief(s, classById), assigned: false,
      suitable: suggestion(s, scope)
    });
  }

  let rows = un.students.slice();
  if (q.class) {
    if (!classIds.includes(q.class)) return fail(res, 403, "class_not_assigned", "Class not assigned to you.");
    rows = rows.filter(s => s.class_id === q.class);
  }
  if (q.skill) {
    const sk = String(q.skill).toLowerCase();
    rows = rows.filter(s => (s.skills || []).some(x =>
      String(typeof x === "string" ? x : x.n).toLowerCase().includes(sk)));
  }
  if (q.interest) {
    const it = String(q.interest).toLowerCase();
    rows = rows.filter(s => (s.interests || []).some(x => String(x).toLowerCase().includes(it)));
  }
  if (q.q) {
    const n = String(q.q).toLowerCase().trim();
    rows = rows.filter(s => s.name.toLowerCase().includes(n) || String(s.prn).toLowerCase().includes(n));
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));

  const skillOptions = [...new Set(un.students.flatMap(s =>
    (s.skills || []).map(x => typeof x === "string" ? x : x.n)))].sort();
  const interestOptions = [...new Set(un.students.flatMap(s => s.interests || []))].sort();

  return send(res, 200, {
    students: rows.map(s => Object.assign(brief(s, classById), {
      suggestions: suggestion(s, scope).slice(0, 2)
    })),
    total: rows.length,
    classes: classRes.rows || [],
    skillOptions, interestOptions
  });
};

/* ---------- POST: Alert Class Coordinator ---------- */
async function submitAlert(req, res) {
  if (!requireOrigin(req, res)) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds, teacher } = ctx;

  const body = await readBody(req);
  if (!body) return fail(res, 400, "bad_json", "Invalid JSON body.");
  const classId = cleanText(body.classId, 64);
  const reason = cleanText(body.reason, 200);
  const message = cleanText(body.message || "", 1000);
  const ids = Array.isArray(body.studentIds)
    ? body.studentIds.filter(x => typeof x === "string" && (isUuid(x) || /^[a-z0-9]{1,16}$/i.test(x))).slice(0, 50)
    : [];

  if (!classId || !classIds.includes(classId)) {
    return fail(res, 403, "class_not_assigned", "Select one of your assigned classes.");
  }
  if (!ids.length) return fail(res, 400, "no_students", "Select at least one student.");
  if (reason.length < 3) return fail(res, 400, "bad_reason", "Provide a short reason (at least 3 characters).");

  /* Every student must belong to an assigned class — no cross-class alerts. */
  const scope = await loadScope(env, classIds);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const allowed = new Set(scope.students.filter(s => s.class_id === classId).map(s => s.id));
  const bad = ids.filter(id => !allowed.has(id));
  if (bad.length) {
    return fail(res, 403, "student_not_assigned",
      "One or more selected students are not in that class.");
  }

  const r = await rest(env, "/rest/v1/coordinator_alerts", {
    method: "POST",
    body: {
      teacher_id: teacher.id, class_id: classId,
      student_ids_json: JSON.stringify(ids),
      reason, message, status: "submitted"
    },
    headers: { "Prefer": "return=representation" }
  });
  if (r.status !== 201 && r.status !== 200) {
    return fail(res, 502, "db_error", "Could not record the alert. " +
      ((r.data && (r.data.message || r.data.hint)) || ""));
  }
  await audit(env, teacher.email, "alert.coordinator", classId, { students: ids.length, reason });
  return send(res, 200, {
    ok: true,
    alertId: r.data && r.data[0] ? r.data[0].id : null,
    message: "Alert submitted to the class coordinator."
  });
}
