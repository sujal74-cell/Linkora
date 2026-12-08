/* ============================================================
   LINKORA — shared UI + page logic
   ============================================================ */

/* ---------- animated logo (shared cinematic treatment) ----------
   Layers (back → front): ambient glow · bloom · chromatic rims · cast shadow
   · the original untouched raster mark · specular sheen · comet ring · particles.
   All motion is transform/opacity only; the source PNG is never modified. */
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

/* ---------- navigation ---------- */
const role = window.LinkoraAuth?.session()?.role;
const NAV = role === 'teacher' ? [
  {href:'faculty.html',label:'Faculty Dashboard'}, {href:'faculty.html#f-teams',label:'Teams'}, {href:'faculty.html#f-topics',label:'Projects'}, {href:'faculty.html#f-unassigned',label:'Unassigned Students'}, {href:'faculty.html#faculty-notifications',label:'Notifications'}
] : role === 'admin' ? [{href:'admin.html',label:'Admin Dashboard'}] : [
  {href:'dashboard.html',label:'Dashboard'}, {href:'projects.html',label:'Project Discovery'}, {href:'matches.html',label:'Matches'}, {href:'applications.html',label:'Requests'}, {href:'workspace.html',label:'Team Workspace'}, {href:'notifications.html',label:'Notifications'}, {href:'profile.html',label:'Profile'}
];
/* ---------- shared SVG icons ----------
   One accessible, platform-independent icon set. Every icon is decorative;
   the surrounding control or avatar carries its accessible name. */
const ICON_PATHS = {
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3.1-5.4 7-5.4s7 1.9 7 5.4"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3 2.6-4.6 6-4.6s6 1.6 6 4.6M16 5.5a3 3 0 010 5.4M18 14.6c1.8.5 3 1.8 3 4.4"/>',
  check:'<path d="m5 12 4.5 4.5L19 7"/>',
  checkCircle:'<circle cx="12" cy="12" r="9"/><path d="m8 12 2.7 2.7L16 9.5"/>',
  alert:'<path d="M12 3 2.8 19h18.4L12 3z"/><path d="M12 9v4.5M12 16.8h.01"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/>',
  file:'<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5.5l3.5 2"/>',
  bell:'<path d="M18 8a6 6 0 10-12 0c0 6.5-3 8-3 8h18s-3-1.5-3-8"/><path d="M10.2 20a2 2 0 003.6 0"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/>',
  folder:'<path d="M3 7a2 2 0 012-2h5l2 2h7a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  inbox:'<path d="M3 12h5l2 3h4l2-3h5"/><path d="M4.5 5h15l1.5 7v7H3v-7L4.5 5z"/>',
  puzzle:'<path d="M10 3h4v2.5a1.5 1.5 0 103 0V3h4v5h-2.5a1.5 1.5 0 100 3H21v9h-5v-2.5a1.5 1.5 0 10-3 0V20H4v-5h2.5a1.5 1.5 0 100-3H4V5h6V3z"/>',
  rocket:'<path d="M14.5 4.5c3-1.2 5.2-1 5.2-1s.2 2.2-1 5.2c-1.1 2.3-3.5 4.7-6.4 6.3l-3.8-3.8c1.6-2.9 4-5.3 6-6.7z"/><path d="M8.5 11.2 5 12l-2 4 4.5 1.5M12.8 15.5 12 19l-4 2 1.5-4.5"/><circle cx="15.5" cy="8.5" r="1.4"/>',
  target:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/>',
  sparkles:'<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.7 1.8L21.5 18l-1.8.7L19 20.5l-.7-1.8L16.5 18l1.8-.7L19 16z"/>',
  shield:'<path d="M12 2 4.5 5v6c0 5 3.2 8.9 7.5 11 4.3-2.1 7.5-6 7.5-11V5L12 2z"/><path d="m9 12 2 2 4-4"/>',
  logout:'<path d="M10 4H5a2 2 0 00-2 2v12a2 2 0 002 2h5M15 8l4 4-4 4M19 12H9"/>',
  moon:'<path d="M20 14.5A8.5 8.5 0 019.5 4 8.5 8.5 0 1020 14.5z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  arrowRight:'<path d="M5 12h14M13 6l6 6-6 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  chart:'<path d="M4 20h16M7 20v-6M12 20V8M17 20v-9"/>',
  book:'<path d="M4 5.5A2.5 2.5 0 016.5 3H20v16H6.5A2.5 2.5 0 004 21.5v-16zM4 18.5A2.5 2.5 0 016.5 16H20"/>',
  flag:'<path d="M5 21V4M5 4h11l-1.6 3.6L16 11H5"/>',
  link:'<path d="M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1"/>',
  code:'<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  message:'<path d="M4 5h16v11H9l-5 4V5z"/>',
  paperclip:'<path d="M20 11.5 12.5 19a5 5 0 01-7-7L13 4.5a3.3 3.3 0 014.7 4.7l-7.4 7.4a1.7 1.7 0 01-2.4-2.4l6.9-6.9"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/>'
};
function icon(name, extra){
  const cls = extra ? ` icon ${extra}` : ' icon';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.sparkles}</svg>`;
}
const EMOJI_ICONS = {'✨':'sparkles','📭':'inbox','📄':'file','✉':'mail','🧩':'puzzle','🎉':'checkCircle','🤝':'users','🔔':'bell','🔍':'search','🎯':'target','📁':'folder','📅':'calendar','⏰':'clock','⚙':'settings','✅':'checkCircle','🚀':'rocket','•':'bell','⏳':'clock','＋':'plus','✓':'check','!':'alert','i':'info','🌙':'moon','☀️':'sun','⎋':'logout','💬':'message','📎':'paperclip','🛡':'shield','🚩':'flag'};
function iconFor(glyph){ return icon(EMOJI_ICONS[glyph] || 'sparkles'); }

const SB_ICONS = {
  "dashboard.html": '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  "projects.html": '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 012-2h5l2 2h7a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>',
  "matches.html": '<svg viewBox="0 0 24 24"><path d="M12 2l3 7h7l-5.5 4.5 2 7L12 16l-6.5 4.5 2-7L2 9h7l3-7z"/></svg>',
  "applications.html": '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  "workspace.html": '<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8M12 18v3"/></svg>',
  "faculty.html": '<svg viewBox="0 0 24 24"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/></svg>',
  "admin.html": '<svg viewBox="0 0 24 24"><path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z"/></svg>',
  "notifications.html": '<svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/></svg>',
  "profile.html": '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/></svg>'
};

function renderNav(active){
  const noSb = ["index.html","login.html","teacher-login.html","register.html","404.html","about.html"];
  const loggedIn = typeof me === "function" && !!me();
  document.querySelectorAll("[data-nav]").forEach(el=>{
    el.innerHTML = NAV.map(n=>{
      const href = loggedIn ? n.href : `login.html?next=${encodeURIComponent(n.href)}`;
      return `<a href="${href}" class="${n.href===active?'active':''}">${n.label}</a>`;
    }).join("");
  });
  if(noSb.includes(active) || document.getElementById("lk-sidebar")) return;
  try{ localStorage.removeItem("lk_theme"); }catch(e){}
  document.body.classList.add("has-sidebar");
  if(localStorage.getItem("lk_sb_collapsed")==="1") document.body.classList.add("sb-collapsed");

  const u = typeof me === "function" ? me() : null;
  const unread = u && u.notifications ? u.notifications.filter(n=>!n.read).length : 0;
  const pendingApps = typeof db !== "undefined" && db.applications && u ? db.applications.filter(a=>a.user===u.id && a.status==="pending").length : 0;

  const links = NAV.map(n=>{
    const ic = SB_ICONS[n.href] || '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/></svg>';
    const badge = n.href==="notifications.html" && unread ? `<span class="sb-badge">${unread}</span>` :
                  n.href==="applications.html" && pendingApps ? `<span class="sb-badge">${pendingApps}</span>` : "";
    return `<a href="${n.href}" class="sb-link ${n.href===active?'active':''}" title="${n.label}">${ic}<span class="sb-label">${n.label}</span>${badge}</a>`;
  }).join("");

  const userHtml = u ? `<div class="sb-user">
    ${avImg(u)}
    <div class="sb-user-meta"><div class="sb-user-name">${u.name}</div><div class="sb-user-cls">${role === "teacher" ? "Faculty" : role === "admin" ? "Admin" : "Student"} · ${u.cls||""}</div></div>
  </div>` : "";

  const mobBtn = document.createElement("button");
  mobBtn.className = "sb-mob-btn";
  mobBtn.setAttribute("aria-label","Open menu");
  mobBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>';
  mobBtn.onclick = ()=>document.body.classList.toggle("sb-open");

  const backdrop = document.createElement("div");
  backdrop.className = "sb-backdrop";
  backdrop.onclick = ()=>document.body.classList.remove("sb-open");

  const sb = document.createElement("aside");
  sb.id = "lk-sidebar";
  sb.className = "lk-sidebar";
  sb.innerHTML = `
    <div class="sb-head">
      <a href="${window.LinkoraAuth ? window.LinkoraAuth.home(role) : "index.html"}" class="sb-brand"><span data-logo></span><span class="sb-brand-text">Linkora</span></a>
      <button class="sb-toggle" id="sb-collapse-btn" title="Toggle sidebar" aria-label="Toggle sidebar">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
    </div>
    <nav class="sb-nav">${links}</nav>
    <div class="sb-foot">
      ${userHtml}
      <div class="sb-actions">
        <button class="sb-btn" id="sb-theme-btn" title="Toggle theme" aria-pressed="${document.documentElement.getAttribute('data-theme')==='dark'}">${icon(document.documentElement.getAttribute('data-theme')==='dark'?'sun':'moon')} <span class="sb-foot-label">Theme</span></button>
        <button class="sb-btn danger" id="sb-logout-btn" title="Sign out">${icon('logout')} <span class="sb-foot-label">Sign out</span></button>
      </div>
    </div>`;

  document.body.appendChild(backdrop);
  document.body.appendChild(mobBtn);
  document.body.appendChild(sb);

  sb.querySelectorAll("[data-logo]").forEach(el=>{ if(!el.innerHTML.trim()) el.innerHTML = LOGO_SVG; });
  document.getElementById("sb-collapse-btn").onclick = ()=>{
    document.body.classList.toggle("sb-collapsed");
    localStorage.setItem("lk_sb_collapsed", document.body.classList.contains("sb-collapsed")?"1":"0");
  };
  document.getElementById("sb-theme-btn").onclick = ()=>{
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    try{ localStorage.setItem("linkora_theme", next); }catch(e){}
    const b = document.getElementById("sb-theme-btn");
    if(b){
      b.innerHTML = icon(next === "dark" ? "sun" : "moon") + ' <span class="sb-foot-label">Theme</span>';
      b.setAttribute("aria-pressed", String(next === "dark"));
      b.title = next === "dark" ? "Switch to light mode" : "Switch to dark mode";
    }
  };
  document.getElementById("sb-logout-btn").onclick = ()=>logout();
}

/* ---------- toasts ---------- */
function toast(msg, kind="ok"){
  let box = document.getElementById("toasts");
  if(!box){ box = document.createElement("div"); box.id="toasts"; document.body.appendChild(box); }
  const ic = icon(kind==="ok"?"checkCircle":kind==="warn"?"alert":"info");
  const t = document.createElement("div");
  t.className = "toast "+kind;
  t.innerHTML = `<div class="ic">${ic}</div><div>${msg}</div>`;
  box.appendChild(t);
  setTimeout(()=>{ t.classList.add("out"); setTimeout(()=>t.remove(),320); }, 2800);
}

/* ---------- auth ---------- */
const PUBLIC_PAGES = ["index.html","login.html","teacher-login.html","register.html","about.html","motion-lab.html","404.html"];
function requireAuth() { return !!window.LinkoraAuth?.session(); }
function logout(){ window.LinkoraAuth.logout(); }
function me(){ const s=window.LinkoraAuth?.session(); if(!s) return null; return s.role==='student' ? U(s.userId) : {id:s.userId,name:s.name,cls:s.cls,skills:[],interests:[],roles:[]}; }

/* ---------- media helpers ---------- */
const THUMBS = {"Web Development":'proj-web.png',"Mobile App":'proj-health.png',"Machine Learning":'proj-study.png',
  "Data Science":'proj-placement.png','IoT':'proj-iot.png',"Cybersecurity":'proj-security.png',
  "Cloud / DevOps":'proj-web.png',"Blockchain":'proj-security.png',"AR/VR":'proj-study.png',
  "Robotics":'proj-iot.png',"Social Impact":'proj-web.png',"FinTech":'proj-placement.png',
  "HealthTech":'proj-health.png',"EdTech":'proj-study.png',"Automation":'proj-iot.png'};
function thumbOf(p){ return 'assets/img/' + (THUMBS[p.domain] || 'proj-web.png'); }
const AVATAR_TONES = ['240,240,240','215,215,215','190,190,190','230,230,230','200,200,200','248,248,248'];
function avatarTone(u){
  const id = u && u.id ? String(u.id) : 'guest';
  let sum = 0;
  for(let i=0;i<id.length;i++) sum += id.charCodeAt(i);
  return AVATAR_TONES[sum % AVATAR_TONES.length];
}
function avImg(u, cls){
  const klass = `avatar ${cls||''}`.trim();
  const tone = avatarTone(u);
  if(!u) return `<span class="${klass}" role="img" aria-label="Guest" style="--avatar-rgb:${tone}">${icon('user')}</span>`;
  return `<span class="${klass}" role="img" aria-label="${u.name}" title="${u.name}" style="--avatar-rgb:${tone}">${icon('user')}</span>`;
}

/* ---------- shared rendering helpers ---------- */
function chips(list, cls="chip"){
  return (list||[]).map(s=>`<span class="${cls}">${s}</span>`).join("");
}
function skillChips(u, lim){
  const s = (u.skills||[]).slice().sort((a,b)=>b.p-a.p);
  return (lim?s.slice(0,lim):s).map(x=>`<span class="chip skill">${x.n} <b style="opacity:.7">${x.p}</b></span>`).join("");
}
function scoreRing(v, sm=false){
  const tone = v>=75 ? "#FFFFFF" : v>=50 ? "#D4D4D4" : "#A3A3A3";
  return `<div class="score ${sm?'sm':''}" style="--v:${v};--c:${tone}"><span>${v}</span></div>`;
}
function progress(pct, label){
  return `<div style="margin:.4rem 0 .2rem"><div class="row-b small muted" style="margin-bottom:.3rem"><span>${label||""}</span><b>${pct}%</b></div><div class="bar"><i data-w="${pct}"></i></div></div>`;
}
function formatDateDMY(s){
  if(!s) return "";
  const m=String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m?`${m[3]}/${m[2]}/${m[1]}`:s;
}
function projectCard(p, opts={}){
  const owner = U(p.owner), sc = db.user ? compatScore(U(db.user), p) : null;
  const open = (p.roles||[]).filter(r=>!r.filled);
  const filled = (p.roles||[]).filter(r=>r.filled).length;
  return `
  <a class="card hover" href="project-details.html?id=${p.id}">
    <div class="row-b" style="margin-bottom:.7rem">
      <span class="badge b-brand">${p.domain}</span>
      <span class="small muted">${p.members.length}/${p.size} members</span>
    </div>
    <h3 style="margin-bottom:.25rem">${p.title}</h3>
    <p class="small" style="min-height:2.6em">${p.tagline}</p>
    <div class="row" style="gap:.35rem;margin:.65rem 0">${chips(open.slice(0,3).map(r=>r.role))}</div>
    <div class="bar thin" style="margin:.7rem 0 .55rem"><i data-w="${Math.round(filled/(p.roles||[]).length*100)}"></i></div>
    <div class="row-b">
      <div class="stack">${p.members.slice(0,4).map(m=>avImg(U(m),'sm')).join("")}</div>
      ${sc?`<div class="row" style="gap:.5rem">${scoreRing(sc.total,true)}<span class="small muted">match</span></div>`:`<span class="small muted">by ${owner.name.split(" ")[0]}</span>`}
    </div>
    <div class="row-b small muted" style="margin-top:.75rem;border-top:1px dashed var(--stroke);padding-top:.65rem">
      <span>${icon('clock')} Apply by ${formatDateDMY(p.deadline)}</span><span>${open.length} open role${open.length===1?"":"s"}</span>
    </div>
  </a>`;
}
function emptyBox(txt, emoji="✨"){
  return `<div class="empty"><div class="e">${iconFor(emoji)}</div><p>${txt}</p></div>`;
}

/* ---------- animations ---------- */
function animateBars(){
  document.querySelectorAll(".bar > i[data-w]").forEach(i=>{
    const w = i.getAttribute("data-w");
    requestAnimationFrame(()=>{ i.style.width = w+"%"; });
  });
}
function revealOnScroll(){
  /* CSS Scroll Reveal (GSAP Vault): native scroll-driven reveals where the
     browser supports them, Linkora's existing IntersectionObserver reveal
     otherwise. Exactly one system owns each element, so two never compete. */
  const CANON = '.reveal-fade,.reveal-slide-up,.reveal-scale,.reveal-slide-left,.reveal-slide-right';
  const nativeReveal = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline','view()'));
  if(!nativeReveal) document.documentElement.classList.add('no-scroll-timeline');
  const elements = document.querySelectorAll('.reveal,'+CANON);
  if(!('IntersectionObserver' in window)){
    elements.forEach(el=>el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver(es=>{
    es.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add("in"); io.unobserve(e.target); } });
  }, {threshold:.12});
  document.documentElement.classList.add('motion-reveal-ready');
  elements.forEach((el,i)=>{
    const canonical = el.matches(CANON);
    if(canonical && nativeReveal) return;
    if(canonical) el.classList.add('reveal');
    el.style.transitionDelay = (i%6*60)+'ms';
    io.observe(el);
  });
}
function tiltCards(){
  document.querySelectorAll(".fcard").forEach(c=>{
    c.addEventListener("pointermove", e=>{
      const r = c.getBoundingClientRect();
      c.style.setProperty("--mx", (e.clientX-r.left)+"px");
      c.style.setProperty("--my", (e.clientY-r.top)+"px");
    });
  });
}
function counters(){
  document.querySelectorAll("[data-count]").forEach(el=>{
    const target = +el.getAttribute("data-count");
    let n = 0; const step = Math.max(1, Math.ceil(target/60));
    const t = setInterval(()=>{
      n += step;
      if(n>=target){ n = target; clearInterval(t); }
      el.textContent = n + (el.dataset.suffix||"");
    }, 22);
  });
}

/* ---------- interactive 3D tilt for the logo ----------
   A subtle, physics-feeling tilt on the shared logo mark. Desktop
   (fine pointer) only, disabled for reduced-motion users. Uses nested
   transform layers, so entrance animations on child layers never fight it. */
function initLogoTilt(){
  try{
    if(window.matchMedia && (window.matchMedia("(prefers-reduced-motion: reduce)").matches || window.matchMedia("(pointer: coarse)").matches)) return;
    const MAX = 11;
    document.querySelectorAll("[data-logo]").forEach(host=>{
      const inner = host.querySelector(".lk");
      if(!inner || host._lkTiltBound) return;
      host._lkTiltBound = true;
      let raf = 0;
      host.addEventListener("pointermove", e=>{
        const r = host.getBoundingClientRect();
        if(r.width < 2 || r.height < 2) return;
        const px = ((e.clientX - (r.left + r.width/2)) / (r.width/2));
        const py = ((e.clientY - (r.top + r.height/2)) / (r.height/2));
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(()=>{
          inner.style.transition = "transform .12s cubic-bezier(.2,.7,.3,1)";
          inner.style.transform = "rotateY(" + (px*MAX).toFixed(2) + "deg) rotateX(" + (-py*MAX).toFixed(2) + "deg)";
        });
      }, {passive:true});
      host.addEventListener("pointerleave", ()=>{
        cancelAnimationFrame(raf);
        inner.style.transition = "transform .62s cubic-bezier(.2,.9,.24,1.18)";
        inner.style.transform = "rotateY(0deg) rotateX(0deg)";
      }, {passive:true});
    });
  }catch(e){ /* tilt is progressive enhancement */ }
}

/* ---------- splash intro (landing page) ---------- */
function runSplash(){
  const s = document.getElementById("splash");
  if(!s) return;
  let seen = "0";
  try{ seen = sessionStorage.getItem("linkora_intro_v23") || "0"; }catch(e){}
  if(seen === "1"){ s.remove(); requestAnimationFrame(()=>document.dispatchEvent(new CustomEvent('linkora:splash-complete'))); return; }
  try{ sessionStorage.setItem("linkora_intro_v23","1"); }catch(e){}
  let finished = false;
  const finish = ()=>{
    if(finished) return;
    finished = true;
    s.classList.add("out");
    setTimeout(()=>{ s.remove(); document.dispatchEvent(new CustomEvent('linkora:splash-complete')); }, 650);
  };
  let introDelay = 3250;
  try{ if(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) introDelay = 550; }catch(e){}
  const t = setTimeout(finish, introDelay);
  s.addEventListener("click", ()=>{ clearTimeout(t); finish(); });
}

/* ---------- modal ---------- */
function openModal(html){
  let m = document.getElementById("modal");
  if(!m){ m = document.createElement("div"); m.className="modal"; m.id="modal"; document.body.appendChild(m); }
  m.innerHTML = `<div class="box">${html}</div>`;
  m.classList.add("on");
  m.onclick = e=>{ if(e.target===m) closeModal(); };
  animateBars();
}
function closeModal(){ const m=document.getElementById("modal"); if(m) m.classList.remove("on"); }

/* ---------- tabs ---------- */
function bindTabs(){
  document.querySelectorAll("[data-tabs]").forEach(group=>{
    if(group.hasAttribute('data-motion-tabs') && window.gsap) return;
    const btns = group.querySelectorAll("button[data-tab]");
    btns.forEach(b=>b.addEventListener("click",()=>{
      const scope = document.querySelector(b.dataset.scope || "body");
      btns.forEach(x=>{ const active=x===b; x.classList.toggle('on',active); x.setAttribute('aria-selected',String(active)); x.tabIndex=active?0:-1; });
      scope.querySelectorAll(".panel").forEach(p=>{ const active=p.id===b.dataset.tab; p.classList.toggle('on',active); p.hidden=!active; });
      animateBars();
    }));
  });
}

/* ---------- misc ---------- */
function toggleNav(force){
  const lists = document.querySelectorAll(".nav-links");
  const open = typeof force === "boolean" ? force : !document.body.classList.contains("nav-open");
  document.body.classList.toggle("nav-open", open);
  lists.forEach(n=>{
    n.classList.toggle("open", open);
    n.setAttribute("aria-hidden", String(!open));
  });
  document.querySelectorAll(".nav-toggle").forEach(b=>b.setAttribute("aria-expanded", String(open)));
  const first = open && lists[0] && lists[0].querySelector("a");
  if(first) setTimeout(()=>first.focus(), 60);
}

document.addEventListener("DOMContentLoaded", ()=>{
  document.querySelectorAll("[data-logo]").forEach(el=>el.innerHTML = LOGO_SVG);
  const page = document.querySelector('meta[name="linkora-page"]')?.content || location.pathname.split("/").pop() || "index.html";
  document.documentElement.classList.toggle("app-page", !PUBLIC_PAGES.includes(page));
  if(!PUBLIC_PAGES.includes(page) && !window.LinkoraAuth?.session()){ return; }
  renderNav(page);
  if (role === 'teacher' || role === 'admin') document.querySelectorAll('footer a[href="dashboard.html"], footer a[href="matches.html"], footer a[href="applications.html"], footer a[href="profile.html"], footer a[href="workspace.html"], footer a[href="projects.html"]').forEach(a=>a.closest('li')?.remove());
  animateBars(); revealOnScroll(); tiltCards(); counters(); bindTabs(); runSplash(); initLogoTilt();

  const u = me();
  if (u && role !== 'student') document.querySelectorAll('.nav a[href="profile.html"]').forEach(el=>el.remove());
  if(u && !PUBLIC_PAGES.includes(page)){
    document.querySelectorAll(".nav .container").forEach(c=>{
      const b = document.createElement("button");
      b.className = "btn btn-sm btn-ghost"; b.textContent = u.name + " · " + (role === "teacher" ? "Faculty" : role === "admin" ? "Admin" : "Student") + " · Logout";
      b.onclick = logout; c.appendChild(b);
    });
  }
  document.querySelectorAll(".nav-links").forEach(list=>{
    list.setAttribute("aria-hidden", String(!list.classList.contains("open")));
    [...list.querySelectorAll("a")].forEach((link, index)=>{
      link.style.setProperty("--i", String(index));
      link.addEventListener("click", ()=>toggleNav(false));
    });
  });
  document.querySelectorAll(".nav-toggle").forEach(b=>b.setAttribute("aria-expanded", "false"));
  document.addEventListener("keydown", e=>{ if(e.key === "Escape" && document.body.classList.contains("nav-open")) toggleNav(false); });
  document.querySelectorAll("[data-user-name]").forEach(e=>{ if(u) e.textContent = u.name; });
  document.querySelectorAll("[data-user-initials]").forEach(e=>{
    if(!u){
      if(e.tagName === "A"){ e.href = "login.html"; e.setAttribute("aria-label","Sign in"); }
      e.innerHTML = icon('user');
      return;
    }
    e.style.setProperty('--avatar-rgb', avatarTone(u));
    e.innerHTML = icon('user');
    if(e.tagName === "A") e.setAttribute("aria-label", u.name + " profile");
  });
  document.querySelectorAll("[data-user-avatar]").forEach(e=>e.remove());
  /* Static markup can ask for an icon with data-icon="name" (decorative). */
  document.querySelectorAll("[data-icon]").forEach(el=>{ el.innerHTML = icon(el.dataset.icon, el.dataset.iconSize || ''); });
  document.querySelectorAll("[data-user-meta]").forEach(e=>{ if(u) e.textContent = u.roll+" · "+u.cls; });
  document.querySelectorAll("[data-user-cls]").forEach(e=>{ if(u) e.textContent = u.cls; });

  const unread = db.notifications.filter(n=>!n.read).length;
  document.querySelectorAll("[data-unread]").forEach(e=>{
    e.textContent = unread; e.style.display = unread? "inline-flex":"none";
  });

  if(typeof pageInit === "function") pageInit();
});

/* ============================================================
   V3 — visual effects: starfield, cursor glow, scroll progress,
   card spotlight, back-to-top (progressive enhancement only)
   ============================================================ */
(function(){
  function initFx(){
    try{
      var reduce = false;
      try{ reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }catch(e){}

      /* scroll progress bar */
      var prog = document.createElement("div");
      prog.id = "scroll-progress";
      prog.setAttribute('role','progressbar');
      prog.setAttribute('aria-label','Page reading progress');
      prog.setAttribute('aria-valuemin','0');
      prog.setAttribute('aria-valuemax','100');
      prog.setAttribute('aria-valuenow','0');
      var nativeProgress = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()'));
      prog.dataset.driver = nativeProgress ? 'css' : 'js';
      document.body.appendChild(prog);

      /* back-to-top */
      var toTop = document.createElement("button");
      toTop.id = "toTop"; toTop.type = "button";
      toTop.setAttribute("aria-label","Back to top");
      toTop.textContent = "↑";
      toTop.addEventListener("click", function(){ window.scrollTo({top:0, behavior: reduce ? "auto" : "smooth"}); });
      document.body.appendChild(toTop);

      var nav = document.querySelector(".nav"), progressTick = false;
      var docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var lastAriaPct = -1;
      function measureDoc(){
        docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      }
      if(typeof ResizeObserver !== "undefined"){
        try{ new ResizeObserver(measureDoc).observe(document.documentElement); }catch(e){}
      }
      function updateScroll(){
        progressTick = false;
        var y = window.scrollY || document.documentElement.scrollTop || 0;
        var pct = docHeight > 0 ? Math.min(100, Math.max(0, (y / docHeight) * 100)) : 0;
        if(nativeProgress){
          if(prog.style.width !== '100%') prog.style.width = '100%';
        } else {
          prog.style.width = '100%';
          prog.style.transform = 'scaleX(' + (pct / 100).toFixed(4) + ')';
        }
        var roundedPct = Math.round(pct);
        if(roundedPct !== lastAriaPct){
          lastAriaPct = roundedPct;
          prog.setAttribute('aria-valuenow', String(roundedPct));
        }
        if(nav){
          var isScrolled = y > 24;
          if(nav.classList.contains("scrolled") !== isScrolled) nav.classList.toggle("scrolled", isScrolled);
        }
        if(nav && !document.body.classList.contains("nav-open")){
          var atTop = y < 90;
          var goingUp = y < (nav._lastY || 0) - 2;
          if(atTop || goingUp){
            if(nav.classList.contains("nav-hidden")) nav.classList.remove("nav-hidden");
          } else if(y > (nav._lastY || 0) + 6){
            if(!nav.classList.contains("nav-hidden")) nav.classList.add("nav-hidden");
          }
          nav._lastY = y;
        }
        var showTop = y > 520;
        if(toTop.classList.contains("show") !== showTop) toTop.classList.toggle("show", showTop);
      }
      function onScroll(){
        if(progressTick) return;
        progressTick = true;
        requestAnimationFrame(updateScroll);
      }
      window.addEventListener("scroll", onScroll, {passive:true});
      window.addEventListener('resize', function(){ measureDoc(); onScroll(); }, {passive:true});
      updateScroll();

      /* cursor glow */
      var glow = document.createElement("div");
      glow.id = "cursor-glow";
      document.body.appendChild(glow);
      var gx = -600, gy = -600, tx = -600, ty = -600, glowOn = false;
      document.addEventListener("pointermove", function(e){
        tx = e.clientX; ty = e.clientY;
        if(!glowOn){ glowOn = true; glow.style.opacity = "1"; gx = tx; gy = ty; }
      }, {passive:true});
      document.addEventListener("pointerleave", function(){ glow.style.opacity = "0"; glowOn = false; });

      /* card spotlight (sets --mx/--my used by the CSS layer) */
      var spotTick = false, lastEvt = null;
      document.addEventListener("pointermove", function(e){
        lastEvt = e;
        if(spotTick) return; spotTick = true;
        requestAnimationFrame(function(){
          spotTick = false;
          if(!lastEvt || !lastEvt.target || !lastEvt.target.closest) return;
          var c = lastEvt.target.closest(".card,.stat");
          if (!c) return;
          var r = c.getBoundingClientRect();
          c.style.setProperty("--mx", ((lastEvt.clientX - r.left) / r.width * 100) + "%");
          c.style.setProperty("--my", ((lastEvt.clientY - r.top) / r.height * 100) + "%");
        });
      }, {passive:true});

      /* Interactive 3D Neural Network Background */
      var canvas = document.createElement("canvas");
      canvas.id = "stars";
      document.body.insertBefore(canvas, document.body.firstChild);
      var ctx = null;
      try{ ctx = canvas.getContext("2d"); }catch(e){ ctx = null; }
      if(ctx){
        var W = 0, H = 0, dpr = 1, nodes = [], maxDist = 145;
        var mx = -9999, my = -9999, cmx = -9999, cmy = -9999, mouseActive = false;
        var palette = [
          [255, 255, 255], /* pure white */
          [224, 224, 224], /* silver */
          [188, 188, 188], /* mid grey */
          [240, 240, 240]  /* soft white */
        ];
        function resize(){
          W = window.innerWidth;
          H = window.innerHeight;
          dpr = Math.min(window.devicePixelRatio || 1, W < 640 ? 1.25 : 1.5);
          canvas.width = Math.round(W * dpr);
          canvas.height = Math.round(H * dpr);
          canvas.style.width = W + "px";
          canvas.style.height = H + "px";
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          maxDist = W < 640 ? 105 : 140;
          var target = W < 640 ? 38 : Math.min(105, Math.max(64, Math.round(W * H / 16500)));
          nodes = [];
          for(var i = 0; i < target; i++){
            var z = 0.2 + Math.random() * 0.8; /* 0.2 = near, 1.0 = far */
            var col = palette[i % palette.length];
            nodes.push({
              x: Math.random() * W,
              y: Math.random() * H,
              z: z,
              vx: (Math.random() - 0.5) * (0.28 + (1 - z) * 0.28),
              vy: (Math.random() - 0.5) * (0.28 + (1 - z) * 0.28),
              vz: (Math.random() - 0.5) * 0.0018,
              r: (1.1 + (1 - z) * 1.9),
              phase: Math.random() * Math.PI * 2,
              col: col
            });
          }
        }
        resize();
        window.addEventListener("resize", resize);
        if(!reduce && window.matchMedia && window.matchMedia("(pointer: fine)").matches){
          document.addEventListener("pointermove", function(e){
            mx = e.clientX; my = e.clientY; mouseActive = true;
          }, {passive:true});
          document.addEventListener("pointerleave", function(){ mouseActive = false; }, {passive:true});
        }
        var t = 0, rafId = 0;
        function frame(){
          if(document.hidden){ rafId = 0; return; }
          t += 0.016;
          ctx.clearRect(0, 0, W, H);

          var isLight = document.documentElement.getAttribute("data-theme") === "light";
          var ink = isLight ? "24,24,24" : "255,255,255";
          /* soft atmospheric monochrome lighting */
          var g1 = ctx.createRadialGradient(W * 0.22, H * 0.18, 0, W * 0.22, H * 0.18, Math.max(W, H) * 0.55);
          g1.addColorStop(0, "rgba(" + ink + ",0.09)");
          g1.addColorStop(1, "rgba(" + ink + ",0)");
          ctx.fillStyle = g1;
          ctx.fillRect(0, 0, W, H);

          var g2 = ctx.createRadialGradient(W * 0.80, H * 0.78, 0, W * 0.80, H * 0.78, Math.max(W, H) * 0.55);
          g2.addColorStop(0, "rgba(200,200,200,0.07)");
          g2.addColorStop(1, "rgba(200,200,200,0)");
          ctx.fillStyle = g2;
          ctx.fillRect(0, 0, W, H);

          /* smooth cursor light */
          if(mouseActive){
            if(cmx < -1000){ cmx = mx; cmy = my; }
            cmx += (mx - cmx) * 0.10;
            cmy += (my - cmy) * 0.10;
            var cg = ctx.createRadialGradient(cmx, cmy, 0, cmx, cmy, 210);
            cg.addColorStop(0, "rgba(255,255,255,0.12)");
            cg.addColorStop(0.5, "rgba(210,210,210,0.05)");
            cg.addColorStop(1, "rgba(210,210,210,0)");
            ctx.fillStyle = cg;
            ctx.fillRect(cmx - 210, cmy - 210, 420, 420);
          }

          /* update & project 3D particles */
          for(var i = 0; i < nodes.length; i++){
            var p = nodes[i];
            if(!reduce){
              p.x += p.vx; p.y += p.vy; p.z += p.vz;
              if(p.x < -20) p.x = W + 20; else if(p.x > W + 20) p.x = -20;
              if(p.y < -20) p.y = H + 20; else if(p.y > H + 20) p.y = -20;
              if(p.z < 0.2){ p.z = 0.2; p.vz *= -1; } else if(p.z > 1.0){ p.z = 1.0; p.vz *= -1; }
              if(mouseActive){
                var dxm = cmx - p.x, dym = cmy - p.y;
                var dm2 = dxm * dxm + dym * dym;
                if(dm2 < 28900 && dm2 > 1){
                  var dm = Math.sqrt(dm2);
                  var pull = (1 - dm / 170) * 0.22 * (1.2 - p.z);
                  p.x += (dxm / dm) * pull;
                  p.y += (dym / dm) * pull;
                }
              }
            }
          }

          /* draw neural connections */
          var maxDist2 = maxDist * maxDist;
          ctx.lineWidth = 0.85;
          for(var i = 0; i < nodes.length; i++){
            var a = nodes[i];
            for(var j = i + 1; j < nodes.length; j++){
              var b = nodes[j];
              var dx = a.x - b.x, dy = a.y - b.y;
              var d2 = dx * dx + dy * dy;
              if(d2 < maxDist2){
                var depthFactor = 1 - (a.z + b.z) * 0.35;
                var alpha = (1 - Math.sqrt(d2) / maxDist) * 0.26 * depthFactor;
                if(alpha > 0.015){
                  var cStr = isLight ? "36,36,36" : (a.col[0] + "," + a.col[1] + "," + a.col[2]); ctx.strokeStyle = "rgba(" + cStr + "," + alpha.toFixed(3) + ")";
                  ctx.beginPath();
                  ctx.moveTo(a.x, a.y);
                  ctx.lineTo(b.x, b.y);
                  ctx.stroke();
                }
              }
            }
            /* cursor-to-particle connections */
            if(mouseActive){
              var dxc = cmx - a.x, dyc = cmy - a.y;
              var dc2 = dxc * dxc + dyc * dyc;
              if(dc2 < 28900){
                var ac = (1 - Math.sqrt(dc2) / 170) * 0.32 * (1.15 - a.z * 0.5);
                if(ac > 0.02){
                  ctx.strokeStyle = "rgba(255,255,255," + ac.toFixed(3) + ")";
                  ctx.beginPath();
                  ctx.moveTo(a.x, a.y);
                  ctx.lineTo(cmx, cmy);
                  ctx.stroke();
                }
              }
            }
          }

          /* draw 3D glowing particles */
          for(var i = 0; i < nodes.length; i++){
            var p = nodes[i];
            var pulse = 0.72 + 0.28 * Math.sin(p.phase + t * 1.4);
            var alpha = (0.28 + (1 - p.z) * 0.55) * pulse;
            var r = p.r;
            /* soft outer halo for closer particles */
            if(p.z < 0.65){
              ctx.beginPath();
              ctx.arc(p.x, p.y, r * 2.6, 0, Math.PI * 2);
              var pStr = isLight ? "28,28,28" : (p.col[0] + "," + p.col[1] + "," + p.col[2]); ctx.fillStyle = "rgba(" + pStr + "," + (alpha * 0.18).toFixed(3) + ")";
              ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            var pStr2 = isLight ? "28,28,28" : (p.col[0] + "," + p.col[1] + "," + p.col[2]); ctx.fillStyle = "rgba(" + pStr2 + "," + alpha.toFixed(3) + ")";
            ctx.fill();
          }

          if(!reduce) rafId = requestAnimationFrame(frame);
        }
        document.addEventListener("visibilitychange", function(){
          if(!document.hidden && !reduce && !rafId) rafId = requestAnimationFrame(frame);
        });
        frame();
      } else {
        document.addEventListener("pointermove", function(e){
          glow.style.transform = "translate(" + (e.clientX - 280) + "px," + (e.clientY - 280) + "px)";
        }, {passive:true});
      }
    }catch(err){ /* effects are optional — never break the page */ }
  }
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", initFx);
  else initFx();
})();

/* ============================================================
   V8 — dark / light mode toggle restored + app-page layout class
   ============================================================ */
(function(){
  var KEY = "linkora_theme";
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/></svg>';
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
  function storedTheme(){
    try{ return localStorage.getItem(KEY) === "dark" ? "dark" : "light"; }
    catch(e){ return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"; }
  }
  function applyTheme(theme, save){
    var dark = theme === "dark";
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    if(save){ try{ localStorage.setItem(KEY, dark ? "dark" : "light"); }catch(e){} }
    var meta = document.querySelector('meta[name="theme-color"]');
    if(meta) meta.setAttribute("content", dark ? "#080808" : "#F6F6F6");
    var btn = document.getElementById("themeToggle");
    if(btn){
      btn.innerHTML = (dark ? SUN : MOON) + '<span class="tt-label">' + (dark ? "Light mode" : "Dark mode") + '</span>';
      btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
      btn.setAttribute("aria-pressed", dark ? "true" : "false");
      btn.title = dark ? "Switch to light mode" : "Switch to dark mode";
    }
    return dark ? "dark" : "light";
  }
  function ensureToggle(){
    if(document.getElementById("themeToggle")) return;
    var wrap = document.querySelector(".nav .container");
    if(!wrap) return;
    var btn = document.createElement("button");
    btn.id = "themeToggle";
    btn.type = "button";
    btn.addEventListener("click", function(){
      var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      applyTheme(next, true);
      try{ if(typeof toast === "function") toast(next === "dark" ? "Dark mode on" : "Light mode on", "info"); }catch(e){}
    });
    var before = wrap.querySelector("a.avatar, .nav-toggle");
    if(before) wrap.insertBefore(btn, before); else wrap.appendChild(btn);
  }
  function initTheme(){
    try{
      var page = (location.pathname.split("/").pop() || "index.html");
      var pub = ["index.html", "login.html", "register.html", "about.html", "404.html"];
      if (pub.indexOf(page) === -1) document.documentElement.classList.add("app-page");
      ensureToggle();
      applyTheme(storedTheme(), false);
    }catch(e){}
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initTheme);
  else initTheme();
})();
