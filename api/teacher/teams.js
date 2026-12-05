/* GET /api/teacher/teams       → team management list (derived from real project records)
   GET /api/teacher/teams?id=   → team details (teamId = "t_<projectId>") */
const { teacherContext, send, fail, method } = require("../_lib");
const {
  loadScope, loadClasses, teamsFromProjects, todayISO, progressOf
} = require("../_data");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const q = req.query || {};
  const today = todayISO();

  if (!classIds.length) return send(res, 200, { teams: [], classes: [], activityTrackingAvailable: false });
  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const classById = {}; (classRes.rows || []).forEach(c => { classById[c.id] = c; });

  const teams = teamsFromProjects(scope.projects, scope.studentsById).map(t => {
    const p = scope.projects.find(x => x.id === t.projectId) || {};
    const pr = progressOf(scope, t.projectId, today);
    const ownerClass = (scope.allStudentsById[p.owner] || {}).class_id || "";
    return Object.assign({}, t, {
      className: classById[ownerClass] ? classById[ownerClass].name : "—",
      classId: ownerClass,
      progress: pr.completionPct,
      taskStats: pr.tasks,
      created: p.created,
      deadline: p.deadline
    });
  });

  /* ---------- detail ---------- */
  if (q.id) {
    const teamId = String(q.id).startsWith("t_") ? String(q.id).slice(2) : String(q.id);
    const t = teams.find(x => x.projectId === teamId);
    if (!t) return fail(res, 403, "team_not_assigned",
      "This team does not belong to any of your assigned classes.");
    const p = scope.projects.find(x => x.id === t.projectId);

    const members = (p.members || []).map(id => {
      const m = scope.studentsById[id] || scope.allStudentsById[id];
      const filled = (p.roles || []).find(r => r.filled === id);
      const assignedTasks = scope.tasks.filter(x => x.who === id && x.project === p.id);
      return m ? {
        id: m.id, name: m.name, prn: m.prn, className: m.class_id || "—",
        projectRole: filled ? filled.role : "Team member",
        preferredRoles: m.roles || [],
        responsibilities: assignedTasks.map(x => ({ title: x.title, state: x.state, due: x.due })),
        completedTasks: assignedTasks.filter(x => x.state === "done").length,
        totalTasks: assignedTasks.length
      } : { id, name: "—", prn: "—", projectRole: "—", preferredRoles: [],
        responsibilities: [], completedTasks: 0, totalTasks: 0 };
    });

    const milestones = scope.milestones.filter(m => m.project === p.id)
      .map(m => ({ id: m.id, title: m.title, date: m.date, done: m.done }));
    const resources = scope.files.filter(f => f.project === p.id)
      .map(f => ({ id: f.id, name: f.name, by: (scope.allStudentsById[f.by] || {}).name || "—",
        size: f.size, date: f.date }));
    const pr = progressOf(scope, p.id, today);

    return send(res, 200, {
      team: {
        teamId: t.teamId, name: t.name, formation: t.formation, status: t.status,
        leader: t.leader, memberCount: t.memberCount, required: t.required,
        vacant: t.vacant, className: t.className, classId: t.classId,
        progress: t.progress, created: t.created, deadline: t.deadline
      },
      project: { id: p.id, title: p.title, domain: p.domain, tagline: p.tagline,
        timeline: p.timeline, github: p.github || "", problem: p.problem || "" },
      members,
      tasks: pr.tasks,
      milestones: {
        completed: milestones.filter(m => m.done),
        pending: milestones.filter(m => !m.done)
      },
      resources,
      repository: p.github || ""
    });
  }

  /* ---------- list + filters ---------- */
  let rows = teams;
  if (q.formation === "complete") rows = rows.filter(t => t.complete);
  if (q.formation === "incomplete") rows = rows.filter(t => !t.complete);
  if (q.status === "active") rows = rows.filter(t => t.status === "open");
  if (q.status === "completed") rows = rows.filter(t => t.status === "completed");
  if (q.activity === "no_activity") {
    /* Activity tracking is not recorded in this platform yet — per policy we must NOT
       label teams inactive without real activity data, so this filter returns nothing
       plus an explicit flag the UI displays. */
    return send(res, 200, { teams: [], classes: classRes.rows || [],
      activityTrackingAvailable: false,
      note: "Activity tracking data is not available, so teams cannot be classified as inactive." });
  }
  rows.sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));

  return send(res, 200, {
    teams: rows.map(t => ({
      teamId: t.teamId, name: t.name, projectTitle: t.projectTitle, projectId: t.projectId,
      leader: { id: t.leader.id, name: t.leader.name, prn: t.leader.prn },
      members: t.members.map(m => ({ id: m.id, name: m.name, prn: m.prn })),
      className: t.className, classId: t.classId,
      memberCount: t.memberCount, required: t.required, vacant: t.vacant,
      formation: t.formation, status: t.status, progress: t.progress
    })),
    total: rows.length,
    classes: classRes.rows || [],
    activityTrackingAvailable: false
  });
};
