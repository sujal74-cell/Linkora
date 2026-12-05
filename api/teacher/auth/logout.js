/* POST /api/teacher/auth/logout — revokes the browser session cookie.
   Same handler as session.js: POST clears the cookie (+ audit), GET returns the session. */
module.exports = require("./session");
