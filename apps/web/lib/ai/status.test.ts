import { romaStatusSchema } from "@fin-creador/schemas"
import { describe, expect, it, vi } from "vitest"
import { romaStatus } from "./status"

const lookups = { outcome: "ok" as const, credits: 7, limitedBy: null }

describe("romaStatus", () => {
  it("reports the opt-in, the server switch and lookups left", async () => {
    const loadLookups = vi.fn(async () => lookups)
    const body = await romaStatus({ llmOn: true, searchOn: true, loadEnabled: async () => true, loadLookups })
    expect(body).toEqual({ status: "ok", enabled: true, available: true, lookups })
    expect(loadLookups).toHaveBeenCalledWith(true)
    expect(romaStatusSchema.parse(body)).toEqual(body)
  })

  it("says lookups are disabled when the server has them off", async () => {
    const off = { outcome: "disabled" as const, credits: 0, limitedBy: null }
    const body = await romaStatus({ llmOn: true, searchOn: false, loadEnabled: async () => true, loadLookups: async () => off })
    expect(body?.lookups).toEqual(off)
  })

  it("doesn't count lookups for someone who hasn't turned Roma on", async () => {
    const loadLookups = vi.fn(async () => lookups)
    const body = await romaStatus({ llmOn: true, searchOn: true, loadEnabled: async () => false, loadLookups })
    expect(body).toEqual({ status: "ok", enabled: false, available: true, lookups: null })
    expect(loadLookups).not.toHaveBeenCalled()
  })

  it("reports the server switch off", async () => {
    const body = await romaStatus({ llmOn: false, searchOn: false, loadEnabled: async () => true, loadLookups: async () => lookups })
    expect(body).toEqual({ status: "ok", enabled: true, available: false, lookups: { outcome: "disabled", credits: 0, limitedBy: null } })
  })

  it("is null when the profile can't be read, and a failed lookups read is only null", async () => {
    expect(await romaStatus({ llmOn: true, searchOn: true, loadEnabled: async () => null, loadLookups: async () => lookups })).toBeNull()
    const body = await romaStatus({ llmOn: true, searchOn: true, loadEnabled: async () => true, loadLookups: async () => Promise.reject(new Error("x")) })
    expect(body?.lookups).toBeNull()
  })
})
