// "How FinCreador works" (14.0c): the first-time tutorial's cards and the per-user "seen" key.
// Pure, so Vitest can test it; the icons are picked in components/tutorial.tsx by card id.
import type { Href } from "expo-router";

export type TutorialCard = {
  id: "account" | "income" | "expense" | "budget" | "loans" | "investments" | "roma";
  title: string;
  body: string;
  /** Where "Show me" goes. */
  href: Href;
};

export const TUTORIAL_TITLE = "How FinCreador works";

export const TUTORIAL_CARDS: readonly TutorialCard[] = [
  {
    id: "account",
    title: "Add your bank account",
    body: "Add your bank account and its current balance. This is where your money starts.",
    href: { pathname: "/sheets/account", params: { kind: "bank" } },
  },
  {
    id: "income",
    title: "Add your income",
    body: "Add your income when it arrives: salary, freelance, anything.",
    href: { pathname: "/add", params: { type: "income" } },
  },
  {
    id: "expense",
    title: "Add an expense in seconds",
    body: "Tap ＋, enter the amount, then pick the account and the category.",
    href: { pathname: "/add", params: { type: "expense" } },
  },
  {
    id: "budget",
    title: "Set monthly budgets",
    body: "Set a monthly budget for each spending category in Goals, and see how much is left.",
    href: "/plan",
  },
  {
    id: "loans",
    title: "Loans, EMIs and card dues",
    body: "Add your loans, EMIs and credit card dues in Loans & liabilities.",
    href: "/loans",
  },
  {
    id: "investments",
    title: "Track investments",
    body: "Shares, mutual funds, ETFs and FDs, with your profit or loss.",
    href: "/investments",
  },
  {
    id: "roma",
    title: "Ask Roma",
    body: "Roma is your AI finance agent. Ask “How much did I spend on food this month?” or “Can I afford a ₹40,000 trip in March?”",
    href: "/roma",
  },
];

/** The device-only "seen" flag, one per user (no database change). */
export const tutorialSeenKey = (userId: string) => `fincreador.tutorial-seen.${userId}`;

/** "2 of 7". */
export const tutorialStep = (index: number) => `${index + 1} of ${TUTORIAL_CARDS.length}`;

/** The page a swipe settled on, from the scroll offset; kept within the seven pages. */
export function tutorialPageAt(offsetX: number, pageWidth: number): number {
  if (!(pageWidth > 0)) return 0;
  return Math.min(TUTORIAL_CARDS.length - 1, Math.max(0, Math.round(offsetX / pageWidth)));
}
