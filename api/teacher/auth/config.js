/* GET /api/teacher/auth/config — public, non-secret bootstrap for the login page.
   Reveals only: whether the backend is configured and which env var names are missing. */
const { readEnv, send, method, adminEmailConfigured } = require("../../_lib");

module.exports = async (req, res) => {
  if (!method(req, res, ["GET"])) return;
  const env = readEnv();
  return send(res, 200, {
    teacherConfigured: env.teacherReady,
    adminConfigured: env.adminReady,
    missing: env.missing,
    adminMissing: env.adminReady ? [] : (adminEmailConfigured() ? env.missing : env.missing.concat(["ADMIN_EMAILS"])),
    otp: { expiresIn: 300, resendAfter: 45, maxAttempts: 5 }
  });
};
