import { connection } from "next/server"
import { Suspense } from "react"

// Renders its children at request time (14.6). A page whose whole shell is prerendered would
// otherwise ship its inline data scripts without the CSP nonce, and the browser would refuse
// them. Pages with a dynamic part already stream those scripts with the nonce.

async function AtRequest({ children }: { children: React.ReactNode }) {
  await connection()
  return children
}

export function PerRequest({ fallback, children }: { fallback: React.ReactNode; children: React.ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <AtRequest>{children}</AtRequest>
    </Suspense>
  )
}
