import { describe, expect, it, vi } from "vitest";
import { confirmSignOut } from "./confirm-sign-out";

// Hoisted above the imports by Vitest.
vi.mock("react-native", () => ({ Alert: { alert: vi.fn() }, Platform: { OS: "ios" } }));

type Button = { text: string; style?: string; onPress?: () => void };

function phone() {
  let buttons: Button[] = [];
  let title = "";
  const alert = vi.fn((t: string, _m: string | undefined, b: Button[]) => {
    title = t;
    buttons = b;
  });
  return { deps: { os: "ios", alert, confirm: vi.fn(() => false) }, title: () => title, button: (text: string) => buttons.find((b) => b.text === text) };
}

describe("confirmSignOut (14.4)", () => {
  it("asks first and does not sign out until Sign out is tapped", () => {
    const signOut = vi.fn();
    const p = phone();
    confirmSignOut(signOut, p.deps);
    expect(p.title()).toBe("Sign out of FinCreador?");
    expect(signOut).not.toHaveBeenCalled();
    p.button("Sign out")?.onPress?.();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("Cancel only closes: no sign-out, nothing else runs", () => {
    const signOut = vi.fn();
    const p = phone();
    confirmSignOut(signOut, p.deps);
    const cancel = p.button("Cancel");
    expect(cancel?.style).toBe("cancel");
    expect(cancel?.onPress).toBeUndefined();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("on the web build uses the browser confirm; Cancel does nothing", () => {
    const signOut = vi.fn();
    const alert = vi.fn();
    confirmSignOut(signOut, { os: "web", alert, confirm: () => false });
    expect(signOut).not.toHaveBeenCalled();
    confirmSignOut(signOut, { os: "web", alert, confirm: () => true });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(alert).not.toHaveBeenCalled();
  });
});
