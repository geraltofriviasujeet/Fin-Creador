import { describe, expect, it, vi } from "vitest"
import type { UserClient } from "../income/client"
import { confirmsDeletion, deleteMyAccount } from "./index"

function client(opts: { user?: boolean; error?: { code: string } | null } = {}) {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: opts.error ?? null })
  const getUser = vi.fn().mockResolvedValue({ data: { user: opts.user === false ? null : { id: "u1" } } })
  return { rpc, supabase: { rpc, auth: { getUser } } as unknown as UserClient }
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

describe("deleteMyAccount", () => {
  it("calls the database function with the word", async () => {
    const { rpc, supabase } = client()
    expect(await deleteMyAccount(supabase, "DELETE")).toEqual({ ok: true })
    expect(rpc).toHaveBeenCalledWith("delete_my_account", { p_confirm: "DELETE" })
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

  it("shows a plain message when the database fails", async () => {
    const { supabase } = client({ error: { code: "57014" } })
    expect(await deleteMyAccount(supabase, "DELETE")).toMatchObject({ ok: false, message: expect.stringContaining("couldn't delete") })
  })
})
