import { type Page, expect, test } from "@playwright/test";
import { createConfirmedUser } from "./demo-user";
import { stubRomaOff } from "./roma-stub";

// Sprint 13a: the signed-in app on Expo web at 390px, against CI's throwaway local Supabase.
// A fresh demo user per run (no real data). Covers the tab shell (Home · Activity · ＋ · Plan ·
// Roma), the ＋ opening Add, and the old screens staying reachable until their part of
// Sprint 13 replaces them.
const SHOTS = "e2e-screenshots";
const DEV_SERVER_SOCKET = /^WebSocket connection to 'ws:\/\/127\.0\.0\.1:\d+\/(hot|message)' failed/;
const HAS_BACKEND = !!process.env.MOBILE_E2E_BACKEND;

// In CI the backend is always there; locally (no Docker on the dev Mac) these tests skip.
test.skip(!HAS_BACKEND && !process.env.CI, "Needs the local Supabase that CI starts (MOBILE_E2E_BACKEND=1).");

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !DEV_SERVER_SOCKET.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  return errors;
}

async function signIn(page: Page) {
  const { email, password } = await createConfirmedUser("shell");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("tablist", { name: "Main" })).toBeVisible();
}

const GREETING = /^Good (morning|afternoon|evening)/;
const tab = (page: Page, name: string) => page.getByRole("tablist", { name: "Main" }).getByRole("tab", { name, exact: true });

// Expo web keeps tabs you've left mounted and stacked under the current one (phones detach
// them), and their content still matches locators. Scope to the screen whose page heading
// is `heading`: its nearest ancestor that also holds the header's Settings button.
const screen = (page: Page, heading: string) =>
  page.getByRole("heading", { name: heading, exact: true }).locator("xpath=ancestor::div[.//*[@aria-label='Settings']][1]");

test("tab shell: four tabs and the raised ＋, each tab opens its screen", async ({ page }) => {
  if (process.env.CI) expect(HAS_BACKEND, "CI must run these tests against the local Supabase").toBe(true);
  const errors = collectErrors(page);
  await stubRomaOff(page); // the Roma tab is opened below (roma-stub.ts)
  await signIn(page);

  await expect(page.getByRole("tablist", { name: "Main" }).getByRole("tab")).toHaveCount(4);
  await expect(tab(page, "Home")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: GREETING })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/13a-home-shell.png` });

  const screens: [string, string | RegExp][] = [
    ["Activity", "Activity"],
    ["Goals", "Goals"],
    ["Roma", "Roma"],
    ["Home", GREETING],
  ];
  for (const [name, heading] of screens) {
    await tab(page, name).click();
    await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("heading", { name: heading, exact: typeof heading === "string" })).toBeVisible();
    for (const other of ["Home", "Activity", "Goals", "Roma"].filter((n) => n !== name)) {
      await expect(tab(page, other)).toHaveAttribute("aria-selected", "false");
    }
  }

  // ＋ opens the existing add sheet on Expense; closing it returns to the same tab.
  await page.getByRole("button", { name: "Add an entry" }).click();
  await expect(page.getByRole("heading", { name: "Add expense", exact: true })).toBeVisible();
  await page.goBack();
  await expect(tab(page, "Home")).toHaveAttribute("aria-selected", "true");

  expect(errors).toEqual([]);
});

test("Settings and Sign out stay reachable from the Goals tab", async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page);

  // Home reaches Income, Loans & liabilities, Net worth, Recurring, Investments and Settings
  // through the avatar menu (home.spec.ts; 13e PR 3).
  await tab(page, "Goals").click();

  // The Goals tab's sections and the bell load; let them finish first, or a session check
  // still in flight when Sign out ends the session comes back 403 (logged as a console error).
  await page.waitForLoadState("networkidle");

  // Settings is one tap from every tab's header; Sign out is on it.
  await screen(page, "Goals").getByRole("button", { name: "Settings" }).click();
  // Opening Settings reloads the Goals tab's sections and the bell again (they lose focus); the same wait.
  await page.waitForLoadState("networkidle");
  // Nothing may fail while signed in.
  expect(errors).toEqual([]);
  // Sign out asks first (14.4): Cancel keeps Settings as it was (no reload); Sign out signs out.
  await page.evaluate(() => ((window as unknown as { __loaded: boolean }).__loaded = true));
  page.once("dialog", (d) => void d.dismiss());
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __loaded?: boolean }).__loaded)).toBe(true);
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  // A reload still in flight when the session ends comes back 401/403 (the networkidle waits
  // above don't always cover it; failing on main since #113). Those are expected; anything else isn't.
  expect(errors.filter((e) => !SIGNED_OUT_REQUEST.test(e))).toEqual([]);
});

const SIGNED_OUT_REQUEST = /^console: Failed to load resource: the server responded with a status of 40[13] \((Unauthorized|Forbidden)\)$/;
