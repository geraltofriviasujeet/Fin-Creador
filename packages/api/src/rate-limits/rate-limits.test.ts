import { describe, expect, it } from "vitest"
import type { UserClient } from "../income/client"
import { ACTION_HOURLY_LIMITS, takeActionSlot } from "./index"

const client = (answer: { data?: unknown; error?: unknown } | "throw") =>
  ({
    rpc: async (fn: string, args: unknown) => {
      if (answer === "throw") throw new Error("offline")
      expect(fn).toBe("take_action_slot")
      expect(args).toEqual({ p_action: "delete_apple" })
      return { data: answer.data ?? null, error: answer.error ?? null }
    },
  }) as unknown as Pick<UserClient, "rpc">

describe("takeActionSlot", () => {
  it("is ok only when the database says true", async () => {
    expect(await takeActionSlot(client({ data: true }), "delete_apple")).toBe("ok")
    expect(await takeActionSlot(client({ data: false }), "delete_apple")).toBe("limited")
    expect(await takeActionSlot(client({ data: null }), "delete_apple")).toBe("limited")
  })

  it("refuses when the database can't be asked", async () => {
    expect(await takeActionSlot(client({ error: { code: "42501" } }), "delete_apple")).toBe("error")
    expect(await takeActionSlot(client("throw"), "delete_apple")).toBe("error")
  })

  it("matches the limits in the migration: 10 exports and 5 Apple deletions an hour", () => {
    expect(ACTION_HOURLY_LIMITS).toEqual({ csv_export: 10, delete_apple: 5 })
  })
})
