/* GET /api/teacher/search?q=... — global search across students, projects and teams
   strictly inside the teacher's assigned classes. */
const { teacherContext, send, fail, method } = require("../_lib");
const { loadScope, teamsFromProjects, todayISO, progressOf } = require("../_data");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const q = String((req.query && req.query.q) || "").trim().toLowerCase();
  if (q.length < 2) return send(res, 200, { students: [], projects: [], teams: [] });
  if (!classIds.length) return send(res, 200, { students: [], projects: [], teams: [] });

  const scope = await loadScope(env, classIds);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const today = todayISO();

  const students = scope.students.filter(s =>
    s.name.toLowerCase().includes(q) ||
    String(s.prn).toLowerCase().includes(q) ||
    String(s.email).toLowerCase().includes(q)
  ).slice(0, 6).map(s => ({
    id: s.id, name: s.name, prn: s.prn, classId: s.class_id || "",
    type: "student"
  }));

  const projects = scope.projects.filter(p =>
    p.title.toLowerCase().includes(q) || String(p.tagline || "").toLowerCase().includes(q)
  ).slice(0, 6).map(p => ({
    id: p.id, title: p.title, domain: p.domain, status: p.status, type: "project"
  }));

  const teams = teamsFromProjects(scope.projects, scope.studentsById).filter(t =>
    t.name.toLowerCase().includes(q) ||
    t.members.some(m => m.name.toLowerCase().includes(q) || String(m.prn).toLowerCase().includes(q))
  ).slice(0, 6).map(t => ({
    id: t.teamId, name: t.name, projectTitle: t.projectTitle,
    memberCount: t.memberCount, formation: t.formation, type: "team"
  }));

  return send(res, 200, { students, projects, teams,
    total: students.length + projects.length + teams.length });
};
