/* GET /api/teacher/overview — dashboard statistics + recent activity.
   Every number is computed from real database records inside the
   teacher's assigned classes. Nothing is hardcoded. */
const { teacherContext, send, fail, method } = require("../_lib");
const {
  loadScope, loadClasses, classSummaries, teamsFromProjects,
  todayISO, daysUntil, progressOf, buildActivity, buildUnassigned
} = require("../_data");
const { materialize } = require("../_notify");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const today = todayISO();

  if (!classIds.length) {
    return send(res, 200, {
      stats: { assignedClasses: 0, totalStudents: 0, activeProjects: 0,
        formedTeams: 0, incompleteTeams: 0, unassigned: 0 },
      classes: [], recentProjects: [], recentTeams: [], unassignedTop: [],
      deadlines: [], activity: [], notifications: { unread: 0, latest: [] },
      emptyReason: "no_classes"
    });
  }

  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  if (classRes.error) return fail(res, 502, "db_error", classRes.error);

  const summaries = classSummaries(scope, classRes.rows);
  const teams = teamsFromProjects(scope.projects, scope.studentsById);
  const un = buildUnassigned(scope, today);

  const activeProjects = scope.projects.filter(p => p.status === "open").length;
  const formedTeams = teams.filter(t => t.formed).length;
  const incompleteTeams = teams.filter(t => !t.complete).length;

  /* Upcoming (≤7 days) + overdue deadlines, soonest first. */
  const deadlines = scope.projects
    .filter(p => p.status === "open" && p.deadline)
    .map(p => ({ id: p.id, title: p.title, deadline: p.deadline,
      daysLeft: daysUntil(p.deadline, today),
      className: ((scope.allStudentsById[p.owner] || {}).class_id) || "—",
      progress: progressOf(scope, p.id, today).completionPct }))
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .slice(0, 10);

  const activity = buildActivity(scope, today).slice(0, 15);

  const recentProjects = scope.projects
    .slice().sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")))
    .slice(0, 5)
    .map(p => ({ id: p.id, title: p.title, domain: p.domain, created: p.created,
      deadline: p.deadline, members: (p.members || []).length, size: p.size,
      status: p.status,
      className: ((scope.allStudentsById[p.owner] || {}).class_id) || "—" }));

  const recentTeams = teams
    .slice().sort((a, b) => {
      const pa = scope.projects.find(p => p.id === a.projectId) || {};
      const pb = scope.projects.find(p => p.id === b.projectId) || {};
      return String(pb.created || "").localeCompare(String(pa.created || ""));
    }).slice(0, 5)
    .map(t => ({ name: t.name, projectTitle: t.projectTitle, projectId: t.projectId,
      leader: t.leader.name, memberCount: t.memberCount, required: t.required,
      formation: t.formation }));

  const unassignedTop = un.students.slice(0, 6).map(s => ({
    id: s.id, name: s.name, prn: s.prn, classId: s.class_id,
    skills: (s.skills || []).slice(0, 4).map(x => typeof x === "string" ? x : x.n)
  }));

  let notifications = { unread: 0, latest: [] };
  try {
    const n = await materialize(env, ctx.teacher.id, scope, today);
    if (!n.error) notifications = { unread: n.unread, latest: n.items.slice(0, 5) };
  } catch (e) { /* dashboard still renders without notification counts */ }

  return send(res, 200, {
    stats: {
      assignedClasses: summaries.length,
      totalStudents: scope.students.length,
      activeProjects,
      formedTeams,
      incompleteTeams,
      unassigned: un.students.length
    },
    classes: summaries,
    recentProjects, recentTeams, unassignedTop,
    deadlines, activity, notifications
  });
};
