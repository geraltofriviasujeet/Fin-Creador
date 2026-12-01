import { type Page, expect, test } from "@playwright/test";
import { type LendingsData, loadLendings } from "@fin-creador/api";
import { formatMoney } from "@fin-creador/domain";
import { type Demo, demoClient, seedLent } from "./demo-data";
import { createConfirmedUser } from "./demo-user";

// Money lent on the phone (13c PR 4b) on Expo web at 390px against CI's throwaway local
// Supabase, with a fresh demo user (seedLent: ₹5,000 lent to Rahul from HDFC Bank today, back
// today; HDFC Bank ₹45,000, Cash ₹500). Figures are checked against the shared loader read as
// the same user. Home's Due back and the bell, Due soon on Loans & liabilities, the Owed to you section and
// its sheets (Lend with the shortfall, Received the rest, Won't get it back and Undo), Activity's
// lent entries, and that a lent account never shows in an account picker. Screenshots (the
// section and the Lend sheet) go to e2e-screenshots.

const SHOTS = "e2e-screenshots";
const DEV_SERVER_SOCKET = /^WebSocket connection to 'ws:\/\/127\.0\.0\.1:\d+\/(hot|message)' failed/;
const BLOCKED = /Failed to load resource|net::ERR_/;

test.skip(!process.env.MOBILE_E2E_BACKEND && !process.env.CI, "Needs the local Supabase that CI starts (MOBILE_E2E_BACKEND=1).");

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error" || DEV_SERVER_SOCKET.test(m.text()) || BLOCKED.test(m.text())) return;
    errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("tablist", { name: "Main" })).toBeVisible();
}

// Loans & liabilities and Investments open from Home's avatar menu (13e PR 3; they were under Plan).
async function openFromMenu(page: Page, row: RegExp) {
  await page.getByRole("tablist", { name: "Main" }).getByRole("tab", { name: "Home", exact: true }).click();
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: row }).click();
}
const tab = (page: Page, name: string) => page.getByRole("tablist", { name: "Main" }).getByRole("tab", { name, exact: true });
// Expo web keeps other screens mounted under the current one: scope to the visible screen.
const loans = (page: Page) => page.getByTestId("loans-screen");
const owed = (page: Page) => loans(page).getByTestId("owed-to-you");
const inr = (minor: number) => formatMoney(minor, { currency: "INR" });
const toast = (page: Page, text: string) => expect(page.getByText(text, { exact: true })).toBeVisible();

async function lent(demo: Demo): Promise<LendingsData> {
  const r = await loadLendings(demo.client);
  if (!r.ok) throw new Error("Shared lendings loader failed for the demo user");
  return r.data;
}
const lendingOf = (v: LendingsData, person: string) => v.lendings.find((l) => l.person === person)!;

test("Money lent: Due back, the bell, Owed to you and its sheets, Activity, and no lent account in pickers", async ({ page }) => {
  if (process.env.CI) expect(process.env.MOBILE_E2E_BACKEND, "CI must run these tests against the local Supabase").toBeTruthy();
  const errors = collectErrors(page);
  const { email, password } = await createConfirmedUser("lent");
  const demo = await demoClient(email, password);
  await seedLent(demo);
  const before = await lent(demo);
  expect(before.owedToYouMinor).toBe(5_000_00);

  await signIn(page, email, password);

  // 1. Home: Rahul is due back today, listed under the bills (never subtracted).
  const dueBack = page.getByTestId("due-back");
  await expect(dueBack.getByText("Money lent, due back · not counted in Safe to spend", { exact: true })).toBeVisible();
  await expect(dueBack.getByText("Rahul", { exact: true })).toBeVisible();
  await expect(dueBack.getByText("Due back", { exact: true })).toBeVisible();

  // The bell: "Money lent" due today opens Received money for Rahul.
  await page.getByRole("button", { name: "Notifications, 1 due", exact: true }).click();
  await page.getByRole("button", { name: /^Rahul, Money lent/ }).click();
  await expect(page.getByRole("heading", { name: "Received money from Rahul", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  // 2. Menu → Loans & liabilities; Due soon lists Rahul with Received money.
  await openFromMenu(page, /^Loans & liabilities/);
  await expect(loans(page)).toBeVisible();
  await expect(loans(page).getByTestId("due-soon").getByRole("button", { name: "Received money from Rahul", exact: true })).toBeVisible();

  // 3. Owed to you: Rahul due today, still owed ₹5,000.
  await expect(owed(page).getByText(inr(5_000_00), { exact: true }).first()).toBeVisible();
  await expect(owed(page).getByText("Due today", { exact: true })).toBeVisible();
  await expect(owed(page).getByText("Not in Total available; counted in net worth", { exact: true })).toBeVisible();
  await owed(page).screenshot({ path: `${SHOTS}/13c-lent-01-owed-to-you.png` });

  // 4. Lend money to Priya: Cash can't cover ₹2,000 (Lend anyway); from HDFC Bank it can.
  await owed(page).getByRole("button", { name: "Lend money", exact: true }).click();
  const form = page.getByTestId("lend-form");
  await expect(page.getByRole("heading", { name: "Lend money", exact: true })).toBeVisible();
  await form.getByLabel("Lent to", { exact: true }).fill("Priya");
  await form.getByLabel("Amount", { exact: true }).fill("2000");
  await expect(form.getByRole("button", { name: `Lent from: HDFC Bank · ${inr(45_000_00)}`, exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/13c-lent-02-lend-sheet.png` });
  await form.getByRole("button", { name: /^Lent from: / }).click();
  // Only bank, cash and other accounts: never Rahul's lent account.
  await expect(page.getByRole("button", { name: /^Rahul · / })).toHaveCount(0);
  await page.getByRole("button", { name: `Cash · ${inr(500_00)}`, exact: true }).click();
  await expect(form.getByText(`You need ${inr(1_500_00)} more in Cash to lend this.`, { exact: true })).toBeVisible();
  await expect(form.getByRole("button", { name: "Lend anyway", exact: true })).toBeVisible();
  await form.getByRole("button", { name: /^Lent from: / }).click();
  await page.getByRole("button", { name: `HDFC Bank · ${inr(45_000_00)}`, exact: true }).click();
  await form.getByRole("button", { name: "Lend money", exact: true }).click();
  await toast(page, "Money lent saved.");
  expect(lendingOf(await lent(demo), "Priya").owedMinor).toBe(2_000_00);
  await expect(owed(page).getByText("Priya", { exact: true })).toBeVisible();

  // 5. Rahul pays it all back: Received the rest → Settled.
  await owed(page).getByRole("button", { name: "Received money from Rahul", exact: true }).click();
  await page.getByRole("button", { name: `Received the rest (${inr(5_000_00)})`, exact: true }).click();
  await page.getByRole("button", { name: "Received the rest", exact: true }).click();
  await toast(page, "Settled: Rahul has paid it all back.");
  expect(lendingOf(await lent(demo), "Rahul").status).toBe("settled");

  // 6. Priya: "Won't get it back", then the undo.
  await owed(page).getByRole("button", { name: /^Priya, / }).click();
  await owed(page).getByRole("button", { name: "Won't get it back from Priya", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Won't get it back?", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Won't get it back", exact: true }).click();
  await toast(page, "Marked \"won't get it back\". It now counts as spending.");
  expect(lendingOf(await lent(demo), "Priya").status).toBe("written_off");
  await owed(page).getByRole("button", { name: "Show settled and written off (2)", exact: true }).click();
  await owed(page).getByRole("button", { name: "Undo \"won't get it back\" for Priya", exact: true }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await toast(page, "Undone: it's owed to you again.");
  expect(lendingOf(await lent(demo), "Priya").owedMinor).toBe(2_000_00);
  await page.goBack();

  // 7. Activity: the lending reads "HDFC Bank → Priya (lent)" and changes only from Money lent.
  await tab(page, "Activity").click();
  const activity = page.getByTestId("activity-screen");
  await activity.getByRole("button", { name: /HDFC Bank → Priya \(lent\)/ }).first().click();
  await expect(page.getByText("Money lent entries change only from Money lent on Loans & liabilities.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Change in Money lent", exact: true }).click();
  await expect(loans(page)).toBeVisible();
  await page.goBack();

  // 8. Add a transfer: neither picker offers a lent account.
  await tab(page, "Home").click();
  await page.getByRole("button", { name: "Transfer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add transfer", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^From: / }).click();
  await expect(page.getByRole("radio", { name: /^HDFC Bank, balance/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Rahul|Priya|\(lent\)/ })).toHaveCount(0);
  await page.getByRole("radio", { name: /^HDFC Bank, balance/ }).click();
  await expect(page.getByRole("radiogroup", { name: "From", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "To: choose an account", exact: true }).click();
  await expect(page.getByRole("radio", { name: /^Cash, balance/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Rahul|Priya|\(lent\)/ })).toHaveCount(0);

  expect(errors).toEqual([]);
});
