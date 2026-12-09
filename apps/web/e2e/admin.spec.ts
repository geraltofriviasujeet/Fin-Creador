import { execFileSync } from "node:child_process"
import { type BrowserContext, expect, test } from "@playwright/test"
import { PASSWORD, signIn, signUpConfirmed, uniqueEmail } from "./helpers"

// Admin Command Centre (15a). The person is made an admin with SQL, as the owner does, on the
// runner's throwaway database (E2E_DB_URL, set only by the CI step; never a hosted database).

const DB_URL = process.env.E2E_DB_URL ?? ""
const ADMIN_PAGES = [
  "/admin",
  "/admin/users",
  "/admin/engagement",
  "/admin/feedback",
  "/admin/roma",
  "/admin/errors",
  "/admin/crashes",
  "/admin/performance",
  "/admin/infrastructure",
  "/admin/downloads",
  "/admin/marketing",
  "/admin/acquisition",
]

function sql(email: string, script: string) {
  execFileSync("psql", [DB_URL, "-q", "-v", "ON_ERROR_STOP=1", "-v", `email=${email}`], { input: script, stdio: ["pipe", "pipe", "pipe"] })
}

/**
 * Marks this browser's access token as expired, so the next request refreshes it. The new token's
 * amr (the session's sign-in time) comes from the database, so an aged session shows up.
 * The Supabase cookie is "base64-" + base64url JSON, possibly split into .0, .1, … chunks.
 */
async function expireAccessToken(context: BrowserContext) {
  const parts = (await context.cookies())
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => Number(a.name.split(".").pop()) - Number(b.name.split(".").pop()))
  const first = parts[0]
  if (!first) throw new Error("no auth cookie")
  const base = first.name.replace(/\.\d+$/, "")
  const session = JSON.parse(Buffer.from(parts.map((c) => c.value).join("").replace(/^base64-/, ""), "base64url").toString())
  session.expires_at = Math.floor(Date.now() / 1000) - 60
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`
  for (const c of parts) await context.clearCookies({ name: c.name })
  const chunks = value.match(/.{1,3180}/g) ?? []
  await context.addCookies(
    chunks.map((v, i) => ({ ...first, name: chunks.length === 1 ? base : `${base}.${i}`, value: v }))
  )
}

test.skip(!DB_URL, "Needs the CI database URL (E2E_DB_URL); runs in CI only.")

test("signed out, every admin page is a 404", async ({ page }) => {
  for (const path of ADMIN_PAGES) {
    const response = await page.goto(path)
    expect(response?.status(), path).toBe(404)
  }
})

test("a person who isn't an admin gets a 404; an admin sees the Command Centre", async ({ page, browser }) => {
  const email = uniqueEmail("admin")
  await signUpConfirmed(page, "Admin Person", email, { hideWelcome: true })

  for (const path of ADMIN_PAGES) {
    const response = await page.goto(path)
    expect(response?.status(), path).toBe(404)
  }

  const message = `E2E admin feedback ${Date.now()}`
  sql(
    email,
    `insert into public.admins (user_id) select id from auth.users where email = :'email';
     insert into public.feedback (user_id, platform, app_version, kind, rating, message)
       select id, 'web', 'e2e', 'idea', 4, '${message}' from auth.users where email = :'email';`
  )

  // Overview
  const overview = await page.goto("/admin")
  expect(overview?.status()).toBe(200)
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible()
  await expect(page.getByRole("group", { name: "People" })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible()

  // The date range: 7 days, kept when moving to another page.
  await page.getByRole("navigation", { name: "Date range" }).getByRole("link", { name: "7 days" }).click()
  await expect(page).toHaveURL(/\/admin\?range=7$/)
  await expect(page.getByRole("navigation", { name: "Date range" }).getByRole("link", { name: "7 days" })).toHaveAttribute("aria-current", "true")
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Users & retention" }).click()
  await expect(page).toHaveURL(/\/admin\/users\?range=7$/)
  await expect(page.getByRole("heading", { level: 1, name: "Users & retention" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Activation funnel" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Download Activation funnel as CSV" })).toBeVisible()

  await page.goto("/admin/engagement")
  await expect(page.getByRole("heading", { level: 1, name: "Engagement & features" })).toBeVisible()
  await expect(page.getByRole("region", { name: "Feature use" })).toContainText("App lock on")

  await page.goto("/admin/crashes")
  await expect(page.getByText("Connect in 15b")).toBeVisible()

  // Feedback: shown with the sender's email; marked done.
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Feedback" }).click()
  const item = page.getByRole("listitem").filter({ hasText: message })
  await expect(item).toBeVisible()
  await expect(item.getByRole("link", { name: /Reply by email/ })).toHaveAttribute("href", new RegExp(`^mailto:${email.replace(/[.+]/g, "\\$&")}`))
  await item.getByRole("button", { name: "Mark done" }).click()
  await expect(item.getByText("Done", { exact: true })).toBeVisible()
  await page.goto("/admin/feedback?status=new")
  await expect(page.getByText(message)).toHaveCount(0)

  // Roma and Errors load.
  await page.goto("/admin/roma")
  await expect(page.getByRole("heading", { level: 1, name: "Roma" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "AI spend this month" })).toBeVisible()
  await page.goto("/admin/errors")
  await expect(page.getByRole("heading", { level: 1, name: "Errors" })).toBeVisible()

  // This session signed in 2 hours ago (aged in the database), and the same person has just
  // signed in on another device: this browser is still asked to sign in again.
  sql(
    email,
    `update auth.mfa_amr_claims set created_at = now() - interval '2 hours', updated_at = now() - interval '2 hours'
      where session_id in (select s.id from auth.sessions as s join auth.users as u on u.id = s.user_id where u.email = :'email');`
  )
  const other = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  const phone = await other.newPage()
  await phone.goto("/sign-in")
  await signIn(phone, email)
  await expect(phone).not.toHaveURL(/sign-in/)
  await phone.goto("/admin")
  await expect(phone.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible()
  await other.close()

  await expireAccessToken(page.context())
  await page.goto("/admin")
  await expect(page.getByRole("heading", { name: "Sign in again" })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0)

  // A fresh sign-in in this session passes.
  await page.getByLabel("Your password").fill(PASSWORD)
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible()
})
