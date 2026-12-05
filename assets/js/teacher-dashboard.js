/* ============================================================
   LINKORA — Teacher Dashboard shell, router and core views
   Views register themselves on window.TVIEWS; the modules file
   (teacher-modules.js) registers the remaining ones before this
   script runs the router.
   ============================================================ */
(function () {
  var TVIEWS = window.TVIEWS = window.TVIEWS || {};
  var S = null;                 // current session {teacher, classIds, exp}
  var $ = function (id) { return document.getElementById(id); };

  /* ================= shell wiring ================= */
  function fillShell(s) {
    var t = s.teacher || {};
    var name = t.full_name || t.email || "Faculty";
    var dept = t.department || t.designation || "Faculty";
    var cls = (s.classIds || []).join(", ") || "No classes assigned";
    $("t-uname").textContent = name;
    $("t-udept").textContent = dept;
    $("t-ava").textContent = TA.initials(name);
    $("t-menu-name").textContent = name;
    $("t-menu-email").textContent = t.email || "";
    $("t-menu-classes").textContent = "Assigned: " + cls;
    $("t-sbuser").hidden = false;
    $("t-sb-ava").textContent = TA.initials(name);
    $("t-sb-name").textContent = name;
    $("t-sb-cls").textContent = dept;

    /* collapse / mobile drawer (same behaviour as the student app shell) */
    try { if (localStorage.getItem("lk_sb_collapsed") === "1") document.body.classList.add("sb-collapsed"); } catch (e) {}
    $("t-collapse").onclick = function () {
      document.body.classList.toggle("sb-collapsed");
      try { localStorage.setItem("lk_sb_collapsed", document.body.classList.contains("sb-collapsed") ? "1" : "0"); } catch (e) {}
    };
    $("t-mob").onclick = function () { document.body.classList.add("sb-open"); };
    $("t-backdrop").onclick = function () { document.body.classList.remove("sb-open"); };

    /* theme toggle — same storage key as the rest of Linkora */
    $("t-theme").onclick = function () {
      var dark = document.documentElement.getAttribute("data-theme") === "dark";
      if (dark) document.documentElement.removeAttribute("data-theme");
      else document.documentElement.setAttribute("data-theme", "dark");
      try { localStorage.setItem("linkora_theme", dark ? "light" : "dark"); } catch (e) {}
      TA.toast(dark ? "Light mode on" : "Dark mode on", "info");
    };

    $("t-logout").onclick = function () { TA.logout(); };
    $("t-menu-logout").onclick = function () { TA.logout(); };

    var chip = $("t-uchip"), menu = $("t-umenu");
    chip.onclick = function (e) {
      e.stopPropagation();
      menu.classList.toggle("on");
      chip.setAttribute("aria-expanded", menu.classList.contains("on") ? "true" : "false");
    };
    document.addEventListener("click", function () { menu.classList.remove("on"); });
    menu.addEventListener("click", function (e) { e.stopPropagation(); });
  }

  function updateBell(n) {
    var bell = $("t-bell"), badge = $("t-nav-badge");
    bell.classList.toggle("has-unread", n > 0);
    if (n > 0) { badge.hidden = false; badge.textContent = n > 99 ? "99+" : n; }
    else badge.hidden = true;
  }

  /* ================= global search ================= */
  function initSearch() {
    var input = $("t-gsearch"), box = $("t-gresults"), timer = null;
    function hide() { box.hidden = true; }
    input.addEventListener("input", function () {
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 2) return hide();
      timer = setTimeout(function () {
        TA.api("/api/teacher/search?q=" + encodeURIComponent(q)).then(function (d) {
          var h = "";
          if (d.students.length) {
            h += '<div class="tr-sec">Students</div>' + d.students.map(function (x) {
              return '<a href="#/students/' + x.id + '"><span>' + TA.esc(x.name) +
                '</span><span class="tr-meta">PRN ' + TA.esc(x.prn) + " · " + TA.esc(x.classId) + "</span></a>";
            }).join("");
          }
          if (d.projects.length) {
            h += '<div class="tr-sec">Projects</div>' + d.projects.map(function (x) {
              return '<a href="#/projects/' + x.id + '"><span>' + TA.esc(x.title) +
                '</span><span class="tr-meta">' + TA.esc(x.domain) + "</span></a>";
            }).join("");
          }
          if (d.teams.length) {
            h += '<div class="tr-sec">Teams</div>' + d.teams.map(function (x) {
              return '<a href="#/teams/' + x.id + '"><span>' + TA.esc(x.name) +
                '</span><span class="tr-meta">' + x.memberCount + "/" + (x.required || "—") + "</span></a>";
            }).join("");
          }
          box.innerHTML = h || '<div class="tr-empty">No results inside your assigned classes.</div>';
          box.hidden = false;
        }).catch(hide);
      }, 280);
    });
    input.addEventListener("blur", function () { setTimeout(hide, 220); });
    input.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });
    box.addEventListener("click", function (e) {
      var a = e.target.closest("a"); if (a) { hide(); input.value = ""; }
    });
  }

  /* ================= router ================= */
  function parseHash() {
    var h = String(location.hash || "").replace(/^#\/?/, "");
    var query = {};
    var qi = h.indexOf("?");
    if (qi >= 0) {
      h.slice(qi + 1).split("&").forEach(function (kv) {
        var p = kv.split("=");
        if (p[0]) query[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || "");
      });
      h = h.slice(0, qi);
    }
    var parts = h.split("/").filter(Boolean);
    return { route: parts[0] || "overview", param: parts[1] ? decodeURIComponent(parts[1]) : null, query: query };
  }
  var TITLES = { overview: "Dashboard", classes: "My Classes", students: "Student Directory",
    projects: "Project Monitoring", teams: "Team Management", unassigned: "Unassigned Students",
    progress: "Progress Tracking", reports: "Reports & Analytics",
    notifications: "Notifications", profile: "Profile & Settings" };

  function setActive(route) {
    document.querySelectorAll("#t-nav .sb-link").forEach(function (a) {
      a.classList.toggle("active", a.getAttribute("data-route") === route);
    });
  }
  function navigate() {
    var r = parseHash();
    if (!TITLES[r.route]) r.route = "overview";
    setActive(r.route);
    document.title = (TITLES[r.route]) + " | Linkora Teacher Portal";
    document.body.classList.remove("sb-open");
    var el = $("t-view");
    var fn = TVIEWS[r.route];
    el.innerHTML = '<div class="t-pagehead"><div><div class="t-crumb">Teacher Portal / ' +
      TA.esc(TITLES[r.route]) + "</div><h1>Loading…</h1></div></div>" + TA.skeleton(4);
    TA.setRetry(navigate);
    Promise.resolve().then(function () { return fn(el, r, S); }).catch(function (e) {
      el.innerHTML = TA.errorState(e.message || "Could not load this section.");
    });
    if (r.route !== "overview" && r.route !== "profile") el.focus({ preventScroll: true });
  }

  /* ================= VIEW: overview ================= */
  TVIEWS.overview = function (el, r, s) {
    return TA.api("/api/teacher/overview").then(function (d) {
      updateBell(d.notifications.unread || 0);
      var st = d.stats;
      var greet = TA.greeting() + ", " + ((s.teacher.full_name || "Faculty").split(" ")[0]) + "!";
      var noClasses = d.emptyReason === "no_classes";

      var statsHtml = [
        ["assignedClasses", st.assignedClasses, "Assigned classes", "#/classes", ""],
        ["totalStudents", st.totalStudents, "Total students", "#/students", ""],
        ["activeProjects", st.activeProjects, "Active projects", "#/projects?status=active", ""],
        ["formedTeams", st.formedTeams, "Formed teams", "#/teams?formation=complete", "okstat"],
        ["incompleteTeams", st.incompleteTeams, "Incomplete teams", "#/teams?formation=incomplete", "warnstat"],
        ["unassigned", st.unassigned, "Unassigned students", "#/unassigned", st.unassigned ? "warnstat" : ""]
      ].map(function (x) {
        return '<button class="t-stat ' + x[4] + '" onclick="location.hash=\'' + x[3] + '\'">' +
          '<div class="n">' + x[1] + '</div><div class="k">' + x[2] + "</div></button>";
      }).join("");

      if (noClasses) {
        el.innerHTML = head(greet, "Here's an overview of your assigned classes and student project activities.") +
          '<div class="t-sec">' + TA.emptyState("No classes assigned yet. Ask your administrator to assign classes from the Admin Portal.", "🏫") + "</div>";
        return;
      }

      var deadlines = d.deadlines.length ? d.deadlines.map(function (x) {
        var over = x.daysLeft < 0;
        var soon = x.daysLeft >= 0 && x.daysLeft <= 7;
        return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(x.title) + "</div>" +
          '<div class="sub">Class ' + TA.esc(x.className) + " · " + TA.fmtDate(x.deadline) + "</div></div>" +
          TA.badge(over ? "Overdue " + Math.abs(x.daysLeft) + "d" : soon ? x.daysLeft + "d left" : x.daysLeft + "d",
            over ? "b-bad" : soon ? "b-warn" : "b-info") + "</div>";
      }).join("") : TA.emptyState("No open deadlines recorded.", "📅");

      var activity = d.activity.length ? d.activity.map(function (a) {
        var ic = a.type === "project" ? "💡" : a.type === "team" ? "🤝" : a.type === "milestone" ? "🏁" : "⏰";
        return '<div class="t-act"><div class="ic">' + ic + '</div><div style="min-width:0">' +
          '<div class="tt">' + TA.esc(a.title) + '</div><div class="dd">' + TA.esc(a.detail) + "</div></div>" +
          '<div class="dt">' + TA.fmtDate(a.date) + "</div></div>";
      }).join("") : TA.emptyState("No recent activity yet.", "🕒");

      var classes = d.classes.map(function (c) {
        return '<a class="t-row" href="#/classes/' + encodeURIComponent(c.id) + '" style="text-decoration:none;color:inherit">' +
          '<div class="grow"><div class="ttl">' + TA.esc(c.name) + "</div>" +
          '<div class="sub">' + c.studentCount + " students · " + c.projectCount + " projects · " + c.teamCount + " teams</div></div>" +
          '<span class="small muted">' + c.unassigned + " unassigned ›</span></a>";
      }).join("");

      var recents = d.recentProjects.length ? d.recentProjects.map(function (p) {
        return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(p.title) + "</div>" +
          '<div class="sub">' + TA.esc(p.domain) + " · " + p.members + "/" + p.size + " members · due " + TA.fmtDate(p.deadline) + "</div></div>" +
          TA.statusBadge(p.status === "open" ? "Active" : p.status) + "</div>";
      }).join("") : TA.emptyState("No projects yet.", "📁");

      var un = d.unassignedTop.length ? d.unassignedTop.map(function (u) {
        return '<div class="t-row"><div class="t-ava">' + TA.initials(u.name) + "</div>" +
          '<div class="grow"><div class="ttl">' + TA.esc(u.name) + "</div>" +
          '<div class="sub">PRN ' + TA.esc(u.prn) + " · " + TA.esc(u.classId) + "</div></div>" +
          '<a class="btn btn-sm btn-ghost" href="#/students/' + u.id + '">View</a></div>';
      }).join("") : TA.emptyState("Everyone has joined a team 🎉", "✅");

      var notifs = d.notifications.latest.length ? d.notifications.latest.map(function (n) {
        return '<div class="t-notif' + (n.read_at ? "" : " unread") + '"><div class="ic">🔔</div><div style="min-width:0">' +
          '<div class="tt">' + TA.esc(n.title) + '</div><div class="bd">' + TA.esc(n.body) + "</div></div></div>";
      }).join("") : TA.emptyState("No notifications.", "🔔");

      el.innerHTML =
        head(greet, "Here's an overview of your assigned classes and student project activities.") +
        '<div class="t-stats">' + statsHtml + "</div>" +
        '<div class="t-cols">' +
          '<div class="t-sec"><h3>Recent activity <a class="small" href="#/reports">All reports ›</a></h3>' + activity + "</div>" +
          '<div style="display:grid;gap:1rem">' +
            '<div class="t-sec"><h3>Assigned classes</h3>' + (classes || TA.emptyState("No classes assigned.", "🏫")) + "</div>" +
            '<div class="t-sec"><h3>Upcoming deadlines</h3>' + deadlines + "</div>" +
          "</div>" +
        "</div>" +
        '<div class="t-cols">' +
          '<div class="t-sec"><h3>Recently active projects <a class="small" href="#/projects">Monitor all ›</a></h3>' + recents +
            '<div class="t-h2">Recently formed teams</div>' +
            (d.recentTeams.length ? d.recentTeams.map(function (t) {
              return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(t.name) + "</div>" +
                '<div class="sub">Leader ' + TA.esc(t.leader) + " · " + t.memberCount + "/" + t.required + " members</div></div>" +
                TA.statusBadge(t.formation) + "</div>";
            }).join("") : TA.emptyState("No teams formed yet.", "🤝")) +
          "</div>" +
          '<div style="display:grid;gap:1rem">' +
            '<div class="t-sec"><h3>Students without teams <a class="small" href="#/unassigned">Open module ›</a></h3>' + un + "</div>" +
            '<div class="t-sec"><h3>Important notifications <a class="small" href="#/notifications">All ›</a></h3>' + notifs + "</div>" +
          "</div>" +
        "</div>";
      TA.animateBars(el);

      function head(g, sub) {
        return '<div class="t-pagehead"><div><div class="t-crumb">Teacher Portal / Dashboard</div>' +
          "<h1>" + TA.esc(g) + '</h1><p class="muted">' + TA.esc(sub) + "</p></div>" +
          '<button class="btn btn-sm t-no-print" onclick="TA.retry()">↻ Refresh</button></div>';
      }
    });
  };

  /* ================= VIEW: classes (list + detail) ================= */
  TVIEWS.classes = function (el, r, s) {
    return TA.api("/api/teacher/classes" + (r.param ? "?id=" + encodeURIComponent(r.param) : "")).then(function (d) {
      if (r.param) return renderClassDetail(el, d, r);
      el.innerHTML =
        '<div class="t-pagehead"><div><div class="t-crumb">Teacher Portal / My Classes</div>' +
        "<h1>My Classes</h1><p class=\"muted\">Every class and division currently assigned to your account.</p></div></div>" +
        (d.emptyReason === "no_classes"
          ? '<div class="t-sec">' + TA.emptyState("No classes assigned yet. Your administrator can assign classes from the Admin Portal.", "🏫") + "</div>"
          : '<div class="t-cols3">' + d.classes.map(function (c) {
              return '<a class="t-classcard" href="#/classes/' + encodeURIComponent(c.id) + '">' +
                "<h3>" + TA.esc(c.name) + "</h3>" +
                '<div class="meta">' + TA.esc(c.academic_year || "—") + " · " + TA.esc(c.branch || "—") +
                " · " + TA.esc(c.year_of_study || "—") + " · Division " + TA.esc(c.division || "—") + "</div>" +
                '<div class="nums">' +
                  "<div><b>" + c.studentCount + "</b><span>Students</span></div>" +
                  "<div><b>" + c.activeProjects + "</b><span>Projects</span></div>" +
                  "<div><b>" + c.teamCount + "</b><span>Teams</span></div>" +
                  "<div><b>" + c.unassigned + "</b><span>Unassigned</span></div>" +
                "</div></a>";
            }).join("") + "</div>");
    });
  };

  function renderClassDetail(el, d, r) {
    var c = d.class;
    var switcher = "";
    return TA.api("/api/teacher/classes").then(function (list) {
      if (list.classes && list.classes.length > 1) {
        switcher = '<select class="select" onchange="if(this.value)location.hash=\'#/classes/\'+encodeURIComponent(this.value)">' +
          list.classes.map(function (x) {
            return '<option value="' + TA.esc(x.id) + '"' + (x.id === c.id ? " selected" : "") + ">" + TA.esc(x.name) + "</option>";
          }).join("") + "</select>";
      }
      var joined = {};
      (d.unassignedIds || []).forEach(function (id) { joined[id] = true; });

      var studentsRows = d.students.map(function (s) {
        var skills = (s.skills || []).slice(0, 3).map(function (x) {
          return '<span class="chip skill">' + TA.esc(typeof x === "string" ? x : x.n) + "</span>";
        }).join("");
        return '<tr class="t-click" onclick="location.hash=\'#/students/' + s.id + '\'">' +
          '<td><div class="t-namecell"><div class="t-ava">' + TA.initials(s.name) + "</div>" +
          '<div><div class="ttl">' + TA.esc(s.name) + (joined[s.id] ? " " + TA.badge("Unassigned", "b-warn") : "") + "</div>" +
          '<div class="small muted">PRN ' + TA.esc(s.prn) + "</div></div></div></td>" +
          '<td class="small muted">' + TA.esc(s.email) + "</td>" +
          '<td><div class="t-chiprow">' + (skills || "—") + "</div></td>" +
          "<td>" + TA.statusBadge(joined[s.id] ? "Unassigned" : "In team") + "</td></tr>";
      }).join("");

      var projects = d.projects.length ? d.projects.map(function (p) {
        return '<div class="t-row t-click" onclick="location.hash=\'#/projects/' + p.id + '\'">' +
          '<div class="grow"><div class="ttl">' + TA.esc(p.title) + "</div>" +
          '<div class="sub">' + TA.esc(p.domain) + " · " + TA.esc(p.creator) + " · " + p.members + "/" + p.size + " members · due " + TA.fmtDate(p.deadline) + "</div></div>" +
          (p.progress === null ? TA.badge("No data", "b-info") : TA.badge(p.progress + "%", p.progress === 100 ? "b-ok" : "b-brand")) + "</div>";
      }).join("") : TA.emptyState("No projects posted in this class yet.", "📁");

      var deadlines = d.deadlines.length ? d.deadlines.map(function (x) {
        return '<div class="t-row"><div class="grow"><div class="ttl">' + TA.esc(x.title) + "</div>" +
          '<div class="sub">' + TA.fmtDate(x.deadline) + "</div></div>" +
          TA.badge(x.daysLeft < 0 ? "Overdue" : x.daysLeft + "d", x.daysLeft < 0 ? "b-bad" : x.daysLeft <= 7 ? "b-warn" : "b-info") + "</div>";
      }).join("") : TA.emptyState("No open deadlines.", "📅");

      var activity = d.activity.length ? d.activity.map(function (a) {
        var ic = a.type === "project" ? "💡" : a.type === "team" ? "🤝" : a.type === "milestone" ? "🏁" : "⏰";
        return '<div class="t-act"><div class="ic">' + ic + '</div><div style="min-width:0"><div class="tt">' +
          TA.esc(a.title) + '</div><div class="dd">' + TA.esc(a.detail) + '</div></div><div class="dt">' +
          TA.fmtDate(a.date) + "</div></div>";
      }).join("") : TA.emptyState("No activity recorded yet.", "🕒");

      el.innerHTML =
        '<div class="t-pagehead"><div><div class="t-crumb"><a href="#/classes">Teacher Portal / My Classes</a> / ' +
        TA.esc(c.name) + "</div><h1>" + TA.esc(c.name) + '</h1><p class="muted">' +
        TA.esc(c.academic_year || "") + " · Branch " + TA.esc(c.branch || "—") + " · " +
        TA.esc(c.year_of_study || "") + " · Division " + TA.esc(c.division || "—") + "</p></div>" +
        '<div class="row t-no-print" style="gap:.6rem">' + switcher +
        '<button class="btn btn-sm" onclick="location.hash=\'#/students?class=' + encodeURIComponent(c.id) + '\'">Student directory</button>' +
        '<button class="btn btn-sm" onclick="location.hash=\'#/reports\'">Class report</button></div></div>' +

        '<div class="t-stats" style="grid-template-columns:repeat(4,1fr)">' +
          '<div class="t-stat okstat" style="cursor:default"><div class="n">' + d.stats.students + '</div><div class="k">Students</div></div>' +
          '<div class="t-stat" style="cursor:default"><div class="n">' + d.stats.activeProjects + '</div><div class="k">Active projects</div></div>' +
          '<div class="t-stat okstat" style="cursor:default"><div class="n">' + d.stats.completeTeams + '/' + d.stats.teams + '</div><div class="k">Complete teams</div></div>' +
          '<div class="t-stat warnstat" style="cursor:default"><div class="n">' + d.stats.unassigned + '</div><div class="k">Unassigned</div></div>' +
        "</div>" +

        '<div class="t-cols">' +
          '<div class="t-sec"><h3>Students <span class="small muted">' + d.students.length + " enrolled</span></h3>" +
            '<div class="t-filters t-no-print"><input class="input grow" id="cls-q" placeholder="Search name or PRN…" oninput="window.__clsFilter()">' +
            '<label class="checkline small"><input type="checkbox" id="cls-un" onchange="window.__clsFilter()"> Unassigned only</label></div>' +
            '<div class="t-tablewrap"><table class="table"><tr><th>Student</th><th>Email</th><th>Skills</th><th>Status</th></tr>' +
            (studentsRows || '<tr><td colspan="4">' + TA.emptyState("No students in this class yet.", "🎓") + "</td></tr>") +
            "</table></div></div>" +
          '<div style="display:grid;gap:1rem">' +
            '<div class="t-sec"><h3>Unassigned students</h3>' +
              (d.unassignedIds.length
                ? d.students.filter(function (s) { return d.unassignedIds.indexOf(s.id) >= 0; }).slice(0, 6).map(function (s) {
                    return '<div class="t-row t-click" onclick="location.hash=\'#/students/' + s.id + '\'"><div class="grow">' +
                      '<div class="ttl">' + TA.esc(s.name) + '</div><div class="sub">PRN ' + TA.esc(s.prn) + "</div></div>" +
                      '<a class="btn btn-sm" href="#/unassigned">Alert</a></div>';
                  }).join("")
                : TA.emptyState("Everyone has a team 🎉", "✅")) + "</div>" +
            '<div class="t-sec"><h3>Project deadlines</h3>' + deadlines + "</div>" +
          "</div>" +
        "</div>" +

        '<div class="t-cols">' +
          '<div class="t-sec"><h3>Active projects</h3>' + projects + "</div>" +
          '<div class="t-sec"><h3>Class activity summary</h3>' + activity + "</div>" +
        "</div>";

      window.__clsFilter = function () {
        var q = (document.getElementById("cls-q").value || "").toLowerCase();
        var un = document.getElementById("cls-un").checked;
        var ids = d.unassignedIds;
        document.querySelectorAll(".t-tablewrap tbody tr, .t-tablewrap tr").forEach(function (tr) {
          if (tr.cells.length < 4) return;
          var txt = tr.textContent.toLowerCase();
          var isUn = txt.indexOf("unassigned") >= 0;
          tr.style.display = (txt.indexOf(q) >= 0 && (!un || isUn)) ? "" : "none";
        });
      };
    });
  }

  /* ================= VIEW: notifications ================= */
  TVIEWS.notifications = function (el, r, s) {
    var unreadOnly = false;
    function load() {
      return TA.api("/api/teacher/notifications" + (unreadOnly ? "?unread=1" : "")).then(function (d) {
        updateBell(d.unread);
        var list = d.notifications.length ? d.notifications.map(function (n) {
          var ic = n.type === "project" ? "💡" : n.type === "team" ? "🤝" : n.type === "deadline" ? "⏰" :
            n.type === "milestone" ? "🏁" : n.type === "unassigned" ? "⚠️" : n.type === "alert" ? "📣" : "📢";
          return '<div class="t-notif' + (n.read_at ? "" : " unread") + '"><div class="ic">' + ic + "</div>" +
            '<div style="flex:1;min-width:0"><div class="tt">' + TA.esc(n.title) + "</div>" +
            '<div class="bd">' + TA.esc(n.body) + "</div>" +
            '<div class="mt"><span>' + new Date(n.created_at).toLocaleString() + "</span>" +
            (n.link ? '<a href="' + TA.esc(n.link) + '" style="color:var(--brand-2);text-decoration:none">Open ›</a>' : "") +
            (n.read_at ? "" : '<button data-read="' + n.id + '">Mark as read</button>') +
            "</div></div></div>";
        }).join("") : TA.emptyState(unreadOnly ? "No unread notifications." : "No notifications yet.", "🔔");

        el.innerHTML =
          '<div class="t-pagehead"><div><div class="t-crumb">Teacher Portal / Notifications</div>' +
          "<h1>Notifications</h1><p class=\"muted\">Events from your assigned classes, coordinator responses and admin announcements.</p></div>" +
          '<div class="row t-no-print" style="gap:.5rem">' +
          '<button class="btn btn-sm" id="n-unread">' + (unreadOnly ? "Show all" : "Unread only") + " (" + d.unread + ")</button>" +
          '<button class="btn btn-sm btn-primary" id="n-all">Mark all as read</button></div></div>' +
          '<div class="t-sec">' + list + "</div>";

        el.querySelectorAll("[data-read]").forEach(function (b) {
          b.onclick = function () {
            TA.api("/api/teacher/notifications", { method: "POST", body: { action: "read", id: b.getAttribute("data-read") } })
              .then(function () { TA.toast("Marked as read"); load(); })
              .catch(function (e) { TA.toast(e.message, "warn"); });
          };
        });
        el.querySelector("#n-all").onclick = function () {
          TA.api("/api/teacher/notifications", { method: "POST", body: { action: "read_all" } })
            .then(function () { TA.toast("All notifications marked as read"); load(); })
            .catch(function (e) { TA.toast(e.message, "warn"); });
        };
        el.querySelector("#n-unread").onclick = function () { unreadOnly = !unreadOnly; load(); };
      });
    }
    return load();
  };

  /* ================= VIEW: profile & settings ================= */
  TVIEWS.profile = function (el, r, s) {
    return TA.api("/api/teacher/profile").then(function (d) {
      var t = d.teacher;
      var exp = d.session.expiresAt ? new Date(d.session.expiresAt * 1000).toLocaleString() : "—";
      var prefs = t.settings || {};
      el.innerHTML =
        '<div class="t-pagehead"><div><div class="t-crumb">Teacher Portal / Profile &amp; Settings</div>' +
        "<h1>Profile &amp; Settings</h1><p class=\"muted\">Your profile is managed by the administrator. Update notification preferences here.</p></div></div>" +
        '<div class="t-cols">' +
          '<div class="t-sec"><h3>Profile</h3>' +
            '<div class="row" style="gap:.9rem;margin-bottom:.8rem"><div class="t-ava lg">' + TA.initials(t.fullName) + "</div>" +
            "<div><b style=\"font-size:1.05rem\">" + TA.esc(t.fullName) + "</b>" +
            '<div class="small muted">' + TA.esc(t.designation || "Faculty") + (t.department ? " · " + TA.esc(t.department) : "") + "</div></div></div>" +
            row("Official college email", t.email) +
            row("Department", t.department || "—") +
            row("Designation", t.designation || "—") +
            row("Assigned classes", d.classes.length ? d.classes.map(function (c) { return c.name; }).join(", ") : "None yet") +
            row("Account status", "Active") +
            '<p class="t-note" style="margin-top:.8rem">Profile details and class assignments are controlled through authorized Admin functionality. Contact your administrator to change them.</p>' +
          "</div>" +
          '<div style="display:grid;gap:1rem">' +
            '<div class="t-sec"><h3>Notification preferences</h3>' +
              settingRow("inApp", "In-app notifications", "Show events in your notification centre", prefs.inApp !== false) +
              settingRow("email", "Email notifications", "Receive important alerts by email (when enabled by your admin)", prefs.email !== false) +
              settingRow("deadlines", "Deadline reminders", "Notify me about approaching project deadlines", prefs.deadlines !== false) +
            "</div>" +
            '<div class="t-sec"><h3>Session</h3>' +
              row("Signed in as", t.email) +
              row("Session expires", exp) +
              '<div class="row mt-1" style="gap:.5rem"><button class="btn btn-sm" onclick="TA.retry()">↻ Refresh session</button>' +
              '<button class="btn btn-sm btn-danger" id="p-logout">Sign out</button></div>' +
            "</div>" +
          "</div>" +
        "</div>";

      el.querySelectorAll("[data-pref]").forEach(function (btn) {
        btn.onclick = function () {
          var on = btn.classList.contains("on");
          btn.classList.toggle("on", !on);
          var p = { inApp: prefs.inApp !== false, email: prefs.email !== false, deadlines: prefs.deadlines !== false };
          p[btn.getAttribute("data-pref")] = !on;
          TA.api("/api/teacher/profile", { method: "PATCH", body: { prefs: p } })
            .then(function (res) { prefs = res.prefs; TA.toast("Preference saved"); })
            .catch(function (e) { btn.classList.toggle("on", on); TA.toast(e.message, "warn"); });
        };
      });
      el.querySelector("#p-logout").onclick = function () { TA.logout(); };

      function row(k, v) {
        return '<div class="t-prow"><span class="k">' + TA.esc(k) + '</span><span class="v">' + TA.esc(v) + "</span></div>";
      }
      function settingRow(key, title, sub, on) {
        return '<div class="t-setrow"><div class="lbl"><b>' + TA.esc(title) + "</b><span>" + TA.esc(sub) + "</span></div>" +
          '<div class="toggle' + (on ? " on" : "") + '" data-pref="' + key + '" role="switch" aria-checked="' + on + '" tabindex="0"></div></div>';
      }
    });
  };

  /* ================= boot ================= */
  document.addEventListener("DOMContentLoaded", function () {
    if (!window.TVIEWS.students) { /* modules file failed to load */ }
    TA.requireTeacher().then(function (sess) {
      if (!sess) return;
      S = sess;
      fillShell(sess);
      initSearch();
      window.addEventListener("hashchange", navigate);
      navigate();
    });
  });
})();
