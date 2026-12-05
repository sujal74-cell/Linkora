/* GET /api/teacher/progress — progress computed ONLY from real task & milestone records.
   Projects without task data return completionPct: null → "No progress data available." */
const { teacherContext, send, fail, method } = require("../_lib");
const {
  loadScope, loadClasses, teamsFromProjects, todayISO, daysUntil, progressOf
} = require("../_data");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const q = req.query || {};
  const today = todayISO();

  if (!classIds.length) return send(res, 200, { rows: [], classes: [] });
  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const classById = {}; (classRes.rows || []).forEach(c => { classById[c.id] = c; });
  const teams = teamsFromProjects(scope.projects, scope.studentsById);

  let rows = scope.projects.map(p => {
    const pr = progressOf(scope, p.id, today);
    const ownerClass = (scope.allStudentsById[p.owner] || {}).class_id || "";
    const team = teams.find(t => t.projectId === p.id);
    const upcoming = scope.milestones
      .filter(m => m.project === p.id && !m.done && m.date)
      .sort((a, b) => a.date.localeCompare(b.date))[0] || null;
    return {
      projectId: p.id, title: p.title, domain: p.domain, status: p.status,
      classId: ownerClass, className: classById[ownerClass] ? classById[ownerClass].name : "—",
      teamName: team ? team.name : "—",
      completionPct: pr.completionPct,          // null → no data
      hasData: pr.completionPct !== null,
      tasks: pr.tasks,
      milestones: pr.milestones,
      nextMilestone: upcoming ? { title: upcoming.title, date: upcoming.date } : null,
      deadline: p.deadline,
      daysLeft: daysUntil(p.deadline, today)
    };
  });

  if (q.class) {
    if (!classIds.includes(q.class)) return fail(res, 403, "class_not_assigned", "Class not assigned to you.");
    rows = rows.filter(r => r.classId === q.class);
  }
  if (q.project) rows = rows.filter(r => r.projectId === q.project);
  if (q.team) {
    const pid = String(q.team).startsWith("t_") ? String(q.team).slice(2) : String(q.team);
    rows = rows.filter(r => r.projectId === pid);
  }
  if (q.status === "completed") rows = rows.filter(r => r.status === "completed" || r.completionPct === 100);
  if (q.status === "in_progress") rows = rows.filter(r => r.hasData && r.completionPct < 100);
  if (q.status === "not_started") rows = rows.filter(r => !r.hasData);
  if (q.status === "overdue") rows = rows.filter(r =>
    (r.daysLeft !== null && r.daysLeft < 0 && r.status === "open") || r.tasks.overdue > 0);

  const totals = {
    projects: rows.length,
    withData: rows.filter(r => r.hasData).length,
    avgCompletion: (() => {
      const withData = rows.filter(r => r.hasData);
      if (!withData.length) return null;
      return Math.round(withData.reduce((a, b) => a + b.completionPct, 0) / withData.length);
    })(),
    tasksDone: rows.reduce((a, r) => a + r.tasks.done, 0),
    tasksTotal: rows.reduce((a, r) => a + r.tasks.total, 0),
    tasksOverdue: rows.reduce((a, r) => a + r.tasks.overdue, 0),
    milestonesDone: rows.reduce((a, r) => a + r.milestones.done, 0),
    milestonesTotal: rows.reduce((a, r) => a + r.milestones.total, 0)
  };

  return send(res, 200, {
    rows, totals, classes: classRes.rows || [],
    teams: teams.map(t => ({ teamId: t.teamId, name: t.name }))
  });
};
