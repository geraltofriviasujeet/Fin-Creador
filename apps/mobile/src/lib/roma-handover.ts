// A question handed to the Roma tab from another screen (13d PR 5): a goal's Ask Roma fills one
// in, Home's Ask Roma clears the box (""). Kept in memory, not in the route's params: going to a
// tab with params from a pushed screen stacked a second tab navigator. The Roma tab takes it when
// it gains focus; it is filled in only, never sent.

let pending: string | null = null;

export function handOverToRoma(question: string): void {
  pending = question;
}

/** The waiting hand-over, once; null when there is none. */
export function takeRomaHandOver(): string | null {
  const q = pending;
  pending = null;
  return q;
}
