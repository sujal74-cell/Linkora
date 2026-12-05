import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const baseURL = process.env.PREVIEW_TEST_URL || "http://127.0.0.1:3000";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const errors = [];
const failedAssets = [];
const watch = (page) => {
  page.on("pageerror", (error) => errors.push({ url: page.url(), message: error.message }));
  page.on("response", (response) => {
    if (response.status() >= 400 && response.url().includes("/assets/")) failedAssets.push(response.url());
  });
};
const goto = (page, route) => page.goto(route, { waitUntil: "domcontentloaded" });
const sync = (page) => page.evaluate(() => window.LinkoraStorage.flush());

try {
  await mkdir("artifacts", { recursive: true });
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  watch(page);

  await goto(page, "/");
  await page.locator("#splash").waitFor({ state: "detached", timeout: 10000 });
  await expect(page.locator("h1")).toContainText("ONE LINK AWAY");
  await page.screenshot({ path: "artifacts/linkora-home-desktop.png" });
  console.log("PASS original landing page and assets");

  await page.getByRole("link", { name: "Log in", exact: true }).first().click();
  await page.getByRole("button", { name: "Explore demo workspace" }).click();
  await page.waitForURL("**/dashboard.html", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#greet")).toContainText("Aarav");
  await sync(page);
  let snapshot = await (await context.request.get("/api/state")).json();
  expect(snapshot.state.user).toBe("u1");
  expect(snapshot.state.projects).toHaveLength(6);
  await page.screenshot({ path: "artifacts/linkora-dashboard-desktop.png" });
  console.log("PASS demo sign-in and database persistence");

  for (const route of [
    "projects.html", "matches.html", "applications.html", "workspace.html",
    "notifications.html", "faculty.html", "admin.html", "profile.html",
    "create-project.html", "project-details.html?id=p1", "about.html",
  ]) {
    const response = await goto(page, `/${route}`);
    expect(response.status()).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
  }
  console.log("PASS all application pages");

  await goto(page, "/create-project.html");
  await page.locator("#c-title").fill("Preview collaboration lab");
  await page.locator("#c-tagline").fill("A test workspace for the Linkora preview");
  await page.locator("#c-problem").fill("Bring classmates together to build a shared collaborative laboratory scheduler.");
  await page.locator("#c-timeline").fill("8 weeks");
  await page.locator("#c-deadline").fill("2027-06-01");
  await page.getByRole("button", { name: "+ Add role", exact: true }).click();
  await page.getByRole("button", { name: "Publish project", exact: true }).click();
  await page.waitForURL("**/projects.html", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Search projects, problems, domains…").fill("Preview collaboration lab");
  await expect(page.locator("#grid")).toContainText("Preview collaboration lab");
  await expect(page.locator("#grid h3")).toHaveCount(1);
  await sync(page);
  snapshot = await (await context.request.get("/api/state")).json();
  const project = snapshot.state.projects.find((item) => item.title === "Preview collaboration lab");
  expect(project).toBeTruthy();
  console.log("PASS project publishing and discovery search");

  await goto(page, `/workspace.html?p=${project.id}`);
  await page.locator("#w-input").fill("The preview workspace is connected.");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator("#w-chat")).toContainText("The preview workspace is connected.");
  await page.locator('button[data-tab="w-p-tasks"]').click();
  await page.locator("#w-task").fill("Review the preview build");
  await page.locator('button[onclick="addTask()"]').click();
  await expect(page.locator(".ktask").filter({ hasText: "Review the preview build" })).toBeVisible();
  await page.locator(".ktask").filter({ hasText: "Review the preview build" }).click();
  await sync(page);
  snapshot = await (await context.request.get("/api/state")).json();
  expect(snapshot.state.tasks.find((item) => item.title === "Review the preview build").state).toBe("doing");
  expect(snapshot.state.messages.some((item) => item.text === "The preview workspace is connected.")).toBe(true);
  console.log("PASS workspace chat, task creation, and task transitions");

  await goto(page, "/profile.html");
  await page.locator("#p-bio").fill("Testing the Linkora preview database backup.");
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded" }),
    page.locator('button[onclick="saveProfile()"]').click(),
  ]);
  await expect(page.locator("#p-bio")).toHaveValue("Testing the Linkora preview database backup.");
  await sync(page);
  await page.evaluate(() => {
    localStorage.removeItem("linkora_db_v2");
    localStorage.removeItem("linkora_preview_revision");
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#p-bio")).toHaveValue("Testing the Linkora preview database backup.");
  console.log("PASS profile save and restore from PostgreSQL");

  snapshot = await (await context.request.get("/api/state")).json();
  const oldState = structuredClone(snapshot.state);
  oldState.users.find((user) => user.id === "u1").bio = "An outdated save";
  expect((await context.request.put("/api/state", { data: { state: oldState, revision: snapshot.revision - 1 } })).status()).toBe(200);
  const current = await (await context.request.get("/api/state")).json();
  expect(current.state.users.find((user) => user.id === "u1").bio).toBe("Testing the Linkora preview database backup.");
  expect((await context.request.put("/api/state", { data: { state: {}, revision: 1 } })).status()).toBe(400);
  expect((await context.request.put("/api/state", { headers: { Origin: "https://example.invalid" }, data: snapshot })).status()).toBe(403);
  console.log("PASS stale-save protection and API input/origin checks");

  await page.setViewportSize({ width: 390, height: 844 });
  await goto(page, "/");
  await page.locator("#splash").waitFor({ state: "detached" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "artifacts/linkora-home-mobile.png" });
  await goto(page, "/dashboard.html");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "artifacts/linkora-dashboard-mobile.png" });
  await page.locator(".sb-mob-btn").click();
  await expect(page.locator("body")).toHaveClass(/sb-open/);
  await page.locator("#lk-sidebar a").filter({ hasText: "Discover" }).click();
  await page.waitForURL("**/projects.html", { waitUntil: "domcontentloaded" });
  console.log("PASS mobile layouts and sidebar navigation");

  const isolated = await browser.newContext({ baseURL });
  expect((await (await isolated.request.get("/api/state")).json()).state).toBeNull();
  const guest = await isolated.newPage();
  watch(guest);
  await goto(guest, "/matches.html");
  await guest.waitForURL("**/login.html?next=matches.html", { waitUntil: "domcontentloaded" });
  await guest.locator('input[name="id"]').fill("220701");
  await guest.locator('input[name="password"]').fill("preview123");
  await guest.getByRole("button", { name: "Log in", exact: true }).click();
  await guest.waitForURL("**/matches.html", { waitUntil: "domcontentloaded" });
  console.log("PASS browser isolation, protected routes, and credential demo login");

  const registration = await browser.newContext({ baseURL });
  const register = await registration.newPage();
  watch(register);
  await goto(register, "/register.html");
  await register.locator('input[name="roll"]').fill("1269999");
  await register.locator('input[name="name"]').fill("Preview Student");
  await register.locator('input[name="email"]').fill("preview.student@pccoepune.org");
  await register.locator('select[name="cls"]').selectOption("COMP-J");
  await register.locator('select[name="year"]').selectOption("First Year");
  await register.locator('input[name="code"]').fill("LINKORA-2026");
  await register.locator('input[name="password"]').fill("preview123");
  await register.locator('input[name="confirm"]').fill("preview123");
  await register.locator('input[name="terms"]').check();
  await register.getByRole("button", { name: "Create my account" }).click();
  await register.waitForURL("**/profile.html", { waitUntil: "domcontentloaded" });
  await expect(register.locator("#p-name")).toHaveValue("Preview Student");
  await sync(register);
  const registered = await (await registration.request.get("/api/state")).json();
  expect(registered.state.users.some((user) => user.name === "Preview Student")).toBe(true);
  console.log("PASS demonstration registration and profile setup");

  const missing = await goto(page, "/this-page-does-not-exist");
  expect(missing.status()).toBe(404);
  expect(errors).toEqual([]);
  expect(failedAssets).toEqual([]);
  console.log("PASS custom 404, no JavaScript errors, no missing assets");
  console.log("All preview interaction checks passed.");
} finally {
  await browser.close();
}
