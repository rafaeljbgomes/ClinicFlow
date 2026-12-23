// render.cjs <take> still <seconds...>   writes check frames
// render.cjs <take> video <fps> <out.mp4> [crf] [music.wav]   encodes with ffmpeg in a container (image clinicflow-video-ffmpeg)
const fs = require("node:fs"), path = require("node:path"), http = require("node:http"), { spawn } = require("node:child_process");
const { chromium } = require("./lib.cjs");
const [take, mode, ...rest] = process.argv.slice(2);
(async () => {
  const server = http.createServer((q, r) => { const f = path.basename(q.url), p = f === "stage.html" ? path.join(__dirname, f) : path.join(take, f); fs.existsSync(p) ? r.end(fs.readFileSync(p)) : r.writeHead(404).end(); }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const browser = await chromium.launch(), data = JSON.parse(fs.readFileSync(path.join(take, "timeline.json"), "utf8"));
  const pages = await Promise.all(Array.from({ length: mode === "video" ? 4 : 1 }, () => browser.newPage())); let info;
  for (const page of pages) {
    await page.goto(`http://127.0.0.1:${server.address().port}/stage.html`);
    await page.evaluate(() => Promise.all([500, 600].map((w) => document.fonts.load(`${w} 40px Instrument`))));
    info = await page.evaluate((d) => build(d), data);
  }
  fs.writeFileSync(path.join(take, "info.json"), JSON.stringify(info));
  const shot = async (ms, page = pages[0]) => Buffer.from(await page.evaluate((t) => frame(t), ms), "base64");
  if (mode === "still") { console.log(info); for (const s of rest) fs.writeFileSync(path.join(take, `still-${s}.jpg`), await shot(s * 1000)); }
  else {
    const [fps, out, crf = "20", music] = rest, file = path.resolve(out), total = Math.floor(info.duration / 1000 * fps), begun = Date.now();
    const enc = spawn("docker", ["run", "--rm", "-i", "--network", "none", "-v", `${path.dirname(file)}:/out`, ...(music ? ["-v", `${path.resolve(music)}:/music.wav:ro`] : []), "clinicflow-video-ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", fps, "-i", "-", ...(music ? ["-i", "/music.wav", "-c:a", "aac", "-b:a", "160k", "-shortest"] : []), "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", crf, "-g", String(fps * 4), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", `/out/${path.basename(file)}`], { stdio: ["pipe", "inherit", "inherit"] });
    const exit = new Promise((r) => enc.on("close", r));
    for (let i = 0; i < total; i += pages.length) {
      // Each page draws one frame of the batch; they are written in order.
      const batch = await Promise.all(pages.slice(0, total - i).map((page, j) => shot((i + j) * 1000 / fps, page)));
      for (const jpeg of batch) if (!enc.stdin.write(jpeg)) await new Promise((r) => enc.stdin.once("drain", r));
      if (i % 300 === 0) console.log(i, "/", total, Math.round((Date.now() - begun) / 1000) + "s");
    }
    enc.stdin.end(); if (await exit) throw new Error("ffmpeg failed"); console.log("done", total, "frames");
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e.message.slice(0, 800)); process.exit(1); });
