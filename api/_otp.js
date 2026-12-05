/* ============================================================
   LINKORA — Email OTP flow (shared by teacher & admin portals)
   Not a deployed endpoint (underscore prefix).
   Rules enforced here, server-side only:
   - OTP is sent ONLY after the email is authorized
     (active teacher record, or an address listed in ADMIN_EMAILS)
   - resend cooldown, hourly cap, 5-minute expiry, 5 wrong attempts
   - OTP is verified against Supabase Auth (GoTrue) on the backend
   - a signed HttpOnly session cookie is issued only after BOTH
     (a) Supabase OTP verification and (b) account authorization
   ============================================================ */
const {
  readEnv, send, fail, readBody, method, requireOrigin,
  validateEmail, normEmail, cleanText,
  evaluateOtpSend, evaluateOtpVerify, isAdminEmail,
  issueSession, rest, sb, OTP_TTL_SEC, OTP_COOLDOWN_SEC, OTP_MAX_ATTEMPTS
} = require("./_lib");

async function audit(env, actor, action, target, meta) {
  try {
    await rest(env, "/rest/v1/audit_logs", {
      method: "POST",
      body: { actor, action, target: target || null, meta: meta || {} },
      headers: { "Prefer": "return=minimal" }
    });
  } catch (e) { /* audit must never break the flow */ }
}

function authorize(email, portal, env) {
  if (portal === "admin") {
    return isAdminEmail(env, email)
      ? { ok: true, role: "admin", name: "Administrator" }
      : { ok: false, code: "unregistered",
          message: "This email is not listed as an authorized administrator (ADMIN_EMAILS)." };
  }
  return { ok: false, code: "bad_portal", message: "Unknown portal." };
}

async function authorizeTeacher(email, env) {
  const r = await rest(env, "/rest/v1/teachers?email=eq." + encodeURIComponent(email) +
    "&is_active=eq.true&select=id,full_name,department,designation,email");
  if (r.status !== 200) {
    return { ok: false, code: "db_error", message: "Could not verify the teacher record. Check SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY and run the database migration." };
  }
  const row = r.data && r.data[0];
  if (!row) {
    return { ok: false, code: "unregistered",
      message: "This email is not registered as an active, authorized teacher. Ask your administrator to add you from the Admin Portal." };
  }
  return { ok: true, role: "teacher", teacher: row };
}

async function getOtpMeta(env, email) {
  const r = await rest(env, "/rest/v1/auth_otp_meta?email=eq." + encodeURIComponent(email) + "&select=*");
  return (r.status === 200 && r.data && r.data[0]) || null;
}
async function putOtpMeta(env, email, portal, meta) {
  await rest(env, "/rest/v1/auth_otp_meta?on_conflict=email", {
    method: "POST",
    body: Object.assign({ email, portal }, meta),
    headers: { "Prefer": "resolution=merge-duplicates,return=minimal" }
  });
}
async function deleteOtpMeta(env, email) {
  await rest(env, "/rest/v1/auth_otp_meta?email=eq." + encodeURIComponent(email), {
    method: "DELETE", headers: { "Prefer": "return=minimal" }
  });
}

/* ---------- POST /api/teacher/auth/request-otp ---------- */
async function handleRequestOtp(req, res) {
  if (!method(req, res, ["POST"])) return;
  if (!requireOrigin(req, res)) return;
  const env = readEnv();
  if (!env.teacherReady) return fail(res, 503, "not_configured",
    "Backend not configured. Set these environment variables: " + env.missing.join(", "),
    { missing: env.missing });

  const body = await readBody(req);
  if (!body) return fail(res, 400, "bad_json", "Invalid JSON body.");
  const portal = body.portal === "admin" ? "admin" : "teacher";
  if (portal === "admin" && !env.adminReady) {
    return fail(res, 503, "admin_not_configured",
      "Admin Portal sign-in is disabled. Set the ADMIN_EMAILS environment variable.",
      { missing: ["ADMIN_EMAILS"] });
  }
  const email = normEmail(body.email);
  if (!validateEmail(email)) return fail(res, 400, "bad_email", "Enter a valid email address.");

  /* 1. Authorization check BEFORE any OTP is created or sent. */
  let authz;
  if (portal === "teacher") authz = await authorizeTeacher(email, env);
  else authz = authorize(email, portal, env);
  if (!authz.ok) return fail(res, 403, authz.code, authz.message);

  /* 2. Cooldown / hourly cap. */
  const meta = await getOtpMeta(env, email);
  const gate = evaluateOtpSend(meta, Date.now());
  if (!gate.allowed) {
    return fail(res, 429, gate.reason === "hour_cap" ? "hour_cap" : "cooldown",
      gate.reason === "hour_cap"
        ? "OTP request limit reached for this hour. Try again later."
        : "Please wait " + gate.retryAfter + " seconds before requesting another code.",
      { retryAfter: gate.retryAfter });
  }

  /* 3. Make sure a Supabase Auth user exists for this address (teacher/admin only). */
  const created = await sb(env, "/auth/v1/admin/users", {
    method: "POST", body: { email, email_confirm: true }
  });
  if (created.status !== 200 && created.status !== 201 && created.status !== 422) {
    /* 422 = email_exists (fine). Anything else → stop, never send an OTP we can't verify. */
    return fail(res, 502, "otp_provider_error",
      "Could not prepare the sign-in code. Supabase Auth responded: " +
      ((created.data && (created.data.message || created.data.error_description)) || created.status));
  }

  /* 4. Send the six-digit OTP through Supabase Auth. */
  const sent = await sb(env, "/auth/v1/otp", {
    method: "POST",
    body: {
      email,
      create_user: false,
      shouldCreateUser: false,
      data: { portal, app: "linkora-teacher-portal" }
    }
  });
  if (sent.status === 429) {
    return fail(res, 429, "cooldown", "Too many code requests. Please try again in a few minutes.", { retryAfter: 60 });
  }
  if (sent.status < 200 || sent.status >= 300) {
    return fail(res, 502, "otp_provider_error",
      "Could not send the code. Supabase Auth responded: " +
      ((sent.data && (sent.data.message || sent.data.error_description)) || sent.status) +
      " — check the Auth → Providers → Email settings in Supabase.");
  }

  /* 5. Record OTP lifecycle metadata (cooldown / expiry / attempts). */
  const now = Date.now();
  const sameHour = meta && meta.hour_start && (now - Date.parse(meta.hour_start)) < 60 * 60 * 1000;
  await putOtpMeta(env, email, portal, {
    sent_at: new Date(now).toISOString(),
    expires_at: new Date(now + OTP_TTL_SEC * 1000).toISOString(),
    attempts: 0,
    hour_start: sameHour ? meta.hour_start : new Date(now).toISOString(),
    sent_this_hour: sameHour ? (meta.sent_this_hour || 0) + 1 : 1
  });
  await audit(env, email, "otp.requested", portal, { portal });

  return send(res, 200, {
    ok: true, portal, email,
    resendAfter: OTP_COOLDOWN_SEC,
    expiresIn: OTP_TTL_SEC,
    message: "If this email belongs to an authorized " +
      (portal === "admin" ? "administrator" : "teacher") + " account, a 6-digit code has been sent."
  });
}

/* ---------- POST /api/teacher/auth/verify-otp ---------- */
async function handleVerifyOtp(req, res) {
  if (!method(req, res, ["POST"])) return;
  if (!requireOrigin(req, res)) return;
  const env = readEnv();
  if (!env.teacherReady) return fail(res, 503, "not_configured",
    "Backend not configured. Set these environment variables: " + env.missing.join(", "),
    { missing: env.missing });

  const body = await readBody(req);
  if (!body) return fail(res, 400, "bad_json", "Invalid JSON body.");
  const portal = body.portal === "admin" ? "admin" : "teacher";
  const email = normEmail(body.email);
  const code = String(body.code === undefined || body.code === null ? "" : body.code).trim();
  if (!validateEmail(email)) return fail(res, 400, "bad_email", "Enter a valid email address.");
  if (!/^\d{6}$/.test(code)) return fail(res, 400, "bad_code", "Enter the 6-digit code.");

  /* 1. OTP lifecycle gate (cooldown meta must exist → user requested a code). */
  const meta = await getOtpMeta(env, email);
  if (!meta || meta.portal !== portal) {
    return fail(res, 400, "no_otp_requested", "No code was requested for this email. Request a new one.");
  }
  const gate = evaluateOtpVerify(meta, Date.now());
  if (!gate.ok) {
    await deleteOtpMeta(env, email);
    if (gate.reason === "too_many_attempts") {
      return fail(res, 429, "too_many_attempts",
        "Too many incorrect attempts. The code was invalidated — request a new one.");
    }
    if (gate.reason === "expired") {
      return fail(res, 400, "otp_expired", "This code has expired. Request a new one.");
    }
    return fail(res, 400, "no_otp_requested", "No code was requested for this email. Request a new one.");
  }

  /* 2. Verify the six-digit code against Supabase Auth (backend, never the browser). */
  const verified = await sb(env, "/auth/v1/verify", {
    method: "POST",
    body: { type: "email", email, token: code }
  });
  if (verified.status < 200 || verified.status >= 300) {
    const msg = String((verified.data && (verified.data.msg || verified.data.message || verified.data.error_description)) || "");
    if (/expired/i.test(msg)) {
      await deleteOtpMeta(env, email);
      return fail(res, 400, "otp_expired", "This code has expired. Request a new one.");
    }
    /* Wrong code → count the attempt; after OTP_MAX_ATTEMPTS the code is voided. */
    const attempts = (meta.attempts || 0) + 1;
    const voided = attempts >= OTP_MAX_ATTEMPTS;
    await putOtpMeta(env, email, portal, {
      sent_at: meta.sent_at, hour_start: meta.hour_start,
      sent_this_hour: meta.sent_this_hour, attempts,
      expires_at: voided ? new Date(Date.now()).toISOString() : meta.expires_at
    });
    if (voided) {
      return fail(res, 429, "too_many_attempts",
        "Too many incorrect attempts. The code was invalidated — request a new one.");
    }
    return fail(res, 401, "otp_invalid",
      "Invalid code. " + (OTP_MAX_ATTEMPTS - attempts) + " attempt(s) remaining before this code is voided.",
      { attemptsLeft: OTP_MAX_ATTEMPTS - attempts });
  }

  /* 3. Re-check authorization BEFORE issuing any session. */
  let role, name, sub = email, teacherRow = null;
  if (portal === "teacher") {
    const authz = await authorizeTeacher(email, env);
    if (!authz.ok) {
      await deleteOtpMeta(env, email);
      return fail(res, 403, authz.code, authz.message);
    }
    role = "teacher"; teacherRow = authz.teacher; name = authz.teacher.full_name; sub = authz.teacher.id;
    if (verified.data.user && verified.data.user.id && teacherRow.auth_user_id !== verified.data.user.id) {
      await rest(env, "/rest/v1/teachers?id=eq." + encodeURIComponent(teacherRow.id), {
        method: "PATCH",
        body: { auth_user_id: verified.data.user.id, updated_at: new Date().toISOString() },
        headers: { "Prefer": "return=minimal" }
      });
    }
  } else {
    const authz = authorize(email, "admin", env);
    if (!authz.ok) {
      await deleteOtpMeta(env, email);
      return fail(res, 403, authz.code, authz.message);
    }
    role = "admin"; name = authz.name;
  }

  /* 4. Success → signed HttpOnly session cookie (12 h) + audit + cleanup. */
  issueSession(req, res, { role, sub, email, name });
  await deleteOtpMeta(env, email);
  await audit(env, email, "otp.verified", role, { portal, role });

  const payload = { ok: true, role, email, name,
    redirect: role === "teacher" ? "/teacher-dashboard.html" : "/admin.html" };
  if (teacherRow) {
    payload.teacher = {
      id: teacherRow.id, full_name: teacherRow.full_name, email: teacherRow.email,
      department: teacherRow.department || "", designation: teacherRow.designation || ""
    };
  }
  return send(res, 200, payload);
}

module.exports = { handleRequestOtp, handleVerifyOtp, audit };
