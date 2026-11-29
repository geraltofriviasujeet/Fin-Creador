import { defineConfig } from "@playwright/test";

// Mobile app on Expo web at phone width: the design-system preview (12c) and, with CI's local
// Supabase, the signed-in app (13a; see app-shell.spec.ts). Runs against a development
// web export (`npm run preview:web`), never a production build: the preview is left out of
// production. Uses the installed Google Chrome, like the web E2E (no browser download).
const PORT = 8090;

export default defineConfig({
  testDir: ".",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  outputDir: "../test-results",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: "chrome",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node e2e/serve.mjs",
      cwd: "..",
      port: PORT,
      reuseExistingServer: !process.env.CI,
    },
    // Roma (13d PR 3, roma.spec.ts): the real web route on the mock provider and mock search, so
    // nothing paid is ever called. CI builds the web app against its local Supabase first.
    ...(process.env.MOBILE_E2E_BACKEND
      ? [
          {
            command: "npx next start -p 3000",
            cwd: "../../web",
            url: "http://localhost:3000/sign-in",
            env: { LLM_ENABLED: "true", LLM_PROVIDER: "mock", SEARCH_ENABLED: "true", SEARCH_PROVIDER: "mock" },
            // Never attach to a server that is already running (it might use the hosted project).
            reuseExistingServer: false,
            timeout: 60_000,
          },
        ]
      : []),
  ],
});
