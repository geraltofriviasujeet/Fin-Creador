// Metrics the brief asks for that the app doesn't record (15a-2). Each is the smallest
// privacy-safe signal that would measure it: proposed to the owner, NOT added. The admin pages
// show these words in place of the number until the owner approves one.

export const PROPOSED = {
  tour: "Proposed: profiles.welcome_finished_at, the database time the person first reaches the last welcome card. One timestamp, no content.",
  deletions:
    "Proposed: account_deletions_daily (day, count), counted when an account is deleted, with no user id or email, so a deleted person leaves nothing that points back to them.",
  app_lock:
    "Proposed: app_lock_on on today's app_activity_days row, sent by the phone with the app-open signal it already sends. One true/false per person per day; nothing else about the lock.",
  reminders:
    "Proposed: reminders_on on today's app_activity_days row, sent with the app-open signal. One true/false per person per day; not the reminder time.",
  roma_outcome:
    "Proposed: an outcome code on roma_usage when a question ends (answered, held_back, tone, refusal, timeout, unavailable). A code only: never the question, the answer or the figures.",
} as const
