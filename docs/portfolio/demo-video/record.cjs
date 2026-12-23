// Plays the demo in the real app. Each settled UI state is saved as a sharp screenshot, and the cursor,
// caption and camera cues go to timeline.json, which render.cjs turns into frames.
const fs = require("node:fs"), path = require("node:path");
const { chromium, signIn, at, localInput } = require("./lib.cjs");
const out = path.resolve(process.argv[2] ?? "take"); fs.mkdirSync(out, { recursive: true });
const view = { viewport: { width: 1280, height: 648 }, deviceScaleFactor: 2.25 };
const events = []; let page, n = 0;
const cue = (type, data = {}) => events.push({ type, ...data });
const hold = (ms) => cue("hold", { ms });
const caption = (text) => cue("caption", { text });
const camera = (z, x = 640, y = 324, ms = 700) => cue("camera", { z, x, y, ms });
async function snap(fade = 140, options = {}) {
  const file = `${String(n++).padStart(3, "0")}.png`;
  await page.screenshot({ path: path.join(out, file), animations: "disabled", ...options });
  cue("shot", { file, fade });
}
async function move(locator, { ms = 650, dx = 0.5, dy = 0.5, hover = true } = {}) {
  await locator.waitFor(); const b = await locator.boundingBox();
  const x = b.x + b.width * dx, y = b.y + b.height * dy;
  cue("move", { x, y, ms }); await page.mouse.move(x, y);
  if (hover) { await page.waitForTimeout(180); await snap(90); }
}
async function click(locator, options) {
  await move(locator, options); cue("click"); hold(90);
  await page.mouse.down(); await page.mouse.up();
}
const settle = async (ms = 350) => { await page.waitForLoadState("networkidle"); await page.waitForTimeout(ms); };
async function type(locator, text, step = 3) {
  await locator.focus();
  for (let i = 0; i < text.length; i += step) {
    await page.keyboard.insertText(text.slice(i, i + step)); await snap(0, { caret: "initial" }); hold(33 * step);
  }
}
// Scrolls the locator's scroll container in eased steps until its top sits `top` px from the viewport top.
async function scrollTo(locator, top, steps = 20) {
  const box = await locator.evaluateHandle((el) => { let p = el.parentElement; while (p && !(p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; return p ?? document.scrollingElement; });
  const from = await box.evaluate((el) => el.scrollTop), delta = (await locator.boundingBox()).y - top;
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    await box.evaluate((el, y) => { el.scrollTop = y; }, from + delta * e); await snap(0); hold(28);
  }
}
const nav = (name) => page.getByRole("link", { name, exact: true }).first();
const noToast = () => page.locator("[data-sonner-toast]").first().waitFor({ state: "detached", timeout: 9000 }).catch(() => {});

(async () => {
  const browser = await chromium.launch();
  page = await signIn(browser, "sofia.almeida", view);
  page.setDefaultTimeout(10_000); await page.goto("/dashboard"); await page.getByText("Daniel Costa").first().waitFor(); await settle(800);
  const font = await page.evaluate(async () => {
    const urls = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } })
      .filter((r) => r instanceof CSSFontFaceRule && /Instrument Sans/.test(r.style.fontFamily) && !/Fallback/.test(r.style.fontFamily) && /U\+0-FF|U\+0000-00FF/i.test(r.style.getPropertyValue("unicode-range")))
      .map((r) => new URL(r.style.src.match(/url\("?([^")]+)/)[1], r.parentStyleSheet.href ?? location.href).href);
    const bytes = new Uint8Array(await (await fetch(urls[0])).arrayBuffer());
    return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  });
  fs.writeFileSync(path.join(out, "InstrumentSans.woff2"), Buffer.from(font, "base64"));

  // 1. Today
  cue("cursor", { x: 760, y: 420 }); await snap(0); cue("title");
  caption("The day starts with the next session"); hold(2300); camera(1.12, 720, 270, 900); hold(1900); camera(1, 640, 324, 800);

  // 2. Schedule
  await click(page.getByRole("link", { name: "Schedule session" }).or(page.getByRole("button", { name: "Schedule session" })).first());
  await page.getByRole("heading", { name: "Calendar" }).waitFor(); await page.getByText("Marta Ribeiro").first().waitFor(); await settle();
  await snap(); caption("Schedule a session"); hold(650);
  await click(page.getByRole("button", { name: "Schedule session" }), { ms: 420 });
  const dialog = page.getByRole("dialog", { name: "Schedule session" }); await dialog.waitFor(); await settle(); await snap(); camera(1.28, 640, 324, 700); hold(350);
  const search = dialog.getByRole("searchbox"); await click(search, { dx: 0.3 }); await type(search, "Clara", 1); await settle(); await snap();
  await click(dialog.getByRole("combobox", { name: "Patient" })); const option = page.getByRole("option", { name: "Clara Neves" }); await option.waitFor(); await page.waitForTimeout(250); await snap();
  await click(option, { dx: 0.3, ms: 380 }); await page.waitForTimeout(300); await snap();
  const when = dialog.getByLabel("Date and time"); await click(when, { dx: 0.2 }); await when.fill(localInput(at(1, "15:00"))); await snap(); hold(450);
  await click(dialog.getByRole("button", { name: "Schedule session" })); await page.getByText("Appointment scheduled").waitFor(); await settle(); await snap(); camera(1, 640, 324, 700); hold(1500);

  // 3. Messages
  await noToast(); await click(nav("Messages"));
  await page.getByText("Appointment scheduled").first().waitFor(); await settle(); await snap(); caption("RabbitMQ carries the event. The notification service logs a message"); camera(1.12, 720, 270, 800); hold(3100); camera(1, 640, 324, 600);

  // 4. Complete
  await click(nav("Calendar")); await page.getByText("Marta Ribeiro").first().waitFor(); await settle(); await snap(); caption("Mark a finished session as complete"); hold(500);
  await click(page.getByRole("button", { name: "Session actions" }).first()); const done = page.getByRole("menuitem", { name: "Mark complete" }); await done.waitFor(); await page.waitForTimeout(250); await snap(); hold(250);
  await click(done, { ms: 380 }); await page.getByText("Appointment completed").waitFor(); await settle(); await snap(); hold(1700);

  // 5. The record appears
  await noToast(); await click(nav("Clinical")); await page.getByText("Pending note").waitFor({ timeout: 15000 }); await settle(); await snap();
  caption("The clinical service hears it too, and opens a session record"); hold(900); camera(1.25, 762, 420, 900); hold(2300); camera(1, 640, 324, 700);

  // 6. Write the note
  const actions = page.getByRole("button", { name: "Session record actions" }).first();
  await click(actions); await page.getByRole("menuitem", { name: "Edit" }).waitFor(); await page.waitForTimeout(250); await snap();
  await click(page.getByRole("menuitem", { name: "Edit" }), { ms: 350 }); const editor = page.getByRole("dialog", { name: "Edit session record" }); await editor.waitFor(); await settle(); await snap(); caption("Write the note"); hold(500);
  await click(editor.getByRole("combobox").nth(2)); await page.getByRole("option", { name: "Draft" }).waitFor(); await page.waitForTimeout(250); await snap();
  await click(page.getByRole("option", { name: "Draft" }), { ms: 320 }); await page.waitForTimeout(250); await snap();
  const summary = editor.getByLabel("Summary"), save = editor.getByRole("button", { name: "Save session record" });
  await scrollTo(summary, 230); await click(summary, { dx: 0.3 }); camera(1.2, 640, 330, 600);
  await type(summary, "Slept through on five nights. Used the worry log before bed and at work.", 2); hold(500);
  camera(1, 640, 324, 500); await scrollTo(save, 560);
  await click(save); await page.getByText("Session record updated").waitFor(); await settle(); await snap(); hold(1100); await noToast();

  // 7. Sign
  await click(actions); await page.getByRole("menuitem", { name: "Sign note" }).waitFor(); await page.waitForTimeout(250); await snap(); caption("Sign it. A signed note can’t be edited");
  await click(page.getByRole("menuitem", { name: "Sign note" }), { ms: 350 }); await page.getByRole("dialog", { name: "Sign session note?" }).waitFor(); await settle(); await snap(); camera(1.25, 640, 324, 600); hold(1100);
  await click(page.getByRole("dialog").getByRole("button", { name: "Sign note" })); await page.getByText("Session note signed").waitFor(); await settle(); await snap(); camera(1.25, 762, 430, 800); hold(2300); camera(1, 640, 324, 700); await noToast();

  // 8. Care plan
  await click(page.getByRole("tab", { name: "Care plan" })); await settle(); await snap(); caption("The care plan tracks each goal"); hold(700); await scrollTo(page.getByText("Therapeutic focus").last(), 90, 28); hold(2600);

  // 9. System
  page = await signIn(browser, "admin", view); await page.goto("/dashboard/system"); await page.getByText("Notification Service").waitFor(); await settle(900);
  cue("cursor", { x: 1010, y: 470, hidden: true }); await snap(300); caption("Behind it: four Spring Boot services, each with its own database"); hold(1000); camera(1.18, 760, 260, 900); hold(2700);
  cue("end"); fs.writeFileSync(path.join(out, "timeline.json"), JSON.stringify({ view: view.viewport, events }, null, 1));
  console.log("shots", n); await browser.close();
})().catch(async (e) => { console.error(e.message.slice(0, 700)); await page?.screenshot({ path: path.join(out, "error.png") }); process.exit(1); });
