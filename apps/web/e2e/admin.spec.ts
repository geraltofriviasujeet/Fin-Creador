import { execFileSync } from "node:child_process"
import { expect, test } from "@playwright/test"
import { PASSWORD, signUpConfirmed, uniqueEmail } from "./helpers"

// Admin Command Centre (15a). The person is made an admin with SQL, as the owner does, on the
// runner's throwaway database (E2E_DB_URL, set only by the CI step; never a hosted database).

const DB_URL = process.env.E2E_DB_URL ?? ""
const ADMIN_PAGES = ["/admin", "/admin/feedback", "/admin/roma", "/admin/errors"]

function sql(email: string, script: string) {
  execFileSync("psql", [DB_URL, "-q", "-v", "ON_ERROR_STOP=1", "-v", `email=${email}`], { input: script, stdio: ["pipe", "pipe", "pipe"] })
}

test.skip(!DB_URL, "Needs the CI database URL (E2E_DB_URL); runs in CI only.")

test("signed out, every admin page is a 404", async ({ page }) => {
  for (const path of ADMIN_PAGES) {
    const response = await page.goto(path)
    expect(response?.status(), path).toBe(404)
  }
})

test("a person who isn't an admin gets a 404; an admin sees the Command Centre", async ({ page }) => {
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
  await expect(page.getByRole("group", { name: "Sign-ups" })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "Admin" })).toBeVisible()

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
  await expect(page.getByRole("heading", { level: 1, name: "Roma quality" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "AI spend this month" })).toBeVisible()
  await page.goto("/admin/errors")
  await expect(page.getByRole("heading", { level: 1, name: "Errors" })).toBeVisible()

  // An old sign-in: asked to sign in again, then back in.
  sql(email, `update auth.users set last_sign_in_at = now() - interval '1 hour' where email = :'email';`)
  await page.goto("/admin")
  await expect(page.getByRole("heading", { name: "Sign in again" })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0)
  await page.getByLabel("Your password").fill(PASSWORD)
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible()
})
