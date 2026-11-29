import type { Page } from "@playwright/test";

// Specs that only pass through the Roma tab (the tab shell, Home's Ask Roma) answer its status
// call here, as "Roma is off", so the browser's cross-origin block on the real web server never
// shows as a console error. roma.spec.ts calls the real route instead.
export async function stubRomaOff(page: Page) {
  await page.context().route(/^http:\/\/localhost:3000\/api\/ai\//, (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, accept" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ status: "ok", enabled: false, available: true, lookups: null }) });
  });
}
