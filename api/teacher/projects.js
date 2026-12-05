/* GET /api/teacher/projects       → project monitoring list (filtered)
   GET /api/teacher/projects?id=   → full project details (must be in scope) */
const { teacherContext, send, fail, method } = require("../_lib");
const {
  loadScope, loadClasses, todayISO, daysUntil, progressOf, teamsFromProjects
} = require("../_data");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const q = req.query || {};
  const today = todayISO();

  if (!classIds.length) return send(res, 200, { projects: [], classes: [] });
  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const classById = {}; (classRes.rows || []).forEach(c => { classById[c.id] = c; });
  const ownerClass = p => (scope.allStudentsById[p.owner] || {}).class_id || "";

  const openRolesOf = p => (p.roles || []).filter(r => !r.filled);
  const skillsOf = p => [...new Set((p.roles || []).flatMap(r => r.skills || []))];

  const rowOf = p => {
    const pr = progressOf(scope, p.id, today);
    const d = daysUntil(p.deadline, today);
    return {
      id: p.id, title: p.title, tagline: p.tagline, domain: p.domain,
      creator: (scope.allStudentsById[p.owner] || {}).name || "—",
      creatorId: p.owner,
      size: p.size, members: (p.members || []).length,
      requiredSkills: skillsOf(p),
      openRoles: openRolesOf(p).map(r => ({ role: r.role, skills: r.skills || [] })),
      allRoles: (p.roles || []).map(r => ({ role: r.role, filled: !!r.filled,
        member: r.filled ? ((scope.studentsById[r.filled] || scope.allStudentsById[r.filled] || {}).name || "—") : null })),
      deadline: p.deadline, daysLeft: d, created: p.created, status: p.status,
      classId: ownerClass(p),
      className: classById[ownerClass(p)] ? classById[ownerClass(p)].name : "—",
      teamState: (p.members || []).length >= (p.size || 0) ? "Complete" :
        (p.members || []).length >= 2 ? "Formed" : "Forming",
      incomplete: (p.members || []).length < (p.size || 0),
      progress: pr.completionPct,
      tasks: pr.tasks,
      overdue: p.status === "open" && d !== null && d < 0
    };
  };

  /* ---------- detail ---------- */
  if (q.id) {
    const p = scope.projects.find(x => x.id === q.id);
    if (!p) return fail(res, 403, "project_not_assigned",
      "This project does not belong to any of your assigned classes.");
    const row = rowOf(p);
    const members = (p.members || []).map(id => {
      const m = scope.studentsById[id] || scope.allStudentsById[id];
      const role = (p.roles || []).find(r => r.filled === id);
      return m ? { id: m.id, name: m.name, prn: m.prn, className: m.class_id || "—",
        role: role ? role.role : "Team member" } : { id, name: "—", prn: "—", role: "—" };
    });
    const vacantRoles = openRolesOf(p).map(r => ({ role: r.role, skills: r.skills || [] }));
    const milestones = scope.milestones.filter(m => m.project === p.id)
      .map(m => ({ id: m.id, title: m.title, date: m.date, done: m.done }));
    const tasks = scope.tasks.filter(t => t.project === p.id)
      .map(t => ({ id: t.id, title: t.title, state: t.state, due: t.due,
        who: t.who ? ((scope.studentsById[t.who] || scope.allStudentsById[t.who] || {}).name || "—") : "Unassigned" }));

    return send(res, 200, {
      project: row,
      overview: { tagline: p.tagline, domain: p.domain, timeline: p.timeline,
        created: p.created, deadline: p.deadline, status: p.status,
        github: p.github || "" },
      problem: p.problem || "",
      objectives: p.objectives || null,     // recorded only if the project stored them
      requiredSkills: skillsOf(p),
      roles: row.allRoles,
      members, vacantRoles, vacantCount: vacantRoles.length,
      milestones, tasks,
      taskStats: row.tasks,
      progress: { completionPct: row.progress, hasData: row.progress !== null },
      repository: p.github || ""
    });
  }

  /* ---------- list + filters ---------- */
  let rows = scope.projects.map(rowOf);
  if (q.status === "active") rows = rows.filter(p => p.status === "open");
  if (q.status === "completed") rows = rows.filter(p => p.status === "completed");
  if (q.status === "incomplete") rows = rows.filter(p => p.incomplete);
  if (q.status === "deadlines") rows = rows.filter(p => p.daysLeft !== null && p.daysLeft <= 7);
  if (q.domain) rows = rows.filter(p => p.domain === q.domain);
  if (q.class) {
    if (!classIds.includes(q.class)) return fail(res, 403, "class_not_assigned", "Class not assigned to you.");
    rows = rows.filter(p => p.classId === q.class);
  }
  if (q.q) {
    const n = String(q.q).toLowerCase();
    rows = rows.filter(p => p.title.toLowerCase().includes(n) || p.tagline.toLowerCase().includes(n));
  }
  rows.sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));

  const domains = [...new Set(scope.projects.map(p => p.domain))].sort();
  return send(res, 200, { projects: rows, total: rows.length, classes: classRes.rows || [], domains });
};
