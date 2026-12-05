/* ============================================================
   Admin Portal → Teacher management API (secured by admin session)
   GET  ?catalog=1              → teachers + class catalog + coordinator alerts
   POST {action:'create'}       → create/authorize a teacher + assign classes
   POST {action:'update'}       → rename/change classes/deactivate
   POST {action:'announce'}     → send an announcement to all active teachers
   POST {action:'alert_status'} → acknowledge a coordinator alert (adds teacher response)
   ============================================================ */
const {
  adminContext, send, fail, method, readBody, requireOrigin,
  validateEmail, normEmail, cleanText, rest, sb, isUuid
} = require("../_lib");
const { audit } = require("../_otp");

async function listTeachers(env) {
  const r = await rest(env, "/rest/v1/teachers?order=created_at.desc&select=*,teacher_class_assignments(class_id)");
  if (r.status !== 200) return { error: "Could not load teachers (" + r.status + "). Run the migration." };
  return { rows: (r.data || []).map(t => {
    const cls = (t.teacher_class_assignments || []).map(a => a.class_id);
    delete t.teacher_class_assignments;
    return Object.assign({}, t, { classIds: cls });
  }) };
}
async function classCatalog(env) {
  const r = await rest(env, "/rest/v1/classes?order=id.asc&select=*");
  if (r.status !== 200) return { error: "Could not load classes." };
  return { rows: r.data || [] };
}
async function listAlerts(env) {
  const r = await rest(env, "/rest/v1/coordinator_alerts?order=created_at.desc&limit=100&select=*");
  if (r.status !== 200) return { rows: [] };
  return { rows: (r.data || []).map(a => {
    let ids = [];
    try { ids = JSON.parse(a.student_ids_json || "[]"); } catch (e) {}
    return { id: a.id, classId: a.class_id, studentIds: ids, reason: a.reason,
      message: a.message || "", status: a.status, response: a.response || "",
      teacherId: a.teacher_id, createdAt: a.created_at, respondedAt: a.responded_at };
  }) };
}
async function replaceAssignments(env, teacherId, classIds) {
  await rest(env, "/rest/v1/teacher_class_assignments?teacher_id=eq." + encodeURIComponent(teacherId), {
    method: "DELETE", headers: { "Prefer": "return=minimal" }
  });
  if (classIds && classIds.length) {
    await rest(env, "/rest/v1/teacher_class_assignments", {
      method: "POST",
      body: classIds.map(cid => ({ teacher_id: teacherId, class_id: cid })),
      headers: { "Prefer": "resolution=ignore-duplicates,return=minimal" }
    });
  }
}

module.exports = async (req, res) => {
  if (req.method === "GET") {
    const ctx = await adminContext(req, res);
    if (!ctx) return;
    const { env } = ctx;
    const [t, c, a] = await Promise.all([listTeachers(env), classCatalog(env), listAlerts(env)]);
    if (t.error) return fail(res, 502, "db_error", t.error);
    if (c.error) return fail(res, 502, "db_error", c.error);
    return send(res, 200, {
      teachers: t.rows, classes: c.rows, alerts: a.rows,
      adminEmails: env.adminEmails
    });
  }

  if (!method(req, res, ["POST"])) return;
  if (!requireOrigin(req, res)) return;
  const ctx = await adminContext(req, res);
  if (!ctx) return;
  const { env, session } = ctx;
  const body = await readBody(req);
  if (!body || typeof body.action !== "string") {
    return fail(res, 400, "bad_action", "Provide an action.");
  }

  /* ---------- create teacher ---------- */
  if (body.action === "create") {
    const email = normEmail(body.email);
    const fullName = cleanText(body.fullName, 120);
    const department = cleanText(body.department || "", 120);
    const designation = cleanText(body.designation || "", 120);
    const classIds = Array.isArray(body.classIds)
      ? body.classIds.filter(x => typeof x === "string" && /^[A-Za-z0-9 _-]+$/.test(x)).slice(0, 30)
      : [];
    if (!validateEmail(email)) return fail(res, 400, "bad_email", "Enter a valid teacher email.");
    if (fullName.length < 2) return fail(res, 400, "bad_name", "Enter the teacher's full name.");

    const existing = await rest(env, "/rest/v1/teachers?email=eq." + encodeURIComponent(email) + "&select=id");
    if (existing.status !== 200) return fail(res, 502, "db_error", "Could not check existing records.");
    if (existing.data && existing.data.length) {
      return fail(res, 409, "duplicate", "A teacher with this email already exists.");
    }

    /* Prepare Supabase Auth user so OTP sign-in works (server-side only). */
    const au = await sb(env, "/auth/v1/admin/users", {
      method: "POST", body: { email, email_confirm: true }
    });
    if (au.status !== 200 && au.status !== 201 && au.status !== 422) {
      return fail(res, 502, "auth_error", "Could not prepare the auth account: " +
        ((au.data && (au.data.message || au.data.error_description)) || au.status));
    }

    const r = await rest(env, "/rest/v1/teachers", {
      method: "POST",
      body: { email, full_name: fullName, department, designation, is_active: true },
      headers: { "Prefer": "return=representation" }
    });
    if ((r.status !== 201 && r.status !== 200) || !r.data || !r.data[0]) {
      return fail(res, 502, "db_error", "Could not create the teacher: " +
        ((r.data && (r.data.message || r.data.hint)) || r.status));
    }
    const teacher = r.data[0];
    if (classIds.length) await replaceAssignments(env, teacher.id, classIds);
    await audit(env, session.email, "admin.teacher_create", email, { classIds });
    return send(res, 200, { ok: true, teacher: Object.assign({}, teacher, { classIds }) });
  }

  /* ---------- update teacher ---------- */
  if (body.action === "update") {
    const id = body.id;
    if (!isUuid(id)) return fail(res, 400, "bad_id", "Invalid teacher id.");
    const patch = { updated_at: new Date().toISOString() };
    if (typeof body.fullName === "string" && cleanText(body.fullName, 120).length >= 2) patch.full_name = cleanText(body.fullName, 120);
    if (typeof body.department === "string") patch.department = cleanText(body.department, 120);
    if (typeof body.designation === "string") patch.designation = cleanText(body.designation, 120);
    if (typeof body.isActive === "boolean") patch.is_active = body.isActive;

    const r = await rest(env, "/rest/v1/teachers?id=eq." + encodeURIComponent(id), {
      method: "PATCH", body: patch, headers: { "Prefer": "return=representation" }
    });
    if (r.status !== 200 || !r.data || !r.data[0]) {
      return fail(res, 404, "not_found", "Teacher not found.");
    }
    if (Array.isArray(body.classIds)) {
      const valid = body.classIds.filter(x => typeof x === "string" && /^[A-Za-z0-9 _-]+$/.test(x)).slice(0, 30);
      await replaceAssignments(env, id, valid);
    }
    await audit(env, session.email, "admin.teacher_update", id, {
      isActive: patch.is_active, classes: Array.isArray(body.classIds) ? body.classIds.length : undefined
    });
    const fresh = await listTeachers(env);
    const teacher = (fresh.rows || []).find(t => t.id === id);
    return send(res, 200, { ok: true, teacher: teacher || null });
  }

  /* ---------- announcement to all active teachers ---------- */
  if (body.action === "announce") {
    const title = cleanText(body.title, 160);
    const text = cleanText(body.text, 1200);
    if (title.length < 3) return fail(res, 400, "bad_title", "Announcement title is required.");
    const tr = await rest(env, "/rest/v1/teachers?is_active=eq.true&select=id");
    if (tr.status !== 200) return fail(res, 502, "db_error", "Could not load teachers.");
    const ids = (tr.data || []).map(t => t.id);
    if (!ids.length) return send(res, 200, { ok: true, sent: 0 });
    const key = "ann:" + Date.now().toString(36);
    const rows = ids.map(tid => ({ teacher_id: tid, dedup_key: key, type: "announcement",
      title, body: text, link: "#notifications", created_at: new Date().toISOString() }));
    const nr = await rest(env, "/rest/v1/teacher_notifications?on_conflict=teacher_id,dedup_key", {
      method: "POST", body: rows,
      headers: { "Prefer": "resolution=ignore-duplicates,return=minimal" }
    });
    if (nr.status < 200 || nr.status >= 300) return fail(res, 502, "db_error", "Could not store the announcement.");
    await audit(env, session.email, "admin.announce", null, { title, recipients: ids.length });
    return send(res, 200, { ok: true, sent: ids.length });
  }

  /* ---------- acknowledge a coordinator alert ---------- */
  if (body.action === "alert_status") {
    const id = body.alertId;
    if (!isUuid(id)) return fail(res, 400, "bad_id", "Invalid alert id.");
    const response = cleanText(body.response || "", 1000);
    const r = await rest(env, "/rest/v1/coordinator_alerts?id=eq." + encodeURIComponent(id), {
      method: "PATCH",
      body: { status: "acknowledged", response, responded_at: new Date().toISOString() },
      headers: { "Prefer": "return=representation" }
    });
    if (r.status !== 200 || !r.data || !r.data[0]) return fail(res, 404, "not_found", "Alert not found.");
    await audit(env, session.email, "admin.alert_ack", id, { response: response.slice(0, 120) });
    return send(res, 200, { ok: true });
  }

  return fail(res, 400, "bad_action", "Unknown action.");
};
