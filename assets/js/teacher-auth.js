/* ============================================================
   LINKORA — Teacher Portal shared bootstrap
   (standalone: the student app.js is intentionally NOT loaded here
   so student demo-auth can never interfere with teacher sessions)
   ============================================================ */

const TA = (function () {
  /* NOTE: kept inside the IIFE — app.js declares its own LOGO_SVG at global
     scope, and admin.html loads both scripts (redeclaration would break it). */
  const LOGO_SVG = `
<span class="lk" role="img" aria-label="Linkora connected network logo">
  <span class="lk-ambient" aria-hidden="true"></span>
  <span class="lk-plate" aria-hidden="true"></span>
  <span class="lk-bloom" aria-hidden="true"><img src="assets/img/linkora-network-logo.png" alt="" decoding="async"></span>
  <span class="lk-rim lk-rim-cyan" aria-hidden="true"></span>
  <span class="lk-rim lk-rim-violet" aria-hidden="true"></span>
  <img class="lk-img" src="assets/img/linkora-network-logo.png" alt="Linkora logo" decoding="async">
  <span class="lk-reflect" aria-hidden="true"><img src="assets/img/linkora-network-logo.png" alt="" decoding="async"></span>
  <span class="lk-sheen" aria-hidden="true"></span>
  <span class="lk-comet" aria-hidden="true"></span>
  <span class="lk-particles" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>
</span>`;

  const state = { cfg: null, sess: null };

  /* ---------- tiny helpers ---------- */
  function esc(s) {
    return String(s === null || s === undefined ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function initials(name) {
    return String(name || "?").split(/\s+/).filter(Boolean).map(w => w[0]).join("")
      .slice(0, 2).toUpperCase();
  }
  function toast(msg, kind) {
    kind = kind || "ok";
    let box = document.getElementById("toasts");
    if (!box) { box = document.createElement("div"); box.id = "toasts"; document.body.appendChild(box); }
    const t = document.createElement("div");
    t.className = "toast " + kind;
    t.innerHTML = '<div class="ic">' + (kind === "ok" ? "✓" : kind === "warn" ? "!" : "i") +
      '</div><div>' + esc(msg) + "</div>";
    box.appendChild(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 320); }, 3200);
  }
  function fmtDate(s) {
    if (!s) return "—";
    const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + "/" + m[2] + "/" + m[1] : String(s).slice(0, 10);
  }
  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening";
  }

  /* ---------- shared view states ---------- */
  function skeleton(n) {
    n = n || 6;
    let h = '<div class="t-skels">';
    for (let i = 0; i < n; i++) h += '<div class="t-skel"></div>';
    return h + "</div>";
  }
  function emptyState(msg, emoji) {
    return '<div class="empty"><div class="e">' + (emoji || "✨") + "</div><p>" + esc(msg) + "</p></div>";
  }
  function errorState(msg, retry) {
    return '<div class="t-error"><div class="e">⚠️</div><p>' + esc(msg) + "</p>" +
      (retry !== false ? '<button class="btn btn-sm" onclick="TA.retry()">Try again</button>' : "") + "</div>";
  }
  function bar(pct, label) {
    if (pct === null || pct === undefined) {
      return '<div class="t-nodata">No progress data available</div>';
    }
    return '<div style="margin:.35rem 0"><div class="row-b small muted" style="margin-bottom:.25rem">' +
      "<span>" + esc(label || "") + "</span><b>" + pct + '%</b></div><div class="bar"><i data-w="' +
      pct + '"></i></div></div>';
  }
  function animateBars(root) {
    (root || document).querySelectorAll(".bar > i[data-w]").forEach(i => {
      const w = i.getAttribute("data-w");
      requestAnimationFrame(() => { i.style.width = w + "%"; });
    });
  }
  function badge(text, kind) {
    return '<span class="badge ' + (kind || "b-brand") + '">' + esc(text) + "</span>";
  }
  function statusBadge(status) {
    const s = String(status || "").toLowerCase();
    if (s === "completed" || s === "complete" || s === "accepted" || s === "done" || s === "acknowledged")
      return badge(status, "b-ok");
    if (s === "open" || s === "active" || s === "formed") return badge(status, "b-brand");
    if (s === "pending" || s === "forming" || s === "submitted") return badge(status, "b-warn");
    if (s === "overdue" || s === "inactive") return badge(status, "b-bad");
    return badge(status || "—", "b-info");
  }

  /* ---------- HTTP ---------- */
  function api(path, opts) {
    opts = opts || {};
    return fetch(path, {
      method: opts.method || "GET",
      headers: Object.assign({ "Content-Type": "application/json" }, opts.headers || {}),
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin"
    }).then(async r => {
      let d = null;
      const txt = await r.text();
      if (txt) { try { d = JSON.parse(txt); } catch (e) { d = {}; } }
      if (!r.ok) {
        const err = new Error((d && d.message) || "Request failed (" + r.status + ")");
        err.code = d && d.error; err.status = r.status; err.data = d || {};
        throw err;
      }
      return d;
    });
  }
  function config() {
    if (state.cfg) return Promise.resolve(state.cfg);
    return api("/api/teacher/auth/config").then(d => { state.cfg = d; return d; });
  }
  function session() {
    return api("/api/teacher/auth/session").then(d => { state.sess = d; return d; });
  }
  function requireTeacher() {
    return session().then(s => {
      if (!s.authed) {
        const next = location.pathname.split("/").pop() + (location.hash || "");
        location.replace("teacher-login.html?next=" + encodeURIComponent(next));
        return null;
      }
      if (s.role !== "teacher") { location.replace("teacher-login.html"); return null; }
      return s;
    }).catch(() => {
      location.replace("teacher-login.html?error=network");
      return null;
    });
  }
  function logout() {
    return api("/api/teacher/auth/logout", { method: "POST", body: {} })
      .catch(() => null)
      .then(() => { location.href = "teacher-login.html"; });
  }

  /* ---------- shared init for both pages ---------- */
  function boot() {
    document.querySelectorAll("[data-logo]").forEach(el => { el.innerHTML = LOGO_SVG; });
    document.querySelectorAll("[data-logout]").forEach(b => { b.addEventListener("click", logout); });
  }

  let _retry = null;
  function setRetry(fn) { _retry = fn; }
  function retry() { if (typeof _retry === "function") _retry(); }

  return { esc, initials, toast, fmtDate, greeting, skeleton, emptyState, errorState,
    bar, animateBars, badge, statusBadge, api, config, session, requireTeacher,
    logout, boot, setRetry, retry, state };
})();

document.addEventListener("DOMContentLoaded", () => TA.boot());
