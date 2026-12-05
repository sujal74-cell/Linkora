/* ============================================================
   LINKORA — scoped data loader for Teacher Portal endpoints
   (underscore prefix → not a deployed endpoint)
   Everything a teacher sees is filtered by their CURRENT class
   assignments on every single request (no cached permissions).
   ============================================================ */
const { studentInScope, projectInScope, rest } = require("./_lib");

async function getAll(env, path) {
  const r = await rest(env, path);
  if (r.status !== 200) {
    return { error: "Database query failed (" + r.status + "). " +
      ((r.data && (r.data.message || r.data.hint)) || "") +
      " — verify SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY and that the migration has been run." };
  }
  return { rows: r.data || [] };
}

/* Load everything a teacher may need, already scoped to assigned classes. */
async function loadScope(env, classIds) {
  const empty = {
    empty: true, classIds, students: [], studentsById: {}, allStudentsById: {},
    projects: [], tasks: [], milestones: [], files: [], applications: [],
    projectIds: []
  };
  if (!classIds || !classIds.length) return empty;

  const [st, pr, tk, ms, fl, ap] = await Promise.all([
    getAll(env, "/rest/v1/students?select=*"),
    getAll(env, "/rest/v1/projects?select=*"),
    getAll(env, "/rest/v1/tasks?select=*"),
    getAll(env, "/rest/v1/milestones?select=*"),
    getAll(env, "/rest/v1/files?select=*"),
    getAll(env, "/rest/v1/applications?select=*")
  ]);
  const err = st.error || pr.error || tk.error || ms.error || fl.error || ap.error;
  if (err) return { error: err };

  const allStudentsById = {};
  st.rows.forEach(s => { allStudentsById[s.id] = s; });
  const students = st.rows.filter(s => studentInScope(s, classIds));
  const studentsById = {};
  students.forEach(s => { studentsById[s.id] = s; });

  /* Project belongs to the teacher if owner or any member studies in an assigned class. */
  const projects = pr.rows.filter(p => projectInScope(p, allStudentsById, classIds));
  const projectIds = new Set(projects.map(p => p.id));

  /* Membership is global: a student is "assigned" once they belong to ANY project,
     even one owned by a class outside this teacher's scope. */
  const globalMemberIds = new Set();
  pr.rows.forEach(p => (p.members || []).forEach(m => globalMemberIds.add(m)));

  return {
    empty: false, classIds,
    students, studentsById, allStudentsById,
    projects, projectIds: [...projectIds],
    globalMemberIds,
    tasks: tk.rows.filter(t => projectIds.has(t.project)),
    milestones: ms.rows.filter(m => projectIds.has(m.project)),
    files: fl.rows.filter(f => projectIds.has(f.project)),
    applications: ap.rows.filter(a => projectIds.has(a.project))
  };
}

/* ---------- classes helper ---------- */
async function loadClasses(env, classIds) {
  if (!classIds || !classIds.length) return { rows: [] };
  const safe = classIds.filter(id => /^[A-Za-z0-9 _-]+$/.test(id));
  if (!safe.length) return { rows: [] };
  const r = await rest(env, "/rest/v1/classes?id=in.(" + safe.map(encodeURIComponent).join(",") + ")&select=*");
  if (r.status !== 200) return { error: "Could not load classes (" + r.status + "). Run the database migration." };
  return { rows: r.data || [] };
}

/* Per-class counters, computed from real records only. */
function classSummaries(scope, classRows) {
  const joined = scope.globalMemberIds || new Set();
  return classRows.map(c => {
    const students = scope.students.filter(s => s.class_id === c.id);
    const owned = scope.projects.filter(p =>
      ((scope.allStudentsById[p.owner] || {}).class_id === c.id));
    return Object.assign({}, c, {
      studentCount: students.length,
      projectCount: owned.length,
      activeProjects: owned.filter(p => p.status === "open").length,
      completedProjects: owned.filter(p => p.status === "completed").length,
      teamCount: owned.filter(p => (p.members || []).length >= 2).length,
      incompleteTeams: owned.filter(p => (p.members || []).length < (p.size || 0)).length,
      unassigned: students.filter(s => !joined.has(s.id)).length
    });
  });
}

/* ---------- team derivation (one team per project with ≥1 member) ---------- */
function teamsFromProjects(projects, studentsById) {
  return projects.map(p => {
    const members = (p.members || []).map(id => studentsById[id] || { id, name: "Unknown student", prn: "—" });
    const required = p.size || members.length;
    const complete = members.length >= required;
    const formed = members.length >= 2;
    return {
      teamId: "t_" + p.id,
      name: p.title + " Team",
      projectId: p.id,
      projectTitle: p.title,
      status: p.status,
      leader: studentsById[p.owner] || { id: p.owner, name: "Unknown", prn: "—" },
      members,
      memberCount: members.length,
      required,
      vacant: Math.max(0, required - members.length),
      formed,
      complete,
      formation: complete ? "Complete" : formed ? "Formed" : "Forming"
    };
  });
}

/* ---------- deadline helpers ---------- */
function todayISO() { return new Date().toISOString().slice(0, 10); }
function daysUntil(dateISO, today) {
  if (!dateISO) return null;
  return Math.round((Date.parse(dateISO + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86400000);
}

/* ---------- progress from REAL task/milestone records ---------- */
function progressOf(scope, projectId, today) {
  const tasks = scope.tasks.filter(t => t.project === projectId);
  const milestones = scope.milestones.filter(m => m.project === projectId);
  if (!tasks.length) {
    return {
      completionPct: null,          // null → UI shows "No progress data available."
      tasks: { total: 0, done: 0, pending: 0, overdue: 0 },
      milestones: { total: milestones.length,
        done: milestones.filter(m => m.done).length,
        pending: milestones.filter(m => !m.done).length }
    };
  }
  const done = tasks.filter(t => t.state === "done").length;
  const overdue = tasks.filter(t => t.state !== "done" && t.due && t.due < today).length;
  return {
    completionPct: Math.round((done / tasks.length) * 100),
    tasks: { total: tasks.length, done, pending: tasks.length - done, overdue },
    milestones: {
      total: milestones.length,
      done: milestones.filter(m => m.done).length,
      pending: milestones.filter(m => !m.done).length
    }
  };
}

/* ---------- recent activity (only events we can actually date) ---------- */
function buildActivity(scope, today) {
  const events = [];
  const proj = id => scope.projects.find(p => p.id === id);
  scope.projects.forEach(p => {
    if (p.created) events.push({ type: "project", date: p.created, pid: p.id,
      title: "New project created: " + p.title,
      detail: "Posted by " + ((scope.allStudentsById[p.owner] || {}).name || "a student") + " · " + p.domain,
      link: "#projects" });
  });
  scope.applications.filter(a => a.status === "accepted").forEach(a => {
    const p = proj(a.project); if (!p) return;
    const who = scope.allStudentsById[a.from];
    events.push({ type: "team", date: a.date, pid: p.id, studentId: a.from,
      title: "Student joined a project: " + (who ? who.name : "Student"),
      detail: (who ? who.name : "A student") + " joined " + p.title + " as " + a.role,
      link: "#teams" });
  });
  scope.milestones.filter(m => m.done).forEach(m => {
    const p = proj(m.project); if (!p) return;
    events.push({ type: "milestone", date: m.date, pid: m.project,
      title: "Team completed a milestone",
      detail: p.title + " → " + m.title, link: "#progress" });
  });
  scope.projects.forEach(p => {
    const d = daysUntil(p.deadline, today);
    if (p.status === "open" && d !== null && d >= 0 && d <= 7) events.push({ type: "deadline", date: p.deadline, pid: p.id,
      title: "Deadline approaching: " + p.title,
      detail: "Due in " + d + " day" + (d === 1 ? "" : "s") + " (" + p.deadline + ")", link: "#projects" });
    if (p.status === "open" && d !== null && d < 0) events.push({ type: "deadline", date: p.deadline, pid: p.id,
      title: "Project deadline passed: " + p.title,
      detail: "Was due " + p.deadline, link: "#projects" });
  });
  return events.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

/* ---------- unassigned students + suitable projects/vacancies ---------- */
function buildUnassigned(scope, today) {
  /* "Unassigned" = student in an assigned class who is not a member of ANY project. */
  const joined = scope.globalMemberIds || new Set();
  return { joined, students: scope.students.filter(s => !joined.has(s.id)) };
}

function suitableProjectsFor(scope, student) {
  const out = [];
  const sSkills = new Set((student.skills || []).map(x => (typeof x === "string" ? x : x.n)));
  const sInterests = new Set(student.interests || []);
  scope.projects.filter(p => p.status === "open").forEach(p => {
    const openRoles = (p.roles || []).filter(r => !r.filled);
    const wanted = new Set(); openRoles.forEach(r => (r.skills || []).forEach(s => wanted.add(s)));
    const matching = [...wanted].filter(s => sSkills.has(s));
    const interestHit = sInterests.has(p.domain);
    if (!matching.length && !interestHit) return;
    out.push({
      project: p,
      matchingSkills: matching,
      interestMatch: interestHit,
      score: matching.length * 2 + (interestHit ? 1 : 0),
      openRoles
    });
  });
  return out.sort((a, b) => b.score - a.score).slice(0, 4);
}

/* ---------- notification event materialization ---------- */
function buildNotificationEvents(scope, teacher, today) {
  const events = [];
  const proj = id => scope.projects.find(p => p.id === id);
  scope.projects.forEach(p => {
    events.push({ dedup: "project:" + p.id, type: "project",
      title: "New project created in your classes",
      body: p.title + " was posted by " + ((scope.allStudentsById[p.owner] || {}).name || "a student") + ".",
      link: "#projects", date: p.created || today });
    const d = daysUntil(p.deadline, today);
    if (p.status === "open" && d !== null && d >= 0 && d <= 7)
      events.push({ dedup: "deadline:" + p.id, type: "deadline",
        title: "Approaching project deadline",
        body: p.title + " is due on " + p.deadline + " (" + d + " day" + (d === 1 ? "" : "s") + " left).",
        link: "#projects", date: today });
    if (p.status === "open" && d !== null && d < 0)
      events.push({ dedup: "overdue:" + p.id, type: "deadline",
        title: "Project deadline passed",
        body: p.title + " was due on " + p.deadline + ".",
        link: "#projects", date: today });
  });
  scope.applications.filter(a => a.status === "accepted").forEach(a => {
    const p = proj(a.project); if (!p) return;
    const who = scope.allStudentsById[a.from];
    events.push({ dedup: "join:" + a.id, type: "team",
      title: "A student joined a team",
      body: (who ? who.name : "A student") + " joined " + p.title + " as " + a.role + ".",
      link: "#teams", date: a.date || today });
  });
  scope.milestones.filter(m => !m.done && m.date && m.date < today).forEach(m => {
    const p = proj(m.project); if (!p) return;
    events.push({ dedup: "ms:" + m.id, type: "milestone",
      title: "Overdue milestone",
      body: p.title + " → " + m.title + " was due " + m.date + ".",
      link: "#progress", date: today });
  });
  /* Daily unassigned-students reminder (one per class per day). */
  const joined = scope.globalMemberIds || new Set();
  scope.classIds.forEach(cid => {
    const n = scope.students.filter(s => s.class_id === cid && !joined.has(s.id)).length;
    if (n > 0) events.push({ dedup: "unassigned:" + cid + ":" + today, type: "unassigned",
      title: n + " student" + (n === 1 ? "" : "s") + " still without a team",
      body: "Review the Unassigned Students module and alert the class coordinator if needed.",
      link: "#unassigned", date: today });
  });
  return events;
}

module.exports = {
  loadScope, loadClasses, classSummaries, teamsFromProjects, todayISO, daysUntil, progressOf,
  buildActivity, buildUnassigned, suitableProjectsFor, buildNotificationEvents
};
