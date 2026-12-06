import { describe, expect, it, vi } from "vitest";
import { deleteAppleAccount } from "./apple-delete";

const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body });

describe("deleteAppleAccount", () => {
  it("posts the word and the code with the access token", async () => {
    const fetch = reply(200, { status: "ok" });
    expect(await deleteAppleAccount({ baseUrl: "https://app.test", fetch, accessToken: "tok" }, "DELETE", "code1")).toEqual({ ok: true });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://app.test/api/account/delete-apple");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(init.body)).toEqual({ confirm: "DELETE", authorizationCode: "code1" });
  });

  it("shows the server's message, and puts a confirm error on the field", async () => {
    const msg = "We couldn’t reach Apple, so nothing was deleted.";
    expect(await deleteAppleAccount({ baseUrl: "", fetch: reply(502, { status: "error", code: "apple_unavailable", message: msg }), accessToken: "t" }, "DELETE", "c")).toEqual({ ok: false, message: msg });
    expect(await deleteAppleAccount({ baseUrl: "", fetch: reply(400, { status: "error", code: "confirm", message: "Type DELETE to confirm." }), accessToken: "t" }, "x", "c")).toEqual({
      ok: false,
      message: "Type DELETE to confirm.",
      field: "confirm",
    });
  });

  it("an unexpected body or no network never counts as deleted", async () => {
    expect((await deleteAppleAccount({ baseUrl: "", fetch: reply(200, null), accessToken: "t" }, "DELETE", "c")).ok).toBe(false);
    const offline = vi.fn().mockRejectedValue(new TypeError("Network request failed"));
    expect((await deleteAppleAccount({ baseUrl: "", fetch: offline, accessToken: "t" }, "DELETE", "c")).ok).toBe(false);
  });
});
