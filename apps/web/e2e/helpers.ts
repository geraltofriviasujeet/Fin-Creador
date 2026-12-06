import { type Locator, type Page, expect } from "@playwright/test"
import { waitForAuthLink } from "./mailpit"

export const PASSWORD = "correct-horse-42"
export const CONFIRM_SUBJECT = "Confirm your FinCreador account"
export const RESET_SUBJECT = "Reset your FinCreador password"

/** A fresh address per test, so tests never share users. */
export function uniqueEmail(label: string) {
  return `e2e-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`
}

export async function submitSignUp(page: Page, { name, email, password = PASSWORD }: { name: string; email: string; password?: string }) {
  await page.goto("/sign-up")
  await page.getByLabel("Your name").fill(name)
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Create account" }).click()
}

/**
 * Signs up and finishes email confirmation (or skips it if the project has confirmation
 * off and signs the user straight in). Ends signed in on the Overview page, with the welcome
 * (shown after each sign-in) skipped unless `{ tour: true }` keeps it open. `{ hideWelcome: true }`
 * ticks "Don't show this again" as it skips, so later sign-ins in the test go straight to the
 * app (only onboarding.spec.ts tests the welcome). The
 * welcome is a modal: while it is open the page behind it is hidden from screen readers, so
 * the greeting is checked only once it has closed.
 */
export async function signUpConfirmed(
  page: Page,
  name: string,
  email: string,
  { tour = false, hideWelcome = false }: { tour?: boolean; hideWelcome?: boolean } = {}
) {
  const startedAt = Date.now() - 1000
  await submitSignUp(page, { name, email })
  const confirmationNeeded = page.getByText("Check your email for a link to confirm your account")
  await expect(confirmationNeeded.or(overviewHeading(page)).or(welcomeDialog(page))).toBeVisible()
  if (await confirmationNeeded.isVisible()) {
    const link = await waitForAuthLink(email, CONFIRM_SUBJECT, { after: startedAt })
    await page.goto(link)
  }
  await expect(page).toHaveURL(/\/$/)
  if (tour) return
  await skipWelcome(page, { hide: hideWelcome })
  await expect(overviewHeading(page)).toBeVisible()
}

/** The first sign-in welcome carousel ("Welcome to FinCreador": seven slides, Skip on each). */
export const welcomeDialog = (page: Page) => page.getByRole("dialog", { name: "Welcome to FinCreador" })

/** Skips the welcome (ticking "Don't show this again" with `hide`); it closes once that is saved. */
export async function skipWelcome(page: Page, { hide = false }: { hide?: boolean } = {}) {
  const welcome = welcomeDialog(page)
  await expect(welcome).toBeVisible()
  if (hide) await welcome.getByRole("checkbox", { name: "Don't show this again" }).check()
  await welcome.getByRole("button", { name: "Skip", exact: true }).click()
  await expect(welcome).toBeHidden()
}

/** The tour's step card ("Tour, step 1 of 10: Add"). */
export const tourDialog = (page: Page) => page.getByRole("dialog", { name: /^Tour, step \d+ of \d+:/ })

/** The Overview page's greeting ("Good morning, Asha"). */
export const overviewHeading = (page: Page) => page.getByRole("heading", { level: 1, name: /^Good (morning|afternoon|evening)/ })

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
}

/** Sign out asks first (14.4): opens the confirm and signs out from it. */
export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).first().click()
  await dialog(page, "Sign out of FinCreador?").getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(/\/sign-in/)
}

export const dialog = (page: Page, title: string) => page.getByRole("dialog", { name: title })
export const toast = (page: Page, text: string) => page.getByRole("region", { name: "Notifications" }).getByText(text)

/** Adds a bank account on the Income page (the page must be open). */
export async function addBank(
  page: Page,
  { bank, last4, opening, type = "Savings account", asOf }: { bank: string; last4: string; opening: string; type?: string; asOf?: string },
) {
  await page.getByRole("button", { name: "Add bank account" }).first().click()
  const d = dialog(page, "Add bank account")
  await d.getByLabel("Bank name").selectOption(bank)
  await d.getByLabel("Account type").selectOption({ label: type })
  await d.getByLabel("Last 4 digits").fill(last4)
  await d.getByLabel("Opening balance").fill(opening)
  if (asOf) await d.getByLabel("As of").fill(asOf)
  await d.getByRole("button", { name: "Add account" }).click()
  await expect(toast(page, "Account added.")).toBeVisible()
  await expect(d).toBeHidden()
}

/** Adds Cash in hand on the Income page (the page must be open). */
export async function addCash(page: Page, amount: string) {
  await page.getByRole("button", { name: "Add cash" }).first().click()
  const d = dialog(page, "Add cash")
  await d.getByLabel("Amount").fill(amount)
  await d.getByRole("button", { name: "Add cash" }).click()
  await expect(d).toBeHidden()
}

export type Entry = { type?: "Expense" | "Income" | "Transfer" | "Refund"; amount: string; category?: string; from: string; to?: string; note?: string; mode?: string }

/** Opens Add expense from the topbar (switching type if needed) and saves one entry. */
export async function addEntry(page: Page, e: Entry) {
  await page.getByRole("link", { name: "Add expense" }).first().click()
  await expect(dialog(page, "Add expense")).toBeVisible()
  const type = e.type ?? "Expense"
  if (type !== "Expense") await dialog(page, "Add expense").getByRole("radio", { name: type }).click()
  const d = dialog(page, `Add ${type.toLowerCase()}`)
  await d.getByLabel("Amount").fill(e.amount)
  if (type === "Transfer") {
    await d.getByLabel("From").selectOption({ label: e.from })
    await d.getByLabel("To").selectOption({ label: e.to! })
  } else {
    await d.getByLabel(type === "Income" ? "Source" : "Category").selectOption({ label: e.category! })
    await d.getByLabel(type === "Income" ? "Received into" : type === "Refund" ? "Refunded to" : "Paid from").selectOption({ label: e.from })
  }
  if (e.mode) await d.getByLabel("Payment mode (optional)").selectOption({ label: e.mode })
  if (e.note) await d.getByLabel("Note").fill(e.note)
  await d.getByRole("button", { name: `Save ${type.toLowerCase()}` }).click()
  await expect(toast(page, `${type} saved.`)).toBeVisible()
  await expect(d).toBeHidden()
}

// ---------------------------------------------------------------- Income page (two sections)

/** The Income page's Accounts section (chart, table, Total available). */
export const incomeAccounts = (page: Page) => page.getByRole("region", { name: "Accounts", exact: true })
/** One account's table row (desktop) or card (phone), by its label ("HDFC Bank ··4821"). */
export const incomeAccountRow = (page: Page, label: string) => incomeAccounts(page).locator(`tbody tr[data-account="${label}"]`)
/** The Income page's Income by source section (period switch, chart, table). */
export const incomeSources = (page: Page) => page.getByRole("region", { name: "Income by source", exact: true })
/** One source's table row (desktop) or card (phone), by its name. */
export const incomeSourceRow = (page: Page, name: string) => incomeSources(page).locator(`tbody tr[data-source="${name}"]`)

// ---------------------------------------------------------------- Save, then close

/**
 * Arms a watcher on an open dialog: the moment it leaves the page, the visible text of the page
 * (main) is recorded. Await the returned function to read it. Saves must close their dialog
 * only once the page shows the result (Sprint 12a-1), so the recorded text must already hold
 * the new item and totals, never the empty state or an old total. The dialog element itself is
 * watched (toasts are role=dialog too); hidden pages kept by the router (display: none) are
 * left out by innerText.
 */
export async function textWhenDialogCloses(page: Page, modal: Locator): Promise<() => Promise<string>> {
  await modal.evaluate((el) => {
    const w = window as unknown as { __textOnClose?: string | null }
    w.__textOnClose = null
    const observer = new MutationObserver(() => {
      if (el.isConnected) return
      w.__textOnClose = document.querySelector("main")?.innerText ?? ""
      observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  return async () => {
    await page.waitForFunction(() => typeof (window as unknown as { __textOnClose?: string | null }).__textOnClose === "string")
    return page.evaluate(() => (window as unknown as { __textOnClose: string }).__textOnClose)
  }
}
