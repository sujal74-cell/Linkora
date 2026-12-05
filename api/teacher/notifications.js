/* GET  /api/teacher/notifications            → materialised notification feed + unread count
   POST /api/teacher/notifications           → {action:'read', id} | {action:'read_all'} */
const {
  teacherContext, send, fail, method, readBody, requireOrigin
} = require("../_lib");
const { loadScope, todayISO } = require("../_data");
const { materialize, markRead, markAllRead } = require("../_notify");

module.exports = async (req, res) => {
  if (req.method === "POST") {
    if (!requireOrigin(req, res)) return;
    const ctx = await teacherContext(req, res);
    if (!ctx) return;
    const body = await readBody(req);
    if (!body) return fail(res, 400, "bad_json", "Invalid JSON body.");
    if (body.action === "read_all") {
      const ok = await markAllRead(ctx.env, ctx.teacher.id);
      if (!ok) return fail(res, 502, "db_error", "Could not update notifications.");
      return send(res, 200, { ok: true });
    }
    if (body.action === "read" && typeof body.id === "string") {
      const ok = await markRead(ctx.env, ctx.teacher.id, body.id);
      if (!ok) return fail(res, 404, "not_found", "Notification not found.");
      return send(res, 200, { ok: true });
    }
    return fail(res, 400, "bad_action", "Use action 'read' with an id, or 'read_all'.");
  }

  if (!method(req, res, ["GET"])) return;
  const ctx = await teacherContext(req, res);
  if (!ctx) return;
  const { env, classIds, teacher } = ctx;
  const today = todayISO();

  const scope = await loadScope(env, classIds);
  if (scope.error) return fail(res, 502, "db_error", scope.error);

  const result = await materialize(env, teacher.id, scope, today);
  if (result.error) return fail(res, 502, "db_error", result.error);

  const unreadOnly = req.query && req.query.unread === "1";
  const items = unreadOnly ? result.items.filter(n => !n.read_at) : result.items;
  return send(res, 200, { notifications: items, unread: result.unread, total: result.items.length });
};
