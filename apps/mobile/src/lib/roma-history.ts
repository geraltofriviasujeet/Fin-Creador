import { FALLBACK_TIME_ZONE } from "@fin-creador/domain";
import {
  type RomaConversationSummary,
  type RomaStoredTurn,
  deleteAllRomaConversations,
  deleteRomaConversation,
  loadRomaConversationTurns,
  loadRomaConversations,
} from "@fin-creador/api";
import { getSupabase } from "./supabase";

// Roma's History on the phone (13d PR 4): the same shared reads and deletes as the web
// (packages/api/src/roma/history.ts), straight to Supabase as the signed-in user, so RLS limits
// every row to their own. Nothing goes through the web route and no model is called.

export type RomaHistory = { conversations: RomaConversationSummary[]; timeZone: string };

/** The person's conversations, newest first, and their time zone for the dates; null when unreadable. */
export async function loadRomaHistory(): Promise<RomaHistory | null> {
  const supabase = getSupabase();
  const [conversations, profile] = await Promise.all([
    loadRomaConversations(supabase).catch(() => null),
    supabase.from("profiles").select("time_zone").maybeSingle().then(
      (r) => r.data?.time_zone ?? FALLBACK_TIME_ZONE,
      () => FALLBACK_TIME_ZONE,
    ),
  ]);
  return conversations ? { conversations, timeZone: profile } : null;
}

/** One conversation's turns; null when it is gone (or not theirs), "error" when it can't be read. */
export function openRomaConversation(id: string): Promise<RomaStoredTurn[] | null | "error"> {
  return loadRomaConversationTurns(getSupabase(), id).catch(() => "error" as const);
}

export async function deleteRomaChat(id: string): Promise<boolean> {
  return (await deleteRomaConversation(getSupabase(), id).catch(() => ({ ok: false }))).ok;
}

export async function deleteAllRomaChats(): Promise<boolean> {
  return (await deleteAllRomaConversations(getSupabase()).catch(() => ({ ok: false }))).ok;
}

const KIND_LABEL = { question: null, trip: "Trip plan", purchase: "Purchase plan" } as const;

/** A row's type marker: plans are tagged, questions aren't. */
export const conversationTag = (c: Pick<RomaConversationSummary, "kind">): string | null => KIND_LABEL[c.kind];
