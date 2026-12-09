import type { UserClient } from "../income/client"

// Network helpers shared by the web server and the phone (Home 504s, owner 2026-12-09).

const RETRY_STATUSES = new Set([502, 503, 504])

export type RetryTiming = { delayMs: number; jitterMs: number; random: () => number }
const DEFAULT_TIMING: RetryTiming = { delayMs: 500, jitterMs: 250, random: Math.random }

/** Resolves true after `ms`, or false at once if the signal aborts first. */
function pause(ms: number, signal: AbortSignal | null | undefined): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false)
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve(true)
    }, ms)
    signal?.addEventListener("abort", onAbort, { once: true })
  })
}

/**
 * A fetch that retries a read once: only GET or HEAD, only on 502, 503 or 504 (a gateway that
 * gave up, not an answer from the database), after about 500 ms plus jitter. Writes are never
 * retried, so a save can't run twice. An aborted request is not retried.
 */
export function withReadRetry(baseFetch: typeof fetch, timing: RetryTiming = DEFAULT_TIMING): typeof fetch {
  return async (input, init) => {
    const request = typeof Request !== "undefined" && input instanceof Request ? input : null
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase()
    const response = await baseFetch(input, init)
    if ((method !== "GET" && method !== "HEAD") || !RETRY_STATUSES.has(response.status)) return response
    const waited = await pause(timing.delayMs + Math.floor(timing.random() * timing.jitterMs), init?.signal ?? request?.signal)
    if (!waited) return response
    return baseFetch(input, init)
  }
}

const BUILDER_METHODS = new Set(["select", "insert", "update", "upsert", "delete"])

/**
 * The same client, with every table read and database function call tied to `signal`: when it
 * aborts, the requests still in flight are cancelled (not just ignored). Auth calls are not tied.
 */
export function withAbortSignal(supabase: UserClient, signal: AbortSignal): UserClient {
  return new Proxy(supabase, {
    get(target, prop) {
      if (prop === "rpc") {
        return (...args: Parameters<UserClient["rpc"]>) => target.rpc(...args).abortSignal(signal)
      }
      if (prop === "from") {
        return (relation: string) => {
          const query = (target.from as (r: string) => object)(relation)
          return new Proxy(query, {
            get(q, method) {
              const value: unknown = Reflect.get(q, method, q)
              if (typeof value !== "function") return value
              if (typeof method === "string" && BUILDER_METHODS.has(method)) {
                return (...a: unknown[]) => (value.apply(q, a) as { abortSignal: (s: AbortSignal) => unknown }).abortSignal(signal)
              }
              return value.bind(q)
            },
          })
        }
      }
      const value: unknown = Reflect.get(target, prop, target)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
}
