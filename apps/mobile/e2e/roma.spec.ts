import { type Page, type Route, expect, test } from "@playwright/test";
import { formatMoney } from "@fin-creador/domain";
import { demoClient, seedNormal } from "./demo-data";
import { createConfirmedUser } from "./demo-user";

// Roma on the phone (13d PR 3) on Expo web at 390px. The app calls the real web route
// (`next start` on localhost:3000 with LLM_PROVIDER=mock and SEARCH_PROVIDER=mock; see
// playwright.config.ts), so a question goes phone → POST /api/ai/chat with the session's
// `Authorization: Bearer` token → the mock provider → the person's records, and back. The
// browser would block that cross-origin call (the route sends no CORS headers, and needs none on
// a phone), so the test passes each request through unchanged with Playwright's own fetch and
// adds the CORS headers to the reply only. Screenshots: the off state, an answer with its table,
// the tab's header (13d PR 4: one title row, no app top bar) and History.

const SHOTS = "e2e-screenshots";
const WEB = /^http:\/\/localhost:3000\/api\/ai\//;

test.skip(!process.env.MOBILE_E2E_BACKEND && !process.env.CI, "Needs the local Supabase and the web server that CI starts (MOBILE_E2E_BACKEND=1).");

type Seen = { method: string; path: string; bearer: boolean; cookie: boolean };

async function passThroughToWeb(page: Page): Promise<Seen[]> {
  const seen: Seen[] = [];
  await page.context().route(WEB, async (route: Route) => {
    const request = route.request();
    const cors = {
      "access-control-allow-origin": new URL(page.url()).origin,
      "access-control-allow-headers": "authorization, content-type, accept",
      "access-control-allow-methods": "GET, POST",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const headers = await request.allHeaders();
    seen.push({ method: request.method(), path: new URL(request.url()).pathname, bearer: /^Bearer \S+\.\S+\.\S+$/.test(headers.authorization ?? ""), cookie: "cookie" in headers });
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...cors } });
  });
  return seen;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("tablist", { name: "Main" })).toBeVisible();
}

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

const tab = (page: Page, name: string) => page.getByRole("tablist", { name: "Main" }).getByRole("tab", { name, exact: true });
// Expo web keeps other screens mounted under the current one: scope to the visible screen.
const roma = (page: Page) => page.getByTestId("roma-screen");

test("Roma is off: the tab explains her and where to turn her on", async ({ page }) => {
  if (process.env.CI) expect(process.env.MOBILE_E2E_BACKEND, "CI must run these tests against the local Supabase").toBeTruthy();
  const seen = await passThroughToWeb(page);
  const { email, password } = await createConfirmedUser("roma-off");
  await signIn(page, email, password);
  await tab(page, "Roma").click();

  const off = roma(page).getByTestId("roma-off");
  await expect(off.getByRole("heading", { name: "Roma is off" })).toBeVisible();
  await expect(off.getByText(/Roma sends your question and summaries of your figures to Anthropic/)).toBeVisible();
  await expect(off.getByRole("button", { name: "Turn on in Settings" })).toBeVisible();
  await expect(roma(page).getByLabel("Your question")).toHaveCount(0);
  expect(seen.some((s) => s.path === "/api/ai/status" && s.bearer && !s.cookie)).toBe(true);
  await shot(page, "roma-off");
});

test("Roma: a question through the real route with the bearer token, the answer and a follow-up chip", async ({ page }) => {
  const seen = await passThroughToWeb(page);
  const { email, password } = await createConfirmedUser("roma-chat");
  const demo = await demoClient(email, password);
  await seedNormal(demo);
  // Turned on as the person would in Settings (their own row, under RLS).
  const { data: auth } = await demo.client.auth.getUser();
  const { error } = await demo.client.from("profiles").update({ roma_enabled: true }).eq("id", auth.user?.id ?? "");
  expect(error).toBeNull();

  await signIn(page, email, password);
  await tab(page, "Roma").click();
  const screen = roma(page);
  await expect(screen.getByText("I’m Roma, your Intelligent Finance Analyst. What do you want to know?")).toBeVisible();
  // One header: Roma's own title row with History, bell and Settings; no app top bar or black +.
  await expect(screen.getByRole("heading", { name: "Roma", exact: true })).toBeVisible();
  await expect(screen.getByRole("button", { name: "History" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add transaction" })).toHaveCount(0);
  await shot(page, "roma-header");
  // Web lookups are on (mock search), so the counter shows.
  await expect(screen.getByTestId("roma-lookups")).toHaveText(/web lookups? left|No web lookups left/);

  const send = screen.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();
  await screen.getByLabel("Your question").fill("What did I spend this month?");
  await send.click();

  // Verdict first, then the working table and the tags. Seeded: one ₹1,200 expense today.
  const spent = formatMoney(120_000, { currency: "INR" }); // as the spending tool writes it
  const answer = screen.getByTestId("roma-answer").first();
  await expect(answer.getByTestId("roma-verdict")).toHaveText(new RegExp(`^You spent ${spent.replace(/[.₹]/g, "\\$&")} from 1 [A-Z][a-z]{2}(?: to \\d{1,2} [A-Z][a-z]{2})? \\d{4}, across 1 expense\\.$`));
  await expect(answer.getByTestId("roma-table")).toContainText(spent);
  await expect(answer.getByText("From your records", { exact: true })).toBeVisible();
  await expect(answer.getByText(/^Informational only, not financial advice\./)).toBeVisible();
  await expect(screen.getByLabel("Your question")).toHaveValue("");

  const asked = seen.filter((s) => s.method === "POST" && s.path === "/api/ai/chat");
  expect(asked).toHaveLength(1);
  expect(asked[0]).toMatchObject({ bearer: true, cookie: false });
  await shot(page, "roma-answer");

  // A follow-up chip asks its question in the same conversation.
  await screen.getByRole("button", { name: "What did I spend last month?" }).click();
  await expect(screen.getByTestId("roma-answer")).toHaveCount(2);
  await expect(screen.getByTestId("roma-answer").nth(1).getByTestId("roma-verdict")).toHaveText(/^You spent .+ from 1 [A-Z][a-z]{2}(?: to \d{1,2} [A-Z][a-z]{2})? \d{4}, across \d+ expenses?\.$/);
  // The asked chip is gone; the one not asked yet stays.
  await expect(screen.getByRole("button", { name: "What did I spend last month?" })).toHaveCount(0);
  await expect(screen.getByRole("button", { name: "Find my entries this month" })).toBeVisible();
  // New chat clears the screen.
  await screen.getByRole("button", { name: "New chat" }).click();
  await expect(screen.getByTestId("roma-answer")).toHaveCount(0);
});

test("Roma History: list past conversations, open one and continue it, delete one, delete all", async ({ page }) => {
  await passThroughToWeb(page);
  const { email, password } = await createConfirmedUser("roma-history");
  const demo = await demoClient(email, password);
  await seedNormal(demo);
  const { data: auth } = await demo.client.auth.getUser();
  const { error } = await demo.client.from("profiles").update({ roma_enabled: true }).eq("id", auth.user?.id ?? "");
  expect(error).toBeNull();

  await signIn(page, email, password);
  await tab(page, "Roma").click();
  const screen = roma(page);
  const history = page.getByTestId("roma-history");

  // Empty to start with.
  await screen.getByRole("button", { name: "History" }).click();
  await expect(history.getByTestId("roma-history-empty")).toBeVisible();
  await page.getByRole("button", { name: "Close History" }).click();

  // Two conversations: one question, then New chat and another.
  await screen.getByRole("button", { name: "What did I spend this month?" }).click();
  await expect(screen.getByTestId("roma-answer")).toHaveCount(1);
  await screen.getByRole("button", { name: "New chat" }).click();
  await screen.getByRole("button", { name: "Find my entries this month" }).click();
  await expect(screen.getByTestId("roma-answer")).toHaveCount(1);
  // The chips sit fully above the composer once the answer is in.
  const chip = screen.getByRole("button", { name: "What did I spend last month?" });
  await expect(chip).toBeInViewport({ ratio: 1 });
  const chipBox = await chip.boundingBox();
  const inputBox = await screen.getByLabel("Your question").boundingBox();
  expect(chipBox && inputBox && chipBox.y + chipBox.height <= inputBox.y).toBe(true);
  await screen.getByRole("button", { name: "New chat" }).click();

  // History lists both, newest first.
  await screen.getByRole("button", { name: "History" }).click();
  const rows = history.getByRole("button", { name: /^Open / });
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveAccessibleName(/^Open Find my entries this month/);
  await shot(page, "roma-history");

  // Open the older one: its question and answer come back, in words, and a new question continues it.
  await rows.nth(1).click();
  await expect(history).toHaveCount(0);
  await expect(screen.getByLabel("You asked: What did I spend this month?")).toBeVisible();
  await expect(screen.getByTestId("roma-verdict").first()).toHaveText(/^You spent .+ from 1 [A-Z][a-z]{2}(?: to \d{1,2} [A-Z][a-z]{2})? \d{4}, across 1 expense\.$/);
  await screen.getByRole("button", { name: "What did I spend last month?" }).click();
  await expect(screen.getByTestId("roma-answer")).toHaveCount(2);
  await screen.getByRole("button", { name: "History" }).click();
  await expect(rows).toHaveCount(2);

  // Delete one (the bin, no confirm): the open conversation goes from the chat too.
  await history.getByRole("button", { name: "Delete What did I spend this month?" }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "Close History" }).click();
  await expect(screen.getByTestId("roma-answer")).toHaveCount(0);

  // Delete all asks first; Cancel keeps them, Delete all removes them.
  await screen.getByRole("button", { name: "History" }).click();
  await history.getByRole("button", { name: "Delete all" }).click();
  await expect(history.getByText("Delete all 1 conversation?")).toBeVisible();
  await history.getByRole("button", { name: "Cancel" }).click();
  await expect(rows).toHaveCount(1);
  await history.getByRole("button", { name: "Delete all" }).click();
  await history.getByRole("button", { name: "Delete all" }).click();
  await expect(history.getByTestId("roma-history-empty")).toBeVisible();
});
