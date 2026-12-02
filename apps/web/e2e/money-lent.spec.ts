import { readFileSync } from "node:fs"
import { type Page, expect, test } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { type Database, type UserClient, lendMoney, newRequestKey, receiveLentMoney, saveAccount, saveTransaction, userToday } from "@fin-creador/api"
import { addDays } from "@fin-creador/domain"
import { isoDaysBefore, pnbSavingsPages, savingsDefaultRows, syntheticPdf } from "../test-support/synthetic-pdf"
import { PASSWORD, dialog, incomeAccountRow, signUpConfirmed, toast, uniqueEmail } from "./helpers"

// Money lent on the web (decisions log 2026-11-29 "Money lent"), against the throwaway local
// Supabase. Demo data is written as the demo user through the shared writers (RLS applies):
// HDFC Bank ₹50,000 opened 60 days ago; Rahul ₹5,000 lent 10 days ago, back in 5 days (Due
// soon); Asha ₹3,000 lent 20 days ago, due 3 days ago (Overdue); Vikram ₹2,000 lent 30 days ago,
// all back 12 days ago (Settled). HDFC Bank ₹42,000; owed to you ₹8,000; net worth ₹50,000.
// Screenshots in e2e-screenshots/ for the owner's review.

const SHOTS = "e2e-screenshots"
const PATH = "/loans-liabilities"
const HDFC = "HDFC Bank"

type Demo = { client: UserClient; today: string; email: string }

function ok(result: { status: string; message: string }, what: string) {
  if (result.status !== "success") throw new Error(`${what}: ${result.message}`)
}

async function demoUser(page: Page, label: string): Promise<Demo> {
  const email = uniqueEmail(label)
  await signUpConfirmed(page, "Demo user", email, { hideWelcome: true })
  const client = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } })
  expect((await client.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull()
  const day = await userToday(client)
  if (!day.ok) throw new Error(`Could not read today: ${day.reason}`)
  return { client, today: day.today, email }
}

async function addBankAccount(demo: Demo, { name = HDFC, last4 = "", balance, daysAgo }: { name?: string; last4?: string; balance: string; daysAgo: number }) {
  ok(
    await saveAccount(demo.client, {
      kind: "bank", bankType: "savings", bankName: name, last4, currency: "INR", openingBalance: balance, openingBalanceDate: addDays(demo.today, -daysAgo),
    }),
    `Add ${name}`,
  )
  const { data } = await demo.client.from("accounts").select("id").eq("name", name).single()
  return data!.id
}

async function lend(demo: Demo, l: { person: string; amount: string; from: string; daysAgo: number; backIn: number | null }) {
  const r = await lendMoney(demo.client, {
    person: l.person,
    amount: l.amount,
    accountId: l.from,
    lentOn: addDays(demo.today, -l.daysAgo),
    expectedOn: l.backIn === null ? "" : addDays(demo.today, l.backIn),
    note: "",
    allowShortfall: "",
    idempotencyKey: newRequestKey(),
  })
  ok(r, `Lend to ${l.person}`)
  return r.status === "success" ? r.id : ""
}

/** The three demo lendings: one open, one overdue, one settled. */
async function seedLendings(demo: Demo) {
  const hdfc = await addBankAccount(demo, { balance: "50000", daysAgo: 60 })
  await lend(demo, { person: "Rahul", amount: "5000", from: hdfc, daysAgo: 10, backIn: 5 })
  await lend(demo, { person: "Asha", amount: "3000", from: hdfc, daysAgo: 20, backIn: -3 })
  const vikram = await lend(demo, { person: "Vikram", amount: "2000", from: hdfc, daysAgo: 30, backIn: -10 })
  ok(
    await receiveLentMoney(demo.client, { lendingId: vikram, amount: "2000", accountId: hdfc, receivedOn: addDays(demo.today, -12), idempotencyKey: newRequestKey() }),
    "Vikram paid it all back",
  )
  return hdfc
}

const box = (page: Page) => page.getByRole("region", { name: /^Money lent/ })
const openList = (page: Page) => box(page).getByRole("list", { name: "Money lent", exact: true })
const closedList = (page: Page) => box(page).getByRole("list", { name: "Settled and written off" })
const row = (page: Page, person: string) => box(page).getByRole("listitem").filter({ has: page.getByRole("button", { name: new RegExp(`^${person}\\b`) }) })
const expand = (page: Page, person: string) => row(page, person).getByRole("button", { name: new RegExp(`^${person}\\b`) }).click()

test("Money lent: lend, receive, won't get it back and undo, edit, remove; Overview, bell, Activity and Reports", async ({ page }) => {
  const demo = await demoUser(page, "money-lent")
  await seedLendings(demo)

  // 1. Loans & Liabilities: the fourth box, open lendings by return date, settled collapsed.
  await page.goto(PATH)
  await expect(box(page)).toContainText("Owed to you ₹8,000")
  await expect(box(page)).toContainText("Not in Total available; counted in net worth")
  await expect(openList(page).getByRole("listitem")).toHaveCount(2)
  await expect(openList(page).getByRole("listitem").first()).toContainText("Asha")
  await expect(row(page, "Asha")).toContainText("Overdue")
  await expect(row(page, "Rahul")).toContainText("Due soon")
  for (const text of ["₹5,000", "₹0", fullDateOf(addDays(demo.today, 5)), fullDateOf(addDays(demo.today, -10))]) await expect(row(page, "Rahul")).toContainText(text)
  await expect(box(page).getByText("Vikram")).toHaveCount(0)
  // Due soon at the top: Asha overdue by 3 days, with Received money.
  const dueSoon = page.locator("[data-slot=card]").filter({ has: page.getByRole("heading", { name: "Due soon" }) })
  await expect(dueSoon).toContainText("Overdue by 3 days")
  await expect(dueSoon.getByRole("button", { name: "Received money from Asha" })).toBeVisible()

  await box(page).getByRole("button", { name: "Show settled and written off (1)" }).click()
  await expect(row(page, "Vikram")).toContainText("Settled")
  await expect(row(page, "Vikram").getByRole("button", { name: /Received money/ })).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 900 })
  await box(page).scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${SHOTS}/1440-money-lent-box.png`, fullPage: true, animations: "disabled" })
  await page.setViewportSize({ width: 390, height: 844 })
  await box(page).screenshot({ path: `${SHOTS}/390-money-lent-box.png`, animations: "disabled" })
  await page.setViewportSize({ width: 1440, height: 900 })

  // 2. Lend money: more than HDFC holds warns with "Lend anyway"; a smaller amount saves.
  await box(page).getByRole("button", { name: "Lend money" }).click()
  const lendDialog = dialog(page, "Lend money")
  await lendDialog.getByLabel("Lent to").fill("Meera")
  await lendDialog.getByLabel("Amount (₹)").fill("60,000")
  await lendDialog.getByLabel("Expected back (optional)").fill(addDays(demo.today, 20))
  await expect(lendDialog.getByRole("alert")).toContainText(`You need ₹18,000 more in ${HDFC} to lend this.`)
  await expect(lendDialog.getByRole("button", { name: "Lend anyway" })).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/1440-money-lent-lend-dialog.png`, animations: "disabled" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: `${SHOTS}/390-money-lent-lend-dialog.png`, animations: "disabled" })
  await page.setViewportSize({ width: 1440, height: 900 })
  // A name only: digits are refused, and what was typed stays.
  await lendDialog.getByLabel("Lent to").fill("Meera 2")
  await lendDialog.getByLabel("Amount (₹)").fill("1,500")
  await lendDialog.getByRole("button", { name: "Lend money" }).click()
  await expect(lendDialog.getByText(/numbers/i).first()).toBeVisible()
  await expect(lendDialog.getByLabel("Amount (₹)")).toHaveValue("1,500")
  await lendDialog.getByLabel("Lent to").fill("Meera")
  await lendDialog.getByRole("button", { name: "Lend money" }).click()
  await expect(toast(page, "Money lent saved.")).toBeVisible()
  await expect(lendDialog).toBeHidden()
  await expect(box(page)).toContainText("Owed to you ₹9,500")

  // 3. Received money from Rahul: "Received the rest" fills ₹5,000; ₹2,000 comes back.
  await row(page, "Rahul").getByRole("button", { name: "Received money from Rahul" }).click()
  const receive = dialog(page, "Received money from Rahul")
  await expect(receive).toContainText("Lent ₹5,000; still owed ₹5,000.")
  await expect(receive.getByLabel("Received into")).toHaveValue(/.+/)
  await receive.getByRole("button", { name: "Received the rest (₹5,000)" }).click()
  await expect(receive.getByLabel("Amount received (₹)")).toHaveValue("5,000")
  await expect(receive.getByRole("button", { name: "Received the rest", exact: true })).toBeVisible()
  await receive.getByLabel("Amount received (₹)").fill("2,000")
  await page.screenshot({ path: `${SHOTS}/1440-money-lent-received-dialog.png`, animations: "disabled" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: `${SHOTS}/390-money-lent-received-dialog.png`, animations: "disabled" })
  await page.setViewportSize({ width: 1440, height: 900 })
  // More than is owed is refused, the amount kept.
  await receive.getByLabel("Amount received (₹)").fill("6,000")
  await receive.getByRole("button", { name: "Received", exact: true }).click()
  await expect(receive.getByText("That's more than is still owed (₹5,000)")).toBeVisible()
  await receive.getByLabel("Amount received (₹)").fill("2,000")
  await receive.getByRole("button", { name: "Received", exact: true }).click()
  await expect(toast(page, "Money back saved.")).toBeVisible()
  await expect(receive).toBeHidden()
  await expect(row(page, "Rahul")).toContainText("₹2,000")
  await expect(row(page, "Rahul")).toContainText("₹3,000")
  await expand(page, "Rahul")
  await expect(row(page, "Rahul").getByRole("list", { name: "Money received from Rahul" })).toContainText(`₹2,000 · ${fullDateOf(demo.today)} into ${HDFC}`)
  // Remove stays out of reach while money has come back.
  await expect(row(page, "Rahul").getByRole("button", { name: "Remove the money lent to Rahul" })).toHaveCount(0)
  await expect(row(page, "Rahul")).toContainText("To remove it, remove the money received first")

  // 4. Won't get it back (Asha): the confirm names the amount that becomes an expense; then undo.
  await expand(page, "Asha")
  await row(page, "Asha").getByRole("button", { name: "Won't get it back from Asha" }).click()
  const writeOff = dialog(page, "Won't get it back?")
  await expect(writeOff).toContainText(`₹3,000 still owed becomes an expense today, in "Money not returned".`)
  await writeOff.getByRole("button", { name: "Won't get it back" }).click()
  await expect(toast(page, `Marked "won't get it back". It now counts as spending.`)).toBeVisible()
  await expect(openList(page).getByText("Asha")).toHaveCount(0)
  await expect(closedList(page)).toBeVisible() // still shown from step 1
  await expect(row(page, "Asha")).toContainText("Won't get back")
  await row(page, "Asha").getByRole("button", { name: `Undo "won't get it back" for Asha` }).click()
  const undo = dialog(page, "Undo “won't get it back”?")
  await expect(undo).toContainText("The ₹3,000 expense is removed and it's owed to you again.")
  await undo.getByRole("button", { name: "Undo" }).click()
  await expect(toast(page, "Undone: it's owed to you again.")).toBeVisible()
  await expect(openList(page).getByText("Asha")).toBeVisible()
  await expect(row(page, "Asha")).toContainText("Overdue")

  // 5. Edit Meera's note, then remove her lending (entered by mistake): the money goes back.
  await expand(page, "Meera")
  await row(page, "Meera").getByRole("button", { name: "Edit the money lent to Meera" }).click()
  const edit = dialog(page, "Edit the money lent to Meera")
  await expect(edit.getByLabel("Amount lent (₹)")).toHaveValue("1,500")
  await edit.getByLabel("Note (optional)").fill("For the rent")
  await edit.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("region", { name: "Notifications" }).getByText("Saved.", { exact: true })).toBeVisible()
  await expect(row(page, "Meera")).toContainText("For the rent")
  // Still open after the edit.
  await row(page, "Meera").getByRole("button", { name: "Remove the money lent to Meera" }).click()
  const remove = dialog(page, "Remove the money lent to Meera?")
  await expect(remove).toContainText(`₹1,500 goes back into ${HDFC}.`)
  await remove.getByRole("button", { name: "Remove" }).click()
  await expect(toast(page, "Removed.")).toBeVisible()
  await expect(box(page).getByText("Meera")).toHaveCount(0)
  // Rahul ₹3,000 + Asha ₹3,000.
  await expect(box(page)).toContainText("Owed to you ₹6,000")

  // 6. Activity: "HDFC Bank → Rahul (lent)", changed only from Money lent. Rahul's lending is
  // 10 days old, so it can sit in last month: show the last 30 days, not this month.
  await page.goto(`/transactions?period=custom&from=${addDays(demo.today, -30)}&to=${demo.today}`)
  const lendRow = page.getByRole("listitem").filter({ hasText: "Lent · Rahul" })
  await expect(lendRow.first()).toContainText(`${HDFC} → Rahul (lent)`)
  await expect(page.getByRole("button", { name: "Edit Lent · Rahul" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Void Lent · Rahul" })).toHaveCount(0)
  await page.getByRole("link", { name: "Change Lent · Rahul in Money lent" }).click()
  await expect(page).toHaveURL(/\/loans-liabilities#money-lent$/)

  // 7. Overview: "Owed to you" in net worth (₹44,000 + ₹6,000); Coming up lists money due back,
  // not subtracted; the bell has Asha overdue.
  await page.goto("/")
  const worth = page.locator("[data-slot=card]").filter({ has: page.getByRole("heading", { name: "Net worth" }) })
  await expect(worth).toContainText("Owed to you")
  await expect(worth).toContainText("₹6,000")
  await expect(worth).toContainText("₹50,000")
  await worth.screenshot({ path: `${SHOTS}/1440-money-lent-net-worth.png`, animations: "disabled" })
  await page.setViewportSize({ width: 390, height: 844 })
  await worth.screenshot({ path: `${SHOTS}/390-money-lent-net-worth.png`, animations: "disabled" })
  await page.setViewportSize({ width: 1440, height: 900 })
  const dueBack = page.getByRole("list", { name: "Money due back" })
  await expect(dueBack.getByRole("listitem")).toHaveCount(2)
  await expect(dueBack.getByRole("listitem").first()).toContainText("Asha")
  await expect(dueBack.getByRole("listitem").first()).toContainText("Overdue")
  await expect(dueBack.getByRole("listitem").nth(1)).toContainText("Due back")
  await expect(page.getByRole("list", { name: "Bills coming up" })).toHaveCount(0)
  await page.getByRole("button", { name: /^Notifications/ }).click()
  await expect(page.getByRole("link", { name: /Asha.*Money lent · Overdue by 3 days/ })).toBeVisible()
  await page.keyboard.press("Escape")

  // 8. Reports: the net worth trend counts it.
  await page.goto("/reports")
  await expect(page.getByText(/Money lent still owed to you counts as an asset/)).toBeVisible()
})

test("lent accounts never appear or count as money: pickers, Income, CSV export, Safe to spend", async ({ page }) => {
  const demo = await demoUser(page, "money-lent-money")
  const hdfc = await addBankAccount(demo, { balance: "50000", daysAgo: 30 })
  ok(
    await saveTransaction(demo.client, {
      type: "expense", amount: "400", categoryId: (await demo.client.from("categories").select("id").eq("kind", "expense").eq("icon", "food").limit(1).single()).data!.id,
      accountId: hdfc, counterAccountId: "", paymentMode: "", refundOfId: "", occurredOn: demo.today, note: "Lunch", idempotencyKey: newRequestKey(),
    }),
    "Add lunch",
  )
  // Lent today: lowers today's remaining amount at once, without being spending.
  await lend(demo, { person: "Rahul", amount: "5000", from: hdfc, daysAgo: 0, backIn: 10 })

  // Income: only HDFC Bank, at ₹44,600; Total available never includes what Rahul owes.
  await page.goto("/income")
  await expect(incomeAccountRow(page, HDFC)).toBeVisible()
  await expect(page.locator("main").getByText("Rahul")).toHaveCount(0)
  await expect(page.locator("main")).toContainText("₹44,600")

  // Account pickers (add an entry, Lend money): bank, cash and other only.
  await page.goto("/transactions")
  await page.getByRole("link", { name: "Add expense" }).first().click()
  const pickers = page.getByRole("dialog").locator("select")
  await expect(pickers.first()).toBeVisible()
  for (const select of await pickers.all()) await expect(select.locator("option", { hasText: "Rahul" })).toHaveCount(0)
  await page.keyboard.press("Escape")

  // Safe to spend: the ₹5,000 isn't spending (₹400 spent today), but today's remaining drops.
  await page.goto("/")
  const safe = page.locator("[data-slot=card]").filter({ has: page.getByRole("heading", { name: "Safe to spend today", exact: true }) })
  await expect(safe.getByText("Includes ₹5,000 you lent today (not spending)", { exact: true })).toBeVisible()
  await expect(safe.getByRole("progressbar", { name: /^₹400 spent today of / })).toBeVisible()

  // CSV export: Rahul only as "Rahul (lent)", and never offered as an account to export.
  await page.goto("/reports")
  const exportCard = page.locator("[data-slot=card]").filter({ has: page.getByRole("heading", { name: "Export CSV" }) })
  await expect(exportCard.getByLabel("Account (optional)").locator("option", { hasText: "Rahul" })).toHaveCount(0)
  const [download] = await Promise.all([page.waitForEvent("download"), exportCard.getByRole("button", { name: "Download CSV" }).click()])
  const csv = readFileSync((await download.path())!, "utf8")
  const lines = csv.replace(/^﻿/, "").split("\r\n").filter(Boolean)
  expect(lines.find((l) => l.includes(",Transfer,"))).toMatch(new RegExp(`^${demo.today},Transfer,5000\\.00,INR,${HDFC},Rahul \\(lent\\),,,Lent · Rahul,$`))
  expect(lines.filter((l) => l.split(",")[4] === "Rahul")).toEqual([])
})

test("statement import: a lending is the existing entry for its bank line, and lent accounts are never a transfer target", async ({ page }) => {
  const demo = await demoUser(page, "money-lent-import")
  const pnb = await addBankAccount(demo, { name: "Punjab National Bank", last4: "4821", balance: "24600", daysAgo: 10 })
  // The statement's ₹5,000 debit 3 days ago is this lending.
  await lend(demo, { person: "Rahul", amount: "5000", from: pnb, daysAgo: 3, backIn: 10 })

  const PNB = "Punjab National Bank ··4821"
  await page.goto("/income")
  await incomeAccountRow(page, PNB).getByRole("button", { name: `Actions for ${PNB}` }).click()
  await page.getByRole("menuitem", { name: "Import statement" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Import statement" })).toBeVisible()
  const rows = savingsDefaultRows(demo.today).map((r) => (r.date > demo.today ? { ...r, date: demo.today } : r))
  expect(rows.find((r) => r.remarks[0] === "IMPS/TRANSFER TO OWN ACCOUNT")?.date).toBe(isoDaysBefore(demo.today, 3))
  await page
    .getByLabel(/statement \(PDF or CSV\)$/)
    .setInputFiles({ name: "statement.pdf", mimeType: "application/pdf", buffer: Buffer.from(syntheticPdf(pnbSavingsPages({ rows }))) })
  const review = page.getByRole("region", { name: "Review the statement" })
  const lineOf = (start: RegExp) => review.getByRole("list", { name: "Statement lines" }).getByRole("listitem").filter({ hasText: start })
  // The lending is the bank's ₹5,000 debit: already recorded, so it is never imported twice.
  await expect(lineOf(/^IMPS\/TRANSFER TO OWN ACCOUNT/)).toContainText("recorded as a transfer")
  await expect(lineOf(/^IMPS\/TRANSFER TO OWN ACCOUNT/)).toContainText("Already imported")
  // Any other debit as a transfer: Rahul is never offered as the account it went to.
  const fresh = lineOf(/^UPI\/DR\/412345678901\/FRESH BASKET|^FRESH BASKET/)
  await fresh.getByRole("combobox", { name: /^What is / }).selectOption({ label: "Transfer to my own account" })
  const to = fresh.getByRole("combobox", { name: /^To account for / })
  await expect(to).toBeVisible()
  await expect(to.locator("option", { hasText: "Rahul" })).toHaveCount(0)
})

test("Roma: lending is not spending, and Rahul is never named to the provider", async ({ page }) => {
  const demo = await demoUser(page, "money-lent-roma")
  const hdfc = await addBankAccount(demo, { balance: "50000", daysAgo: 30 })
  const food = (await demo.client.from("categories").select("id").eq("kind", "expense").eq("icon", "food").limit(1).single()).data!.id
  ok(
    await saveTransaction(demo.client, {
      type: "expense", amount: "400", categoryId: food, accountId: hdfc, counterAccountId: "", paymentMode: "", refundOfId: "", occurredOn: demo.today, note: "Lunch", idempotencyKey: newRequestKey(),
    }),
    "Add lunch",
  )
  await lend(demo, { person: "Rahul", amount: "5000", from: hdfc, daysAgo: 0, backIn: 10 })

  await page.goto("/settings")
  await page.getByRole("button", { name: "Turn Roma on" }).click()
  await expect(page.getByRole("status").getByText("Roma is on.")).toBeVisible()
  await page.goto("/roma")
  const box = page.getByLabel("Your question")
  const answers = page.getByRole("list", { name: "Roma's answers" })
  await box.fill("What did I spend this month?")
  await box.press("Enter")
  await expect(answers.getByText(/^You spent ₹400 from 1 [A-Z][a-z]{2}(?: to \d{1,2} [A-Z][a-z]{2})? \d{4}, across 1 expense\./)).toBeVisible()

  await box.fill("Find my entries this month")
  await box.press("Enter")
  await answers.getByRole("button", { name: "Allow descriptions" }).click()
  await expect(answers.getByRole("status").getByText(/^Descriptions allowed\./)).toBeVisible()
  await box.fill("Find my entries this month")
  await box.press("Enter")
  // The lending is the newest entry: sent without its note ("Lent · Rahul") or the person's name.
  await expect(answers.getByText(/^I found 2 entries\. The newest is ₹5,000 on \d{1,2} [A-Z][a-z]{2} \d{4}\./).last()).toBeVisible()
  await expect(answers.getByText(/Rahul/)).toHaveCount(0)
})

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
/** "4 Dec 2026", as the page writes dates. */
function fullDateOf(iso: string) {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number]
  return `${d} ${MONTHS[m - 1]} ${y}`
}
