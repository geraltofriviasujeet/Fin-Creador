import "server-only"
import { cache } from "react"
import { userToday } from "@fin-creador/api"
import { createClient } from "./server"

/**
 * The signed-in person's local date, read once per request (React cache): the Overview and its
 * Net worth card share it instead of each loader reading it again (Home 504s, 2026-12-09).
 */
export const requestToday = cache(async () => userToday(await createClient()))
