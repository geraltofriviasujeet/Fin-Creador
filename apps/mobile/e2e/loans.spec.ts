import { type Page, expect, test } from "@playwright/test";
import { type LoansView, buildLoansView, fullDate, loadLoansData } from "@fin-creador/api";
import { formatMoney } from "@fin-creador/domain";
import { type Demo, demoClient, seedLoans } from "./demo-data";
import { createConfirmedUser } from "./demo-user";

// Loans & liabilities on the phone (13c PR 4a; the web's five sections from 13e PR 3) on Expo web at 390px against CI's throwaway local
// Supabase, with a fresh demo user (seedLoans: a car loan due today and a laptop loan, HDFC Bank
// ₹50,000 and Cash ₹500). Figures are checked against the shared loader read as the same user.
// The sections and Due soon, the list, the Pay sheet (before → after, the shortfall with Pay
// anyway, paying), the loan screen (Will pay later, edit and void a payment, edit with review),
// then add, archive and delete a loan. Screenshots (list and Pay sheet) go to e2e-screenshots.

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

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

// Loans & liabilities and Investments open from Home's avatar menu (13e PR 3; they were under Plan).
async function openFromMenu(page: Page, row: RegExp) {
  await page.getByRole("tablist", { name: "Main" }).getByRole("tab", { name: "Home", exact: true }).click();
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: row }).click();
}
// Expo web keeps other screens mounted under the current one: scope to the visible screen.
const loans = (page: Page) => page.getByTestId("loans-screen");
const loanScreen = (page: Page) => page.getByTestId("loan-screen");
const inr = (minor: number) => formatMoney(minor, { currency: "INR" });

async function view(demo: Demo): Promise<LoansView> {
  const r = await loadLoansData(demo.client);
  if (!r.ok) throw new Error("Shared loans loader failed for the demo user");
  return buildLoansView(r.data);
}
const loanNamed = (v: LoansView, name: string) => [...v.loans, ...v.archived].find((l) => l.name === name)!;

test("Loans & liabilities: the sections, the list, the Pay sheet, the loan screen and the loan sheets", async ({ page }) => {
  if (process.env.CI) expect(process.env.MOBILE_E2E_BACKEND, "CI must run these tests against the local Supabase").toBeTruthy();
  const errors = collectErrors(page);
  const { email, password } = await createConfirmedUser("loans");
  const demo = await demoClient(email, password);
  await seedLoans(demo);
  const before = await view(demo);
  const car = loanNamed(before, "Car loan");
  const next = car.next!;
  expect(car.outstandingMinor).toBe(4_50_000_00);
  expect(next.dueDate).toBe(demo.today);
  const total = next.split!.totalMinor;
  const principal = next.split!.principalMinor;

  await signIn(page, email, password);
  await openFromMenu(page, /^Loans & liabilities/);
  await expect(loans(page)).toBeVisible();

  // 1. The web's five sections in its order (13e PR 3); Due soon lists the car loan's EMI with Pay.
  const order = ["Due soon", "Long-term liabilities", "Short-term & operational liabilities", "Statutory & legal liabilities", "Money lent · Owed to you"];
  // allInnerTexts doesn't wait: poll until the loaded sections are listed.
  await expect
    .poll(async () => (await loans(page).getByRole("heading").allInnerTexts()).filter((h) => order.includes(h)))
    .toEqual(order);
  const dueSoon = loans(page).getByTestId("due-soon");
  await expect(dueSoon.getByText(`${next.label} · due ${fullDate(demo.today)}`, { exact: true })).toBeVisible();
  await expect(dueSoon.getByRole("button", { name: `Pay ${next.label} of Car loan`, exact: true })).toBeVisible();
  await expect(loans(page).getByTestId("long-term").getByText(`Outstanding ${inr(before.longTermOutstandingMinor)} · Loans are not in Total available`, { exact: true })).toBeVisible();

  // 2. The list: owed, the next EMI with Pay, the status in words and the EMIs paid bar.
  await expect(loans(page).getByText(inr(4_50_000_00), { exact: true })).toBeVisible();
  await expect(loans(page).getByText(inr(30_000_00), { exact: true })).toBeVisible();
  // The car loan's status; other seeded loans can also be Due, depending on the day of the month.
  await expect(loans(page).getByRole("button", { name: /^Car loan\b/ }).getByText("Due", { exact: true })).toBeVisible();
  await expect(loans(page).getByRole("progressbar", { name: /^Car loan: 0 of \d+ EMIs paid$/ })).toBeVisible();
  await shot(page, "13e-loans-liabilities");

  // 3. Pay sheet: the split from the schedule, the account and the loan before → after.
  await loans(page).getByTestId("long-term").getByRole("button", { name: `Pay ${next.label} of Car loan` }).click();
  await expect(page.getByRole("heading", { name: `${next.label}, due ${fullDate(demo.today)}`, exact: true })).toBeVisible();
  await expect(page.getByTestId("pay-total")).toHaveText(inr(total));
  await expect(page.getByLabel(/^Paid from: HDFC Bank, /)).toBeVisible();
  await expect(page.getByLabel(/^Loan owed: Car loan, /)).toBeVisible();
  await shot(page, "13c-loans-02-pay-sheet");

  // Cash can't cover it: the warning and Pay anyway; HDFC Bank can.
  await page.getByRole("button", { name: /^Paid from: HDFC Bank/ }).click();
  await page.getByRole("button", { name: /^Cash · / }).click();
  await expect(page.getByText(`You need ${inr(total - 500_00)} more in Cash to pay this EMI.`, { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay anyway", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Paid from: Cash/ }).click();
  await page.getByRole("button", { name: /^HDFC Bank · / }).click();
  await page.getByRole("button", { name: "Mark as paid", exact: true }).click();
  await expect(page.getByText("EMI paid.", { exact: true })).toBeVisible();
  const paid = loanNamed(await view(demo), "Car loan");
  expect(paid.outstandingMinor).toBe(4_50_000_00 - principal);
  await expect(loans(page).getByText(inr(paid.outstandingMinor), { exact: true })).toBeVisible();

  // 4. The loan screen: Will pay later on the next EMI.
  await loans(page).getByRole("button", { name: /^Car loan/ }).click();
  await expect(loanScreen(page)).toBeVisible();
  await expect(loanScreen(page).getByText("State Bank of India", { exact: true })).toBeVisible();
  await expect(loanScreen(page).getByText("9% fixed", { exact: true })).toBeVisible();
  const second = paid.next!;
  await loanScreen(page).getByRole("button", { name: `Will pay ${second.label} of Car loan later` }).click();
  await expect(page.getByRole("tab", { name: "Will pay later", exact: true })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Save plan", exact: true }).click();
  await expect(page.getByText("Planned.", { exact: true })).toBeVisible();
  await expect(loanScreen(page).getByText(`Planned for ${fullDate(demo.today)} from HDFC Bank`, { exact: true })).toBeVisible();

  // Edit the payment (fees added), then void it: the EMI is pending again.
  await loanScreen(page).getByRole("button", { name: /^Show schedule/ }).click();
  await loanScreen(page).getByRole("button", { name: `Edit payment for ${next.label}` }).click();
  await expect(page.getByRole("heading", { name: `Edit payment for ${next.label}`, exact: true })).toBeVisible();
  await page.getByLabel("Fees (optional)", { exact: true }).fill("100");
  await expect(page.getByTestId("pay-total")).toHaveText(inr(total + 100_00));
  await page.getByRole("button", { name: "Save payment", exact: true }).click();
  await expect(page.getByText("Payment saved.", { exact: true })).toBeVisible();
  await loanScreen(page).getByRole("button", { name: `Void payment for ${next.label}` }).click();
  await expect(page.getByRole("heading", { name: `Void the payment for ${next.label}?`, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Void payment", exact: true }).click();
  await expect(page.getByText("Payment voided.", { exact: true })).toBeVisible();
  const voided = loanNamed(await view(demo), "Car loan");
  expect(voided.outstandingMinor).toBe(4_50_000_00);
  expect(voided.hasPayments).toBe(false);

  // Edit the loan: reviewed before saving (owed before → after), then saved.
  await loanScreen(page).getByRole("button", { name: "Edit Car loan" }).click();
  await page.getByLabel("Nickname (optional)", { exact: true }).fill("Family car");
  await page.getByRole("button", { name: "Review changes", exact: true }).click();
  await expect(page.getByText("Check before saving", { exact: true })).toBeVisible();
  await expect(page.getByText(`Owed now ${inr(4_50_000_00)} → ${inr(4_50_000_00)}`, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("Loan saved.", { exact: true })).toBeVisible();
  await expect(loanScreen(page).getByText(inr(4_50_000_00), { exact: true }).first()).toBeVisible();
  await page.goBack();

  // 5. Add a loan in two steps, then archive it and delete it permanently.
  await loans(page).getByRole("button", { name: "Add loan", exact: true }).click();
  const form = page.getByTestId("loan-form");
  await form.getByRole("button", { name: "Personal loan", exact: true }).click();
  await form.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Lender", { exact: true }).fill("HDFC Bank");
  await page.getByLabel("Nickname (optional)", { exact: true }).fill("Wedding");
  await page.getByLabel("Sanctioned amount", { exact: true }).fill("200000");
  await page.getByLabel("Amount taken", { exact: true }).fill("200000");
  await page.getByLabel("Interest rate (% a year)", { exact: true }).fill("12");
  await page.getByLabel("Tenure (months)", { exact: true }).fill("24");
  await page.getByLabel("Owed today", { exact: true }).fill("200000");
  await page.getByLabel("EMIs left", { exact: true }).fill("24");
  await expect(page.getByText(/^Interest ₹[\d,.]+ · last EMI /)).toBeVisible();
  await form.getByRole("button", { name: "Add loan", exact: true }).click();
  await expect(page.getByText("Loan added.", { exact: true })).toBeVisible();
  await expect(loans(page).getByText(inr(2_00_000_00), { exact: true })).toBeVisible();

  await loans(page).getByRole("button", { name: /^Wedding/ }).click();
  await loanScreen(page).getByRole("button", { name: "Archive Wedding" }).click();
  await expect(page.getByRole("heading", { name: "Archive Wedding?", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByText("Loan archived.", { exact: true })).toBeVisible();
  await page.goBack();
  await loans(page).getByRole("button", { name: "Show archived (1)" }).click();
  await loans(page).getByRole("button", { name: "Delete Wedding permanently" }).click();
  await expect(page.getByRole("heading", { name: "Delete Wedding permanently?", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Delete permanently", exact: true }).click();
  await expect(page.getByText("Loan deleted.", { exact: true })).toBeVisible();
  const after = await view(demo);
  expect([...after.loans, ...after.archived].map((l) => l.name).sort()).toEqual(["Family car", "Laptop"]);

  expect(errors).toEqual([]);
});
