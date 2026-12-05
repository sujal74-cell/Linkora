/* POST /api/teacher/auth/verify-otp — verifies the code server-side and issues the session. */
const { handleVerifyOtp } = require("../../_otp");
module.exports = handleVerifyOtp;
