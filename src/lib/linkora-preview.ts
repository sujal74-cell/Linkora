import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { linkoraSessions, type LinkoraState } from "@/db/schema";

export const SESSION_COOKIE = "linkora_preview_session";
export const PAGE_NAMES = new Set([
  "index.html", "login.html", "register.html", "dashboard.html",
  "profile.html", "projects.html", "project-details.html", "create-project.html",
  "matches.html", "applications.html", "workspace.html", "notifications.html",
  "faculty.html", "admin.html", "about.html", "motion-lab.html", "404.html",
]);

const pages = new Map<string, Promise<string>>();

export function readPage(filename: string) {
  if (!PAGE_NAMES.has(filename)) throw new Error("Unknown Linkora page");
  let html = pages.get(filename);
  if (!html) {
    html = readFile(path.join(/* turbopackIgnore: true */ process.cwd(), filename), "utf8");
    pages.set(filename, html);
  }
  return html;
}

export function getSessionId(request: NextRequest) {
  const value = request.cookies.get(SESSION_COOKIE)?.value;
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : randomUUID();
}

export function setSessionCookie(response: NextResponse, request: NextRequest, id: string) {
  response.cookies.set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function readSnapshot(id: string): Promise<{
  state: LinkoraState;
  revision: number;
  updatedAt: Date;
} | null> {
  const [snapshot] = await db
    .select({ state: linkoraSessions.state, revision: linkoraSessions.revision, updatedAt: linkoraSessions.updatedAt })
    .from(linkoraSessions)
    .where(eq(linkoraSessions.id, id))
    .limit(1);
  return snapshot ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isLinkoraState(value: unknown): value is LinkoraState {
  if (!isRecord(value) || !isRecord(value.settings)) return false;
  if (value.user !== null && typeof value.user !== "string") return false;
  const collections = [
    "users", "projects", "applications", "invitations", "notifications", "tasks",
    "milestones", "files", "meetings", "messages", "reports",
  ];
  for (const name of collections) {
    const collection = value[name];
    if (!Array.isArray(collection) || collection.length > 20000 || !collection.every(isRecord)) return false;
  }
  const users = value.users as Record<string, unknown>[];
  if (!users.every((user) => typeof user.id === "string" && typeof user.name === "string" && typeof user.email === "string")) return false;
  if (value.user !== null && !users.some((user) => user.id === value.user)) return false;
  return typeof value.settings.inviteCode === "string";
}

export function isSameOrigin(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0].trim();
    return host === request.headers.get("host") || host === forwardedHost || host === request.nextUrl.host;
  } catch {
    return false;
  }
}
