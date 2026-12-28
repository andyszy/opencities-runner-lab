// ROOT=checkout OUT=folder node static.mjs   (run inside a checkout that has node_modules)
import { mkdirSync } from "node:fs";
// Pictures from a prepared build: the viewer alone, without the site around it.
const root = process.env.ROOT, out = process.env.OUT, { serve } = await import(`${root}/site/scripts/frames.mjs`);
const { isStill, isBlank } = await import(`${root}/site/scripts/still.mjs`), sharp = (await import(`${root}/node_modules/sharp/dist/index.mjs`)).default;
const { chromium } = await import(`${root}/node_modules/playwright-core/index.mjs`);
mkdirSync(out, { recursive: true });
const m = (id, lat, lon, distance = 170) => [[id + "-side", { at: [lat, lon], facing: 330, rise: 0.22, distance }], [id + "-above", { at: [lat, lon], facing: 150, rise: 0.85, distance }]];
const spots = {
  "tr/bursa": [["opening", null], ...m("ulu-cami", 40.18395, 29.06188, 200), ...m("koza-han", 40.184521, 29.063534), ["yesil-turbe", null, 1], ["emir-sultan", null, 2], ["muradiye", null, 3]],
  "us/portland": [["opening", null], ...m("powells-se", 45.5232, -122.681441, 110), ...m("powells-sw", 45.523191, -122.681829, 110), ...m("powells-nw", 45.523469, -122.681838, 110), ...m("powells-ne", 45.523476, -122.68145, 110), ["powells-corner", { at: [45.52305, -122.6812], facing: 315, rise: 0.12, distance: 60 }]],
  "cl/valdivia": [["opening", null], ["wide", { at: [-39.8142, -73.2459], facing: 0, rise: 0.7, distance: 3500 }], ["isla-teja", { at: [-39.808, -73.255], facing: 270, rise: 0.4, distance: 900 }]],
  "us/las-vegas": [["opening", null], ["night", null, 0, "night"], ["strip-low", { at: [36.1126, -115.1719], facing: 60, rise: 0.1, distance: 300 }, 0, "night"], ["fremont-above", { at: [36.1705, -115.1435], facing: 300, rise: 0.4, distance: 350 }, 0, "night"], ["fremont-low", { at: [36.1703, -115.143], facing: 300, rise: 0.08, distance: 90 }, 0, "night"], ["sphere-foot", { at: [36.121255, -115.16203], facing: 45, rise: 0.08, distance: 190 }, 0, "night"], ["sphere", { at: [36.121255, -115.16203], facing: 45, rise: 0.22, distance: 330 }, 0, "night", 96]],
  "th/ang-thong": [["opening", null], ["wide", { at: [14.594, 100.45], facing: 0, rise: 0.7, distance: 2500 }], ...m("landmark-1", 14.58823, 100.453964), ...m("landmark-2", 14.59025, 100.456308), ...m("landmark-3", 14.603242, 100.438079), ...m("landmark-4", 14.592975, 100.45899), ...m("landmark-5", 14.589112, 100.447191)],
};
const xy = { 1: [5250, -2140], 2: [6300, -2195], 3: [425, 5] };
const small = async (png) => sharp(png).resize(120, 75, { fit: "fill" }).grayscale().raw().toBuffer();
/** Takes the picture once the view stands still. After 60 seconds it takes it anyway and says so. */
async function keep(page, file) {
  const looks = [], end = Date.now() + 60_000;
  while (!isStill(looks) && Date.now() < end) {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    looks.push(await small(await page.screenshot())); await new Promise((r) => setTimeout(r, 400));
  }
  const blank = isBlank(looks.at(-1));
  await page.screenshot({ path: file, type: "jpeg", quality: 80 });
  console.log(file, isStill(looks) ? "still" : "STILL MOVING", blank ? "BLANK" : "");
  if (blank) process.exitCode = 1;
}
const server = await serve(root), site = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
try {
  for (const place of process.argv.slice(2)) {
    // A film needs things to move.
    const film = spots[place].some((s) => s[4]);
    const page = await (await browser.newContext({ viewport: { width: 1200, height: 750 }, reducedMotion: film ? "no-preference" : "reduce" })).newPage();
    page.on("pageerror", (e) => { console.log(place, "ERROR", e.message); process.exitCode = 1; });
    await page.goto(`${site}/blank.html`);
    const center = await page.evaluate(async (place) => {
      document.body.innerHTML = '<div id="city" style="position:fixed;inset:0"></div>';
      const { mountCity } = await import("/opencities.js");
      window.city = await new Promise((done, fail) => mountCity("#city", { place, base: "/places", onReady: done, onError: fail }));
      await window.city.complete?.();
      return window.city.place.center;
    }, place);
    console.log(await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); }));
    for (const [name, pose, n, time, seconds] of spots[place]) {
      let to = pose;
      if (n) { const k = 111320 * Math.cos((center[0] * Math.PI) / 180); to = { at: [center[0] + xy[n][1] / 2 / 111320, center[1] + xy[n][0] / 2 / k], facing: 330, rise: 0.4, distance: 220 }; }
      if (to) { await page.evaluate((p) => window.city.setCamera(p), to); await page.waitForTimeout(1500); }
      if (time) { await page.evaluate((t) => window.city.setTime(t), time); await page.waitForTimeout(3000); }
      if (seconds) {
        const start = Date.now();
        for (let k = 0; k < seconds / 2; k++) {
          await page.waitForTimeout(Math.max(0, start + k * 2000 - Date.now()));
          await page.screenshot({ path: `${out}/${place.split("/")[1]}-${name}-${String(k).padStart(2, "0")}.jpg`, type: "jpeg", quality: 80 });
        }
        console.log(name, "film", ((Date.now() - start) / 1000).toFixed(1), "s");
      } else await keep(page, `${out}/${place.split("/")[1]}-${name}.jpg`);
    }
    await page.close(); console.log(place, "done");
  }
} finally { await browser.close(); server.close(); }
