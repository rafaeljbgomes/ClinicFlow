// Shared helpers for the demo-video scripts. They only talk to a local ClinicFlow stack with synthetic data.
const { chromium } = require("../../../frontend/node_modules/@playwright/test");
const TZ = process.env.DEMO_TZ ?? "America/Los_Angeles"; // pick a zone where it is morning now
const BASE = process.env.DEMO_URL ?? "https://clinicflow.localhost";
const PASSWORD = process.env.CLINICFLOW_DEMO_PASSWORD ?? "ClinicFlowDemo!2026"; // public, local-only demo credential

async function signIn(browser, user, options = {}) {
  const context = await browser.newContext({ baseURL: BASE, ignoreHTTPSErrors: true, locale: "en-GB", timezoneId: TZ, colorScheme: "light", ...options });
  const page = await context.newPage();
  await page.goto("/api/auth/login");
  await page.fill("#username", `${user}@demo.clinicflow.local`);
  await page.fill("#password", PASSWORD);
  await page.click("#kc-login");
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  return page;
}

// Milliseconds the zone is ahead of UTC at this moment.
function zoneOffset(at) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(at).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at.getTime() / 1000) * 1000;
}
// A wall-clock time in the recording zone, `days` from today.
function at(days, time) {
  const local = new Date(Date.now() + zoneOffset(new Date()));
  const [h, m] = time.split(":").map(Number);
  const wall = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + days, h, m);
  return new Date(wall - zoneOffset(new Date(wall)));
}
const localInput = (date) => new Date(date.getTime() + zoneOffset(date)).toISOString().slice(0, 16);
module.exports = { chromium, signIn, at, localInput };
