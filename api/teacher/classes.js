/* GET /api/teacher/classes           → assigned classes with real counters
   GET /api/teacher/classes?id=<id>   → full class dashboard (403 if not assigned) */
const { teacherContext, send, fail, method } = require("../_lib");
const {
  loadScope, loadClasses, classSummaries, teamsFromProjects,
  todayISO, daysUntil, progressOf, buildActivity, buildUnassigned
} = require("../_data");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const id = (req.query && req.query.id) || null;
  const today = todayISO();

  if (id && !classIds.includes(id)) {
    return fail(res, 403, "class_not_assigned",
      "This class is not assigned to your account.");
  }
  if (!classIds.length && !id) {
    return send(res, 200, { classes: [], emptyReason: "no_classes" });
  }

  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  if (classRes.error) return fail(res, 502, "db_error", classRes.error);

  const summaries = classSummaries(scope, classRes.rows);
  if (!id) return send(res, 200, { classes: summaries });

  /* ---------- class detail ---------- */
  const cls = summaries.find(c => c.id === id);
  if (!cls) return fail(res, 404, "class_not_found", "Class not found.");

  const students = scope.students.filter(s => s.class_id === id);
  const joined = scope.globalMemberIds || new Set();
  const unassigned = students.filter(s => !joined.has(s.id));

  const ownedProjects = scope.projects.filter(p =>
    ((scope.allStudentsById[p.owner] || {}).class_id === id));
  const ownedIds = new Set(ownedProjects.map(p => p.id));

  const projects = ownedProjects.map(p => {
    const pr = progressOf(scope, p.id, today);
    return {
      id: p.id, title: p.title, tagline: p.tagline, domain: p.domain,
      creator: (scope.allStudentsById[p.owner] || {}).name || "—",
      size: p.size, members: (p.members || []).length, deadline: p.deadline,
      created: p.created, status: p.status, progress: pr.completionPct,
      tasks: pr.tasks
    };
  });

  const teams = teamsFromProjects(ownedProjects, scope.studentsById)
    .map(t => ({ name: t.name, projectId: t.projectId, leader: t.leader.name,
      memberCount: t.memberCount, required: t.required, vacant: t.vacant,
      formation: t.formation, status: t.status }));

  const deadlines = ownedProjects.filter(p => p.deadline && p.status === "open")
    .map(p => ({ id: p.id, title: p.title, deadline: p.deadline,
      daysLeft: daysUntil(p.deadline, today) }))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));

  /* Class activity: events belonging to this class's students/projects. */
  const activity = buildActivity(scope, today).filter(ev => {
    if (ev.studentId) return (scope.allStudentsById[ev.studentId] || {}).class_id === id;
    if (ev.pid) {
      const p = scope.projects.find(x => x.id === ev.pid);
      return p && (scope.allStudentsById[p.owner] || {}).class_id === id;
    }
    return false;
  }).slice(0, 20);

  return send(res, 200, {
    class: cls,
    students: students.map(s => ({
      id: s.id, name: s.name, prn: s.prn, email: s.email, year: s.year, branch: s.branch,
      skills: s.skills || [], interests: s.interests || [], roles: s.roles || [],
      availability: s.availability || "",
      unassigned: !joined.has(s.id)
    })),
    unassignedIds: unassigned.map(s => s.id),
    projects, teams, deadlines, activity,
    stats: {
      students: students.length,
      projects: projects.length,
      activeProjects: projects.filter(p => p.status === "open").length,
      teams: teams.length,
      completeTeams: teams.filter(t => t.formation === "Complete").length,
      unassigned: unassigned.length
    }
  });
};
