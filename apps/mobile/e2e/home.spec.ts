import { type Page, expect, test } from "@playwright/test";
import { AFTER_BILLS_LINE, heroText, shortWarnings } from "@fin-creador/api";
import { formatAmount } from "../src/components/ds/logic";
import { type Demo, demoClient, expectedHome, noIncomeDailyMinor, seedLimit, seedNormal, seedOverdue, seedPaise, seedShort } from "./demo-data";
import { createConfirmedUser } from "./demo-user";
import { stubRomaOff } from "./roma-stub";

// Sprint 13a PR 4: Home on Expo web at 390px against CI's throwaway local Supabase, with a fresh
// demo user per test and demo figures only. The figures on screen are checked against the
// shared loader read as the same user, and against the fixed demo arithmetic.
const SHOTS = "e2e-screenshots";
const SUPABASE = /^https?:\/\/(127\.0\.0\.1|localhost):54321\//;
const DEV_SERVER_SOCKET = /^WebSocket connection to 'ws:\/\/127\.0\.0\.1:\d+\/(hot|message)' failed/;
// Requests we block or fail on purpose show up as console errors.
const BLOCKED = /Failed to load resource|net::ERR_|status of 500/;

test.skip(!process.env.MOBILE_E2E_BACKEND && !process.env.CI, "Needs the local Supabase that CI starts (MOBILE_E2E_BACKEND=1).");

function collectErrors(page: Page, { allowBlocked = false } = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error" || DEV_SERVER_SOCKET.test(m.text())) return;
    if (allowBlocked && BLOCKED.test(m.text())) return;
    errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function newUser(label: string, seed?: (demo: Demo) => Promise<void>) {
  const { email, password } = await createConfirmedUser(label);
  const demo = await demoClient(email, password);
  if (seed) await seed(demo);
  return { email, password, demo };
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("tablist", { name: "Main" })).toBeVisible();
}

const greeting = (page: Page) => page.getByRole("heading", { name: /^Good (morning|afternoon|evening)/ });
const tab = (page: Page, name: string) => page.getByRole("tablist", { name: "Main" }).getByRole("tab", { name, exact: true });
const money = (minor: number) => formatAmount(minor).text;
/** The Safe to spend card opens its details: the explanation, the three figures, the limit button (13e PR 2). */
const openDetails = (page: Page) => page.getByTestId("safe-to-spend").click();
const closeDetails = (page: Page) => page.getByRole("button", { name: "Close Safe to spend today", exact: true }).click();

/** The whole Home in one picture (Expo web scrolls inside the page, so make the page tall). */
async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.setViewportSize({ width: 390, height: 2000 });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  await page.setViewportSize({ width: 390, height: 844 });
}

test("Home shows the demo user's Safe to spend, Coming up, Where it went and Your money", async ({ page }) => {
  if (process.env.CI) expect(process.env.MOBILE_E2E_BACKEND, "CI must run these tests against the local Supabase").toBeTruthy();
  const errors = collectErrors(page);
  await stubRomaOff(page); // the Roma tab is opened below (roma-stub.ts)
  const { email, password, demo } = await newUser("home", (d) => seedNormal(d));
  const home = await expectedHome(demo);
  const hero = heroText(home);

  // The fixed demo arithmetic, through the shared loader (final rule: goal saving is shown, not
  // subtracted): (₹42,000 − ₹3,000 bills) ÷ 8 days.
  expect(home.safe.nextIncomeDate).not.toBeNull();
  expect(hero.amountMinor).toBe(4_875_00);
  expect(hero.lines).toEqual([AFTER_BILLS_LINE, "₹3,675 left today"]);
  expect(hero.figures.map((f) => f.minor)).toEqual([42_000_00, 3_000_00, 5_000_00]);

  await signIn(page, email, password);
  await expect(greeting(page)).toHaveText(/^Good (morning|afternoon|evening), Demo$/);
  await expect(page.getByLabel(hero.label)).toBeVisible();
  await expect(page.getByText(money(hero.amountMinor), { exact: true }).first()).toBeVisible();
  await expect(page.getByText(hero.cardSuffix, { exact: true })).toBeVisible();
  await expect(page.getByText("₹3,675 left today", { exact: true })).toBeVisible();
  await expect(page.getByText("₹1,200 spent today", { exact: true })).toBeVisible();
  // The explanation and the figures are in the details sheet, not on the card.
  await expect(page.getByText(AFTER_BILLS_LINE, { exact: true })).toHaveCount(0);
  await openDetails(page);
  await expect(page.getByText(AFTER_BILLS_LINE, { exact: true })).toBeVisible();
  await expect(page.getByLabel("Money left with you: ₹42,000, before today's spending")).toBeVisible();
  await expect(page.getByLabel("Bills: ₹3,000")).toBeVisible();
  await expect(page.getByLabel("Goals: ₹5,000")).toBeVisible();
  await expect(page.getByRole("button", { name: "Set a daily limit", exact: true })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/13e-home-safe-details.png` });
  await closeDetails(page);

  // Coming up: both bills, soonest first, with the account; Where it went: food with its budget.
  await expect(page.getByLabel(/^Electricity, \d{1,2} [A-Z][a-z]{2} · HDFC Bank, Money out, ₹2,400$/)).toBeVisible();
  await expect(page.getByLabel(/^Phone, \d{1,2} [A-Z][a-z]{2} · HDFC Bank, Money out, ₹600$/)).toBeVisible();
  await expect(page.getByLabel("Food & dining, ₹1,200")).toBeVisible();
  await expect(page.getByText("Spent this month")).toBeVisible();
  await expect(page.getByText("Total available")).toBeVisible();
  await expect(page.getByLabel("HDFC Bank, ₹37,300")).toBeVisible();
  await expect(page.getByLabel("Cash, ₹3,500")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask Roma" })).toBeVisible();
  await shot(page, "13a-home-normal");

  // At 390×844, scrolled to the end, the last card is fully clear of the raised ＋, by about
  // 24px (not a large empty gap).
  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, 10_000);
  await expect(async () => {
    const last = await page.getByRole("button", { name: "Ask Roma" }).boundingBox();
    const add = await page.getByRole("button", { name: "Add an entry" }).boundingBox();
    expect(last && add).toBeTruthy();
    const gap = add!.y - (last!.y + last!.height);
    expect(gap).toBeGreaterThanOrEqual(20);
    expect(gap).toBeLessThanOrEqual(28);
  }).toPass();
  await page.screenshot({ path: `${SHOTS}/13a-home-scrolled-end.png` });

  // Quick actions open the existing sheet on the right type; Import UPI says it is on the web for now.
  await page.getByRole("button", { name: "Income", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add income", exact: true })).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add transfer", exact: true })).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Import UPI" }).click();
  await expect(page.getByText("Import UPI is on the web for now", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close Import UPI", exact: true }).click();
  await expect(page.getByText("Import UPI is on the web for now", { exact: true })).toHaveCount(0);

  // Ask Roma opens the Roma tab.
  await page.getByRole("button", { name: "Ask Roma" }).click();
  await expect(tab(page, "Roma")).toHaveAttribute("aria-selected", "true");

  expect(errors).toEqual([]);
});

test("paise: the EMI row and Bills round the same way, so the rows add up", async ({ page }) => {
  const errors = collectErrors(page);
  const { email, password, demo } = await newUser("paise", seedPaise);
  const home = await expectedHome(demo);
  const hero = heroText(home);
  expect(home.safe.billsMinor).toBe(14_423_40); // exact
  expect(hero.figures.map((f) => f.minor)).toEqual([42_000_00, 14_424_00, 5_000_00]);
  expect(hero.amountMinor).toBe(3_447_00);

  await signIn(page, email, password);
  await openDetails(page);
  await expect(page.getByLabel("Bills: ₹14,424")).toBeVisible();
  await closeDetails(page);
  await expect(page.getByLabel(/^Education EMI, \d{1,2} [A-Z][a-z]{2} · HDFC Bank, Money out, ₹11,424$/)).toBeVisible();
  await expect(page.getByLabel(/^Electricity, .*, Money out, ₹2,400$/)).toBeVisible();
  await expect(page.getByLabel(/^Phone, .*, Money out, ₹600$/)).toBeVisible();
  await shot(page, "13a-home-paise");
  expect(errors).toEqual([]);
});

test("short: ₹0 a day, the shortfall before payday and the account named", async ({ page }) => {
  const errors = collectErrors(page);
  const { email, password, demo } = await newUser("short", seedShort);
  const home = await expectedHome(demo);
  const hero = heroText(home);
  expect(hero.amountMinor).toBe(0);
  expect(hero.lines[0]).toMatch(/^₹3,000 short before \d{1,2} [A-Z][a-z]{2} in HDFC Bank$/);
  const [warning] = shortWarnings(home);
  expect(warning).toMatch(/^Rent on \d{1,2} [A-Z][a-z]{2} leaves you ₹3,000 short in HDFC Bank$/);

  await signIn(page, email, password);
  await expect(page.getByText(hero.lines[0]!, { exact: true })).toBeVisible();
  // The shortfall is in the warning colour for the forest card, not lime.
  await expect(page.getByText(hero.lines[0]!, { exact: true })).toHaveCSS("color", "rgb(255, 168, 148)");
  await expect(page.getByRole("alert", { name: `Warning: ${warning}` })).toBeVisible();
  await shot(page, "13a-home-short");
  expect(errors).toEqual([]);
});

test("overdue: an unpaid bill past its date is subtracted and listed first in Coming up as Overdue", async ({ page }) => {
  const errors = collectErrors(page);
  const { email, password, demo } = await newUser("overdue", seedOverdue);
  const home = await expectedHome(demo);
  const hero = heroText(home);
  // (₹42,000 − ₹4,000 bills, ₹1,000 of them overdue) ÷ 8 days.
  expect(home.safe.overdueMinor).toBe(1_000_00);
  expect(hero.amountMinor).toBe(4_750_00);
  expect(hero.figures.map((f) => f.minor)).toEqual([42_000_00, 4_000_00, 5_000_00]);
  expect(home.comingUp[0]).toMatchObject({ name: "Internet", overdue: true });
  expect(home.comingUp.filter((b) => b.overdue)).toHaveLength(1);

  await signIn(page, email, password);
  await expect(page.getByLabel(hero.label)).toBeVisible();
  await expect(page.getByText("₹3,550 left today", { exact: true })).toBeVisible();
  await openDetails(page);
  await expect(page.getByLabel("Bills: ₹4,000")).toBeVisible();
  await closeDetails(page);
  // First row of Coming up, with the label in text (not colour alone). Next month's internet
  // (about 27 days ahead) is in Coming up's 30 days too, but not overdue and not before payday.
  const rows = page.getByLabel(/^(Internet|Electricity|Phone), \d{1,2} [A-Z][a-z]{2} · HDFC Bank, /);
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toHaveAttribute("aria-label", /^Internet, \d{1,2} [A-Z][a-z]{2} · HDFC Bank, Overdue, Money out, ₹1,000$/);
  await expect(page.getByText("Overdue", { exact: true })).toBeVisible();
  // Red on peach, as the web's Overdue badge (not the lavender neutral tag).
  await expect(page.getByText("Overdue", { exact: true })).toHaveCSS("color", "rgb(154, 70, 54)");
  await shot(page, "13a-home-overdue");
  expect(errors).toEqual([]);
});

test("no income date: a daily figure to the month's end, with no income-date prompt", async ({ page }) => {
  const errors = collectErrors(page);
  const { email, password, demo } = await newUser("no-income", (d) => seedNormal(d, { income: false }));
  const hero = heroText(await expectedHome(demo));
  expect(hero.title).toBe("Safe to spend today");
  // (₹42,000 − the bills due by month end) ÷ days left in the month; goals not subtracted.
  expect(hero.amountMinor).toBe(noIncomeDailyMinor(demo.today));

  await signIn(page, email, password);
  await expect(page.getByLabel(hero.label)).toBeVisible();
  await expect(page.getByText(hero.cardSuffix, { exact: true })).toBeVisible();
  await expect(page.getByText("Money left this month", { exact: true })).toHaveCount(0);
  await shot(page, "13a-home-no-income-date");

  // Income is added when it arrives, at the user's choice: no prompt to set a date.
  await expect(page.getByText(/income date|your income arrives/i)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a new user sees the first-run state with Add an account and Add expense", async ({ page }) => {
  const errors = collectErrors(page);
  const { email, password } = await newUser("empty");
  await signIn(page, email, password);
  await expect(page.getByRole("heading", { name: "Start with an account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add expense" })).toBeVisible();
  await shot(page, "13a-home-empty");
  await page.getByRole("button", { name: "Add an account" }).click();
  await expect(page.getByRole("heading", { name: "Add bank account", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("error: a server failure shows Retry, and Retry loads Home", async ({ page }) => {
  const errors = collectErrors(page, { allowBlocked: true });
  const { email, password } = await newUser("error", (d) => seedNormal(d));
  await signIn(page, email, password);
  await expect(page.getByText("Safe to spend today", { exact: true })).toBeVisible();

  // Every database request fails (the auth server still answers): a reload shows the error.
  await page.route(/\/rest\/v1\//, (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"demo failure"}' }));
  await page.reload();
  await expect(page.getByRole("heading", { name: "We couldn't load Home" })).toBeVisible();
  await page.unroute(/\/rest\/v1\//);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Safe to spend today", { exact: true })).toBeVisible();
  expect(errors.filter((e) => !BLOCKED.test(e))).toEqual([]);
});

test("offline: keeps what was loaded with the time; a cold start offline shows Try again", async ({ page }) => {
  const errors = collectErrors(page, { allowBlocked: true });
  const { email, password } = await newUser("offline", (d) => seedNormal(d));
  // A controllable clock: Home reloads on focus only when it is over 30 s old (lib/data-changed.ts).
  await page.clock.install();
  await signIn(page, email, password);
  await expect(page.getByText("₹3,675 left today", { exact: true })).toBeVisible();

  // Network to the backend blocked; coming back to Home over 30 s later refreshes it.
  await page.route(SUPABASE, (route) => route.abort("internetdisconnected"));
  await tab(page, "Activity").click();
  await page.clock.fastForward("00:31");
  await tab(page, "Home").click();
  const banner = page.getByRole("alert", { name: /^You're offline\. Showing what was loaded at \d{1,2}:\d{2} (AM|PM)\.$/ });
  await expect(banner).toBeVisible();
  await expect(page.getByText("₹3,675 left today", { exact: true })).toBeVisible();
  await shot(page, "13a-home-offline");

  // Cold start offline (the session is still in the tab): nothing to show, Try again.
  await page.reload();
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await page.unroute(SUPABASE);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("₹3,675 left today", { exact: true })).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect(errors.filter((e) => !BLOCKED.test(e))).toEqual([]);
});

test("daily spend limit: '₹800 left of your ₹2,000 daily limit' with the spent bar", async ({ page }) => {
  const errors = collectErrors(page);
  const { email, password, demo } = await newUser("limit", seedLimit);
  const home = await expectedHome(demo);
  const hero = heroText(home);
  // ₹14,000 a week set today: ₹2,000 a day; ₹1,200 spent today.
  expect(home.limit?.today.dailyMinor).toBe(2_000_00);
  expect(hero.amountMinor).toBe(800_00);
  expect(hero.suffix).toBe("left of your ₹2,000 daily limit");
  expect(hero.lines).toEqual([]);
  expect(hero.figures.map((f) => f.minor)).toEqual([42_000_00, 3_000_00, 5_000_00]);

  // The phone's limit card (14.1): the big ₹800, its words, and the money left under the bar.
  expect(hero.limitCard).toMatchObject({ state: "left", amountMinor: 800_00, text: "left of your ₹2,000 daily limit" });

  await signIn(page, email, password);
  await expect(page.getByLabel(hero.limitCard!.label)).toBeVisible();
  await expect(page.getByText(hero.limitCard!.text, { exact: true })).toBeVisible();
  await expect(page.getByText("₹1,200 spent today", { exact: true })).toBeVisible();
  await expect(page.getByText(hero.limitCard!.moneyLeftLine, { exact: true })).toBeVisible();
  await expect(page.getByText(AFTER_BILLS_LINE, { exact: true })).toHaveCount(0);
  await shot(page, "pre13b-home-spend-limit");
  expect(errors).toEqual([]);
});

test("avatar menu: Accounts, Recurring and Settings open, coming soon items say so, Sign out", async ({ page }) => {
  const errors = collectErrors(page);
  const { email, password } = await newUser("menu", (d) => seedNormal(d));
  await signIn(page, email, password);
  await expect(greeting(page)).toBeVisible();

  const menu = async () => {
    await page.getByRole("button", { name: "Profile menu" }).click();
    await expect(page.getByRole("heading", { name: "Menu" })).toBeVisible();
  };

  // Income and Recurring: one title each (the stack header), not two.
  await menu();
  await page.getByRole("button", { name: /^Accounts and income/ }).click();
  await expect(page.getByRole("heading", { name: "Income", exact: true })).toHaveCount(1);
  await page.goBack();
  await menu();
  await page.getByRole("button", { name: /^Recurring/ }).click();
  await expect(page.getByRole("heading", { name: "Recurring", exact: true })).toHaveCount(1);
  await page.goBack();

  // Loans & liabilities and Net worth (13e PR 3; they were under Plan).
  await menu();
  await page.getByRole("button", { name: /^Loans & liabilities/ }).click();
  await expect(page.getByTestId("loans-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Loans & liabilities", exact: true })).toHaveCount(1);
  await page.goBack();
  await menu();
  await page.getByRole("button", { name: /^Net worth/ }).click();
  await expect(page.getByTestId("net-worth-screen").getByText("What you own minus what you owe, today.", { exact: true })).toBeVisible();
  await page.goBack();

  await menu();
  await page.getByRole("button", { name: /^Investments/ }).click();
  await expect(page.getByTestId("investments-screen")).toBeVisible();
  await page.goBack();
  await menu();
  await page.getByRole("button", { name: /^Reports/ }).click();
  await expect(page.getByText("Reports is coming in a later update.")).toBeVisible();

  await menu();
  await page.getByRole("button", { name: /^Settings/ }).click();
  // The Settings screen's own Sign out (the menu sheet is portalled outside #root while it slides away).
  await expect(page.locator("#root").getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await page.goBack();

  // The bell: same reminders as the web (none for this user).
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByText("Nothing due today or tomorrow.")).toBeVisible();
  await page.getByRole("button", { name: "Close Due soon" }).click();

  // Sign out asks first (14.4). Cancel just closes the confirm: no reload, still signed in, menu as it was.
  await menu();
  await page.evaluate(() => ((window as unknown as { __loaded: boolean }).__loaded = true));
  const asked: string[] = [];
  page.once("dialog", (d) => {
    asked.push(d.message());
    void d.dismiss();
  });
  await page.getByRole("button", { name: /^Sign out/ }).click();
  expect(asked).toEqual(["Sign out of FinCreador?"]);
  await expect(page.getByRole("heading", { name: "Menu" })).toBeVisible();
  await expect(greeting(page)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded)).toBe(true);

  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: /^Sign out/ }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(errors).toEqual([]);
});
