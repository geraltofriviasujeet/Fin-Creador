import { describe, expect, it } from "vitest"
import { type UserClient, readSessionLocally, userToday } from "./client"

function fakeClient() {
  const calls: string[] = []
  const client = {
    auth: {
      getUser: async () => (calls.push("getUser"), { data: { user: { id: "user-1" } } }),
      getSession: async () => (calls.push("getSession"), { data: { session: { user: { id: "user-1" } } } }),
    },
    rpc: async (fn: string, args: unknown, options: unknown) => (calls.push(`${fn} ${JSON.stringify(args)} ${JSON.stringify(options)}`), { data: "2026-12-09", error: null }),
  }
  return { client: client as unknown as UserClient, calls }
}

describe("userToday", () => {
  it("on the server asks the auth server who is signed in (getUser), then reads today by GET", async () => {
    const { client, calls } = fakeClient()
    expect(await userToday(client)).toEqual({ ok: true, userId: "user-1", today: "2026-12-09" })
    expect(calls).toEqual(["getUser", 'user_local_today {"p_user_id":"user-1"} {"get":true}'])
  })

  it("on the phone reads the stored session instead (no auth request; RLS still checks the token)", async () => {
    const { client, calls } = fakeClient()
    readSessionLocally(client)
    await userToday(client)
    expect(calls[0]).toBe("getSession")
    expect(calls).not.toContain("getUser")
  })
})
