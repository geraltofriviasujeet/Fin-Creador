import { type Page, expect, test } from "@playwright/test";
import { type InvestmentsView, buildInvestmentsView, fullDate, loadInvestmentsData } from "@fin-creador/api";
import { formatMoney, formatPriceScaled } from "@fin-creador/domain";
import { type Demo, demoClient, seedInvestments } from "./demo-data";
import { createConfirmedUser } from "./demo-user";

// Investments on the phone (13c PR 6) on Expo web at 390px against CI's throwaway local
// Supabase, with a fresh demo user (seedInvestments: a share, a mutual fund, an ETF and a fixed
// deposit, on the fictional instruments CI loads). Figures are checked against the shared view
// read as the same user. the avatar menu's Investments, the Investments screen (All and one type, the
// price with its date), and the holding sheet (search, add, archive, restore). Screenshots (All
// and the add-holding sheet) go to e2e-screenshots.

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

// Expo web keeps other screens mounted under the current one: scope to the visible screen.
const screen = (page: Page) => page.getByTestId("investments-screen");
const inr = (minor: number) => formatMoney(minor, { currency: "INR" });
/** Value headlines (Current value, Worth today) show whole rupees. */
const toast = (page: Page, text: string) => expect(page.getByText(text, { exact: true })).toBeVisible();

async function view(demo: Demo): Promise<InvestmentsView> {
  const r = await loadInvestmentsData(demo.client);
  if (!r.ok) throw new Error("Shared investments loader failed for the demo user");
  return buildInvestmentsView(r.data);
}

test("Investments: from the menu, the screen by type and the holding sheet", async ({ page }) => {
  if (process.env.CI) expect(process.env.MOBILE_E2E_BACKEND, "CI must run these tests against the local Supabase").toBeTruthy();
  const errors = collectErrors(page);
  const { email, password } = await createConfirmedUser("investments");
  const demo = await demoClient(email, password);
  await seedInvestments(demo);
  const before = await view(demo);
  const lotus = before.groups.find((g) => g.instrument.name === "Lotus Test Industries Ltd")!;
  expect(before.groups).toHaveLength(3);
  expect(before.deposits).toHaveLength(1);

  await signIn(page, email, password);
  // 1. Menu → Investments (13e PR 3; the Plan card is gone).
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByRole("button", { name: /^Investments/ }).click();
  await expect(screen(page)).toBeVisible();

  // 2. The screen, All: holdings grouped by type, the FD with maturity, every price with its date.
  for (const heading of ["Shares (1)", "Mutual funds (1)", "ETFs (1)", "Fixed deposits (1)"]) {
    await expect(screen(page).getByRole("heading", { name: heading, exact: true })).toBeVisible();
  }
  await expect(screen(page).getByText(`BSE close ${formatPriceScaled(lotus.instrument.lastPriceScaled)} on ${fullDate(lotus.instrument.priceDate)}`, { exact: true })).toBeVisible();
  await expect(screen(page).getByText(inr(lotus.figures.valueMinor!), { exact: true })).toBeVisible();
  await expect(screen(page).getByText(`Matures ${fullDate(before.deposits[0]!.maturityDate)}`, { exact: false })).toBeVisible();
  await expect(screen(page).getByText(/live/i)).toHaveCount(0);
  await shot(page, "13c-investments-01-all");

  // 3. One type: only its own holdings and totals.
  const types = screen(page).getByRole("tablist", { name: "Investment types" });
  await types.getByRole("tab", { name: "MFs", exact: true }).click();
  await expect(screen(page).getByRole("heading", { name: "Mutual funds (1)", exact: true })).toBeVisible();
  await expect(screen(page).getByRole("heading", { name: "Shares (1)", exact: true })).toHaveCount(0);
  await types.getByRole("tab", { name: "All", exact: true }).click();

  // 4. Add holding: search, choose, enter units and price; the invested amount shows as typed.
  await screen(page).getByRole("button", { name: "Add holding", exact: true }).click();
  await page.getByLabel("Search a fund or share").fill("Harbor");
  await page.getByRole("button", { name: /^Harbor Test Bank Ltd, Share/ }).click();
  await page.getByLabel("Units", { exact: true }).fill("5");
  await page.getByLabel("Buy price per unit (₹)", { exact: true }).fill("450");
  await expect(page.getByText(inr(2_250_00), { exact: true })).toBeVisible();
  await shot(page, "13c-investments-02-add-holding");
  await page.getByRole("button", { name: "Add holding", exact: true }).last().click();
  await toast(page, "Holding added.");
  await expect(screen(page).getByRole("heading", { name: "Shares (2)", exact: true })).toBeVisible();

  // 5. Archive it (it leaves the totals), then restore it from Archived.
  await screen(page).getByRole("button", { name: /^Archive Harbor Test Bank Ltd, 5 units bought/ }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).last().click();
  await toast(page, "Holding archived.");
  await expect(screen(page).getByRole("heading", { name: "Shares (1)", exact: true })).toBeVisible();
  await screen(page).getByRole("button", { name: "Show archived (1)", exact: true }).click();
  await screen(page).getByRole("button", { name: /^Restore Harbor Test Bank Ltd/ }).click();
  await toast(page, "Holding restored.");
  await expect(screen(page).getByRole("heading", { name: "Shares (2)", exact: true })).toBeVisible();

  // 6. Add more (14.8b): 3 more Harbor at ₹500 joins the same holding; then that purchase is deleted.
  await screen(page).getByRole("button", { name: "Add more Harbor Test Bank Ltd", exact: true }).click();
  await expect(page.getByRole("button", { name: "Change Harbor Test Bank Ltd" })).toHaveCount(0);
  await page.getByLabel("Units", { exact: true }).fill("3");
  await page.getByLabel("Buy price per unit (₹)", { exact: true }).fill("500");
  await page.getByRole("button", { name: "Add purchase", exact: true }).click();
  await toast(page, "Holding added.");
  await expect(screen(page).getByRole("heading", { name: "Shares (2)", exact: true })).toBeVisible();
  const third = screen(page).getByRole("button", { name: /^Delete Harbor Test Bank Ltd, 3 units bought/ });
  await expect(third).toHaveCount(1);
  await third.click();
  await page.getByRole("button", { name: "Delete permanently", exact: true }).last().click();
  await toast(page, "Purchase deleted.");
  await expect(third).toHaveCount(0);

  const after = await view(demo);
  expect(after.groups).toHaveLength(4);
  expect(errors).toEqual([]);
});
