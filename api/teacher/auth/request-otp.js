/* POST /api/teacher/auth/request-otp — sends a 6-digit code to an AUTHORIZED email only. */
const { handleRequestOtp } = require("../../_otp");
module.exports = handleRequestOtp;
