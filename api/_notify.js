/* ============================================================
   LINKORA — teacher notifications (materialised from REAL events)
   Not a deployed endpoint (underscore prefix).
   ============================================================ */
const { rest } = require("./_lib");
const { buildNotificationEvents, todayISO } = require("./_data");

async function materialize(env, teacherId, scope, today) {
  today = today || todayISO();
  let events = [];
  try { events = buildNotificationEvents(scope, null, today); } catch (e) { events = []; }

  /* Coordinator responses to this teacher's alerts. */
  try {
    const al = await rest(env, "/rest/v1/coordinator_alerts?teacher_id=eq." +
      encodeURIComponent(teacherId) + "&select=id,status,responded_at,created_at");
    (al.data || []).forEach(a => {
      if (a.status === "acknowledged") events.push({
        dedup: "alert:" + a.id, type: "alert",
        title: "Class coordinator responded to your alert",
        body: "Open Unassigned Students to review the coordinator's response.",
        link: "#unassigned", date: (a.responded_at || a.created_at || today).slice(0, 10)
      });
    });
  } catch (e) { /* non-fatal */ }

  try {
    const ex = await rest(env, "/rest/v1/teacher_notifications?teacher_id=eq." +
      encodeURIComponent(teacherId) + "&select=dedup_key");
    const have = new Set((ex.data || []).map(n => n.dedup_key));
    const fresh = events.filter(e => !have.has(e.dedup)).map(e => ({
      teacher_id: teacherId,
      dedup_key: e.dedup,
      type: e.type,
      title: e.title,
      body: e.body || "",
      link: e.link || "",
      created_at: new Date(e.date + (String(e.date).length === 10 ? "T00:00:00Z" : "")).toISOString()
    }));
    if (fresh.length) {
      await rest(env, "/rest/v1/teacher_notifications?on_conflict=teacher_id,dedup_key", {
        method: "POST",
        body: fresh,
        headers: { "Prefer": "resolution=ignore-duplicates,return=minimal" }
      });
    }
  } catch (e) { /* materialisation is best-effort; listing still works */ }

  const list = await rest(env, "/rest/v1/teacher_notifications?teacher_id=eq." +
    encodeURIComponent(teacherId) + "&order=created_at.desc&limit=60&select=*");
  if (list.status !== 200) return { error: "Could not load notifications." };
  const unread = await rest(env, "/rest/v1/teacher_notifications?teacher_id=eq." +
    encodeURIComponent(teacherId) + "&read_at=is.null&select=id");
  const unreadCount = unread.status === 200 && Array.isArray(unread.data) ? unread.data.length : 0;
  return { items: Array.isArray(list.data) ? list.data : [], unread: unreadCount };
}

async function markRead(env, teacherId, id) {
  const r = await rest(env, "/rest/v1/teacher_notifications?id=eq." + encodeURIComponent(id) +
    "&teacher_id=eq." + encodeURIComponent(teacherId), {
    method: "PATCH",
    body: { read_at: new Date().toISOString() },
    headers: { "Prefer": "return=representation" }
  });
  return r.status === 200 && Array.isArray(r.data) && r.data.length > 0;
}
async function markAllRead(env, teacherId) {
  const r = await rest(env, "/rest/v1/teacher_notifications?teacher_id=eq." +
    encodeURIComponent(teacherId) + "&read_at=is.null", {
    method: "PATCH",
    body: { read_at: new Date().toISOString() },
    headers: { "Prefer": "return=minimal" }
  });
  return r.status >= 200 && r.status < 300;
}

module.exports = { materialize, markRead, markAllRead };
