/* ============================================================
   LINKORA — Teacher Dashboard modules
   Student Directory · Project Monitoring · Team Management ·
   Unassigned Students (+ Coordinator Alert) · Progress · Reports
   All data comes from the class-scoped backend endpoints.
   ============================================================ */
(function () {
  var TVIEWS = window.TVIEWS = window.TVIEWS || {};

  /* ---------- shared helpers ---------- */
  function head(crumb, title, sub, actions) {
    return '<div class="t-pagehead"><div><div class="t-crumb">' + crumb + "</div><h1>" +
      title + '</h1><p class="muted">' + sub + "</p></div>" +
      (actions ? '<div class="row t-no-print" style="gap:.5rem">' + actions + "</div>" : "") + "</div>";
  }
  function chips(list, n) {
    return (list || []).slice(0, n || 99).map(function (x) {
      var v = typeof x === "string" ? x : (x && (x.n || x.name)) || "";
      return '<span class="chip skill">' + TA.esc(v) + (x && x.p ? " " + x.p : "") + "</span>";
    }).join("") || "—";
  }
  function openModal(html) {
    var m = document.getElementById("t-modal");
    if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "t-modal"; document.body.appendChild(m); }
    m.innerHTML = '<div class="box">' + html + "</div>";
    m.classList.add("on");
    m.onclick = function (e) { if (e.target === m) closeModal(); };
    return m;
  }
  function closeModal() { var m = document.getElementById("t-modal"); if (m) m.classList.remove("on"); }
  function donut(pct) {
    if (pct === null || pct === undefined) return '<div class="t-nodata">No progress data available</div>';
    var r = 40, c = 2 * Math.PI * r, filled = (pct / 100) * c;
    return '<div class="t-donut"><svg viewBox="0 0 100 100" aria-label="' + pct + '% complete">' +
      '<circle class="track" cx="50" cy="50" r="40" fill="none" stroke-width="10"/>' +
      '<circle class="val" cx="50" cy="50" r="40" fill="none" stroke-width="10" stroke-dasharray="' +
      filled.toFixed(1) + " " + (c - filled).toFixed(1) + '"/></svg>' +
      '<div><div class="mid">' + pct + '%</div><div class="small muted">complete</div></div></div>';
  }
  function filterBar(parts) {
    return '<div class="t-filters t-no-print">' + parts.join("") + "</div>";
  }
  function sel(id, label, opts, val) {
    return '<select class="select" id="' + id + '"><option value="">' + label + "</option>" +
      opts.map(function (o) {
        var v = typeof o === "string" ? o : o.v, t = typeof o === "string" ? o : o.t;
        return '<option value="' + TA.esc(v) + '"' + (String(val) === String(v) ? " selected" : "") + ">" + TA.esc(t) + "</option>";
      }).join("") + "</select>";
  }
  function bind(el, id, fn) { var n = document.getElementById(id); if (n) n.addEventListener("change", fn); }
  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms || 300); }; }

  /* ============================================================
     MODULE 3 — STUDENT DIRECTORY
     ============================================================ */
  TVIEWS.students = function (el, r, S) {
    var st = { q: r.query.q || "", class: r.query.class || "", status: r.query.status || "",
      skill: r.query.skill || "", sort: r.query.sort || "name" };

    if (r.param) {
      return TA.api("/api/teacher/students?id=" + encodeURIComponent(r.param)).then(function (d) {
        var s = d.student, p = d.profile;
        el.innerHTML =
          '<div class="t-pagehead"><div><div class="t-crumb"><a href="#/students">Teacher Portal / Student Directory</a> / ' +
          TA.esc(s.name) + "</div><h1>" + TA.esc(s.name) + "</h1></div>" +
          '<button class="btn btn-sm t-no-print" onclick="location.hash=\'#/students\'">← Directory</button></div>' +
          '<div class="t-hero"><div class="row" style="gap:1rem"><div class="t-ava lg">' + TA.initials(s.name) + "</div>" +
          "<div><b style=\"font-size:1.1rem\">" + TA.esc(s.name) + "</b>" +
          '<div class="meta">PRN ' + TA.esc(s.prn) + " · " + TA.esc(s.className) +
          (s.division ? " (Div " + TA.esc(s.division) + ")" : "") + " · " + TA.esc(s.year || "") + " · " + TA.esc(s.branch || "") + "</div>" +
          '<div class="meta">' + TA.esc(s.email) + "</div></div></div>" +
          '<div class="row" style="gap:.5rem">' + TA.statusBadge(s.teamStatus) +
          (d.team ? TA.badge(d.team.projectTitle, "b-brand") : "") + "</div></div>" +

          '<div class="t-cols3">' +
            '<div class="t-sec"><h3>Skill profile</h3><div class="t-chiprow">' + chips(s.skills) + "</div>" +
              '<h3 style="margin-top:1rem">Interests</h3><div class="t-chiprow">' + chips(s.interests) + "</div>" +
              '<h3 style="margin-top:1rem">Preferred roles</h3><div class="t-chiprow">' + chips(s.roles) + "</div>" +
              '<div class="t-prow"><span class="k">Availability</span><span class="v">' + TA.esc(s.availability || "—") + "</span></div>" +
            "</div>" +
            '<div class="t-sec"><h3>Student information</h3>' +
              prow("PRN", s.prn) + prow("Email", s.email) + prow("Class / Division", s.className) +
              prow("Branch", s.branch || "—") + prow("Year", s.year || "—") +
              prow("Current team", d.team ? d.team.projectTitle : "Unassigned") +
              prow("Responsibilities", String(d.responsibilities.length)) +
              '<div class="t-prow"><span class="k">Experience</span><span class="v" style="font-weight:500;max-width:60%">' +
              TA.esc(p.exp || "—") + "</span></div>" +
              '<div class="t-prow"><span class="k">Bio</span><span class="v" style="font-weight:500;max-width:60%">' +
              TA.esc(p.bio || "—") + "</span></div>" +
            "</div>" +
            '<div class="t-sec"><h3>Projects</h3>' +
              (d.projectsCreated.length ? d.projectsCreated.map(function (x) {
                return projRow(x, "Created");
              }).join("") : "") +
              (d.projectsJoined.length ? d.projectsJoined.map(function (x) {
                return projRow(x, x.role);
              }).join("") : "") +
              (!d.projectsCreated.length && !d.projectsJoined.length
                ? TA.emptyState("No projects created or joined yet.", "📁") : "") +
            "</div>" +
          "</div>" +

          '<div class="t-cols">' +
            '<div class="t-sec"><h3>Assigned responsibilities</h3>' +
              (d.responsibilities.length
                ? '<div class="t-tablewrap"><table class="table"><tr><th>Task</th><th>Project</th><th>Due</th><th>State</th></tr>' +
                  d.responsibilities.map(function (t) {
                    return "<tr><td>" + TA.esc(t.title) + "</td><td>" + TA.esc(t.projectTitle) + "</td><td>" +
                      TA.fmtDate(t.due) + "</td><td>" + TA.statusBadge(t.state) + "</td></tr>";
                  }).join("") + "</table></div>"
                : TA.emptyState("No tasks assigned yet.", "🗂")) +
            "</div>" +
            '<div class="t-sec"><h3>Project contribution history</h3>' +
              prow("Completed tasks", d.contributionHistory.completedTasks) +
              prow("Pending tasks", d.contributionHistory.pendingTasks) +
              prow("Accepted applications", d.contributionHistory.acceptedApplications) +
              '<p class="t-note" style="margin-top:.7rem">' + TA.esc(d.contributionHistory.note) + "</p>" +
              '<p class="t-note">Teachers have read-only access — student PRNs and login details cannot be modified here.</p>' +
            "</div>" +
          "</div>";
      }).catch(function (e) {
        el.innerHTML = head("Teacher Portal / Student Directory", "Student", "") + TA.errorState(e.message);
      });
    }

    function load() {
      var qs = [];
      if (st.q) qs.push("q=" + encodeURIComponent(st.q));
      if (st.class) qs.push("class=" + encodeURIComponent(st.class));
      if (st.status) qs.push("status=" + encodeURIComponent(st.status));
      if (st.skill) qs.push("skill=" + encodeURIComponent(st.skill));
      if (st.sort) qs.push("sort=" + encodeURIComponent(st.sort));
      el.innerHTML = head("Teacher Portal / Student Directory", "Student Directory",
        "Search and inspect students inside your assigned classes only.",
        '<button class="btn btn-sm" onclick="location.hash=\'#/unassigned\'">Unassigned module</button>') +
        '<div class="t-filters t-no-print">' +
          '<input class="input grow" id="s-q" placeholder="Search by name, PRN or email…" value="' + TA.esc(st.q) + '">' +
          sel("s-class", "All classes", (r._classes || []).map(function (c) { return { v: c.id, t: c.name }; }), st.class) +
          sel("s-status", "Any team status", [{ v: "assigned", t: "In a team" }, { v: "unassigned", t: "Unassigned" }], st.status) +
          sel("s-skill", "Any skill", (r._skills || []), st.skill) +
          sel("s-sort", "Sort: name", [{ v: "name", t: "Name A–Z" }, { v: "prn", t: "PRN" }], st.sort) +
        "</div>" +
        '<div class="t-count" id="s-count"></div>' +
        '<div id="s-body">' + TA.skeleton(6) + "</div>";

      TA.api("/api/teacher/students?" + qs.join("&")).then(function (d) {
        r._classes = d.classes; r._skills = d.skillOptions;
        var body = document.getElementById("s-body");
        if (!body) return;
        document.getElementById("s-count").textContent = d.total + " student" + (d.total === 1 ? "" : "s");
        if (!d.students.length) {
          body.innerHTML = '<div class="t-sec">' + TA.emptyState("No students match these filters.", "🎓") + "</div>";
          return;
        }
        body.innerHTML = '<div class="t-tablewrap"><table class="table">' +
          "<tr><th>Student</th><th>PRN</th><th>Class</th><th>Branch / Year</th><th>Skills</th><th>Current project</th><th>Team status</th></tr>" +
          d.students.map(function (s) {
            return '<tr class="t-click" onclick="location.hash=\'#/students/' + s.id + '\'">' +
              '<td><div class="t-namecell"><div class="t-ava">' + TA.initials(s.name) + "</div>" +
              '<div><div class="ttl">' + TA.esc(s.name) + '</div><div class="small muted">' + TA.esc(s.email) + "</div></div></div></td>" +
              "<td>" + TA.esc(s.prn) + "</td>" +
              "<td>" + TA.esc(s.className) + "</td>" +
              '<td class="small">' + TA.esc(s.branch || "—") + " · " + TA.esc(s.year || "—") + "</td>" +
              '<td><div class="t-chiprow">' + chips(s.skills, 3) + "</div></td>" +
              "<td>" + (s.currentProject ? TA.esc(s.currentProject.title) : "—") + "</td>" +
              "<td>" + TA.statusBadge(s.teamStatus) + "</td></tr>";
          }).join("") + "</table></div>";
      }).catch(function (e) {
        var body = document.getElementById("s-body");
        if (body) body.innerHTML = TA.errorState(e.message);
      });
      bindControls();
    }

    load();
    function bindControls() {
      var qEl = document.getElementById("s-q");
      if (qEl) qEl.addEventListener("input", debounce(function () { st.q = qEl.value.trim(); load(); }, 350));
      bind(el, "s-class", function () { st.class = this.value; load(); });
      bind(el, "s-status", function () { st.status = this.value; load(); });
      bind(el, "s-skill", function () { st.skill = this.value; load(); });
      bind(el, "s-sort", function () { st.sort = this.value; load(); });
    }

    function prow(k, v) { return '<div class="t-prow"><span class="k">' + TA.esc(k) + '</span><span class="v">' + TA.esc(v) + "</span></div>"; }
    function projRow(x, tag) {
      return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(x.title) + "</div>" +
        '<div class="sub">' + TA.esc(tag) + " · " + TA.esc(x.domain || "") + "</div></div>" +
        TA.statusBadge(x.status) + "</div>";
    }
  };

  /* ============================================================
     MODULE 4 — PROJECT MONITORING
     ============================================================ */
  TVIEWS.projects = function (el, r, S) {
    var st = { status: r.query.status || "", domain: r.query.domain || "", class: r.query.class || "", q: r.query.q || "" };

    if (r.param) {
      return TA.api("/api/teacher/projects?id=" + encodeURIComponent(r.param)).then(function (d) {
        var p = d.project;
        el.innerHTML =
          '<div class="t-pagehead"><div><div class="t-crumb"><a href="#/projects">Teacher Portal / Project Monitoring</a> / ' +
          TA.esc(p.title) + "</div><h1>" + TA.esc(p.title) + "</h1>" +
          '<p class="muted">' + TA.esc(d.overview.tagline) + "</p></div>" +
          '<div class="row t-no-print" style="gap:.5rem">' +
          (d.repository ? '<a class="btn btn-sm" href="https://' + TA.esc(d.repository.replace(/^https?:\/\//, "")) + '" target="_blank" rel="noopener">↗ Repository</a>' : "") +
          '<button class="btn btn-sm" onclick="location.hash=\'#/projects\'">← All projects</button></div></div>' +

          '<div class="t-hero"><div style="min-width:220px">' +
            '<div class="row" style="gap:.4rem;margin-bottom:.5rem">' + TA.statusBadge(p.status === "open" ? "Active" : p.status) +
            TA.badge(p.domain, "b-brand") + TA.badge("Class " + p.className, "b-info") + "</div>" +
            '<div class="meta">Created ' + TA.fmtDate(p.created) + " · Deadline " + TA.fmtDate(p.deadline) +
            (p.daysLeft !== null ? " (" + (p.daysLeft < 0 ? Math.abs(p.daysLeft) + " days overdue" : p.daysLeft + " days left") + ")" : "") + "</div>" +
            '<div class="meta">Team: ' + p.members + "/" + p.size + " members · " + TA.esc(p.teamState) + " · Creator " + TA.esc(p.creator) + "</div>" +
          "</div>" +
          '<div style="min-width:240px;flex:1">' +
            (d.progress.hasData
              ? TA.bar(d.completionPct !== undefined && d.progress.completionPct !== null ? d.progress.completionPct : null, "Task completion")
              : '<div class="t-nodata">No progress data available</div>') +
            '<div class="row" style="gap:1.2rem;margin-top:.5rem">' +
            mini("Tasks done", d.taskStats.done + "/" + d.taskStats.total) +
            mini("Overdue", d.taskStats.overdue) +
            mini("Milestones", d.milestones.filter(function (m) { return m.done; }).length + "/" + d.milestones.length) +
            mini("Vacant roles", d.vacantCount) + "</div>" +
          "</div></div>" +

          '<div class="t-cols">' +
            '<div style="display:grid;gap:1rem">' +
              '<div class="t-sec"><h3>Problem statement</h3><p class="small" style="margin:0">' + TA.esc(d.problem || "—") + "</p>" +
                '<h3 style="margin-top:1rem">Project objectives</h3>' +
                (d.objectives ? '<p class="small" style="margin:0">' + TA.esc(d.objectives) + "</p>"
                  : '<div class="t-nodata">No objectives recorded for this project.</div>') + "</div>" +
              '<div class="t-sec"><h3>Required skills</h3><div class="t-chiprow">' + chips(d.requiredSkills) + "</div>" +
                '<h3 style="margin-top:1rem">Roles &amp; hiring status</h3>' +
                '<div class="t-tablewrap"><table class="table"><tr><th>Role</th><th>Skills</th><th>Status</th></tr>' +
                d.project.allRoles.map(function (x) {
                  return "<tr><td>" + TA.esc(x.role) + '</td><td class="small muted">' +
                    TA.esc((x.skills || []).join(", ") || "—") + "</td><td>" +
                    (x.filled ? TA.badge("Filled · " + x.member, "b-ok") : TA.badge("Vacant", "b-warn")) + "</td></tr>";
                }).join("") + "</table></div></div>" +
              '<div class="t-sec"><h3>Team members</h3>' +
                (d.members.length ? d.members.map(function (m) {
                  return '<div class="t-row t-click" onclick="location.hash=\'#/students/' + m.id + '\'">' +
                    '<div class="t-ava">' + TA.initials(m.name) + '</div><div class="grow"><div class="ttl">' + TA.esc(m.name) +
                    '</div><div class="sub">PRN ' + TA.esc(m.prn) + " · " + TA.esc(m.className) + "</div></div>" +
                    TA.badge(m.role, "b-brand") + "</div>";
                }).join("") : TA.emptyState("No members yet.", "👥")) +
                (d.vacantRoles.length ? '<div class="t-note" style="margin-top:.6rem">Vacant: ' +
                  TA.esc(d.vacantRoles.map(function (v) { return v.role; }).join(" · ")) + "</div>" : "") +
              "</div>" +
            "</div>" +
            '<div style="display:grid;gap:1rem">' +
              '<div class="t-sec"><h3>Timeline</h3>' +
                prow("Created", TA.fmtDate(d.overview.created)) +
                prow("Timeline", d.overview.timeline || "—") +
                prow("Deadline", TA.fmtDate(d.overview.deadline)) +
                prow("Status", p.status === "open" ? "Active" : p.status) +
                prow("Repository", d.repository || "—") + "</div>" +
              '<div class="t-sec"><h3>Milestones</h3>' +
                (d.milestones.length ? d.milestones.map(function (m) {
                  return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(m.title) +
                    '</div><div class="sub">' + TA.fmtDate(m.date) + "</div></div>" +
                    TA.statusBadge(m.done ? "Completed" : "Pending") + "</div>";
                }).join("") : TA.emptyState("No milestones recorded.", "🏁")) + "</div>" +
              '<div class="t-sec"><h3>Task statistics</h3>' +
                TA.bar(d.taskStats.total ? Math.round(d.taskStats.done / d.taskStats.total * 100) : null, "Tasks completed") +
                prow("Completed", d.taskStats.done) + prow("Pending", d.taskStats.pending) +
                prow("Overdue", d.taskStats.overdue) +
                '<div class="t-note">Progress is calculated from recorded tasks only — never estimated.</div></div>' +
            "</div>" +
          "</div>";
        TA.animateBars(el);
        function prow(k, v) { return '<div class="t-prow"><span class="k">' + TA.esc(k) + '</span><span class="v">' + TA.esc(v) + "</span></div>"; }
        function mini(k, v) { return '<div><div class="small muted">' + TA.esc(k) + '</div><b>' + TA.esc(String(v)) + "</b></div>"; }
      }).catch(function (e) {
        el.innerHTML = head("Teacher Portal / Project Monitoring", "Project", "") + TA.errorState(e.message);
      });
    }

    function load() {
      var qs = [];
      if (st.status) qs.push("status=" + encodeURIComponent(st.status));
      if (st.domain) qs.push("domain=" + encodeURIComponent(st.domain));
      if (st.class) qs.push("class=" + encodeURIComponent(st.class));
      if (st.q) qs.push("q=" + encodeURIComponent(st.q));
      el.innerHTML = head("Teacher Portal / Project Monitoring", "Project Monitoring",
        "Projects belonging to your assigned classes — monitor, don't moderate.") +
        filterBar([
          '<input class="input grow" id="p-q" placeholder="Search project title…" value="' + TA.esc(st.q) + '">',
          sel("p-status", "All statuses", [{ v: "active", t: "Active" }, { v: "completed", t: "Completed" },
            { v: "incomplete", t: "Incomplete teams" }, { v: "deadlines", t: "Deadlines ≤ 7 days" }], st.status),
          sel("p-domain", "All domains", (r._domains || []), st.domain),
          sel("p-class", "All classes", (r._classes || []).map(function (c) { return { v: c.id, t: c.name }; }), st.class)
        ]) + '<div id="p-body">' + TA.skeleton(5) + "</div>";

      TA.api("/api/teacher/projects?" + qs.join("&")).then(function (d) {
        r._domains = d.domains; r._classes = d.classes;
        var body = document.getElementById("p-body");
        if (!body) return;
        if (!d.projects.length) {
          body.innerHTML = '<div class="t-sec">' + TA.emptyState("No projects match these filters.", "📁") + "</div>";
          return;
        }
        body.innerHTML = '<div class="t-tablewrap"><table class="table">' +
          "<tr><th>Project</th><th>Domain</th><th>Creator</th><th>Team</th><th>Required skills</th><th>Deadline</th><th>Progress</th><th>Status</th></tr>" +
          d.projects.map(function (p) {
            return '<tr class="t-click" onclick="location.hash=\'#/projects/' + p.id + '\'">' +
              '<td><div class="ttl">' + TA.esc(p.title) + '</div><div class="small muted">' + TA.esc(p.tagline || "") + "</div></td>" +
              "<td>" + TA.esc(p.domain) + "</td>" +
              "<td>" + TA.esc(p.creator) + '</td><td class="small">' + p.members + "/" + p.size +
              (p.incomplete ? " " + TA.badge("Vacant " + (p.size - p.members), "b-warn") : " " + TA.badge("Complete", "b-ok")) + "</td>" +
              '<td><div class="t-chiprow">' + chips(p.requiredSkills, 3) + "</div></td>" +
              '<td class="small">' + TA.fmtDate(p.deadline) + (p.overdue ? " " + TA.badge("Overdue", "b-bad") : "") + "</td>" +
              "<td>" + (p.progress === null ? '<span class="t-nodata">No data</span>' : TA.badge(p.progress + "%", p.progress === 100 ? "b-ok" : "b-brand")) + "</td>" +
              "<td>" + TA.statusBadge(p.status === "open" ? "Active" : p.status) + "</td></tr>";
          }).join("") + "</table></div>";
      }).catch(function (e) {
        var body = document.getElementById("p-body");
        if (body) body.innerHTML = TA.errorState(e.message);
      });
      bindControls();
    }
    load();
    function bindControls() {
      var qEl = document.getElementById("p-q");
      if (qEl) qEl.addEventListener("input", debounce(function () { st.q = qEl.value.trim(); load(); }, 350));
      bind(el, "p-status", function () { st.status = this.value; load(); });
      bind(el, "p-domain", function () { st.domain = this.value; load(); });
      bind(el, "p-class", function () { st.class = this.value; load(); });
    }
  };

  /* ============================================================
     MODULE 5 — TEAM MANAGEMENT
     ============================================================ */
  TVIEWS.teams = function (el, r, S) {
    var st = { formation: r.query.formation || "", status: r.query.status || "", activity: r.query.activity || "" };

    if (r.param) {
      return TA.api("/api/teacher/teams?id=" + encodeURIComponent(r.param)).then(function (d) {
        var t = d.team;
        el.innerHTML =
          '<div class="t-pagehead"><div><div class="t-crumb"><a href="#/teams">Teacher Portal / Team Management</a> / ' +
          TA.esc(t.name) + "</div><h1>" + TA.esc(t.name) + "</h1>" +
          '<p class="muted">Project ' + TA.esc(d.project.title) + " · " + TA.esc(t.className) + "</p></div>" +
          '<button class="btn btn-sm t-no-print" onclick="location.hash=\'#/teams\'">← All teams</button></div>' +

          '<div class="t-hero"><div style="min-width:230px">' +
            '<div class="row" style="gap:.4rem;margin-bottom:.4rem">' + TA.statusBadge(t.formation) +
            TA.statusBadge(t.status === "open" ? "Active" : t.status) + "</div>" +
            '<div class="meta">Leader: ' + TA.esc(t.leader.name) + " (PRN " + TA.esc(t.leader.prn) + ")</div>" +
            '<div class="meta">' + t.memberCount + "/" + t.required + " members · " + t.vacant + " vacant position(s)</div>" +
            '<div class="meta">Deadline ' + TA.fmtDate(t.deadline) + "</div>" +
          "</div><div style=\"flex:1;min-width:240px\">" +
            TA.bar(t.progress, "Project progress") +
            '<div class="row" style="gap:1.2rem;margin-top:.5rem">' +
              mini("Tasks done", d.tasks.done + "/" + d.tasks.total) +
              mini("Overdue", d.tasks.overdue) +
              mini("Milestones", d.milestones.completed.length + "/" + (d.milestones.completed.length + d.milestones.pending.length)) +
            "</div>" +
          "</div></div>" +

          '<div class="t-cols">' +
            '<div class="t-sec"><h3>Members &amp; responsibilities</h3>' +
              '<div class="t-tablewrap"><table class="table"><tr><th>Member</th><th>PRN</th><th>Class</th><th>Project role</th><th>Tasks</th></tr>' +
              d.members.map(function (m) {
                return '<tr class="t-click" onclick="location.hash=\'#/students/' + m.id + '\'">' +
                  '<td><div class="t-namecell"><div class="t-ava">' + TA.initials(m.name) + '</div><b>' + TA.esc(m.name) + "</b></div></td>" +
                  "<td>" + TA.esc(m.prn) + "</td><td>" + TA.esc(m.className) + "</td>" +
                  "<td>" + TA.esc(m.projectRole) + '</td><td class="small">' + m.completedTasks + "/" + m.totalTasks + " done</td></tr>";
              }).join("") + "</table></div>" +
              '<h3 style="margin-top:1.1rem">Assigned responsibilities</h3>' +
              d.members.map(function (m) {
                if (!m.responsibilities.length) return "";
                return '<div style="margin-bottom:.6rem"><b class="small">' + TA.esc(m.name) + "</b>" +
                  m.responsibilities.map(function (x) {
                    return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(x.title) +
                      '</div><div class="sub">Due ' + TA.fmtDate(x.due) + "</div></div>" + TA.statusBadge(x.state) + "</div>";
                  }).join("") + "</div>";
              }).join("") || (d.tasks.total === 0 ? TA.emptyState("No tasks recorded for this team yet.", "🗂") : "") +
            "</div>" +
            '<div style="display:grid;gap:1rem">' +
              '<div class="t-sec"><h3>Milestones</h3>' +
                '<div class="small muted" style="margin-bottom:.3rem">Completed</div>' +
                (d.milestones.completed.length ? d.milestones.completed.map(mRow).join("") : '<div class="t-nodata">None yet</div>') +
                '<div class="small muted" style="margin:.7rem 0 .3rem">Pending</div>' +
                (d.milestones.pending.length ? d.milestones.pending.map(mRow).join("") : '<div class="t-nodata">None pending</div>') +
              "</div>" +
              '<div class="t-sec"><h3>Shared resources</h3>' +
                (d.resources.length ? d.resources.map(function (f) {
                  return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(f.name) + "</div>" +
                    '<div class="sub">' + TA.esc(f.by) + " · " + TA.esc(f.size || "") + " · " + TA.fmtDate(f.date) + "</div></div></div>";
                }).join("") : TA.emptyState("No shared files recorded.", "📎")) +
                (d.repository ? '<div class="t-note" style="margin-top:.6rem">Repository: <b>' + TA.esc(d.repository) + "</b></div>" : "") +
              "</div>" +
              '<div class="t-sec"><h3>Project</h3>' +
                '<p class="small" style="margin:0 0 .5rem">' + TA.esc(d.project.tagline) + "</p>" +
                '<a class="btn btn-sm btn-block" href="#/projects/' + d.project.id + '">Open project monitoring</a>' +
                '<p class="t-note" style="margin-top:.7rem">Faculty cannot add or remove team members by default — membership changes are made by students in the workspace.</p>' +
              "</div>" +
            "</div>" +
          "</div>";
        TA.animateBars(el);
        function mini(k, v) { return '<div><div class="small muted">' + TA.esc(k) + '</div><b>' + TA.esc(String(v)) + "</b></div>"; }
        function mRow(m) {
          return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(m.title) + "</div>" +
            '<div class="sub">' + TA.fmtDate(m.date) + "</div></div>" + TA.statusBadge(m.done ? "Done" : "Pending") + "</div>";
        }
      }).catch(function (e) {
        el.innerHTML = head("Teacher Portal / Team Management", "Team", "") + TA.errorState(e.message);
      });
    }

    function load() {
      var qs = [];
      if (st.formation) qs.push("formation=" + encodeURIComponent(st.formation));
      if (st.status) qs.push("status=" + encodeURIComponent(st.status));
      if (st.activity) qs.push("activity=" + encodeURIComponent(st.activity));
      el.innerHTML = head("Teacher Portal / Team Management", "Team Management",
        "Monitor team formation, vacancies and progress across your classes.") +
        filterBar([
          sel("t-formation", "Any formation", [{ v: "complete", t: "Complete teams" },
            { v: "incomplete", t: "Incomplete teams" }], st.formation),
          sel("t-status", "Any status", [{ v: "active", t: "Active" }, { v: "completed", t: "Completed" }], st.status),
          sel("t-activity", "Any activity", [{ v: "no_activity", t: "No recent activity" }], st.activity)
        ]) + '<div id="t-body">' + TA.skeleton(5) + "</div>";

      TA.api("/api/teacher/teams?" + qs.join("&")).then(function (d) {
        var body = document.getElementById("t-body");
        if (!body) return;
        var note = d.activityTrackingAvailable === false && st.activity === "no_activity"
          ? '<div class="t-note" style="margin-bottom:.7rem">' + TA.esc(d.note || "Activity tracking data is not available, so teams cannot be classified as inactive.") + "</div>" : "";
        if (!d.teams.length) {
          body.innerHTML = note + '<div class="t-sec">' + TA.emptyState("No teams match these filters.", "🤝") + "</div>";
          return;
        }
        body.innerHTML = note + '<div class="t-tablewrap"><table class="table">' +
          "<tr><th>Team</th><th>Project</th><th>Leader</th><th>Members</th><th>Class</th><th>Vacant</th><th>Formation</th><th>Progress</th></tr>" +
          d.teams.map(function (t) {
            return '<tr class="t-click" onclick="location.hash=\'#/teams/' + t.teamId + '\'">' +
              '<td class="ttl">' + TA.esc(t.name) + "</td>" +
              "<td>" + TA.esc(t.projectTitle) + "</td>" +
              "<td>" + TA.esc(t.leader.name) + '<div class="small muted">PRN ' + TA.esc(t.leader.prn) + "</div></td>" +
              '<td class="small">' + t.members.slice(0, 3).map(function (m) { return TA.esc(m.name); }).join(", ") +
              (t.members.length > 3 ? " +" + (t.members.length - 3) : "") + "</td>" +
              "<td>" + TA.esc(t.className) + "</td>" +
              "<td>" + (t.vacant ? TA.badge(t.vacant + " open", "b-warn") : TA.badge("0", "b-ok")) + "</td>" +
              "<td>" + TA.statusBadge(t.formation) + "</td>" +
              "<td>" + (t.progress === null ? '<span class="t-nodata">No data</span>' : TA.badge(t.progress + "%", "b-brand")) + "</td></tr>";
          }).join("") + "</table></div>";
      }).catch(function (e) {
        var body = document.getElementById("t-body");
        if (body) body.innerHTML = TA.errorState(e.message);
      });
      bindControls();
    }
    load();
    function bindControls() {
      bind(el, "t-formation", function () { st.formation = this.value; load(); });
      bind(el, "t-status", function () { st.status = this.value; load(); });
      bind(el, "t-activity", function () { st.activity = this.value; load(); });
    }
  };

  /* ============================================================
     MODULE 6 — UNASSIGNED STUDENTS + COORDINATOR ALERT
     ============================================================ */
  TVIEWS.unassigned = function (el, r, S) {
    var st = { q: r.query.q || "", class: r.query.class || "", skill: r.query.skill || "", interest: r.query.interest || "" };

    if (r.param) {
      return TA.api("/api/teacher/unassigned?student=" + encodeURIComponent(r.param)).then(function (d) {
        var s = d.student;
        if (d.assigned) {
          el.innerHTML = head("Teacher Portal / Unassigned Students", s.name, "") +
            '<div class="t-sec">' + TA.emptyState("This student has already joined a team.", "🎉") +
            '<div style="text-align:center"><a class="btn btn-sm" href="#/students/' + s.id + '">Open profile</a></div></div>';
          return;
        }
        el.innerHTML =
          '<div class="t-pagehead"><div><div class="t-crumb"><a href="#/unassigned">Teacher Portal / Unassigned Students</a> / ' +
          TA.esc(s.name) + "</div><h1>" + TA.esc(s.name) + "</h1>" +
          '<p class="muted">PRN ' + TA.esc(s.prn) + " · " + TA.esc(s.className) + " · " +
          TA.esc(s.branch || "") + " " + TA.esc(s.year || "") + "</p></div>" +
          '<div class="row t-no-print" style="gap:.5rem">' +
          '<button class="btn btn-sm btn-primary" id="u-alert">⚠ Alert Class Coordinator</button>' +
          '<button class="btn btn-sm" onclick="location.hash=\'#/unassigned\'">← List</button></div></div>' +
          '<div class="t-cols3">' +
            '<div class="t-sec"><h3>Profile</h3>' +
              prow("PRN", s.prn) + prow("Email", s.email) + prow("Class", s.className) +
              prow("Branch / Year", (s.branch || "—") + " · " + (s.year || "—")) +
              prow("Availability", s.availability || "—") +
              '<h3 style="margin-top:1rem">Skills</h3><div class="t-chiprow">' + chips(s.skills) + "</div>" +
              '<h3 style="margin-top:1rem">Interests</h3><div class="t-chiprow">' + chips(s.interests) + "</div>" +
              '<h3 style="margin-top:1rem">Preferred roles</h3><div class="t-chiprow">' + chips(s.roles) + "</div>" +
            "</div>" +
            '<div class="t-sec" style="grid-column:span 2"><h3>Suitable projects &amp; open vacancies</h3>' +
              (d.suitable.length ? d.suitable.map(function (x) {
                return '<div class="t-row" style="align-items:flex-start"><div class="grow">' +
                  '<div class="ttl">' + TA.esc(x.project.title) + " " + TA.badge(x.project.domain, "b-brand") + "</div>" +
                  '<div class="sub">' + TA.esc(x.project.tagline || "") + "</div>" +
                  '<div class="t-chiprow" style="margin-top:.35rem">' +
                    (x.matchingSkills.length ? x.matchingSkills.map(function (k) { return TA.badge("✓ " + k, "b-ok"); }).join("") : TA.badge("Interest match", "b-info")) +
                  "</div>" +
                  '<div class="small muted" style="margin-top:.35rem">Open roles: ' +
                  TA.esc(x.openRoles.map(function (o) { return o.role + " (" + (o.skills || []).join(", ") + ")"; }).join(" · ") || "None") + "</div>" +
                  '</div><a class="btn btn-sm" href="#/projects/' + x.project.id + '">View</a></div>';
              }).join("") : TA.emptyState("No matching open projects found right now.", "🔎")) +
            "</div>" +
          "</div>";
        document.getElementById("u-alert").onclick = function () { alertModal(S, [s], s.classId); };
        function prow(k, v) { return '<div class="t-prow"><span class="k">' + TA.esc(k) + '</span><span class="v">' + TA.esc(v) + "</span></div>"; }
      }).catch(function (e) {
        el.innerHTML = head("Teacher Portal / Unassigned Students", "Student", "") + TA.errorState(e.message);
      });
    }

    function load() {
      var qs = [];
      if (st.q) qs.push("q=" + encodeURIComponent(st.q));
      if (st.class) qs.push("class=" + encodeURIComponent(st.class));
      if (st.skill) qs.push("skill=" + encodeURIComponent(st.skill));
      if (st.interest) qs.push("interest=" + encodeURIComponent(st.interest));
      el.innerHTML = head("Teacher Portal / Unassigned Students", "Unassigned Students",
        "Students in your classes who have not joined any project team — with suitable vacancies.",
        '<button class="btn btn-sm btn-primary" id="u-alertall">⚠ Alert Class Coordinator</button>') +
        filterBar([
          '<input class="input grow" id="u-q" placeholder="Search student or PRN…" value="' + TA.esc(st.q) + '">',
          sel("u-class", "All classes", (r._classes || []).map(function (c) { return { v: c.id, t: c.name }; }), st.class),
          sel("u-skill", "Any skill", (r._skills || []), st.skill),
          sel("u-interest", "Any interest", (r._interests || []), st.interest)
        ]) +
        '<div id="u-body">' + TA.skeleton(5) + "</div>" +
        '<div class="t-h2">My coordinator alerts</div><div id="u-alerts" class="t-sec">' + TA.skeleton(2) + "</div>";

      Promise.all([
        TA.api("/api/teacher/unassigned?" + qs.join("&")),
        TA.api("/api/teacher/unassigned?alerts=1")
      ]).then(function (res) {
        var d = res[0], a = res[1];
        r._classes = d.classes; r._skills = d.skillOptions; r._interests = d.interestOptions;
        var body = document.getElementById("u-body");
        if (!body) return;

        var aa = document.getElementById("u-alertall");
        if (aa) aa.onclick = function () { alertModal(S, [], st.class); };

        /* alerts list */
        var ab = document.getElementById("u-alerts");
        if (ab) {
          ab.innerHTML = a.alerts.length ? a.alerts.map(function (x) {
            return '<div class="t-notif"><div class="ic">📣</div><div style="flex:1;min-width:0">' +
              '<div class="tt">' + TA.esc(x.reason) + " " + TA.statusBadge(x.status) + "</div>" +
              '<div class="bd">' + TA.esc(x.message || "No message.") + "</div>" +
              '<div class="mt"><span>' + (x.students || []).map(function (s2) { return TA.esc(s2.name); }).join(", ") + "</span>" +
              "<span>" + new Date(x.createdAt).toLocaleString() + "</span>" +
              (x.response ? '<span style="color:var(--ok)">Coordinator: ' + TA.esc(x.response) + "</span>" : "") +
              "</div></div></div>";
          }).join("") : TA.emptyState("No alerts submitted yet.", "📨");
        }

        if (!d.students.length) {
          body.innerHTML = '<div class="t-sec">' + TA.emptyState("No students currently unassigned — everyone has joined a team!", "🎉") + "</div>";
          return;
        }
        body.innerHTML = '<div class="t-tablewrap"><table class="table">' +
          "<tr><th>Student</th><th>PRN</th><th>Class</th><th>Skills</th><th>Interests</th><th>Preferred roles</th><th>Suitable projects</th><th></th></tr>" +
          d.students.map(function (s) {
            return '<tr>' +
              '<td class="t-click" onclick="location.hash=\'#/unassigned/' + s.id + '\'"><div class="t-namecell"><div class="t-ava">' +
              TA.initials(s.name) + '</div><div><div class="ttl">' + TA.esc(s.name) + '</div><div class="small muted">' +
              TA.esc(s.availability || "") + "</div></div></div></td>" +
              "<td>" + TA.esc(s.prn) + "</td>" +
              "<td>" + TA.esc(s.className) + "</td>" +
              '<td><div class="t-chiprow">' + chips(s.skills, 3) + "</div></td>" +
              '<td class="small muted">' + TA.esc((s.interests || []).slice(0, 3).join(", ") || "—") + "</td>" +
              '<td class="small muted">' + TA.esc((s.roles || []).slice(0, 2).join(", ") || "—") + "</td>" +
              '<td class="small">' + (s.suggestions.length
                ? s.suggestions.map(function (x) {
                    return '<div>▸ <a href="#/projects/' + x.projectId + '" style="color:var(--brand-2);text-decoration:none">' +
                      TA.esc(x.title) + "</a>" + (x.matchingSkills.length ? " <span class='muted'>(" + TA.esc(x.matchingSkills.join(", ")) + ")</span>" : "") + "</div>";
                  }).join("")
                : '<span class="muted">No match found</span>') + "</td>" +
              '<td class="t-no-print"><button class="btn btn-sm" data-alert=\'' + s.id + '\' data-class=\'' + s.classId + '\'>Alert</button></td>' +
              "</tr>";
          }).join("") + "</table></div>";

        body.querySelectorAll("[data-alert]").forEach(function (b) {
          b.onclick = function () {
            var id = b.getAttribute("data-alert"), cid = b.getAttribute("data-class");
            var stu = d.students.find(function (x) { return x.id === id; });
            alertModal(S, stu ? [stu] : [], cid);
          };
        });
        bindControls();
      }).catch(function (e) {
        var body = document.getElementById("u-body");
        if (body) body.innerHTML = TA.errorState(e.message);
        bindControls();
      });
    }
    load();
    function bindControls() {
      var qEl = document.getElementById("u-q");
      if (qEl) qEl.addEventListener("input", debounce(function () { st.q = qEl.value.trim(); load(); }, 350));
      bind(el, "u-class", function () { st.class = this.value; load(); });
      bind(el, "u-skill", function () { st.skill = this.value; load(); });
      bind(el, "u-interest", function () { st.interest = this.value; load(); });
    }

    /* ---------- coordinator alert modal ---------- */
    function alertModal(S, preselected, classId) {
      var cls = (S && S.classIds) || [];
      if (!cls.length) { TA.toast("No classes assigned to you.", "warn"); return; }
      var cid = classId && cls.indexOf(classId) >= 0 ? classId : cls[0];
      openModal(
        '<h3 style="margin-bottom:.3rem">⚠ Alert Class Coordinator</h3>' +
        '<p class="small muted">The alert is recorded and sent to the class coordinator. Students are NOT added to any team automatically.</p>' +
        '<div class="field"><label>Class</label><select class="select" id="am-class">' +
          cls.map(function (c) { return '<option value="' + TA.esc(c) + '"' + (c === cid ? " selected" : "") + ">" + TA.esc(c) + "</option>"; }).join("") +
        "</select></div>" +
        '<div class="field"><label>Students</label><div id="am-students" style="max-height:180px;overflow:auto;border:1px solid var(--stroke);border-radius:12px;padding:.5rem"></div></div>' +
        '<div class="field"><label>Reason <span class="req">*</span></label>' +
          '<input class="input" id="am-reason" maxlength="200" placeholder="e.g. Student has not joined any team"></div>' +
        '<div class="field"><label>Message to coordinator</label>' +
          '<textarea class="textarea" id="am-msg" rows="3" maxlength="1000" placeholder="Optional short note…"></textarea></div>' +
        '<div class="t-banner" id="am-banner" hidden></div>' +
        '<div class="row" style="gap:.6rem"><button class="btn btn-primary" id="am-send">Submit alert</button>' +
        '<button class="btn" id="am-cancel">Cancel</button></div>'
      );
      var pre = {}; (preselected || []).forEach(function (s) { pre[s.id] = true; });
      function fillStudents() {
        var cid2 = document.getElementById("am-class").value;
        TA.api("/api/teacher/unassigned?class=" + encodeURIComponent(cid2)).then(function (d) {
          var box = document.getElementById("am-students");
          if (!d.students.length) { box.innerHTML = '<div class="small muted">No unassigned students in this class.</div>'; return; }
          box.innerHTML = d.students.map(function (s) {
            return '<label class="checkline small" style="display:flex;gap:.5rem;padding:.3rem 0">' +
              '<input type="checkbox" value="' + s.id + '"' + (pre[s.id] ? " checked" : "") + "> " +
              TA.esc(s.name) + ' <span class="muted">(' + TA.esc(s.prn) + ")</span></label>";
          }).join("");
        }).catch(function (e) {
          document.getElementById("am-students").innerHTML = '<div class="small" style="color:var(--bad)">' + TA.esc(e.message) + "</div>";
        });
      }
      document.getElementById("am-class").onchange = function () { cid = this.value; pre = {}; fillStudents(); };
      fillStudents();
      document.getElementById("am-cancel").onclick = closeModal;
      document.getElementById("am-send").onclick = function () {
        var btn = this;
        var ids = Array.from(document.querySelectorAll("#am-students input:checked")).map(function (i) { return i.value; });
        var reason = document.getElementById("am-reason").value.trim();
        var msg = document.getElementById("am-msg").value.trim();
        var b = document.getElementById("am-banner");
        b.hidden = true;
        if (!ids.length) { b.hidden = false; b.className = "t-banner warn"; b.textContent = "Select at least one student."; return; }
        if (reason.length < 3) { b.hidden = false; b.className = "t-banner warn"; b.textContent = "Provide a short reason."; return; }
        btn.classList.add("loading"); btn.disabled = true;
        TA.api("/api/teacher/unassigned", { method: "POST",
          body: { classId: document.getElementById("am-class").value, studentIds: ids, reason: reason, message: msg } })
          .then(function (d) {
            closeModal();
            TA.toast(d.message || "Alert submitted to the class coordinator.");
            load();
          })
          .catch(function (e) {
            btn.classList.remove("loading"); btn.disabled = false;
            b.hidden = false; b.className = "t-banner bad"; b.textContent = e.message;
          });
      };
    }
  };

  /* ============================================================
     MODULE 7 — PROGRESS TRACKING
     ============================================================ */
  TVIEWS.progress = function (el, r, S) {
    var st = { class: r.query.class || "", status: r.query.status || "", project: r.query.project || "" };
    function load() {
      var qs = [];
      if (st.class) qs.push("class=" + encodeURIComponent(st.class));
      if (st.status) qs.push("status=" + encodeURIComponent(st.status));
      if (st.project) qs.push("project=" + encodeURIComponent(st.project));
      el.innerHTML = head("Teacher Portal / Progress Tracking", "Progress Tracking",
        "Completion calculated strictly from recorded tasks and milestones.") +
        filterBar([
          sel("pr-class", "All classes", (r._classes || []).map(function (c) { return { v: c.id, t: c.name }; }), st.class),
          sel("pr-status", "Any status", [{ v: "completed", t: "Completed" }, { v: "in_progress", t: "In progress" },
            { v: "not_started", t: "No task data" }, { v: "overdue", t: "Overdue" }], st.status),
          sel("pr-project", "All projects", (r._projects || []).map(function (p) { return { v: p.projectId, t: p.title }; }), st.project)
        ]) +
        '<div id="pr-sum"></div><div id="pr-body">' + TA.skeleton(5) + "</div>";

      TA.api("/api/teacher/progress?" + qs.join("&")).then(function (d) {
        r._classes = d.classes; r._projects = d.rows;
        var sum = document.getElementById("pr-sum"), body = document.getElementById("pr-body");
        if (!body) return;
        sum.innerHTML = '<div class="t-stats" style="grid-template-columns:repeat(4,1fr)">' +
          stat(d.totals.avgCompletion === null ? "—" : d.totals.avgCompletion + "%", "Average completion", "") +
          stat(d.totals.tasksDone + "/" + d.totals.tasksTotal, "Tasks completed", "okstat") +
          stat(d.totals.tasksOverdue, "Overdue tasks", d.totals.tasksOverdue ? "warnstat" : "") +
          stat(d.totals.milestonesDone + "/" + d.totals.milestonesTotal, "Milestones done", "") +
          "</div>";
        if (!d.rows.length) {
          body.innerHTML = '<div class="t-sec">' + TA.emptyState("No projects match these filters.", "📈") + "</div>";
          return;
        }
        body.innerHTML = '<div class="t-cols3">' + d.rows.map(function (x) {
          return '<div class="t-sec t-click" onclick="location.hash=\'#/projects/' + x.projectId + '\'">' +
            '<div class="row-b" style="margin-bottom:.5rem"><b>' + TA.esc(x.title) + "</b>" +
            TA.statusBadge(x.status === "open" ? "Active" : x.status) + "</div>" +
            '<div class="small muted" style="margin-bottom:.6rem">' + TA.esc(x.className) + " · " + TA.esc(x.teamName) + "</div>" +
            donut(x.completionPct) +
            '<div class="row" style="gap:1rem;margin-top:.7rem;font-size:.8rem">' +
              mini("Done", x.tasks.done) + mini("Pending", x.tasks.pending) +
              mini("Overdue", x.tasks.overdue) +
              mini("Milestones", x.milestones.done + "/" + x.milestones.total) +
            "</div>" +
            (x.nextMilestone ? '<div class="small muted" style="margin-top:.5rem">Next: ' + TA.esc(x.nextMilestone.title) +
              " · " + TA.fmtDate(x.nextMilestone.date) + "</div>" : "") +
            (x.deadline ? '<div class="small muted" style="margin-top:.2rem">Deadline ' + TA.fmtDate(x.deadline) +
              (x.daysLeft < 0 ? " · <span style=\"color:var(--bad)\">overdue</span>" : "") + "</div>" : "") +
            "</div>";
        }).join("") + "</div>";
      }).catch(function (e) {
        var body = document.getElementById("pr-body");
        if (body) body.innerHTML = TA.errorState(e.message);
      });
      bindControls();
    }
    load();
    function bindControls() {
      bind(el, "pr-class", function () { st.class = this.value; load(); });
      bind(el, "pr-status", function () { st.status = this.value; load(); });
      bind(el, "pr-project", function () { st.project = this.value; load(); });
    }
    function stat(n, k, cls) { return '<div class="t-stat ' + cls + '" style="cursor:default"><div class="n">' + n + '</div><div class="k">' + k + "</div></div>"; }
    function mini(k, v) { return '<span><span class="muted">' + k + ": </span><b>" + v + "</b></span>"; }
  };

  /* ============================================================
     MODULE 8 — REPORTS & ANALYTICS
     ============================================================ */
  TVIEWS.reports = function (el, r, S) {
    var type = r.query.report || "class";
    function load() {
      var types = [{ v: "class", t: "Class reports" }, { v: "team", t: "Team reports" },
        { v: "project", t: "Project reports" }, { v: "contribution", t: "Contribution reports" }];
      el.innerHTML = head("Teacher Portal / Reports & Analytics", "Reports & Analytics",
        "Exports contain only data from your assigned classes.",
        '<button class="btn btn-sm" id="rp-csv">⬇ Download CSV</button>' +
        '<button class="btn btn-sm btn-primary" id="rp-pdf">⬇ Download PDF</button>') +
        '<div class="tabs t-no-print" id="rp-tabs">' + types.map(function (t) {
          return '<button data-tab="' + t.v + '"' + (t.v === type ? ' class="on"' : "") + ">" + t.t + "</button>";
        }).join("") + "</div>" +
        '<div id="rp-note"></div><div id="rp-body" style="margin-top:1rem">' + TA.skeleton(6) + "</div>";

      document.getElementById("rp-csv").onclick = function () {
        window.open("/api/teacher/reports?report=" + type + "&format=csv", "_blank");
      };
      document.getElementById("rp-pdf").onclick = function () {
        TA.toast("Choose “Save as PDF” in the print dialog", "info");
        setTimeout(function () { window.print(); }, 350);
      };
      document.querySelectorAll("#rp-tabs button").forEach(function (b) {
        b.onclick = function () { type = b.getAttribute("data-tab"); load(); };
      });

      TA.api("/api/teacher/reports?report=" + type + "&format=json").then(function (d) {
        var body = document.getElementById("rp-body");
        if (!body) return;
        document.getElementById("rp-note").innerHTML = d.disclaimer
          ? '<div class="t-note" style="margin-top:.8rem">⚠ ' + TA.esc(d.disclaimer) + "</div>" : "";
        if (!d.rows.length) {
          body.innerHTML = '<div class="t-sec">' + TA.emptyState("No data to report yet.", "📊") + "</div>";
          return;
        }
        body.innerHTML = '<div class="t-tablewrap"><table class="table"><tr>' +
          d.headers.map(function (h) { return "<th>" + TA.esc(h) + "</th>"; }).join("") + "</tr>" +
          d.rows.map(function (row) {
            return "<tr>" + row.map(function (c) { return "<td>" + TA.esc(c) + "</td>"; }).join("") + "</tr>";
          }).join("") + "</table></div>" +
          '<p class="small muted" style="margin-top:.7rem">Generated ' + new Date(d.generatedAt).toLocaleString() +
          " · Report: " + TA.esc(d.title) + "</p>";
      }).catch(function (e) {
        var body = document.getElementById("rp-body");
        if (body) body.innerHTML = TA.errorState(e.message);
      });
    }
    load();
  };

  window.TModulesReady = true;
})();
