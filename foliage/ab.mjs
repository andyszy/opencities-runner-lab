// ROOT=checkout OUT=folder node ab.mjs place
// Cost per frame of the leafy trees in map view, in one build: the same views with the leafy trees' code blocked (plain crowns) and allowed.
// Both sides load the place afresh, wait the same time at the same view and count every draw for four seconds, on a computer and as a phone.
import { writeFileSync, mkdirSync } from "node:fs";
const root = process.env.ROOT, out = process.env.OUT;
const { serve } = await import(`${root}/site/scripts/frames.mjs`);
const { chromium } = await import(`${root}/node_modules/playwright-core/index.mjs`);
const place = process.argv[2];
mkdirSync(out, { recursive: true });
const poses = {
  "cl/valdivia": { "avenue-low": { at: [-39.8088, -73.25158], facing: 200, rise: 0.12, distance: 110 }, "avenue-mid": { at: [-39.8088, -73.25158], facing: 200, rise: 0.3, distance: 220 }, opening: null },
  "fr/paris": { "tuileries-low": { at: [48.8634, 2.3265], facing: 290, rise: 0.15, distance: 200 }, opening: null },
  "gb/london": { "hyde-park-low": { at: [51.5073, -0.1657], facing: 90, rise: 0.15, distance: 200 }, opening: null },
  "pl/warsaw": { "lazienki-low": { at: [52.2149, 21.0355], facing: 0, rise: 0.15, distance: 200 }, opening: null },
  "gb/farnham": { "castle-low": { at: [51.2186, -0.802], facing: 138, rise: 0.15, distance: 150 }, opening: null },
};
const counting = () => {
  const m = (window.measured = { draws: 0, triangles: 0, buffers: 0 }), GL = WebGL2RenderingContext.prototype, sizes = new WeakMap(), bound = {};
  const over = (name, before) => { const old = GL[name]; GL[name] = function (...a) { before(...a); return old.apply(this, a); }; };
  over("bindBuffer", (t, b) => { bound[t] = b; });
  over("bufferData", (t, d) => { const b = bound[t], n = d?.byteLength ?? d ?? 0; m.buffers += n - (sizes.get(b) ?? 0); if (b) sizes.set(b, n); });
  over("deleteBuffer", (b) => { m.buffers -= sizes.get(b) ?? 0; sizes.delete(b); });
  for (const [name, at, many] of [["drawElements", 1], ["drawArrays", 2], ["drawElementsInstanced", 1, 4], ["drawArraysInstanced", 2, 3]]) over(name, (...a) => { m.draws++; m.triangles += (a[at] * (many ? a[many] : 1)) / 3; });
};
const server = await serve(root), site = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--ignore-gpu-blocklist"] });
const rows = [];
try {
  for (const [name, pose] of Object.entries(poses[place]))
    for (const phone of [false, true])
      for (const leafy of [false, true]) {
        const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1200, height: 750 } });
        const page = await context.newPage(); page.setDefaultTimeout(600_000);
        await page.clock.setFixedTime(new Date("2026-12-15T15:00:00Z"));
        await page.addInitScript(counting);
        if (!leafy) await page.route(/\/viewer\/leaves-[^/]*\.js/, (r) => r.abort());
        await page.goto(`${site}/blank.html`);
        try {
          await page.evaluate(async ([place, pose]) => {
            document.body.innerHTML = '<div id="city" style="position:fixed;inset:0"></div>';
            const { mountCity } = await import("/opencities.js");
            window.city = await new Promise((done, fail) => mountCity("#city", { place, base: "/places", onReady: done, onError: fail }));
            await window.city.complete?.();
            if (pose) window.city.setCamera(pose);
          }, [place, pose]);
          await page.waitForTimeout(90_000);
          const r = await page.evaluate(async () => { const m = window.measured; m.draws = m.triangles = 0; let f = 0; const t = performance.now(); while (performance.now() - t < 4000) { await new Promise(requestAnimationFrame); f++; } return { draws: Math.round(m.draws / f), triangles: Math.round(m.triangles / f), buffers: m.buffers, frames: f, growing: !!document.querySelector("[data-growing]") }; });
          const row = { place, view: name, device: phone ? "phone" : "desktop", trees: leafy ? "leafy" : "plain", ...r };
          rows.push(row); console.log(JSON.stringify(row));
        } catch (e) { console.log(place, name, phone, leafy, "FAILED", e.message.split("\n")[0]); }
        await Promise.race([context.close(), new Promise((r) => setTimeout(r, 60_000))]);
      }
} finally { writeFileSync(`${out}/ab-${place.split("/")[1]}.json`, JSON.stringify(rows, null, 1)); await browser.close(); server.close(); }
