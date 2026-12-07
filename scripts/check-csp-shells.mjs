#!/usr/bin/env node
// 14.6: proves every inline script in the web's prerendered page shells is allowed by the CSP.
// Those shells are built once, so their inline scripts can't carry the per-request nonce; the
// CSP allows only React's fixed ones by hash (REACT_SHELL_HASHES in
// apps/web/lib/security/headers.ts, read from there so the two can't drift apart).
//
//   node scripts/check-csp-shells.mjs      after `npm run build`; exit 1 on any other script
//
// Left out: the built-in 404 and global error pages (_not-found, _global-error), which show as
// plain HTML without their scripts; their links still work.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const headers = readFileSync(join(repoRoot, "apps/web/lib/security/headers.ts"), "utf8");
const block = /REACT_SHELL_HASHES = \[([\s\S]*?)\]/.exec(headers)?.[1] ?? "";
const allowed = new Set([...block.matchAll(/"(sha256-[A-Za-z0-9+/=]+)"/g)].map((m) => m[1]));
if (allowed.size === 0) {
  console.error("check-csp-shells: REACT_SHELL_HASHES not found in headers.ts");
  process.exit(1);
}

const appDir = join(repoRoot, "apps/web/.next/server/app");
if (!existsSync(appDir)) {
  console.error("check-csp-shells: no build found; run `npm run build` first");
  process.exit(1);
}
const shells = (function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : name.endsWith(".html") ? [path] : [];
  });
})(appDir).filter((p) => !/\/_(not-found|global-error)\.html$/.test(p));

let bad = 0;
for (const path of shells) {
  for (const m of readFileSync(path, "utf8").matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    const hash = `sha256-${createHash("sha256").update(m[1]).digest("base64")}`;
    if (!allowed.has(hash)) {
      bad++;
      console.error(`${relative(appDir, path)}: inline script not allowed by the CSP (${hash}): ${m[1].slice(0, 80)}`);
    }
  }
}
if (bad) {
  console.error(`check-csp-shells: ${bad} inline script(s) would be blocked. If it is React's own code after an upgrade, add its hash to REACT_SHELL_HASHES.`);
  process.exit(1);
}
console.log(`check-csp-shells: ${shells.length} page shells, every inline script allowed.`);
