import type { CheckedPlan, PlanRequest } from "@fin-creador/schemas";
import { useSyncExternalStore } from "react";

// A plan handed from the Roma tab to the plan sheet, and from there to the goal sheet's "Add to
// my goals" (13d PR 6). In memory, as roma-handover.ts: a checked plan is too big for a route's
// params. The goal added from a plan is kept here too, so the plan sheet and the chat say
// "Added to your goals" as soon as the goal sheet closes.

export type PlanHandOver = {
  plan: CheckedPlan;
  /** The plan's stored turn (null: the plan wasn't saved, so it can't be added as a goal). */
  messageId: string | null;
  /** The person's today when it was made (YYYY-MM-DD), for the heading. */
  madeOn: string;
  /** The goal already added from it, as the route said. */
  goal: { id: string; name: string } | null;
  /** Its conversation, for "Open on the web" (a house goal is added on the web for now). */
  conversationId: string | null;
};

let shown: PlanHandOver | null = null;

export function showPlan(h: PlanHandOver): void {
  shown = h;
}

/** The plan the sheet shows; kept while it is open, so a re-render or the goal sheet can read it again. */
export function shownPlan(): PlanHandOver | null {
  return shown;
}

type Goal = { id: string; name: string };
const added = new Map<string, Goal>();
const listeners = new Set<() => void>();

/** A goal was added from the plan whose turn is `messageId`. */
export function planGoalAdded(messageId: string, goal: Goal): void {
  added.set(messageId, goal);
  for (const l of listeners) l();
}

export function planGoalOf(messageId: string | null): Goal | null {
  return messageId ? (added.get(messageId) ?? null) : null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The goal added from a plan in this session, else the one the route sent. */
export function usePlanGoal(messageId: string | null, initial: Goal | null): Goal | null {
  const goal = useSyncExternalStore(subscribe, () => planGoalOf(messageId));
  return goal ?? initial;
}

/** A shortlist's "Pick this model": the model's plan, made by the Roma tab when it is back in view. */
let picked: { plan: PlanRequest; words: string } | null = null;

export function pickModel(plan: PlanRequest, words: string): void {
  picked = { plan, words };
}

export function takePickedModel(): { plan: PlanRequest; words: string } | null {
  const p = picked;
  picked = null;
  return p;
}

/** Forgets every plan hand-over (account deletion's local wipe, 14.2). */
export function forgetRomaPlans(): void {
  shown = null;
  picked = null;
  added.clear();
  for (const l of listeners) l();
}
