import type { RomaRating } from "@fin-creador/schemas"

// What a tap does in the feedback UI (14.0d), the same on web and phone.

/**
 * A tap on 👍 or 👎 under a Roma answer. 👍 saves at once (nothing to save if already 👍).
 * 👎 saves at once too, so closing the sheet still counts it, and opens the sheet for a reason,
 * a comment and sharing. A rating can be changed, never removed.
 */
export function romaThumbTap(current: RomaRating | null, tapped: RomaRating): { save: RomaRating | null; openDetails: boolean } {
  if (tapped === "up") return { save: current === "up" ? null : "up", openDetails: false }
  return { save: current === "down" ? null : "down", openDetails: true }
}

/** Stars: choosing a star sets it; choosing the chosen star again clears the rating (it is optional). */
export function toggleStar(current: string, star: number): string {
  return current === String(star) ? "" : String(star)
}

/** "12 / 1,000" under the message box (no Intl: Hermes-safe). */
export function charCount(text: string, max: number): string {
  const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return `${group(text.length)} / ${group(max)}`
}
