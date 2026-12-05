/* GET /api/teacher/reports?report=class|team|project|contribution&format=json|csv
   Exports contain ONLY data from the teacher's assigned classes. */
const { teacherContext, send, fail, method, toCsv } = require("../_lib");
const {
  loadScope, loadClasses, classSummaries, teamsFromProjects,
  todayISO, daysUntil, progressOf
} = require("../_data");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds } = ctx;
  const q = req.query || {};
  const report = q.report || "class";
  const format = q.format === "csv" ? "csv" : "json";
  const today = todayISO();

  if (!classIds.length) return send(res, 200, { report, rows: [], disclaimer: "" });
  const [scope, classRes] = await Promise.all([loadScope(env, classIds), loadClasses(env, classIds)]);
  if (scope.error) return fail(res, 502, "db_error", scope.error);
  const summaries = classSummaries(scope, classRes.rows);
  const teams = teamsFromProjects(scope.projects, scope.studentsById);
  const joined = scope.globalMemberIds || new Set();

  let headers = [], rows = [], disclaimer = "", title = "";

  if (report === "class") {
    title = "Class Report";
    headers = ["Class", "Academic year", "Branch", "Year", "Students", "Students with teams",
      "Students without teams", "Projects", "Completed projects", "Ongoing projects"];
    rows = summaries.map(c => {
      const students = scope.students.filter(s => s.class_id === c.id);
      const owned = scope.projects.filter(p =>
        ((scope.allStudentsById[p.owner] || {}).class_id === c.id));
      return [c.name, c.academic_year || "—", c.branch || "—", c.year_of_study || "—",
        students.length,
        students.filter(s => joined.has(s.id)).length,
        students.filter(s => !joined.has(s.id)).length,
        owned.length,
        owned.filter(p => p.status === "completed").length,
        owned.filter(p => p.status === "open").length];
    });
  } else if (report === "team") {
    title = "Team Report";
    headers = ["Team", "Project", "Class", "Leader", "Members", "Required size",
      "Vacant positions", "Formation", "Progress %"];
    rows = teams.map(t => {
      const pr = progressOf(scope, t.projectId, today);
      return [t.name, t.projectTitle, t.className, t.leader.name,
        t.memberCount, t.required, t.vacant, t.formation,
        pr.completionPct === null ? "No data" : pr.completionPct];
    });
  } else if (report === "project") {
    title = "Project Report";
    headers = ["Project", "Domain", "Class", "Status", "Completion %", "Deadline",
      "Days to deadline", "Overdue"];
    rows = scope.projects.map(p => {
      const pr = progressOf(scope, p.id, today);
      const d = daysUntil(p.deadline, today);
      const ownerClass = (scope.allStudentsById[p.owner] || {}).class_id || "";
      return [p.title, p.domain, ownerClass || "—",
        p.status === "open" ? "Ongoing" : p.status,
        pr.completionPct === null ? "No data" : pr.completionPct,
        p.deadline || "—", d === null ? "—" : d,
        (p.status === "open" && d !== null && d < 0) ? "Yes" : "No"];
    });
  } else if (report === "contribution") {
    title = "Contribution Report";
    disclaimer = "Task counts reflect recorded platform activity only. They are not a measure of a student's overall ability or effort.";
    headers = ["Student", "PRN", "Class", "Assigned tasks", "Completed tasks",
      "Pending tasks", "Recorded contributions"];
    rows = scope.students.map(s => {
      const mine = scope.tasks.filter(t => t.who === s.id);
      const done = mine.filter(t => t.state === "done").length;
      const apps = scope.applications.filter(a => a.from === s.id && a.status === "accepted").length;
      return [s.name, s.prn, s.class_id || "—", mine.length, done,
        mine.length - done, done + apps];
    }).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  } else {
    return fail(res, 400, "bad_report", "Unknown report type. Use class, team, project or contribution.");
  }

  if (format === "csv") {
    const csv = toCsv(headers, rows);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition",
      'attachment; filename="linkora-' + report + '-report.csv"');
    res.setHeader("Cache-Control", "no-store");
    return res.end("\uFEFF" + csv); // BOM so Excel opens UTF-8 correctly
  }
  return send(res, 200, { report, title, headers, rows, disclaimer, generatedAt: new Date().toISOString() });
};
