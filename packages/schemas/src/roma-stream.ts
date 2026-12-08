// Reading Roma's streamed answer (Sprint 14.8a), shared by the web and the phone. With
// `Accept: application/x-ndjson`, POST /api/ai/chat answers one JSON object a line: "text" (a
// checked sentence to add), "reset" (clear what was added), then "done" with the HTTP status and
// the same body the JSON response would have. Lines that aren't one of these are skipped. The
// streamed text is only a preview: the "done" body is parsed (romaChatResponseSchema) and replaces it.

/** The header that asks for the streamed answer. */
export const ROMA_STREAM_ACCEPT = "application/x-ndjson";

export type RomaStreamDone = { status: number; body: unknown };

type Line = { type: "text"; text: string } | { type: "reset" } | ({ type: "done" } & RomaStreamDone);

function parseLine(line: string): Line | null {
  if (!line.trim()) return null;
  try {
    const value: unknown = JSON.parse(line);
    if (typeof value !== "object" || value === null) return null;
    const v = value as Record<string, unknown>;
    if (v.type === "text" && typeof v.text === "string") return { type: "text", text: v.text };
    if (v.type === "reset") return { type: "reset" };
    if (v.type === "done" && typeof v.status === "number") return { type: "done", status: v.status, body: v.body };
  } catch {
    // Not a line we know: skipped.
  }
  return null;
}

/** The parts of a fetch Response the reader uses (no DOM types: this package runs on Hermes too). */
export type RomaStreamResponse = {
  body?: { getReader?: () => { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
  text(): Promise<string>;
};

type Decoder = { decode(input?: Uint8Array, options?: { stream: boolean }): string };
const TextDecoderClass = (globalThis as { TextDecoder?: new () => Decoder }).TextDecoder;

/** A response's lines as they arrive; the whole body at once where the platform can't stream or decode. */
async function* lines(response: RomaStreamResponse): AsyncGenerator<string> {
  const reader = TextDecoderClass && typeof response.body?.getReader === "function" ? response.body.getReader() : null;
  if (!reader || !TextDecoderClass) {
    yield* (await response.text()).split("\n");
    return;
  }
  const decoder = new TextDecoderClass();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end = buffer.indexOf("\n");
    while (end >= 0) {
      yield buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      end = buffer.indexOf("\n");
    }
  }
  buffer += decoder.decode();
  if (buffer) yield buffer;
}

/**
 * Reads a streamed answer: `onText` gets the text so far after each line that changes it. Returns
 * the "done" line's status and body, or null when the stream ended without one.
 */
export async function readRomaStream(
  response: RomaStreamResponse,
  onText: (textSoFar: string) => void,
): Promise<RomaStreamDone | null> {
  let text = "";
  for await (const raw of lines(response)) {
    const line = parseLine(raw);
    if (!line) continue;
    if (line.type === "done") return { status: line.status, body: line.body };
    text = line.type === "reset" ? "" : text + line.text;
    onText(text);
  }
  return null;
}
