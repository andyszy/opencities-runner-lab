// ROOT=checkout OUT=folder SIDE=before|after node shots.mjs   (inside a prepared checkout with node_modules)
// Still pictures of trees near the camera in map view, and the exact cost of each view: draws, triangles and buffer bytes per frame.
// Every page runs at one fixed wall-clock instant, so lights that follow opening hours are the same in both builds.
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const root = process.env.ROOT, out = process.env.OUT, side = process.env.SIDE;
const { serve } = await import(`${root}/site/scripts/frames.mjs`);
const { isStill, isBlank } = await import(`${root}/site/scripts/pull-request.mjs`);
const sharp = (await import(`${root}/node_modules/sharp/dist/index.mjs`)).default;
const { chromium } = await import(`${root}/node_modules/playwright-core/index.mjs`);
mkdirSync(out, { recursive: true });
const tag = process.argv.slice(2).map((p) => p.split("/")[1]).join("+");
const NOW = new Date("2026-12-15T15:00:00Z");
const spots = {
  "cl/valdivia": [
    ["avenue-low", { at: [-39.8088, -73.25158], facing: 200, rise: 0.12, distance: 110 }],
    ["avenue-mid", { at: [-39.8088, -73.25158], facing: 200, rise: 0.3, distance: 220 }],
    ["avenue-above", { at: [-39.8088, -73.25158], facing: 200, rise: 0.9, distance: 300 }],
    ["wide", { at: [-39.8142, -73.2459], facing: 0, rise: 0.7, distance: 3500 }],
    ["avenue-low-night", { at: [-39.8088, -73.25158], facing: 200, rise: 0.12, distance: 110 }, "night"],
    ["street", { walk: [-39.8077, -73.25105], facing: 200 }],
  ],
  "fr/paris": [
    ["tuileries-low", { at: [48.8634, 2.3265], facing: 290, rise: 0.15, distance: 200 }],
    ["tuileries-above", { at: [48.8634, 2.3265], facing: 290, rise: 0.8, distance: 500 }],
    ["opening", null],
    ["tuileries-low-night", { at: [48.8634, 2.3265], facing: 290, rise: 0.15, distance: 200 }, "night"],
    ["street", { walk: [48.8698, 2.3076], facing: 300 }],
  ],
  "gb/farnham": [
    ["opening", null],
    ["castle-low", { at: [51.2186, -0.802], facing: 138, rise: 0.15, distance: 150 }],
    ["opening-night", null, "night"],
    ["street", { walk: [51.2149, -0.7995], facing: 90 }],
  ],
  "np/sagarmatha-everest": [["opening", null], ["close", { at: [27.9881, 86.925], facing: 0, rise: 0.3, distance: 400 }]],
  "gb/london": [["hyde-park-low", { at: [51.5073, -0.1657], facing: 90, rise: 0.15, distance: 200 }], ["opening", null]],
  "pl/warsaw": [["lazienki-low", { at: [52.2149, 21.0355], facing: 0, rise: 0.15, distance: 200 }], ["opening", null]],
};
const small = async (png) => sharp(png).resize(120, 75, { fit: "fill" }).grayscale().raw().toBuffer();
const growing = (page) => page.evaluate(() => Boolean(document.querySelector("[data-growing]")));
/** Waits until the leafy trees are grown and the view stands still, then takes the picture. Says how long it took. */
async function keep(page, file) {
  const looks = [], start = Date.now(), end = start + 240_000;
  while ((!isStill(looks) || (await growing(page))) && Date.now() < end) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    looks.push(await small(await page.screenshot())); await new Promise((r) => setTimeout(r, 400));
  }
  const png = await page.screenshot({ path: file });
  const settled = isStill(looks) && !(await growing(page));
  console.log(file, settled ? "still" : "STILL MOVING", ((Date.now() - start) / 1000).toFixed(1) + " s", isBlank(await small(png)) ? "BLANK" : "");
  return { settled, seconds: (Date.now() - start) / 1000 };
}
const counting = () => {
  window.framesSeen = 0; { const tick = () => { window.framesSeen++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  const m = (window.measured = { buffers: 0, triangles: 0, draws: 0, textures: 0 }), GL = WebGL2RenderingContext.prototype, sizes = new WeakMap(), bound = {};
  const over = (name, before) => { const old = GL[name]; GL[name] = function (...a) { before(...a); return old.apply(this, a); }; };
  over("bindBuffer", (t, b) => { bound[t] = b; });
  over("bufferData", (t, d) => { const b = bound[t], n = d?.byteLength ?? d ?? 0; m.buffers += n - (sizes.get(b) ?? 0); if (b) sizes.set(b, n); });
  over("deleteBuffer", (b) => { m.buffers -= sizes.get(b) ?? 0; sizes.delete(b); });
  for (const [name, at, many] of [["drawElements", 1], ["drawArrays", 2], ["drawElementsInstanced", 1, 4], ["drawArraysInstanced", 2, 3]]) over(name, (...a) => { m.draws++; m.triangles += (a[at] * (many ? a[many] : 1)) / 3; });
};
const server = await serve(root), site = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--ignore-gpu-blocklist", "--enable-precise-memory-info", "--js-flags=--expose-gc"] });
const stats = [];
async function open(place, reduce, phone) {
  const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: reduce ? "reduce" : "no-preference" } : { viewport: { width: 1200, height: 750 }, reducedMotion: reduce ? "reduce" : "no-preference" });
  const page = await context.newPage(), files = [];
  // Software drawing can take many seconds for one frame of a big city.
  page.setDefaultTimeout(300_000);
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(counting);
  page.on("pageerror", (e) => { console.log(place, "ERROR", e.message); process.exitCode = 1; });
  page.on("requestfinished", async (r) => { if (/\/drive\/|\/viewer\//.test(r.url())) { const s = await r.sizes().catch(() => null); files.push([r.url().replace(site, ""), s?.responseBodySize ?? 0]); } });
  await page.goto(`${site}/blank.html`);
  await page.evaluate(async (place) => {
    document.body.innerHTML = '<div id="city" style="position:fixed;inset:0"></div>';
    const { mountCity } = await import("/opencities.js");
    window.city = await new Promise((done, fail) => mountCity("#city", { place, base: "/places", onReady: done, onError: fail }));
    await window.city.complete?.();
  }, place);
  return { page, context, files };
}
try {
  const chip = await (async () => { const p = await browser.newPage(); await p.goto(`${site}/blank.html`); const c = await p.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); }); await p.close(); return c; })();
  console.log("chip", chip);
  for (const place of process.argv.slice(2)) {
    const short = place.split("/")[1];
    // Only the street, in a fresh page, at three moments: whether roaming grows its leafy trees as before.
    if (process.env.STREET_ONLY === "true") {
      const [, pose] = spots[place].find(([, p]) => p?.walk);
      // Walking after the map's own leafy trees, and in a fresh page: the walker's leafy trees after the same number of frames.
      for (const first of [false, true]) {
        const { page, context } = await open(place, true);
        if (first) {
          const near = spots[place].find(([n, p, t]) => n.endsWith("-low") && !t)?.[1];
          await page.evaluate((p) => window.city.setCamera(p), near);
          await page.waitForFunction(() => !document.querySelector("[data-growing]"), null, { timeout: 900_000 }).catch(() => console.log("canopy still growing"));
          console.log("canopy grown");
        }
        const ok = await page.evaluate(([at, f]) => window.city.explore("/avatars", "a", at, f).then(() => { window.framesSeen = 0; return true; }, (e) => String(e)), [pose.walk, pose.facing]);
        console.log(first ? "after canopy" : "fresh", "explore", ok);
        for (const frames of [20, 60, 120]) {
          const r = await page.evaluate(async (frames) => {
            while (window.framesSeen < frames) await new Promise(requestAnimationFrame);
            const m = window.measured; m.draws = m.triangles = 0; await new Promise(requestAnimationFrame);
            return { draws: m.draws, triangles: m.triangles };
          }, frames).catch((e) => ({ error: e.message.split("\n")[0] }));
          console.log(first ? "after canopy" : "fresh", "frames", frames, JSON.stringify(r));
          stats.push({ side, place, spot: "street", first, frames, ...r });
        }
        const cdp = await context.newCDPSession(page);
        const shot = await Promise.race([cdp.send("Page.captureScreenshot", { format: "png" }), new Promise((r) => setTimeout(() => r(null), 600_000))]);
        if (shot) writeFileSync(`${out}/${short}-street-${first ? "after-canopy" : "fresh"}.png`, Buffer.from(shot.data, "base64"));
        await context.close();
      }
      continue;
      const { page, context } = await open(place, true);
      const ok = await page.evaluate(([at, f]) => window.city.explore("/avatars", "a", at, f).then(() => true, (e) => String(e)), [pose.walk, pose.facing]);
      console.log("explore", ok);
      for (const s of [60, 120, 240]) {
        await page.waitForTimeout(s === 240 ? 120_000 : 60_000);
        const cdp = await context.newCDPSession(page);
        const shot = await Promise.race([cdp.send("Page.captureScreenshot", { format: "png" }), new Promise((r) => setTimeout(() => r(null), 600_000))]);
        if (shot) writeFileSync(`${out}/${short}-street-${s}.png`, Buffer.from(shot.data, "base64"));
        console.log(short, "street", s, shot ? "frame" : "NO FRAME");
      }
      await context.close();
      continue;
    }
    // Pictures, with reduced motion as the picture commands of a pull request use.
    {
      const { page, context } = await open(place, true);
      for (const [name, pose, time] of spots[place]) {
        if (pose?.walk) {
          const ok = await page.evaluate(([at, f]) => window.city.explore("/avatars", "a", at, f).then(() => true, (e) => String(e)), [pose.walk, pose.facing]);
          if (ok !== true) { console.log("no street view:", ok); continue; }
          // Walking draws its leafy trees in software slowly, so take one frame through the browser without waiting for stillness.
          await page.waitForTimeout(60_000);
          const cdp = await context.newCDPSession(page);
          const shot = await Promise.race([cdp.send("Page.captureScreenshot", { format: "png" }), new Promise((r) => setTimeout(() => r(null), 600_000))]);
          if (shot) writeFileSync(`${out}/${short}-${name}.png`, Buffer.from(shot.data, "base64"));
          console.log(`${out}/${short}-${name}.png`, shot ? "street frame" : "NO FRAME");
          continue;
        } else await page.evaluate((p) => { const v = p ?? window.city.place.view; if (v) window.city.setCamera(v); }, pose);
        await page.evaluate((t) => window.city.time(t), time ?? "noon");
        await page.waitForTimeout(time ? 3000 : 800);
        const r = await keep(page, `${out}/${short}-${name}.png`).catch((e) => (console.log(short, name, "FAILED", e.message.split("\n")[0]), { failed: true }));
        stats.push({ side, place, spot: name, kind: "still", ...r });
      }
      await Promise.race([context.close(), new Promise((r) => setTimeout(r, 60_000))]);
    }
    // Cost per frame while things move, on a computer and as a phone.
    for (const phone of [false, true]) {
      const { page, context, files } = await open(place, false, phone);
      for (const [name, pose, time] of spots[place]) {
        if (pose?.walk || time) continue;
        await page.evaluate((p) => { const v = p ?? window.city.place.view; if (v) window.city.setCamera(v); }, pose);
        await page.waitForFunction(() => !document.querySelector("[data-growing]"), null, { timeout: 90_000 }).catch(() => console.log(place, name, "still growing"));
        await page.waitForTimeout(1500);
        const r = await page.evaluate(async () => {
          const m = window.measured; m.draws = m.triangles = 0; let frames = 0; const t = performance.now();
          while (performance.now() - t < 3000) { await new Promise(requestAnimationFrame); frames++; }
          gc(); return { draws: m.draws / frames, triangles: m.triangles / frames, buffers: m.buffers, heap: performance.memory.usedJSHeapSize, frames };
        });
        stats.push({ side, place, spot: name, kind: phone ? "phone" : "desktop", ...r });
        console.log(side, place, name, phone ? "phone" : "desktop", JSON.stringify(r));
      }
      stats.push({ side, place, kind: phone ? "phone-files" : "desktop-files", files });
      await context.close();
    }
  }
} finally { await browser.close(); }
writeFileSync(`${out}/stats-${tag}.json`, JSON.stringify(stats, null, 1));
// The usual speed table, as a slow phone with software drawing: sizes are exact, times are not.
const speed = process.env.STREET_ONLY === "true" ? { stdout: "", stderr: "" } : spawnSync("node", [`${root}/site/scripts/speed.mjs`, ...process.argv.slice(2)], { cwd: root, env: { ...process.env, SITE: site, SIZES: `${out}/speed-${tag}.json` }, encoding: "utf8", timeout: 40 * 60_000 });
console.log(speed.stdout, speed.stderr);
server.close();
