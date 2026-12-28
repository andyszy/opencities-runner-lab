// Pictures of each tour landmark from 8 compass directions, for the realism judge.
// node shoot.mjs ROOT OUT place1 place2 ...   (ROOT holds site/public after prepare.mjs)
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, normalize, dirname } from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const [root, out, ...places] = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(readFileSync(join(here, "landmarks.json"), "utf8"));
const only = process.env.ONLY ? process.env.ONLY.split(" ") : null;
mkdirSync(out, { recursive: true });

const TYPES = { ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".html": "text/html", ".bin": "application/octet-stream" }, kept = new Map();
const server = await new Promise((done) => {
  const s = createServer((q, r) => {
    const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (path === "/blank.html") return void r.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">');
    const file = join(root, "site/public", path);
    let hit = kept.get(file);
    if (!hit) {
      let body; try { body = readFileSync(file); } catch { return void r.writeHead(404).end(); }
      const type = TYPES[extname(file)] ?? "application/octet-stream", small = /json|javascript|wasm/.test(type);
      if (file.endsWith("place.json")) body = JSON.stringify({ ...JSON.parse(body), beside: undefined });
      kept.set(file, hit = { type, small, body: small ? gzipSync(body) : body });
    }
    r.writeHead(200, { "content-type": hit.type, "content-length": hit.body.length, ...(hit.small && { "content-encoding": "gzip" }) }).end(hit.body);
  }).listen(0, "127.0.0.1", () => done(s));
});
const site = `http://127.0.0.1:${server.address().port}`;
const args = process.platform === "linux" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] : ["--ignore-gpu-blocklist"];
const browser = await chromium.launch({ args });
const meta = [];
for (const place of places) {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 640 } });
  const page = await ctx.newPage();
  let busy = 0, last = Date.now();
  page.on("request", () => { busy++; last = Date.now(); });
  for (const e of ["requestfinished", "requestfailed"]) page.on(e, () => { busy--; last = Date.now(); });
  page.on("pageerror", (e) => console.log(place, "pageerror", e.message));
  const quiet = async (max = 20000) => { const t = Date.now(); while (Date.now() - t < max) { if (busy <= 0 && Date.now() - last > 1200) break; await page.waitForTimeout(250); } await page.waitForTimeout(1500); };
  await page.goto(`${site}/blank.html`);
  const ok = await page.evaluate(async (place) => {
    document.body.style.margin = "0";
    document.body.innerHTML = '<div id="city" style="position:fixed;inset:0"></div>';
    const { mountCity } = await import("/opencities.js");
    return await new Promise((done) => {
      mountCity("#city", { place, base: "/places", onReady: (c) => { window.city = c; c.complete().then(() => done(true), (e) => done(String(e))); }, onError: (e) => done(String(e?.message ?? e)) });
    });
  }, place);
  if (ok !== true) { console.log(place, "failed", ok); await ctx.close(); continue; }
  await page.evaluate(() => { document.querySelector("#city a")?.parentElement?.remove(); window.city.time("afternoon"); });
  for (const lm of list.filter((l) => l.place === place && (!only || only.includes(`${l.place}/${l.id}`)))) {
    const info = await page.evaluate((id) => ({ spot: window.city.spotOf(id), box: window.city.boxOf?.(id) ?? null }), lm.id);
    if (!info.spot) { console.log(place, lm.id, "no spot"); meta.push({ ...lm, missing: true }); continue; }
    const views = [];
    for (const facing of lm.facings ?? [0, 90, 180, 270]) {
      let pose;
      if (info.box) {
        const [lo, hi, w, d] = info.box, h = hi - lo, wide = Math.max(w, d);
        const [R, D] = (process.env.POSE || "0.09,130").split(",").map(Number);
        pose = { at: info.spot, facing, rise: R, distance: Math.max(D, 2.3 * h, 1.7 * wide), height: lo + h * 0.4 };
      } else pose = { at: info.spot, facing, rise: 0.18, distance: 2500 };
      await page.evaluate((p) => window.city.setCamera(p), pose);
      await page.waitForTimeout(400);
      await quiet();
      const file = `${place.replace("/", "_")}__${lm.id}__${String(facing).padStart(3, "0")}.jpg`;
      const t0 = Date.now();
      try { await page.screenshot({ path: join(out, file), type: "jpeg", quality: 85, timeout: 240000 }); }
      catch (e) { console.log(place, lm.id, facing, "shot failed", String(e).slice(0, 120)); continue; }
      views.push({ facing, file, pose, ms: Date.now() - t0 });
    }
    meta.push({ ...lm, ...info, views });
    writeFileSync(join(out, `meta-${places.join("+").replaceAll("/", "_")}.json`), JSON.stringify(meta, null, 1));
    console.log(place, lm.id, lm.name, info.box ? `h=${(info.box[1] - info.box[0]).toFixed(0)}` : "sight");
  }
  await ctx.close();
}
writeFileSync(join(out, `meta-${places.join("+").replaceAll("/", "_")}.json`), JSON.stringify(meta, null, 1));
await browser.close();
server.close();
