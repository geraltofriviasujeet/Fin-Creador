import { type Page, expect, test } from "@playwright/test";
import { type LoansView, buildLoansView, loadLoansData } from "@fin-creador/api";
import { formatMoney } from "@fin-creador/domain";
import { type Demo, demoClient, seedDues } from "./demo-data";
import { createConfirmedUser } from "./demo-user";

// Card dues, money borrowed and statutory dues on the phone (13c PR 5) on Expo web at 390px
// against CI's throwaway local Supabase, with a fresh demo user (seedDues: HDFC Freedom owing
// ₹12,000, ₹3,000 borrowed from Ravi, a ₹1,000 fine due today; HDFC Bank ₹53,000). Figures are
// checked against the shared loader read as the same user. Pay a card through the shared Pay
// sheet, pay the fine (before → after), repay Ravi, and add a statutory due. Screenshots (the
// Card dues section and the statutory due's Pay sheet) go to e2e-screenshots.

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
// Expo web keeps other screens mounted under the current one: scope to the visible screen.
const loans = (page: Page) => page.getByTestId("loans-screen");
const inr = (minor: number) => formatMoney(minor, { currency: "INR" });
const toast = (page: Page, text: string) => expect(page.getByText(text, { exact: true })).toBeVisible();

async function view(demo: Demo): Promise<LoansView> {
  const r = await loadLoansData(demo.client);
  if (!r.ok) throw new Error("Shared loans loader failed for the demo user");
  return buildLoansView(r.data);
}

test("Card dues, money borrowed and statutory dues: the sections and the shared Pay sheet", async ({ page }) => {
  if (process.env.CI) expect(process.env.MOBILE_E2E_BACKEND, "CI must run these tests against the local Supabase").toBeTruthy();
  const errors = collectErrors(page);
  const { email, password } = await createConfirmedUser("dues");
  const demo = await demoClient(email, password);
  await seedDues(demo);
  const before = await view(demo);
  expect(before.shortTerm?.cards[0]?.owedMinor).toBe(12_000_00);
  expect(before.statutory?.totalDueMinor).toBe(1_000_00);

  await signIn(page, email, password);
  await openFromMenu(page, /^Loans & liabilities/);
  await expect(loans(page)).toBeVisible();
  // Cards and borrowing are one Short-term & operational section, as on the web (13e PR 3).
  await expect(loans(page).getByTestId("short-term").getByText(`Owed ${inr(before.shortTerm!.totalOwedMinor)} · Not in Total available`, { exact: true })).toBeVisible();

  // 1. Card dues: HDFC Freedom owes ₹12,000, 12% of ₹1,00,000 used, no bill yet.
  const cards = loans(page).getByTestId("card-dues");
  await expect(cards.getByText("HDFC Freedom", { exact: true })).toBeVisible();
  await expect(cards.getByText(inr(12_000_00), { exact: true })).toBeVisible();
  await expect(cards.getByText("12% of ₹1,00,000 limit used", { exact: true })).toBeVisible();
  await expect(cards.getByText("No bill yet", { exact: true }).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await cards.screenshot({ path: `${SHOTS}/13c-dues-01-card-dues.png` });

  // 2. Pay the card ₹2,000 from HDFC Bank (no bill: any amount), before → after.
  await cards.getByRole("button", { name: "Pay HDFC Freedom", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pay card", exact: true })).toBeVisible();
  const cardPay = page.getByTestId("card-pay-form");
  await cardPay.getByLabel("Amount", { exact: true }).fill("2000");
  await expect(cardPay.getByLabel(/^Paid from: HDFC Bank, /)).toBeVisible();
  await expect(cardPay.getByLabel(/^Card owed: HDFC Freedom, /)).toBeVisible();
  await cardPay.getByRole("button", { name: "Pay", exact: true }).click();
  await toast(page, "Card payment saved.");
  expect((await view(demo)).shortTerm?.cards[0]?.owedMinor).toBe(10_000_00);

  // 3. The fine: the shared Pay sheet, ₹1,000 prefilled, HDFC Bank before → after.
  const dues = loans(page).getByTestId("statutory-dues");
  await expect(dues.getByText("Fine · Signal jump", { exact: true })).toBeVisible();
  await dues.getByRole("button", { name: "Pay Fine · Signal jump", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Pay", exact: true })).toBeVisible();
  const duePay = page.getByTestId("statutory-pay-form");
  await expect(duePay.getByTestId("pay-total")).toHaveText(inr(1_000_00));
  await expect(duePay.getByLabel(/^Still due: Fine · Signal jump, /)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/13c-dues-02-statutory-pay.png` });
  await duePay.getByRole("button", { name: "Paid", exact: true }).click();
  await toast(page, "Payment saved.");
  const paid = (await view(demo)).statutory?.dues[0];
  expect(paid?.state).toBe("paid");
  expect(paid?.leftMinor).toBe(0);

  // 4. Repay Ravi the ₹3,000 in full.
  const borrowed = loans(page).getByTestId("money-borrowed");
  await expect(borrowed.getByText("Friends · Bike repair", { exact: true })).toBeVisible();
  await borrowed.getByRole("button", { name: "Repay Ravi", exact: true }).click();
  const repay = page.getByTestId("repay-form");
  await expect(repay.getByTestId("pay-total")).toHaveText(inr(3_000_00));
  await repay.getByRole("button", { name: "Paid", exact: true }).click();
  await toast(page, "Repayment saved.");
  expect((await view(demo)).shortTerm?.borrowings[0]?.owedMinor).toBe(0);

  // 5. Add a statutory due: property tax ₹2,500.
  await dues.getByRole("button", { name: "Add due", exact: true }).click();
  const form = page.getByTestId("statutory-form");
  await form.getByRole("radio", { name: "Other statutory due" }).click();
  await form.getByLabel("What it is", { exact: true }).fill("Property tax");
  await form.getByLabel("Amount", { exact: true }).fill("2500");
  await form.getByRole("button", { name: "Add due", exact: true }).click();
  await toast(page, "Due added.");
  const after = await view(demo);
  expect(after.statutory?.dues.map((d) => d.name).sort()).toEqual(["Fine · Signal jump", "Property tax"]);
  expect(after.statutory?.totalDueMinor).toBe(2_500_00);

  expect(errors).toEqual([]);
});
