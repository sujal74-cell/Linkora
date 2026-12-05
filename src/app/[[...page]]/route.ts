import { NextRequest, NextResponse } from "next/server";
import {
  getSessionId, PAGE_NAMES, readPage, readSnapshot, SESSION_COOKIE, setSessionCookie,
} from "@/lib/linkora-preview";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ page?: string[] }> },
) {
  const { page = [] } = await params;
  let filename = page.length === 0 ? "index.html" : page.join("/");

  if (page.length === 1 && !filename.endsWith(".html") && PAGE_NAMES.has(`${filename}.html`)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${filename}.html`;
    return NextResponse.redirect(url);
  }

  const found = PAGE_NAMES.has(filename);
  if (!found) filename = "404.html";
  const sessionId = getSessionId(request);
  let snapshot: Awaited<ReturnType<typeof readSnapshot>> = null;

  if (found && request.cookies.has(SESSION_COOKIE)) {
    try {
      snapshot = await readSnapshot(sessionId);
    } catch (error) {
      // Keep the upstream browser-backed demo usable during a storage outage.
      console.error("Linkora preview snapshot unavailable:", error instanceof Error ? error.message : "database error");
    }
  }

  let html = await readPage(filename);
  html = html.replace("<head>", `<head>\n<meta name="linkora-page" content="${filename}">`);
  const payload = JSON.stringify(snapshot)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  const bootstrap = `<script id="linkora-preview-state" type="application/json">${payload}</script>\n<script src="/assets/js/preview-storage.js"></script>\n`;
  html = html.replace('<script src="assets/js/data.js"></script>', `${bootstrap}<script src="assets/js/data.js"></script>`);
  if (!found) html = html.replace("<head>", '<head>\n<base href="/">');

  const response = new NextResponse(html, {
    status: found && filename !== "404.html" ? 200 : 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
  setSessionCookie(response, request, sessionId);
  return response;
}
