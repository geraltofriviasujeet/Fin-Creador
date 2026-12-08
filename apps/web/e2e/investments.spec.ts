import { type Locator, type Page, expect, test } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { PASSWORD, addBank, dialog, signUpConfirmed, textWhenDialogCloses, toast, uniqueEmail } from "./helpers"

// Investments page end to end (Sprint 7), against the throwaway local Supabase with the
// fictional instruments of e2e/fixtures/instruments.sql (loaded by CI). Expected figures are
// worked out by hand from the units and prices (and checked with Python's decimal module).
// Screenshots in e2e-screenshots/ for the owner's review.

const SHOTS = "e2e-screenshots"
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })

const LOTUS = "Lotus Test Industries Ltd" // BSE close ₹1,250.50, yesterday
const HARBOR = "Harbor Test Bank Ltd" // BSE close ₹480, yesterday
const GILT = "Test Gilt Fund - Regular Plan - Growth" // NAV ₹35.9468, 10 days old
const CLOSED = "Test Closed Ended Fund - Direct Plan - Growth" // NAV 45 days old: not searchable, still valued

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const starts = (text: string) => new RegExp(`^${escape(text)}`)
const holdings = (page: Page) => page.getByRole("region", { name: "Holdings" })
const groupToggle = (page: Page, name: string) => holdings(page).getByRole("button", { name: starts(name) })
// `has` is matched inside each list item, so its locator must not be scoped to the region.
const group = (page: Page, name: string) => holdings(page).getByRole("listitem").filter({ has: page.getByRole("button", { name: starts(name) }) }).first()
const summary = (page: Page) => page.getByRole("region", { name: "Summary" })

/** Opens a group's purchases (a no-op when they are already open). */
async function expand(page: Page, name: string) {
  const toggle = groupToggle(page, name)
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click()
}
const overviewCard = (page: Page) => page.locator("[data-slot=card]").filter({ has: page.getByRole("heading", { name: "Investments", exact: true }) })

async function newUser(page: Page, label: string) {
  const email = uniqueEmail(label)
  await signUpConfirmed(page, "Meera Shah", email)
  await page.goto("/investments")
  await expect(page.getByRole("heading", { level: 1, name: "Investments" })).toBeVisible()
  return email
}

async function openAdd(page: Page) {
  await page.getByRole("button", { name: "Add holding" }).first().click()
  const d = dialog(page, "Add holding")
  await expect(d).toBeVisible()
  return d
}

async function choose(d: Locator, query: string, name: string) {
  await d.getByLabel("Search a fund or share").fill(query)
  await d.getByRole("list", { name: "Search results" }).getByRole("button", { name: starts(name) }).click()
}

async function addHolding(page: Page, { query, name, units, price, date }: { query: string; name: string; units: string; price: string; date?: string }) {
  const d = await openAdd(page)
  await choose(d, query, name)
  await d.getByLabel("Units").fill(units)
  await d.getByLabel("Buy price per unit (₹)").fill(price)
  if (date) await d.getByLabel("Buy date").fill(date)
  await d.getByRole("button", { name: "Add holding" }).click()
  await expect(toast(page, "Holding added.").first()).toBeVisible()
  await expect(d).toBeHidden()
}

/** A record on an instrument search no longer offers (its price is 45 days old), added as the user through the API, like an older record. */
async function addUnsearchableRecord(email: string) {
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } })
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: PASSWORD })
  expect(signInError).toBeNull()
  const { data: instrument } = await supabase.from("instruments").select("id").eq("source", "amfi").eq("source_code", "990103").single()
  const { error } = await supabase.from("investments").insert({
    instrument_id: instrument!.id,
    units_scaled: 500_000, // 50 units
    buy_price_scaled: 100_000, // ₹10
    buy_date: "2025-06-02",
    idempotency_key: crypto.randomUUID(),
  })
  expect(error).toBeNull()
  return supabase
}

test("navigation, empty state and the Overview link", async ({ page }) => {
  await newUser(page, "inv-empty")
  const nav = page.getByRole("navigation", { name: "Main" }).first()
  await expect(nav.getByRole("link", { name: "Investments" })).toHaveAttribute("href", "/investments")
  await expect(nav.getByText("Soon")).toHaveCount(0)
  await expect(page.getByText("Track your first investment")).toBeVisible()
  await expect(page.getByText("not investment advice")).toBeVisible()
  await shot(page, "investments-empty")

  await page.goto("/")
  await expect(overviewCard(page)).toContainText("Not included in Total available")
  await expect(overviewCard(page).getByRole("link", { name: "Add a holding" })).toHaveAttribute("href", "/investments")
})

test("add (double submit adds once), edit, archive, restore and delete a holding", async ({ page }) => {
  await newUser(page, "inv-crud")
  const d = await openAdd(page)
  await d.getByLabel("Search a fund or share").fill("lotus")
  const results = d.getByRole("list", { name: "Search results" })
  await expect(results).toContainText(LOTUS)
  await expect(results).toContainText("Share")
  await expect(results).toContainText("BSE 990001 · LOTUSTEST · INE990T01011")
  await expect(results).toContainText("₹1,250.50")
  // The 45-day-old fund is never offered.
  await d.getByLabel("Search a fund or share").fill("test closed")
  await expect(d).toContainText("Nothing matches")
  await d.getByLabel("Search a fund or share").fill("test")
  await expect(results).toContainText(GILT)
  await shot(page, "investments-search")
  await choose(d, "lotus", LOTUS)
  await d.getByLabel("Units").fill("10")
  await d.getByLabel("Buy price per unit (₹)").fill("1,000")
  await expect(d).toContainText("₹10,000") // invested
  await expect(d).toContainText("+₹2,505") // 10 × (1,250.50 − 1,000)
  await expect(d).toContainText("+25.05%")
  await shot(page, "investments-add-step2")
  // The form fits a 1440×720 window: its body doesn't scroll and the footer is in view.
  await page.setViewportSize({ width: 1440, height: 720 })
  const body = d.locator("form > div").first()
  expect(await body.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true)
  await expect(d.getByRole("button", { name: "Add holding" })).toBeInViewport()
  await page.setViewportSize({ width: 1440, height: 900 })
  // A future buy date is refused.
  await d.getByLabel("Buy date").fill("2099-01-01")
  await d.getByRole("button", { name: "Add holding" }).click()
  await expect(d).toContainText("The buy date can't be in the future")
  await d.getByLabel("Buy date").fill("2026-01-15")
  // Double click: one save (the button is disabled while saving; the request key also guards).
  // The first holding and the totals are on the page when the dialog closes: no empty-state flash.
  const shownOnClose = await textWhenDialogCloses(page, d)
  await d.getByRole("button", { name: "Add holding" }).dblclick()
  const onClose = await shownOnClose()
  expect(onClose).toContain(LOTUS)
  expect(onClose).toContain("₹12,505")
  expect(onClose).not.toContain("Track your first investment")
  await expect(toast(page, "Holding added.")).toHaveCount(1)
  await expect(d).toBeHidden()
  await page.reload()
  await expect(group(page, LOTUS)).toContainText("1 purchase")
  await expect(group(page, LOTUS)).toContainText("₹12,505")

  // Edit in place.
  await expand(page, LOTUS)
  await page.getByRole("button", { name: starts(`Edit ${LOTUS}`) }).click()
  const edit = dialog(page, `Edit ${LOTUS}`)
  await expect(edit.getByLabel("Units")).toHaveValue("10")
  await expect(edit.getByRole("button", { name: "Change", exact: true })).toHaveCount(0) // the instrument stays
  await edit.getByLabel("Units").fill("12")
  const editedOnClose = await textWhenDialogCloses(page, edit)
  await edit.getByRole("button", { name: "Save changes" }).click()
  expect(await editedOnClose()).toContain("₹15,006") // the new total, never the old ₹12,505
  await expect(toast(page, "Purchase saved.")).toBeVisible()
  await expect(group(page, LOTUS)).toContainText("₹15,006") // 12 × 1,250.50
  await expect(group(page, LOTUS)).toContainText("+₹3,006")

  // Archive, restore, archive again, then delete permanently (any purchase can be deleted, 14.8b).
  const recordButton = (verb: string) => page.getByRole("button", { name: starts(`${verb} ${LOTUS}`) })
  await expand(page, LOTUS)
  await expect(recordButton("Delete")).toHaveCount(1)
  await recordButton("Archive").click()
  await dialog(page, "Archive this purchase?").getByRole("button", { name: "Archive" }).click()
  await expect(toast(page, "Holding archived.")).toBeVisible()
  await expect(page.getByText("Track your first investment")).toBeVisible()
  await page.getByRole("button", { name: "Show archived (1)" }).click()
  await recordButton("Restore").click()
  await expect(toast(page, "Holding restored.")).toBeVisible()
  await expect(group(page, LOTUS)).toBeVisible()

  await expand(page, LOTUS)
  await recordButton("Archive").click()
  await dialog(page, "Archive this purchase?").getByRole("button", { name: "Archive" }).click()
  await expect(toast(page, "Holding archived.")).toBeVisible()
  await recordButton("Delete").click()
  const confirm = dialog(page, "Delete this purchase permanently?")
  await expect(confirm).toContainText("This can't be undone.")
  await confirm.getByRole("button", { name: "Delete permanently" }).click()
  await expect(toast(page, "Purchase deleted.")).toBeVisible()
  await expect(page.getByText(LOTUS)).toHaveCount(0)
  await expect(page.getByRole("button", { name: /Show archived/ })).toHaveCount(0)
})

test("gain, loss, old price and a holding without a current price; summary and Overview card", async ({ page }) => {
  const email = await newUser(page, "inv-list")
  await addHolding(page, { query: "lotus", name: LOTUS, units: "10", price: "1,000", date: "2026-01-15" })
  await addHolding(page, { query: "LOTUSTEST", name: LOTUS, units: "5", price: "1,100", date: "2026-03-02" })
  await addHolding(page, { query: "INE990T01029", name: HARBOR, units: "5", price: "600" }) // by ISIN
  await addHolding(page, { query: "gilt fund", name: GILT, units: "100", price: "30" })
  await addUnsearchableRecord(email)
  await page.reload()

  // Lotus: 15 units, average ₹1,033.3333, value ₹18,757.50, +₹3,257.50 (+21.02%).
  const lotus = group(page, LOTUS)
  await expect(lotus).toContainText("2 purchases")
  await expect(lotus).toContainText("₹1,033.3333")
  await expect(lotus).toContainText("₹18,757.50")
  await expect(lotus).toContainText("+₹3,257.50")
  await expect(lotus).toContainText("+21.02%")
  await expect(lotus).toContainText("BSE close")
  // Harbor: a loss, shown with a sign and the word (not only red).
  const harbor = group(page, HARBOR)
  await expect(harbor).toContainText("-₹600")
  await expect(harbor).toContainText("-20%")
  await expect(harbor).toContainText("Loss:")
  // Gilt fund: a 10-day-old NAV is counted, with "Old price".
  await expect(group(page, GILT)).toContainText("Old price")
  await expect(group(page, GILT)).toContainText("+₹594.68")
  // Closed fund: a 45-day-old NAV still values it (50 × ₹12.3456 = ₹617.28), marked stale.
  const closed = group(page, CLOSED)
  await expect(closed).toContainText("Stale, over 30 days")
  await expect(closed).toContainText("₹617.28")
  await expect(closed).toContainText("+₹117.28")
  await expect(group(page, GILT)).toContainText("Old price ·")

  // Totals: invested ₹22,000, value ₹25,369.46, +₹3,369.46 (+15.32%); no unpriced banner.
  await expect(summary(page)).toContainText("₹22,000")
  await expect(summary(page)).toContainText("₹25,369.46")
  await expect(summary(page)).toContainText("+₹3,369.46")
  await expect(summary(page)).toContainText("+15.32%")
  await expect(summary(page)).toContainText("Prices as of")
  await expect(summary(page)).toContainText("not investment advice")
  await expect(page.getByText(/without a current price/)).toHaveCount(0)
  // All tab: by category. Shares ₹18,500 → ₹21,157.50; mutual funds ₹3,500 → ₹4,211.96.
  const byCategory = page.getByRole("table", { name: "By category" })
  await expect(byCategory.getByRole("row", { name: /^Shares/ })).toContainText("+₹2,657.50")
  await expect(byCategory.getByRole("row", { name: /^Mutual funds/ })).toContainText("₹4,211.96")
  await expect(byCategory.getByRole("row", { name: /^ETFs/ })).toContainText("none")
  await expect(byCategory.getByRole("row", { name: /^Fixed deposits/ })).toContainText("none")
  await shot(page, "investments-list")

  // Tabs (also in the URL): each has its own summary and columns.
  const tabs = page.getByRole("navigation", { name: "Investment types" })
  await tabs.getByRole("link", { name: "Mutual funds" }).click()
  await expect(page).toHaveURL(/\?tab=funds$/)
  await expect(tabs.getByRole("link", { name: "Mutual funds" })).toHaveAttribute("aria-current", "page")
  await expect(summary(page)).toContainText("₹3,500")
  await expect(summary(page)).toContainText("+₹711.96")
  await expect(holdings(page)).toContainText("Avg. NAV")
  await expect(holdings(page)).toContainText("Latest NAV")
  await expect(holdings(page)).not.toContainText(LOTUS)
  await page.goto("/investments?tab=shares")
  await expect(summary(page)).toContainText("₹18,500")
  await expect(holdings(page)).not.toContainText(GILT)
  await page.goto("/investments?tab=etfs")
  await expect(page.getByText("No ETFs yet")).toBeVisible()
  // Each tab adds its own kind: no fixed deposit button, and the search finds ETFs only.
  await expect(page.getByRole("button", { name: "Add fixed deposit" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Add holding" })).toHaveCount(0)
  await page.getByRole("button", { name: "Add ETF" }).first().click()
  const etf = dialog(page, "Add ETF")
  await etf.getByLabel("Search an ETF").fill("test")
  await expect(etf.getByRole("list", { name: "Search results" })).toContainText("Test Nifty Bees ETF")
  await expect(etf.getByRole("list", { name: "Search results" }).getByRole("listitem")).toHaveCount(1)
  await etf.getByRole("button", { name: "Cancel" }).click()
  await page.goto("/investments?tab=fds")
  await expect(page.getByText("No fixed deposits yet")).toBeVisible()
  await page.goto("/investments?tab=nonsense") // anything else is All
  await expect(tabs.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page")

  await expand(page, LOTUS)
  const records = page.getByRole("list", { name: `Purchases of ${LOTUS}` })
  await expect(records.getByRole("listitem")).toHaveCount(2)
  await expect(records).toContainText("10 units at ₹1,000.00")
  await expect(records).toContainText("5 units at ₹1,100.00")
  await shot(page, "investments-expanded")

  await page.goto("/")
  await expect(overviewCard(page)).toContainText("₹25,369.46")
  await expect(overviewCard(page)).toContainText("+₹3,369.46")
  await expect(overviewCard(page)).toContainText("Not included in Total available")
  await expect(overviewCard(page)).toContainText("Prices as of")
  const lines = overviewCard(page).getByRole("list", { name: "By category" })
  await expect(lines.getByRole("listitem")).toHaveCount(4)
  await expect(lines.getByRole("listitem").filter({ hasText: "Shares" })).toContainText("₹21,157.50")
  await expect(lines.getByRole("listitem").filter({ hasText: "Mutual funds" })).toContainText("+₹711.96")
  await expect(lines.getByRole("listitem").filter({ hasText: "Fixed deposits" })).toContainText("None")
  // The card on its own (a full-page shot of the Overview repeats the fixed sidebar).
  await overviewCard(page).screenshot({ path: `${SHOTS}/overview-investments.png` })

  // Archived view: the loss record moves out of the totals.
  await page.goto("/investments")
  await expand(page, HARBOR)
  await page.getByRole("button", { name: starts(`Archive ${HARBOR}`) }).click()
  await dialog(page, "Archive this purchase?").getByRole("button", { name: "Archive" }).click()
  await expect(toast(page, "Holding archived.")).toBeVisible()
  await expect(summary(page)).toContainText("₹19,000")
  await page.getByRole("button", { name: "Show archived (1)" }).click()
  await expect(page.getByRole("button", { name: starts(`Restore ${HARBOR}`) })).toBeVisible()
  await expect(page.getByRole("button", { name: new RegExp(`^Delete ${escape(HARBOR)}.* permanently$`) })).toBeVisible()
  await shot(page, "investments-archived")
})

test("another user sees none of my holdings and can't change them; phone layout", async ({ browser, baseURL }) => {
  const newPage = async (width = 1440, height = 900) => (await browser.newContext({ baseURL, viewport: { width, height } })).newPage()
  const first = await newPage(390, 844)
  await newUser(first, "inv-owner")
  await addHolding(first, { query: "lotus", name: LOTUS, units: "10", price: "1,000" })
  await addHolding(first, { query: "bees", name: "Test Nifty Bees ETF", units: "40", price: "250" })
  await first.reload() // no toasts over the list
  await expect(group(first, LOTUS)).toBeVisible()
  await first.screenshot({ path: `${SHOTS}/investments-phone.png` }) // the viewport, with the tab bar at the bottom
  await first.close()

  const second = await newPage()
  const email = await newUser(second, "inv-stranger")
  await expect(second.getByText(LOTUS)).toHaveCount(0)
  await expect(second.getByText("Track your first investment")).toBeVisible()
  // Through the API as well: no rows of another user, and an update by guessing matches nothing.
  const supabase = await addUnsearchableRecord(email)
  const { data: mine } = await supabase.from("investments").select("id, instrument_id")
  expect(mine).toHaveLength(1)
  const { data: changed } = await supabase.from("investments").update({ units_scaled: 1 }).neq("id", mine![0]!.id).select("id")
  expect(changed).toEqual([])
  await second.close()
})

test("Add more: buy a share again, a fund by amount and NAV, and delete a purchase (14.8b)", async ({ page }) => {
  await newUser(page, "inv-more")
  await addHolding(page, { query: "lotus", name: LOTUS, units: "10", price: "1,000", date: "2026-01-15" })

  // Lotus bought again: 5 more at ₹1,100. 15 units, average ₹1,033.3333, profit at that average.
  await page.getByRole("button", { name: `Add more ${LOTUS}` }).click()
  const more = dialog(page, `Add more: ${LOTUS}`)
  await expect(more.getByRole("button", { name: "Change" })).toHaveCount(0) // the holding's share, fixed
  await more.getByLabel("Units").fill("5")
  await more.getByLabel("Buy price per unit (₹)").fill("1,100")
  await more.getByLabel("Buy date").fill("2026-03-02")
  await more.getByRole("button", { name: "Add purchase" }).click()
  await expect(toast(page, "Holding added.").first()).toBeVisible()
  const lotus = group(page, LOTUS)
  await expect(lotus).toContainText("2 purchases")
  await expect(lotus).toContainText("₹1,033.3333")
  await expect(lotus).toContainText("+₹3,257.50")

  // Delete the second purchase (active): back to 10 units at ₹1,000.
  await expand(page, LOTUS)
  await page.getByRole("button", { name: starts(`Delete ${LOTUS}, 5 units`) }).click()
  await dialog(page, "Delete this purchase permanently?").getByRole("button", { name: "Delete permanently" }).click()
  await expect(toast(page, "Purchase deleted.")).toBeVisible()
  await expect(lotus).toContainText("1 purchase")
  await expect(lotus).toContainText("₹12,505") // 10 × ₹1,250.50

  // A fund bought again by amount: ₹3,000 at a NAV of 30 is 100 units (the NAV we hold is 10 days old).
  await addHolding(page, { query: "gilt fund", name: GILT, units: "100", price: "30" })
  await page.getByRole("button", { name: `Add more ${GILT}` }).click()
  const fund = dialog(page, `Add more: ${GILT}`)
  await expect(fund.getByRole("radio", { name: "By amount" })).toHaveAttribute("aria-checked", "true")
  await fund.getByLabel("Amount paid (₹)").fill("3,000")
  await fund.getByRole("button", { name: "Add purchase" }).click()
  await expect(fund.getByText("Enter the units from your statement, or the NAV")).toBeVisible()
  await fund.getByLabel("NAV (optional)").fill("30")
  await expect(fund).toContainText("₹3,000")
  await fund.getByRole("button", { name: "Add purchase" }).click()
  await expect(group(page, GILT)).toContainText("2 purchases")
  await expect(group(page, GILT)).toContainText("200")
})

test("buy paid from a bank and sell into it: transfers, not spending or income (14.8b)", async ({ page }) => {
  const email = await newUser(page, "inv-trade")
  await page.goto("/income")
  await addBank(page, { bank: "HDFC Bank", last4: "4821", opening: "1,00,000" })
  const api = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } })
  expect((await api.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull()
  const bank = async () => {
    const { data: a } = await api.from("accounts").select("id, opening_balance_minor").eq("kind", "bank").single()
    const { data: b } = await api.from("account_balances").select("inflow_minor, outflow_minor").eq("account_id", a!.id).maybeSingle()
    return a!.opening_balance_minor + (b?.inflow_minor ?? 0) - (b?.outflow_minor ?? 0)
  }
  expect(await bank()).toBe(10_000_000)

  // Buy 200 Harbor at ₹400 (₹80,000), paid from HDFC.
  await page.goto("/investments")
  const d = await openAdd(page)
  await choose(d, "harbor", HARBOR)
  await d.getByLabel("Units").fill("200")
  await d.getByLabel("Buy price per unit (₹)").fill("400")
  const paidFrom = d.getByLabel("Paid from")
  await expect(paidFrom).toHaveValue("none") // nothing used before: "Already own this"
  await expect(d).toContainText("Your bank balance won't change.")
  await paidFrom.selectOption({ index: 0 })
  await expect(d).toContainText("It moves to Investments: not counted as spending.")
  await d.getByRole("button", { name: "Add holding" }).click()
  await expect(toast(page, "Holding added.").first()).toBeVisible()
  expect(await bank()).toBe(2_000_000)
  // One transfer, no expense or income.
  const { data: entries } = await api.from("transactions").select("type, amount_minor, note").is("voided_at", null)
  expect(entries).toEqual([{ type: "transfer", amount_minor: 8_000_000, note: "Bought 200 HARBORTEST" }])

  // Activity: "Bought 200 HARBORTEST", changed only from Investments.
  await page.goto("/transactions")
  await expect(page.getByRole("listitem").filter({ hasText: "Bought 200 HARBORTEST" })).toContainText("₹80,000")
  await expect(page.getByRole("button", { name: "Edit Bought 200 HARBORTEST" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Change Bought 200 HARBORTEST in Investments" })).toHaveAttribute("href", "/investments")

  // Sell 20 at ₹480 into HDFC (the last-used account): realised 20 × (480 − 400) = +₹1,600.
  await page.goto("/investments")
  await page.getByRole("button", { name: `Sell ${HARBOR}` }).click()
  const sell = dialog(page, `Sell ${HARBOR}`)
  await expect(sell).toContainText("You hold 200 units")
  await expect(sell.getByLabel("Received in")).not.toHaveValue("none")
  await sell.getByLabel("Units sold").fill("201")
  await sell.getByLabel("Sale price per unit (₹)").fill("480")
  await sell.getByRole("button", { name: "Sell", exact: true }).click()
  await expect(sell).toContainText("You can't sell more than you hold (200 units)")
  await sell.getByLabel("Units sold").fill("20")
  await expect(sell).toContainText("₹9,600")
  await expect(sell).toContainText("+₹1,600")
  await shot(page, "investments-sell")
  await sell.getByRole("button", { name: "Sell", exact: true }).click()
  await expect(toast(page, "Sale saved.").first()).toBeVisible()
  await expect(sell).toBeHidden()
  const harbor = group(page, HARBOR)
  await expect(harbor).toContainText("180")
  await expect(harbor).toContainText("₹400.00") // the average stays
  await expect(harbor).toContainText("Realised:")
  await expect(harbor).toContainText("+₹1,600")
  await expect(page.getByTestId("realised-total")).toContainText("+₹1,600")
  expect(await bank()).toBe(2_960_000)

  // Sell 10 more with "Don't add to any account": the bank doesn't change.
  await page.getByRole("button", { name: `Sell ${HARBOR}` }).click()
  const sell2 = dialog(page, `Sell ${HARBOR}`)
  await sell2.getByLabel("Units sold").fill("10")
  await sell2.getByLabel("Sale price per unit (₹)").fill("480")
  await sell2.getByLabel("Received in").selectOption("none")
  await expect(sell2).toContainText("Use this if the money went somewhere you don't track.")
  await sell2.getByRole("button", { name: "Sell", exact: true }).click()
  await expect(sell2).toBeHidden()
  await expect(harbor).toContainText("170")
  await expect(page.getByTestId("realised-total")).toContainText("+₹2,400")
  expect(await bank()).toBe(2_960_000)
  await shot(page, "investments-realised")

  // Delete the sale into HDFC: its transfer goes and the units come back.
  await expand(page, HARBOR)
  await page.getByRole("button", { name: starts(`Delete ${HARBOR}, 20 units sold`) }).click()
  await dialog(page, "Delete this sale?").getByRole("button", { name: "Delete sale" }).click()
  await expect(toast(page, "Sale deleted.")).toBeVisible()
  await expect(harbor).toContainText("190")
  expect(await bank()).toBe(2_000_000)
})
