import { describe, expect, it, vi } from "vitest";
import { ROMA_TIMEOUT_MS, askRoma, readRomaStatus } from "./roma-client";

const answer = {
  status: "answer",
  answer: "You spent ₹1,634.50 from 2026-11-01 to 2026-11-29, across 2 expenses.",
  figures: [{ label: "Spent", value: "₹1,634.50" }],
  periods: [{ from: "2026-11-01", to: "2026-11-29" }],
  basis: { records: true, knowledge: false, calculated: false },
  conversationId: "c1",
  saved: true,
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function deps(responses: (Response | Error)[], over: Partial<Parameters<typeof askRoma>[1]> = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof globalThis.fetch;
  const refresh = vi.fn(async () => "fresh-token");
  return { calls, refresh, deps: { baseUrl: "https://web.example", fetch, accessToken: async () => "token", refresh, ...over } };
}

describe("askRoma", () => {
  it("sends the question with the bearer token and returns the parsed answer", async () => {
    const t = deps([json(200, answer)]);
    expect(await askRoma({ question: "What did I spend?", conversationId: null }, t.deps)).toEqual({ kind: "answer", answer });
    expect(t.calls[0]?.url).toBe("https://web.example/api/ai/chat");
    expect(t.calls[0]?.init.method).toBe("POST");
    expect((t.calls[0]?.init.headers as Record<string, string>).Authorization).toBe("Bearer token");
    expect(JSON.parse(String(t.calls[0]?.init.body))).toEqual({ question: "What did I spend?", conversationId: null });
    expect(t.refresh).not.toHaveBeenCalled();
  });

  it("sends a plan from the intake with the question (13d PR 6)", async () => {
    const t = deps([json(200, answer)]);
    const plan = { kind: "trip" as const, destination: "Goa", origin: "Delhi", month: "2027-01", nights: 4, travellers: 2, style: null };
    await askRoma({ question: "Plan my trip to Goa", conversationId: "c1", plan }, t.deps);
    expect(JSON.parse(String(t.calls[0]?.init.body))).toEqual({ question: "Plan my trip to Goa", conversationId: "c1", plan });
  });

  it("refreshes the session once on a 401 and asks again with the new token", async () => {
    const t = deps([json(401, { status: "error", code: "signed_out", message: "Sign in to ask Roma." }), json(200, answer)]);
    expect((await askRoma({ question: "q" }, t.deps)).kind).toBe("answer");
    expect(t.refresh).toHaveBeenCalledTimes(1);
    expect((t.calls[1]?.init.headers as Record<string, string>).Authorization).toBe("Bearer fresh-token");
  });

  it("is signed out after a second 401, or when the refresh fails, without a third call", async () => {
    const unauthorised = () => json(401, { status: "error", code: "signed_out", message: "Sign in to ask Roma." });
    const twice = deps([unauthorised(), unauthorised()]);
    expect(await askRoma({ question: "q" }, twice.deps)).toEqual({ kind: "signed_out" });
    expect(twice.calls).toHaveLength(2);
    const noRefresh = deps([unauthorised()], { refresh: async () => null });
    expect(await askRoma({ question: "q" }, noRefresh.deps)).toEqual({ kind: "signed_out" });
    expect(noRefresh.calls).toHaveLength(1);
  });

  it("refreshes first when there is no token, and is signed out when that fails", async () => {
    const t = deps([json(200, answer)], { accessToken: async () => null });
    expect((await askRoma({ question: "q" }, t.deps)).kind).toBe("answer");
    expect(t.refresh).toHaveBeenCalledTimes(1);
    const none = deps([], { accessToken: async () => null, refresh: async () => null });
    expect(await askRoma({ question: "q" }, none.deps)).toEqual({ kind: "signed_out" });
  });

  it("passes on the route's refusals with their message", async () => {
    const t = deps([json(429, { status: "error", code: "user_budget", message: "You've reached your Roma limit for this month. It resets on the 1st." })]);
    expect(await askRoma({ question: "q" }, t.deps)).toEqual({ kind: "refused", code: "user_budget", message: "You've reached your Roma limit for this month. It resets on the 1st." });
  });

  it("treats a body that isn't the route's as a server error", async () => {
    expect(await askRoma({ question: "q" }, deps([new Response("<html>", { status: 502 })]).deps)).toEqual({ kind: "server" });
    expect(await askRoma({ question: "q" }, deps([json(200, { status: "answer", answer: 1 })]).deps)).toEqual({ kind: "server" });
  });

  it("is offline when the request can't be made", async () => {
    expect(await askRoma({ question: "q" }, deps([new TypeError("Network request failed")]).deps)).toEqual({ kind: "offline" });
  });

  it("gives up just after the route's 60 s limit", async () => {
    expect(ROMA_TIMEOUT_MS).toBe(65_000);
    const fetch = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))))) as unknown as typeof globalThis.fetch;
    const outcome = await askRoma({ question: "q" }, { baseUrl: "https://web.example", fetch, accessToken: async () => "t", refresh: async () => "t", timeoutMs: 10 });
    expect(outcome).toEqual({ kind: "timeout" });
  });
});

describe("readRomaStatus", () => {
  it("reads the status with the bearer token", async () => {
    const status = { status: "ok", enabled: true, available: true, lookups: { outcome: "ok", credits: 5, limitedBy: null } };
    const t = deps([json(200, status)]);
    expect(await readRomaStatus(t.deps)).toEqual({ kind: "ok", status });
    expect(t.calls[0]?.url).toBe("https://web.example/api/ai/status");
    expect(t.calls[0]?.init.method).toBe("GET");
  });

  it("is a server error on anything else", async () => {
    expect(await readRomaStatus(deps([json(500, { status: "error" })]).deps)).toEqual({ kind: "server" });
  });
});

describe("askRoma, streamed (14.8a)", () => {
  const ndjson = (lines: unknown[]) =>
    new Response(lines.map((l) => JSON.stringify(l)).join("\n"), { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8" } });

  it("asks for the stream with streamFetch, shows the checked text so far, then the final answer", async () => {
    const plain = deps([]);
    const streamed = deps([ndjson([{ type: "text", text: "You spent ₹1,635. " }, { type: "text", text: "Across 2 expenses. " }, { type: "done", status: 200, body: answer }])]);
    const seen: string[] = [];
    const outcome = await askRoma({ question: "What did I spend?" }, { ...plain.deps, streamFetch: streamed.deps.fetch }, (t) => seen.push(t));
    expect(outcome).toEqual({ kind: "answer", answer });
    expect(seen).toEqual(["You spent ₹1,635. ", "You spent ₹1,635. Across 2 expenses. "]);
    expect((streamed.calls[0]?.init.headers as Record<string, string>).Accept).toBe("application/x-ndjson, application/json");
    expect(plain.calls).toHaveLength(0);
  });

  it("takes a refusal from the done line, and a JSON reply (signed out) as before", async () => {
    const refused = deps([ndjson([{ type: "done", status: 422, body: { status: "error", code: "unverified", message: "Not shown." } }])]);
    expect(await askRoma({ question: "q" }, { ...refused.deps, streamFetch: refused.deps.fetch }, () => undefined)).toEqual({ kind: "refused", code: "unverified", message: "Not shown." });
    const json401 = deps([json(401, { status: "error", code: "signed_out", message: "Sign in to ask Roma." }), json(200, answer)]);
    expect((await askRoma({ question: "q" }, { ...json401.deps, streamFetch: json401.deps.fetch }, () => undefined)).kind).toBe("answer");
  });

  it("is a server problem when the stream ends without its last line", async () => {
    const cut = deps([ndjson([{ type: "text", text: "You spent" }])]);
    expect(await askRoma({ question: "q" }, { ...cut.deps, streamFetch: cut.deps.fetch }, () => undefined)).toEqual({ kind: "server" });
  });

  it("without onText, asks for plain JSON even when it could stream", async () => {
    const t = deps([json(200, answer)]);
    await askRoma({ question: "q" }, { ...t.deps, streamFetch: t.deps.fetch });
    expect((t.calls[0]?.init.headers as Record<string, string>).Accept).toBe("application/json");
  });
});
