import { describe, expect, it, vi } from "vitest"
import type { UserClient } from "../income/client"
import { appleSubject, confirmsDeletion, deleteAfterReauth, deleteMyAccount, reauthMethod, reauthWithPasswordAndDelete } from "./index"

function client(opts: { user?: boolean; error?: { code: string } | null; signIn?: { userId?: string; error?: { status: number } } } = {}) {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: opts.error ?? null })
  const getUser = vi.fn().mockResolvedValue({ data: { user: opts.user === false ? null : { id: "u1", email: "asha@example.test" } } })
  const signInWithPassword = vi.fn().mockResolvedValue({
    data: { user: opts.signIn?.error ? null : { id: opts.signIn?.userId ?? "u1" } },
    error: opts.signIn?.error ?? null,
  })
  return { rpc, signInWithPassword, supabase: { rpc, auth: { getUser, signInWithPassword } } as unknown as UserClient }
}

describe("confirmsDeletion", () => {
  it("needs DELETE exactly, spaces around ignored", () => {
    expect(confirmsDeletion("DELETE")).toBe(true)
    expect(confirmsDeletion("  DELETE ")).toBe(true)
    expect(confirmsDeletion("delete")).toBe(false)
    expect(confirmsDeletion("")).toBe(false)
    expect(confirmsDeletion("DELETE ME")).toBe(false)
  })
})

describe("reauthMethod", () => {
  it("password when the account has an email login, Google otherwise", () => {
    expect(reauthMethod({ identities: [{ provider: "email" }], app_metadata: {} } as never)).toBe("password")
    expect(reauthMethod({ identities: [], app_metadata: { providers: ["email", "google"] } } as never)).toBe("password")
    expect(reauthMethod({ identities: [{ provider: "google" }], app_metadata: { provider: "google" } } as never)).toBe("google")
  })

  it("Apple whenever an Apple login is linked, even beside email or Google (its tokens must be revoked)", () => {
    expect(reauthMethod({ identities: [{ provider: "apple" }], app_metadata: {} } as never)).toBe("apple")
    expect(reauthMethod({ identities: [{ provider: "email" }, { provider: "apple" }], app_metadata: {} } as never)).toBe("apple")
    expect(reauthMethod({ identities: [], app_metadata: { providers: ["google", "apple"] } } as never)).toBe("apple")
  })
})

describe("appleSubject", () => {
  it("is the Apple identity's sub, falling back to its id; null without an Apple login", () => {
    expect(appleSubject({ identities: [{ provider: "google", id: "g1", identity_data: { sub: "g1" } }, { provider: "apple", id: "x", identity_data: { sub: "001.abc" } }] } as never)).toBe("001.abc")
    expect(appleSubject({ identities: [{ provider: "apple", id: "001.def", identity_data: {} }] } as never)).toBe("001.def")
    expect(appleSubject({ identities: [{ provider: "email", id: "u1" }] } as never)).toBeNull()
    expect(appleSubject({} as never)).toBeNull()
  })
})

describe("deleteMyAccount", () => {
  it("calls the database function with the word", async () => {
    const { rpc, supabase } = client()
    expect(await deleteMyAccount(supabase, "DELETE")).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith("delete_my_account", { p_confirm: "DELETE" })
  })

  it("refuses an account with an Apple login (its tokens are revoked by the delete-apple route)", async () => {
    const { rpc, supabase } = client()
    ;(supabase.auth.getUser as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { user: { id: "u1", identities: [{ provider: "apple", id: "001.abc", identity_data: { sub: "001.abc" } }] } },
    })
    const result = await deleteMyAccount(supabase, "DELETE")
    expect(result.ok).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })

  it("refuses without the word and never calls the database", async () => {
    const { rpc, supabase } = client()
    expect(await deleteMyAccount(supabase, "delete")).toMatchObject({ ok: false, field: "confirm" })
    expect(rpc).not.toHaveBeenCalled()
  })

  it("refuses when signed out", async () => {
    const { rpc, supabase } = client({ user: false })
    expect(await deleteMyAccount(supabase, "DELETE")).toMatchObject({ ok: false, message: expect.stringContaining("sign in") })
    expect(rpc).not.toHaveBeenCalled()
  })

  it("asks for a fresh sign-in on FC080", async () => {
    const { supabase } = client({ error: { code: "FC080" } })
    expect(await deleteMyAccount(supabase, "DELETE")).toEqual({ ok: false, reauth: true, message: "Please sign in again to delete your account." })
  })

  it("shows a plain message when the database fails", async () => {
    const { supabase } = client({ error: { code: "57014" } })
    expect(await deleteMyAccount(supabase, "DELETE")).toMatchObject({ ok: false, message: expect.stringContaining("couldn't delete") })
  })
})

describe("reauthWithPasswordAndDelete", () => {
  it("signs in with the account's own email, then deletes", async () => {
    const { rpc, signInWithPassword, supabase } = client()
    expect(await reauthWithPasswordAndDelete(supabase, "DELETE", "secret-pass")).toEqual({ ok: true })
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "asha@example.test", password: "secret-pass" })
    expect(rpc).toHaveBeenCalledOnce()
  })

  it("a wrong password deletes nothing", async () => {
    const { rpc, supabase } = client({ signIn: { error: { status: 400 } } })
    expect(await reauthWithPasswordAndDelete(supabase, "DELETE", "wrong")).toMatchObject({ ok: false, field: "password" })
    expect(rpc).not.toHaveBeenCalled()
  })

  it("an empty password is refused before signing in", async () => {
    const { signInWithPassword, supabase } = client()
    expect(await reauthWithPasswordAndDelete(supabase, "DELETE", "")).toMatchObject({ ok: false, field: "password" })
    expect(signInWithPassword).not.toHaveBeenCalled()
  })
})

describe("deleteAfterReauth", () => {
  it("deletes when the fresh sign-in is the same account", async () => {
    const { rpc, supabase } = client()
    expect(await deleteAfterReauth(supabase, "DELETE", "u1")).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledOnce()
  })

  it("never deletes a different account", async () => {
    const { rpc, supabase } = client()
    expect(await deleteAfterReauth(supabase, "DELETE", "someone-else")).toMatchObject({ ok: false })
    expect(rpc).not.toHaveBeenCalled()
  })
})
