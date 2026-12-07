import { offlinePageHtml } from "@/lib/pwa/offline-page"
import { offlinePagePolicy } from "@/lib/security/headers"

// The offline page (Sprint 12b): one static, self-contained document with no personal data
// (lib/pwa/offline-page.ts). Built once at build time; the service worker precaches it.
// proxy.ts skips this path, so no session cookie is read or set.

export async function GET() {
  const html = offlinePageHtml()
  // Its own CSP (14.6): the inline script by hash. The other security headers come from next.config.ts.
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ""
  return new Response(html, {
    headers: {
      "Content-Security-Policy": await offlinePagePolicy(script),
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
