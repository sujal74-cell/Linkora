import { sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { linkoraSessions } from "@/db/schema";
import {
  getSessionId, isLinkoraState, isSameOrigin, readSnapshot, setSessionCookie,
} from "@/lib/linkora-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 2 * 1024 * 1024;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: NextRequest) {
  if (!isSameOrigin(request)) return json({ error: "Cross-origin access is not allowed." }, 403);
  const sessionId = getSessionId(request);
  try {
    const snapshot = await readSnapshot(sessionId);
    const response = json(snapshot ?? { state: null, revision: 0, updatedAt: null });
    setSessionCookie(response, request, sessionId);
    return response;
  } catch (error) {
    console.error("Linkora storage read failed:", error instanceof Error ? error.message : "database error");
    return json({ error: "Preview storage is temporarily unavailable. Your browser copy is safe." }, 503);
  }
}

async function save(request: NextRequest) {
  if (!isSameOrigin(request)) return json({ error: "Cross-origin updates are not allowed." }, 403);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return json({ error: "Send an application/json request." }, 415);
  }
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) {
    return json({ error: "The workspace exceeds the 2 MB preview limit." }, 413);
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > MAX_BYTES) return json({ error: "The workspace is too large." }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid workspace." }, 400);
  const { state, revision } = body as Record<string, unknown>;
  if (!isLinkoraState(state) || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision <= 0) {
    return json({ error: "The workspace or revision is invalid." }, 400);
  }

  const sessionId = getSessionId(request);
  try {
    await db.insert(linkoraSessions)
      .values({ id: sessionId, state, revision })
      .onConflictDoUpdate({
        target: linkoraSessions.id,
        set: { state, revision, updatedAt: new Date() },
        // A navigation beacon must never overwrite a more recent save.
        setWhere: sql`${linkoraSessions.revision} <= ${revision}`,
      });
    const response = json({ ok: true, revision });
    setSessionCookie(response, request, sessionId);
    return response;
  } catch (error) {
    console.error("Linkora storage write failed:", error instanceof Error ? error.message : "database error");
    return json({ error: "Could not sync the workspace. Your changes are still saved in this browser." }, 503);
  }
}

export const PUT = save;
// sendBeacon uses POST to finish pending saves when a page is closed.
export const POST = save;
