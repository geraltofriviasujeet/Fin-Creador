// Web security headers (14.6). Pure, so Vitest can test them; proxy.ts sets the CSP on every
// page with a fresh nonce, next.config.ts sets the rest on every response.
//
// What the CSP allows, and why (everything else is refused):
//   default-src 'self'                  only our own origin unless a directive below says more.
//   script-src 'self' 'nonce-…' 'sha256-…'  every inline script needs this request's nonce;
//                                        script files only from our own build ('self'). No
//                                        'strict-dynamic': the app uses Partial Prerendering
//                                        (cacheComponents), and the prerendered shell's chunk tags
//                                        can't carry a per-request nonce. The two hashes are
//                                        React's fixed inline scripts in those shells
//                                        (REACT_SHELL_HASHES).
//                                        Development only: 'unsafe-eval' (React's dev tooling).
//   style-src 'self' 'unsafe-inline'    the Tailwind stylesheet, and React style attributes
//                                        (progress bars, chart sizes): attributes can't carry
//                                        a nonce. Styles can't run code.
//   img-src 'self' data: blob:          our icons and images; data: for inline SVG/images.
//   font-src 'self'                     next/font serves the fonts from our origin.
//   connect-src 'self' <Supabase>       our routes, plus the offline sign-out's direct call to
//                                        Supabase Auth (lib/pwa/offline-sign-out.ts). https only:
//                                        the web uses no Realtime, so no wss. Development only:
//                                        ws: for hot reload.
//   worker-src 'self'                   the service worker and the pdf.js worker (own build).
//   manifest-src 'self'                 the PWA manifest.
//   form-action 'self' <Supabase> Google  forms post to us; Google sign-in without JavaScript
//                                        follows our redirect to Supabase, then Google.
//   frame-ancestors 'none', object-src 'none', base-uri 'self', frame-src 'none'.

export type CspOptions = { nonce: string; supabaseUrl: string; dev: boolean }

const GOOGLE_ACCOUNTS = "https://accounts.google.com"

/** React's timing line in a prerendered shell. */
export const REACT_RT_SCRIPT = "requestAnimationFrame(function(){$RT=performance.now()});"

/**
 * React's fixed inline scripts in the prerendered shells, which can't carry a per-request nonce:
 * the timing line above, and its Suspense runtime ($RB=[];$RV=…, which shows streamed content).
 * Both are React's own code, the same in every build of this React version. CI's
 * scripts/check-csp-shells.mjs fails the build if a shell holds any other inline script (e.g.
 * after a React or Next.js upgrade); add its hash here only after checking it is React's.
 */
export const REACT_SHELL_HASHES = [
  "sha256-7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs=", // REACT_RT_SCRIPT
  "sha256-RfUHpVn03nF0I9+3LjqkO1sQd+skDqhVcZoazqF+liA=", // $RB=[];$RV=… (React 19 Suspense reveal)
] as const

export function contentSecurityPolicy({ nonce, supabaseUrl, dev }: CspOptions): string {
  const supabase = new URL(supabaseUrl).origin
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`, ...REACT_SHELL_HASHES.map((h) => `'${h}'`), ...(dev ? ["'unsafe-eval'"] : [])],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:", "blob:"],
    ["font-src", "'self'"],
    ["connect-src", "'self'", supabase, ...(dev ? ["ws:"] : [])],
    ["worker-src", "'self'"],
    ["manifest-src", "'self'"],
    ["frame-src", "'none'"],
    ["form-action", "'self'", supabase, GOOGLE_ACCOUNTS],
    ["frame-ancestors", "'none'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
  ]
  if (!dev) directives.push(["upgrade-insecure-requests"])
  return directives.map((d) => d.join(" ")).join("; ")
}

/** A fresh nonce per request (128 random bits, base64). */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
}

/** Set on every response (next.config.ts). */
export const SECURITY_HEADERS: readonly { key: string; value: string }[] = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
]

/**
 * The offline page (/offline, its own self-contained document; proxy.ts skips it): its one
 * inline script by hash, its inline styles, nothing else.
 */
export async function offlinePagePolicy(script: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(script)))
  const hash = btoa(String.fromCharCode(...digest))
  return [
    "default-src 'self'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ")
}
