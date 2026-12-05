/* ============================================================
   LINKORA — Admin Portal: Teacher management + Coordinator alerts
   Loaded ONLY on admin.html. Additive: nothing existing is changed.
   Secured by an admin OTP session (emails listed in the ADMIN_EMAILS
   environment variable). When the backend is not configured the card
   shows exact setup instructions instead of pretending to work.
   ============================================================ */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var cfg = null, teachers = [], classes = [], alerts = [];

  function esc(s) { return TA.esc(s); }

  /* ---------------- boot ---------------- */
  document.addEventListener("DOMContentLoaded", function () {
    var card = $("at-card"); if (!card) return;
    card.innerHTML = '<h3 style="margin-bottom:.6rem">Teacher Portal management</h3><div class="small muted">Checking secure access…</div>';
    TA.config().then(function (c) {
      cfg = c;
      if (!c.adminConfigured) return renderSetup(c);
      return TA.session().then(function (s) {
        if (s.authed && s.role === "admin") return load();
        renderSignIn();
      });
    }).catch(function () {
      card.innerHTML = '<h3 style="margin-bottom:.6rem">Teacher Portal management</h3>' +
        '<div class="t-banner bad">Could not reach the backend. Make sure the Vercel environment variables are set and redeploy.</div>';
    });
  });

  function renderSetup(c) {
    var missing = (c.adminMissing && c.adminMissing.length ? c.adminMissing : c.missing) || [];
    $("at-card").innerHTML =
      '<h3 style="margin-bottom:.6rem">Teacher Portal management</h3>' +
      '<div class="t-setup" style="text-align:left"><div class="e">🔧</div>' +
      '<p class="small">Secure teacher management needs the backend configured. Missing on Vercel:</p>' +
      '<ul class="t-envlist">' + missing.map(function (v) { return "<li><code>" + esc(v) + "</code></li>"; }).join("") + "</ul>" +
      '<p class="small muted">See <b>docs/TEACHER-SETUP.md</b>. Teacher accounts can also be created directly in Supabase (SQL) while you finish setup.</p></div>';
  }

  /* ---------------- admin OTP sign-in ---------------- */
  function renderSignIn() {
    $("at-card").innerHTML =
      '<h3 style="margin-bottom:.3rem">Teacher Portal management</h3>' +
      '<p class="small muted">Authorized administrators only (ADMIN_EMAILS). Sign in with a emailed 6-digit code — no password.</p>' +
      '<div class="t-banner" id="at-banner" hidden></div>' +
      '<div id="at-step1"><div class="field"><label>Admin email</label>' +
      '<input class="input" id="at-email" type="email" placeholder="admin@pccoepune.org"></div>' +
      '<button class="btn btn-primary btn-block" id="at-send">Send sign-in code</button></div>' +
      '<div id="at-step2" hidden><p class="small muted">Code sent to <b id="at-who"></b></p>' +
      '<div class="t-otp" id="at-otp">' +
      [0,1,2,3,4,5].map(function (i) { return '<input inputmode="numeric" maxlength="1" aria-label="Digit ' + (i+1) + '">'; }).join("") +
      '</div><div class="row" style="gap:.5rem;margin-top:.6rem">' +
      '<button class="btn btn-primary" id="at-verify" disabled>Verify</button>' +
      '<button class="btn btn-ghost btn-sm" id="at-resend" disabled>Resend</button>' +
      '<button class="btn btn-ghost btn-sm" id="at-back">← Change</button></div></div>';

    var email = "", boxes = Array.from(document.querySelectorAll("#at-otp input"));
    function bnr(msg, k) { var b = $("at-banner"); if (!msg) { b.hidden = true; return; } b.hidden = false; b.className = "t-banner " + (k || "warn"); b.textContent = msg; }
    function val() { return boxes.map(function (b) { return b.value; }).join(""); }
    boxes.forEach(function (b, i) {
      b.addEventListener("input", function () {
        b.value = b.value.replace(/\D/g, "").slice(0, 1);
        if (b.value && i < 5) boxes[i + 1].focus();
        $("at-verify").disabled = val().length !== 6;
        if (val().length === 6) verify();
      });
      b.addEventListener("keydown", function (e) { if (e.key === "Backspace" && !b.value && i > 0) boxes[i - 1].focus(); });
    });
    $("at-send").onclick = function () {
      email = ($("at-email").value || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bnr("Enter a valid email address.");
      var btn = this; btn.disabled = true; btn.textContent = "Sending…";
      TA.api("/api/teacher/auth/request-otp", { method: "POST", body: { email: email, portal: "admin" } })
        .then(function (d) {
          bnr("");
          $("at-who").textContent = email;
          $("at-step1").hidden = true; $("at-step2").hidden = false;
          boxes.forEach(function (b) { b.value = ""; }); boxes[0].focus();
          $("at-verify").disabled = true;
          var left = d.resendAfter || 45, rb = $("at-resend");
          rb.disabled = true; rb.textContent = "Resend in " + left + "s";
          var iv = setInterval(function () {
            left--;
            if (left <= 0) { clearInterval(iv); rb.disabled = false; rb.textContent = "Resend code"; }
            else rb.textContent = "Resend in " + left + "s";
          }, 1000);
          $("at-resend").onclick = function () { clearInterval(iv); renderSignIn(); $("at-email").value = email; $("at-send").click(); };
        })
        .catch(function (e) { bnr(e.message, "warn"); })
        .then(function () { btn.disabled = false; btn.textContent = "Send sign-in code"; });
    };
    function verify() {
      var btn = $("at-verify"); btn.disabled = true; btn.textContent = "Verifying…";
      TA.api("/api/teacher/auth/verify-otp", { method: "POST", body: { email: email, code: val(), portal: "admin" } })
        .then(function () { bnr("Signed in — loading teachers…", "ok"); load(); })
        .catch(function (e) {
          bnr(e.message, e.code === "otp_invalid" ? "warn" : "bad");
          boxes.forEach(function (b) { b.value = ""; }); boxes[0].focus();
          btn.disabled = true;
        });
    }
    $("at-verify").onclick = verify;
    $("at-back").onclick = function () { $("at-step2").hidden = true; $("at-step1").hidden = false; };
  }

  /* ---------------- management UI ---------------- */
  function load() {
    TA.api("/api/admin/teachers").then(function (d) {
      teachers = d.teachers; classes = d.classes; alerts = d.alerts;
      render();
      renderAlerts();
    }).catch(function (e) {
      if (e.status === 401 || e.status === 403) { renderSignIn(); return; }
      $("at-card").innerHTML = '<h3 style="margin-bottom:.6rem">Teacher Portal management</h3>' +
        '<div class="t-banner bad">' + esc(e.message) + "</div>" +
        '<button class="btn btn-sm" onclick="location.reload()">Try again</button>';
    });
  }

  function classChips(ids) {
    if (!ids || !ids.length) return '<span class="small muted">No classes</span>';
    return ids.map(function (c) { return '<span class="chip skill">' + esc(c) + "</span>"; }).join("");
  }

  function render() {
    $("at-card").innerHTML =
      '<div class="row-b" style="margin-bottom:.6rem"><h3 style="margin:0">Teachers</h3>' +
      '<div class="row" style="gap:.4rem"><button class="btn btn-sm" id="at-refresh">↻</button>' +
      '<button class="btn btn-sm btn-primary" id="at-new">+ Authorize teacher</button></div></div>' +
      '<div class="t-tablewrap"><table class="table"><tr><th>Teacher</th><th>Classes</th><th>Status</th><th></th></tr>' +
      (teachers.length ? teachers.map(function (t) {
        return "<tr><td><b>" + esc(t.full_name) + '</b><div class="small muted">' + esc(t.email) + "</div>" +
          '<div class="small muted">' + esc(t.department || "—") + (t.designation ? " · " + esc(t.designation) : "") + "</div></td>" +
          "<td>" + classChips(t.classIds) + "</td>" +
          "<td>" + TA.statusBadge(t.is_active ? "Active" : "Deactivated") + "</td>" +
          '<td class="row" style="gap:.3rem;justify-content:flex-end">' +
          '<button class="btn btn-sm" data-edit="' + t.id + '">Edit</button>' +
          '<button class="btn btn-sm ' + (t.is_active ? "btn-danger" : "btn-ok") + '" data-toggle="' + t.id + '">' +
          (t.is_active ? "Deactivate" : "Activate") + "</button></td></tr>";
      }).join("") : '<tr><td colspan="4"><div class="empty"><div class="e">👩‍🏫</div><p>No teachers yet. Authorize your first teacher.</p></div></td></tr>') +
      "</table></div>" +
      '<details style="margin-top:.8rem"><summary class="small" style="cursor:pointer;color:var(--brand-2)">Send announcement to all active teachers</summary>' +
      '<div class="field mt-1"><label>Title</label><input class="input" id="an-title" maxlength="160" placeholder="Mid-term review schedule"></div>' +
      '<div class="field"><label>Message</label><textarea class="textarea" id="an-text" rows="2" maxlength="1200"></textarea></div>' +
      '<button class="btn btn-sm btn-primary" id="an-send">Send announcement</button></details>' +
      '<p class="small muted" style="margin-top:.7rem">Signed in as administrator · Teacher sign-in uses email OTP · ' +
      '<button class="btn btn-sm btn-ghost" id="at-out" style="padding:.15rem .5rem">Sign out</button></p>';

    $("at-refresh").onclick = load;
    $("at-out").onclick = function () { TA.logout(); };
    $("at-new").onclick = function () { editModal(null); };
    $("an-send").onclick = function () {
      var title = $("an-title").value.trim(), text = $("an-text").value.trim();
      if (title.length < 3) return TA.toast("Announcement title is required", "warn");
      TA.api("/api/admin/teachers", { method: "POST", body: { action: "announce", title: title, text: text } })
        .then(function (d) { TA.toast("Announcement sent to " + d.sent + " teacher(s)"); $("an-title").value = ""; $("an-text").value = ""; })
        .catch(function (e) { TA.toast(e.message, "warn"); });
    };
    $("at-card").querySelectorAll("[data-edit]").forEach(function (b) {
      b.onclick = function () { editModal(teachers.find(function (t) { return t.id === b.getAttribute("data-edit"); })); };
    });
    $("at-card").querySelectorAll("[data-toggle]").forEach(function (b) {
      b.onclick = function () {
        var t = teachers.find(function (x) { return x.id === b.getAttribute("data-toggle"); });
        if (!t) return;
        if (t.is_active && !confirm("Deactivate " + t.full_name + "? Their sessions will stop working immediately.")) return;
        TA.api("/api/admin/teachers", { method: "POST",
          body: { action: "update", id: t.id, isActive: !t.is_active } })
          .then(function () { TA.toast(t.is_active ? "Teacher deactivated" : "Teacher activated"); load(); })
          .catch(function (e) { TA.toast(e.message, "warn"); });
      };
    });
  }

  /* create / edit teacher */
  function editModal(t) {
    var isNew = !t;
    var m = document.getElementById("t-modal");
    if (!m) { m = document.createElement("div"); m.className = "modal"; m.id = "t-modal"; document.body.appendChild(m); }
    var pre = {}; (t && t.classIds || []).forEach(function (c) { pre[c] = true; });
    m.innerHTML = '<div class="box">' +
      '<h3 style="margin-bottom:.6rem">' + (isNew ? "Authorize a teacher" : "Edit teacher") + "</h3>" +
      '<div class="t-banner" id="em-banner" hidden></div>' +
      '<div class="form-row">' +
        '<div class="field"><label>Full name <span class="req">*</span></label><input class="input" id="em-name" value="' + esc(t ? t.full_name : "") + '"></div>' +
        '<div class="field"><label>College email <span class="req">*</span></label><input class="input" id="em-email" type="email" value="' + esc(t ? t.email : "") + '"' + (isNew ? "" : " disabled") + '></div>' +
      "</div>" +
      '<div class="form-row">' +
        '<div class="field"><label>Department</label><input class="input" id="em-dept" value="' + esc(t ? t.department || "" : "") + '"></div>' +
        '<div class="field"><label>Designation</label><input class="input" id="em-desig" value="' + esc(t ? t.designation || "" : "") + '"></div>' +
      "</div>" +
      '<div class="field"><label>Assign classes</label>' +
        '<div style="max-height:170px;overflow:auto;border:1px solid var(--stroke);border-radius:12px;padding:.5rem;display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:.2rem">' +
        classes.map(function (c) {
          return '<label class="checkline small" style="gap:.4rem"><input type="checkbox" value="' + esc(c.id) + '"' +
            (pre[c.id] ? " checked" : "") + "> " + esc(c.name) + "</label>";
        }).join("") + "</div></div>" +
      '<div class="row" style="gap:.6rem"><button class="btn btn-primary" id="em-save">' + (isNew ? "Create teacher" : "Save changes") + "</button>" +
      '<button class="btn" id="em-cancel">Cancel</button></div></div>';
    m.classList.add("on");
    m.onclick = function (e) { if (e.target === m) m.classList.remove("on"); };
    $("em-cancel").onclick = function () { m.classList.remove("on"); };
    $("em-save").onclick = function () {
      var btn = this;
      var payload = {
        fullName: $("em-name").value.trim(),
        department: $("em-dept").value.trim(),
        designation: $("em-desig").value.trim(),
        classIds: Array.from(m.querySelectorAll("input:checked")).map(function (i) { return i.value; })
      };
      var b = $("em-banner"); b.hidden = true;
      if (payload.fullName.length < 2) { b.hidden = false; b.className = "t-banner warn"; b.textContent = "Full name is required."; return; }
      btn.disabled = true;
      if (isNew) {
        payload.action = "create";
        payload.email = $("em-email").value.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
          btn.disabled = false; b.hidden = false; b.className = "t-banner warn"; b.textContent = "Enter a valid email."; return;
        }
      } else {
        payload.action = "update"; payload.id = t.id;
      }
      TA.api("/api/admin/teachers", { method: "POST", body: payload })
        .then(function () { m.classList.remove("on"); TA.toast(isNew ? "Teacher authorized" : "Teacher updated"); load(); })
        .catch(function (e) { btn.disabled = false; b.hidden = false; b.className = "t-banner bad"; b.textContent = e.message; });
    };
  }

  /* ---------------- coordinator alerts ---------------- */
  function renderAlerts() {
    var card = $("alert-card"); if (!card) return;
    card.innerHTML = '<div class="row-b" style="margin-bottom:.5rem"><h3 style="margin:0">Coordinator alerts</h3>' +
      '<span class="badge ' + (alerts.filter(function (a) { return a.status === "submitted"; }).length ? "b-warn" : "b-ok") + '">' +
      alerts.filter(function (a) { return a.status === "submitted"; }).length + " open</span></div>" +
      (alerts.length ? alerts.map(function (a) {
        return '<div class="t-notif"><div class="ic">📣</div><div style="flex:1;min-width:0">' +
          '<div class="tt">' + esc(a.reason) + " " + TA.statusBadge(a.status) + "</div>" +
          '<div class="bd">' + esc(a.message || "No message.") + "</div>" +
          '<div class="mt"><span>Class ' + esc(a.classId) + "</span><span>" + new Date(a.createdAt).toLocaleString() + "</span></div>" +
          (a.status === "submitted"
            ? '<div class="row mt-1" style="gap:.4rem"><input class="input grow" id="ar-' + a.id + '" placeholder="Response to the teacher…" style="font-size:.82rem">' +
              '<button class="btn btn-sm btn-ok" data-ack="' + a.id + '">Acknowledge</button></div>'
            : (a.response ? '<div class="small" style="color:var(--ok);margin-top:.3rem">Response: ' + esc(a.response) + "</div>" : "")) +
          "</div></div>";
      }).join("") : '<div class="empty"><div class="e">📭</div><p>No coordinator alerts submitted yet.</p></div>');
    card.querySelectorAll("[data-ack]").forEach(function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-ack");
        var resp = (document.getElementById("ar-" + id) || {}).value || "";
        TA.api("/api/admin/teachers", { method: "POST",
          body: { action: "alert_status", alertId: id, response: resp.trim() } })
          .then(function () { TA.toast("Alert acknowledged — the teacher will be notified"); renderAlerts(); })
          .catch(function (e) { TA.toast(e.message, "warn"); });
      };
    });
  }
})();
