import { describe, expect, it } from "vitest";
import { type RomaStreamResponse, readRomaStream } from "./roma-stream";

// Node has TextEncoder; this package's own types don't (it also runs on Hermes).
const encoder = new (globalThis as unknown as { TextEncoder: new () => { encode(s: string): Uint8Array } }).TextEncoder();

/** A response whose body arrives in the given pieces (split anywhere, even inside a line). */
function streamed(pieces: string[]): RomaStreamResponse {
  const chunks = pieces.map((p) => encoder.encode(p));
  return {
    body: { getReader: () => ({ read: async () => (chunks.length > 0 ? { done: false, value: chunks.shift() } : { done: true }) }) },
    text: async () => pieces.join(""),
  };
}

const done = { type: "done", status: 200, body: { status: "answer", answer: "Final." } };

describe("readRomaStream (14.8a)", () => {
  it("adds each text line, clears on reset, and returns the done body", async () => {
    const seen: string[] = [];
    const whole = [
      JSON.stringify({ type: "text", text: "Let me check. " }),
      JSON.stringify({ type: "reset" }),
      JSON.stringify({ type: "text", text: "You spent ₹8,200. " }),
      JSON.stringify({ type: "text", text: "That's all. " }),
      JSON.stringify(done),
    ].join("\n");
    // Split mid-line, as a network may deliver it.
    const pieces = [whole.slice(0, 10), whole.slice(10, 47), whole.slice(47)];
    const out = await readRomaStream(streamed(pieces), (t) => seen.push(t));
    expect(seen).toEqual(["Let me check. ", "", "You spent ₹8,200. ", "You spent ₹8,200. That's all. "]);
    expect(out).toEqual({ status: 200, body: done.body });
  });

  it("reads the whole body at once where the platform can't stream", async () => {
    const seen: string[] = [];
    const out = await readRomaStream({ body: null, text: async () => `${JSON.stringify({ type: "text", text: "Hi. " })}\n${JSON.stringify(done)}\n` }, (t) => seen.push(t));
    expect(seen).toEqual(["Hi. "]);
    expect(out?.status).toBe(200);
  });

  it("skips lines it doesn't know, and gives null when no done line came", async () => {
    const out = await readRomaStream(streamed(["not json\n", '{"type":"text","text":5}\n', '{"type":"text","text":"A. "}\n']), () => undefined);
    expect(out).toBeNull();
  });
});
