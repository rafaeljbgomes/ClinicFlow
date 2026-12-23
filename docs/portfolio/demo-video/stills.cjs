// stills.cjs <folder>   Landing-page screenshots (Today, Patients, Calendar, Clinical) from the seeded recording stack.
const path = require("node:path"), { chromium, signIn } = require("./lib.cjs"), out = path.resolve(process.argv[2] ?? "stills");
(async () => {
  const browser = await chromium.launch(), page = await signIn(browser, "sofia.almeida", { viewport: { width: 1337, height: 777 }, deviceScaleFactor: 2 });
  for (const [name, url, text] of [["Today", "/dashboard", "Daniel Costa"], ["Patients", "/dashboard/patients", "Rui Fonseca"], ["Calendar", "/dashboard/appointments", "Marta Ribeiro"], ["Clinical", "/dashboard/clinical", "Marta Ribeiro"]]) {
    await page.goto(url); await page.getByText(text).first().waitFor(); await page.waitForLoadState("networkidle"); await page.waitForTimeout(700);
    if (name === "Clinical") { await page.getByRole("tab", { name: "Session records" }).click(); await page.waitForTimeout(500); }
    await page.mouse.move(700, 5); await page.screenshot({ path: path.join(out, `${name}.png`), animations: "disabled" });
  }
  await browser.close();
})().catch((e) => { console.error(e.message.slice(0, 600)); process.exit(1); });
