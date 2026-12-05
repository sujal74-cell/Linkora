/* GET /api/teacher/students       → searchable/filterable student directory
   GET /api/teacher/students?id=   → one student's full profile (must be in scope) */
const { teacherContext, send, fail, method, normEmail } = require("../_lib");
const { loadScope, loadClasses, todayISO, progressOf } = require("../_data");

function publicRow(s, classById, projectsById, joinedSet) {
  const cur = projectsById[s.id];
  return {
    id: s.id, name: s.name, prn: s.prn, email: s.email,
    branch: s.branch || "", year: s.year || "",
    classId: s.class_id || "",
    division: classById[s.class_id] ? classById[s.class_id].division : "",
    className: (classById[s.class_id] && classById[s.class_id].name) || "—",
    skills: s.skills || [], interests: s.interests || [], roles: s.roles || [],
    availability: s.availability || "",
    currentProject: cur ? { id: cur.id, title: cur.title } : null,
    teamStatus: joinedSet.has(s.id) ? "In team" : "Unassigned"
  };
}

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const q = req.query || {};
  const today = todayISO();

  if (!classIds.length) return send(res, 200, { students: [], classes: [] });

  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const classById = {}; (classRes.rows || []).forEach(c => { classById[c.id] = c; });
  const joined = scope.globalMemberIds || new Set();

  /* current project per student (scoped projects only) */
  const projectsById = {};
  scope.projects.forEach(p => (p.members || []).forEach(m => {
    if (!projectsById[m]) projectsById[m] = p;
  }));

  /* ---------- detail ---------- */
  if (q.id) {
    const s = scope.students.find(x => x.id === q.id);
    if (!s) return fail(res, 403, "student_not_assigned",
      "This student is not in any of your assigned classes.");

    const created = scope.projects.filter(p => p.owner === s.id).map(p => ({
      id: p.id, title: p.title, domain: p.domain, status: p.status,
      members: (p.members || []).length, size: p.size, deadline: p.deadline
    }));
    const joinedProjects = scope.projects.filter(p => (p.members || []).includes(s.id)).map(p => {
      const role = (p.roles || []).find(r => r.filled === s.id);
      const pr = progressOf(scope, p.id, today);
      return {
        id: p.id, title: p.title, domain: p.domain, status: p.status,
        role: role ? role.role : "Team member",
        progress: pr.completionPct
      };
    });
    const team = joinedProjects.length
      ? (() => {
          const p = scope.projects.find(x => x.id === joinedProjects[0].id);
          const members = (p.members || []).map(id => {
            const m = scope.studentsById[id] || scope.allStudentsById[id];
            return m ? { id: m.id, name: m.name, prn: m.prn } : { id, name: "—", prn: "—" };
          });
          return { projectId: p.id, projectTitle: p.title, leader: p.owner,
            members, required: p.size, vacant: Math.max(0, (p.size || 0) - members.length) };
        })()
      : null;

    const responsibilities = scope.tasks.filter(t => t.who === s.id).map(t => ({
      title: t.title, state: t.state, due: t.due,
      projectTitle: (scope.projects.find(p => p.id === t.project) || {}).title || "—"
    }));
    const acceptedApps = scope.applications.filter(a => a.from === s.id && a.status === "accepted");
    const completedTasks = responsibilities.filter(t => t.state === "done").length;

    return send(res, 200, {
      student: publicRow(s, classById, projectsById, joined),
      profile: {
        bio: s.bio || "", exp: s.exp || "", availability: s.availability || "",
        portfolio: s.portfolio || []
      },
      projectsCreated: created,
      projectsJoined: joinedProjects,
      team,
      responsibilities,
      contributionHistory: {
        completedTasks,
        pendingTasks: responsibilities.filter(t => t.state !== "done").length,
        acceptedApplications: acceptedApps.length,
        note: "Counts reflect recorded platform activity only — not a measure of overall ability."
      }
    });
  }

  /* ---------- directory list ---------- */
  let rows = scope.students.slice();

  if (q.class) {
    if (!classIds.includes(q.class)) return fail(res, 403, "class_not_assigned", "Class not assigned to you.");
    rows = rows.filter(s => s.class_id === q.class);
  }
  if (q.status === "unassigned") rows = rows.filter(s => !joined.has(s.id));
  if (q.status === "assigned") rows = rows.filter(s => joined.has(s.id));
  if (q.skill) {
    const sk = String(q.skill).toLowerCase();
    rows = rows.filter(s => (s.skills || []).some(x =>
      String(typeof x === "string" ? x : x.n).toLowerCase().includes(sk)));
  }
  if (q.q) {
    const needle = String(q.q).toLowerCase().trim();
    rows = rows.filter(s =>
      s.name.toLowerCase().includes(needle) ||
      String(s.prn).toLowerCase().includes(needle) ||
      String(s.email).toLowerCase().includes(needle));
  }
  if (q.sort === "prn") rows.sort((a, b) => String(a.prn).localeCompare(String(b.prn)));
  else rows.sort((a, b) => a.name.localeCompare(b.name));

  /* skill filter dropdown options (from in-scope students only) */
  const skillOptions = [...new Set(scope.students.flatMap(s =>
    (s.skills || []).map(x => typeof x === "string" ? x : x.n)))].sort();

  return send(res, 200, {
    students: rows.map(s => publicRow(s, classById, projectsById, joined)),
    total: rows.length,
    classes: classRes.rows || [],
    skillOptions
  });
};
