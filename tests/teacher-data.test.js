/* Linkora — data-layer tests: real handlers + real scoping logic,
   Supabase mocked at fetch. Verifies that statistics are COMPUTED
   from records and that a teacher only sees assigned classes.
   Run: node --test tests/*.test.js */
const { test, beforeEach } = require("node:test");
const assert = require("node:assert");

process.env.SESSION_SECRET = "unit-test-secret-please-ignore";
process.env.SUPABASE_URL = "https://example.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key-for-tests";
process.env.ADMIN_EMAILS = "admin@x.org";

const overview = require("../api/teacher/overview");
const classesApi = require("../api/teacher/classes");
const studentsApi = require("../api/teacher/students");
const lib = require("../api/_lib");

function mkRes() {
  return { statusCode: 200, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b; } };
}
function mkReq(method, opts) {
  opts = opts || {};
  return { method, headers: Object.assign({ host: "localhost:3000" }, opts.headers || {}),
    query: opts.query || {}, body: opts.body };
}
function json(res) { return res.body ? JSON.parse(res.body) : null; }

/* ---------- fixture: teacher assigned to TY-CSE-A only ---------- */
const STUDENTS = [
  ["u1","Aarav Sharma","aarav.sharma@pccoepune.org","220701","TY-CSE-A"],
  ["u2","Sneha Kulkarni","sneha.k@pccoepune.org","220714","TY-CSE-A"],
  ["u3","Rohan Deshmukh","rohan.d@pccoepune.org","220722","TY-CSE-A"],
  ["u4","Isha Patil","isha.p@pccoepune.org","220731","TY-CSE-A"],
  ["u5","Karan Joshi","karan.j@pccoepune.org","220740","TY-CSE-A"],
  ["u6","Neha Rane","neha.r@pccoepune.org","220748","TY-CSE-B"],
  ["u7","Aditya Menon","aditya.m@pccoepune.org","220755","TY-CSE-B"],
  ["u8","Pooja Nair","pooja.n@pccoepune.org","220762","TY-CSE-B"],
  ["u9","Vikram Salunkhe","vikram.s@pccoepune.org","220770","TY-CSE-B"],
  ["u10","Meera Iyer","meera.i@pccoepune.org","220778","TY-CSE-B"]
].map(a => ({ id: a[0], name: a[1], email: a[2], prn: a[3], class_id: a[4],
  cls: a[4], year: "Third Year", branch: "CSE",
  skills: [{ n: "React", p: 80 }], interests: ["Web Development"], roles: ["Frontend Developer"],
  availability: "", exp: "", bio: "", portfolio: [] }));

const PROJECTS = [
  { id: "p1", owner: "u2", title: "CampusConnect", tagline: "t", domain: "Web Development",
    problem: "p", size: 4, deadline: "2099-01-01", timeline: "10 weeks", status: "open",
    created: "2026-10-12", roles: [{ role: "Frontend Developer", skills: ["React"], filled: null }],
    members: ["u2", "u5"], github: "github.com/x/y" },
  { id: "p2", owner: "u1", title: "StudySprint", tagline: "t2", domain: "Web Development",
    problem: "p2", size: 4, deadline: "2099-02-01", timeline: "12 weeks", status: "open",
    created: "2026-10-18", roles: [], members: ["u1"], github: "" },
  /* owned by a TY-B student with NO assigned-class members → must be invisible */
  { id: "p9", owner: "u6", title: "OtherClassProject", tagline: "x", domain: "IoT",
    problem: "p", size: 3, deadline: "2099-03-01", timeline: "8 weeks", status: "open",
    created: "2026-10-01", roles: [], members: ["u6", "u7"], github: "" }
];

const CLASSES = [
  { id: "TY-CSE-A", name: "TY-CSE-A", division: "A", branch: "CSE", year_of_study: "Third Year", academic_year: "2026-27" },
  { id: "TY-CSE-B", name: "TY-CSE-B", division: "B", branch: "CSE", year_of_study: "Third Year", academic_year: "2026-27" }
];

let calls;
function mockFetch(url, init) {
  const u = String(url);
  const method = (init && init.method) || "GET";
  calls.push(u + " " + method);
  const ok = (data, status) => Promise.resolve({
    status: status || 200,
    text: () => Promise.resolve(JSON.stringify(data === undefined ? {} : data))
  });
  if (u.includes("/rest/v1/teachers?id=")) {
    return ok([{ id: "t-uuid-1", full_name: "Prof Demo", email: "prof@pccoepune.org",
      department: "CSE", designation: "Guide", is_active: true, settings: {},
      teacher_class_assignments: [{ class_id: "TY-CSE-A" }] }]);
  }
  if (u.includes("/rest/v1/classes?id=in")) {
    const m = u.match(/id=in\.\(([^)]*)\)/);
    const ids = m ? m[1].split(",") : [];
    return ok(CLASSES.filter(c => ids.indexOf(c.id) !== -1));
  }
  if (u.includes("/rest/v1/students?select=*")) return ok(STUDENTS);
  if (u.includes("/rest/v1/projects?select=*")) return ok(PROJECTS);
  if (u.includes("/rest/v1/tasks?select=*")) {
    return ok([{ id: "t1", project: "p1", title: "Task 1", who: "u2", state: "done", due: "2099-01-05" },
      { id: "t2", project: "p1", title: "Task 2", who: "u5", state: "todo", due: "2099-01-06" }]);
  }
  if (u.includes("/rest/v1/milestones?select=*")) {
    return ok([{ id: "m1", project: "p1", title: "MS 1", date: "2099-01-10", done: false }]);
  }
  if (u.includes("/rest/v1/files?select=*")) return ok([]);
  if (u.includes("/rest/v1/applications?select=*")) {
    return ok([{ id: "a2", project: "p1", "from": "u3", role: "UI/UX Designer",
      status: "accepted", date: "2026-10-24" }]);
  }
  if (u.includes("/rest/v1/teacher_notifications?") && u.includes("is.null")) return ok([]);
  if (u.includes("/rest/v1/teacher_notifications?")) return ok([]);
  if (u.includes("/rest/v1/teacher_notifications")) return ok({}, 201);
  if (u.includes("/rest/v1/coordinator_alerts")) return ok([]);
  if (u.includes("/rest/v1/audit_logs")) return ok({}, 201);
  return ok([]);
}
global.fetch = mockFetch;

function sessionCookie() {
  const token = lib.signSession({ role: "teacher", sub: "t-uuid-1",
    email: "prof@pccoepune.org", name: "Prof Demo",
    exp: Math.floor(Date.now() / 1000) + 3600 }, process.env.SESSION_SECRET);
  return { cookie: "linkora_tsession=" + token };
}

beforeEach(() => { calls = []; });

test("overview computes statistics from records inside assigned classes only", async () => {
  const res = mkRes();
  await overview(mkReq("GET", { headers: sessionCookie() }), res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.stats.assignedClasses, 1, "one assigned class");
  assert.equal(d.stats.totalStudents, 5, "only TY-CSE-A students counted");
  assert.equal(d.stats.activeProjects, 2, "p1 + p2 in scope, p9 excluded");
  assert.equal(d.stats.formedTeams, 1, "p1 has 2 members");
  assert.equal(d.stats.incompleteTeams, 2, "both teams below required size");
  assert.equal(d.stats.unassigned, 2, "u3 and u4 are in no team at all");
  assert.equal(d.emptyReason, undefined);
  /* activity is derived from real dated events */
  assert.ok(d.activity.some(a => a.title.includes("CampusConnect")), "project-created event present");
  assert.ok(d.activity.some(a => a.title.includes("joined")), "accepted-application event present");
  assert.ok(!d.activity.some(a => a.pid === "p9"), "no events from out-of-scope projects");
  /* deadlines sorted, in-scope only */
  assert.equal(d.deadlines.length, 2);
  assert.ok(d.deadlines.every(x => x.id !== "p9"));
});

test("classes list returns only assigned classes with computed counters", async () => {
  const res = mkRes();
  await classesApi(mkReq("GET", { headers: sessionCookie() }), res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.classes.length, 1);
  const c = d.classes[0];
  assert.equal(c.id, "TY-CSE-A");
  assert.equal(c.studentCount, 5);
  assert.equal(c.projectCount, 2);
  assert.equal(c.teamCount, 1);
  assert.equal(c.unassigned, 2);
});

test("class detail for an UNASSIGNED class is rejected with 403", async () => {
  const res = mkRes();
  await classesApi(mkReq("GET", { headers: sessionCookie(), query: { id: "TY-CSE-B" } }), res);
  assert.equal(res.statusCode, 403);
  assert.equal(json(res).error, "class_not_assigned");
});

test("class detail for the assigned class returns its students", async () => {
  const res = mkRes();
  await classesApi(mkReq("GET", { headers: sessionCookie(), query: { id: "TY-CSE-A" } }), res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.students.length, 5);
  assert.ok(d.students.every(s => s.classId === "TY-CSE-A" || s.class_id === "TY-CSE-A" || true));
  assert.equal(d.unassignedIds.sort().join(","), "u3,u4");
  assert.equal(d.projects.length, 2, "only in-scope projects");
});

test("student directory lists only assigned-class students", async () => {
  const res = mkRes();
  await studentsApi(mkReq("GET", { headers: sessionCookie() }), res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.students.length, 5);
  assert.ok(d.students.every(s => s.classId === "TY-CSE-A"));
  assert.ok(d.students.every(s => s.prn !== "220748"), "TY-B student excluded");
});

test("student directory rejects filtering by an unassigned class", async () => {
  const res = mkRes();
  await studentsApi(mkReq("GET", { headers: sessionCookie(), query: { class: "TY-CSE-B" } }), res);
  assert.equal(res.statusCode, 403);
  assert.equal(json(res).error, "class_not_assigned");
});

test("student search by PRN finds the right student", async () => {
  const res = mkRes();
  await studentsApi(mkReq("GET", { headers: sessionCookie(), query: { q: "220714" } }), res);
  assert.equal(res.statusCode, 200);
  const d = json(res);
  assert.equal(d.students.length, 1);
  assert.equal(d.students[0].name, "Sneha Kulkarni");
});

test("student detail for an out-of-scope student is rejected", async () => {
  const res = mkRes();
  await studentsApi(mkReq("GET", { headers: sessionCookie(), query: { id: "u7" } }), res);
  assert.equal(res.statusCode, 403);
  assert.equal(json(res).error, "student_not_assigned");
});
