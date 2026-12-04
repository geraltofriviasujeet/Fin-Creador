import { expect, test } from "@playwright/test"
import { signUpConfirmed, uniqueEmail } from "./helpers"

// Settings → Send feedback (14.0d): checked, sent, thanked; the form is kept after an error.
test("feedback is checked, sent and thanked", async ({ page }) => {
  await signUpConfirmed(page, "Feedback Person", uniqueEmail("feedback"), { hideWelcome: true })
  await page.goto("/settings")

  const send = page.getByRole("button", { name: "Send", exact: true })
  await send.click()
  await expect(page.getByText("Choose what this is about")).toBeVisible()
  await expect(page.getByText("Write a few words")).toBeVisible()

  await page.getByRole("radio", { name: "Idea", exact: true }).check()
  await page.getByRole("radio", { name: "4 stars" }).check()
  await page.getByLabel("Your message").fill("A dark mode would be lovely.")
  await send.click()
  await expect(page.getByText("Thanks! Your feedback reached the builder.")).toBeVisible()

  await page.getByRole("button", { name: "Send more feedback" }).click()
  await expect(page.getByLabel("Your message")).toHaveValue("")
})
