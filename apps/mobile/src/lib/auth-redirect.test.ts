import { describe, expect, it } from "vitest";
import { APP_OAUTH_REDIRECT, oauthRedirectFor, webUrlAllowed } from "./auth-redirect";

describe("OAuth return address (14.6)", () => {
  it("release builds always return to fincreador://auth/callback, even inside Expo Go", () => {
    expect(APP_OAUTH_REDIRECT).toBe("fincreador://auth/callback");
    expect(oauthRedirectFor({ dev: false, expoGoHostUri: null })).toBe(APP_OAUTH_REDIRECT);
    expect(oauthRedirectFor({ dev: false, expoGoHostUri: "abc-8081.exp.direct" })).toBe(APP_OAUTH_REDIRECT);
  });

  it("development in Expo Go returns to the dev server's exp:// address", () => {
    expect(oauthRedirectFor({ dev: true, expoGoHostUri: "abc-anonymous-8081.exp.direct/" })).toBe("exp://abc-anonymous-8081.exp.direct/--/auth/callback");
  });

  it("development builds outside Expo Go use the app scheme", () => {
    expect(oauthRedirectFor({ dev: true, expoGoHostUri: undefined })).toBe(APP_OAUTH_REDIRECT);
  });

  it("never returns exp:// unless in development", () => {
    for (const host of [null, undefined, "", "192.168.1.6:8081", "x.exp.direct"]) {
      expect(oauthRedirectFor({ dev: false, expoGoHostUri: host }).startsWith("exp://")).toBe(false);
    }
  });
});

describe("web address for email links", () => {
  it("release builds need https; development may use the Mac's http address", () => {
    expect(webUrlAllowed("https://app.example.test", false)).toBe(true);
    expect(webUrlAllowed("http://192.168.1.6:3000", false)).toBe(false);
    expect(webUrlAllowed("http://192.168.1.6:3000", true)).toBe(true);
  });
});
