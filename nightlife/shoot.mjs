// Pictures of a street at night, from eye height and from above. node shoot.mjs ROOT OUT shots.json PLACES
import { createServer } from "node:http";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright-core";
const [root, out, list, ...places] = process.argv.slice(2), all = JSON.parse(readFileSync(list, "utf8")), [wanted, ...mine] = (process.env.JOB ?? "").split(" ").filter(Boolean), only = [...mine, ...(process.env.ONLY?.split(" ").filter(Boolean) ?? [])];
mkdirSync(out, { recursive: true });
const TYPES = { ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".glb": "model/gltf-binary" };
let variant = "all";
const server = await new Promise((done) => { const s = createServer((q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (path === "/blank.html") return void r.writeHead(200, { "content-type": "text/html" }).end("<!doctype html>");
  let body; try { body = readFileSync(join(root, "site/public", path)); } catch { return void r.writeHead(404).end(); }
  if (path.endsWith("place.json")) { const p = JSON.parse(body); body = JSON.stringify({ ...p, beside: undefined, ...(variant === "before" && { lit: undefined }) }); }
  if (path.endsWith("/lights.json") && variant === "names") { const l = JSON.parse(body); body = JSON.stringify({ ...l, boards: (l.boards ?? []).filter((b) => b.name) }); }
  if (path.endsWith("/lights.json") && variant === "unnamed") { const l = JSON.parse(body); body = JSON.stringify({ ...l, boards: (l.boards ?? []).map((b) => (b.name ? { ...b, look: "soft", name: undefined, id: undefined, floor: undefined } : b)) }); }
  if (path.endsWith("/lights.json") && variant === "plain") { const l = JSON.parse(body); body = JSON.stringify({ ...l, boards: (l.boards ?? []).map((b) => (b.look === "soft" ? { ...b, look: "plain" } : b)) }); }
  const type = TYPES[extname(path)] ?? "application/octet-stream", sent = body;
  r.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(sent);
}).listen(0, "127.0.0.1", () => done(s)); });
const site = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] }), costs = {};
for (const place of places) for (variant of all[place].variants) {
  if (wanted && !wanted.split("+").includes(variant)) continue;
  const shots = all[place].shots.filter((s) => (!only.length || only.includes(s.name)) && (!s.only || s.only.includes(variant)));
  if (!shots.length) continue;
  const ctx = await browser.newContext({ viewport: { width: 960, height: 640 }, reducedMotion: "reduce" }), page = await ctx.newPage(), tag = `${place.replace("/", "_")}-${variant}`;
  page.setDefaultTimeout(300000);
  let busy = 0, last = Date.now();
  page.on("request", () => { busy++; last = Date.now(); }); page.on("response", (r) => { if (globalThis.walkingNow) console.log("got", r.status(), r.headers()["content-type"], r.url().slice(-60)); }); for (const e of ["requestfinished", "requestfailed"]) page.on(e, () => { busy--; last = Date.now(); });
  page.on("pageerror", (e) => console.log(tag, "pageerror", e.message)); page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log(tag, m.type(), m.text().slice(0, 1500)); });
  const quiet = async (max = 60000) => { const t = Date.now(); while (Date.now() - t < max) { if (busy <= 0 && Date.now() - last > 2500) break; await page.waitForTimeout(300); } const n = await page.evaluate(() => globalThis.labFrames ?? 0); for (let i = 0; i < 700 && (await page.evaluate(() => globalThis.labFrames ?? 0)) < n + (walking ? 25 : 4); i++) await page.waitForTimeout(400); };
  await page.goto(`${site}/blank.html`);
  const ok = await page.evaluate(async (place) => { document.body.style.margin = "0"; document.body.innerHTML = '<div id="city" style="position:fixed;inset:0"></div>'; const { mountCity } = await import("/opencities.js"); return await new Promise((done) => mountCity("#city", { place, base: "/places", onReady: (c) => { window.city = c; c.complete().then(() => done(true), (e) => done(String(e))); }, onError: (e) => done(String(e?.message ?? e)) })); }, place);
  if (ok !== true) { console.log(tag, "failed", ok); process.exitCode = 1; continue; }
  let walking = false;
  for (const s of shots) {
    await page.evaluate((t) => window.city.time(t), s.time ?? "night");
    await page.evaluate((w) => window.city.weather(w), s.weather ?? null);
    if (s.walk && !walking) { globalThis.walkingNow = true; console.log(tag, "walk", await page.evaluate(async ([at, facing]) => { let why; for (let i = 0; i < 5; i++) { try { return `ok ${Boolean(await window.city.explore("/avatars", "a", at, facing))} after ${i}`; } catch (e) { why = String(e.stack); await new Promise((r) => setTimeout(r, 4000)); } } return why; }, [s.walk, s.facing])); walking = true; globalThis.walkingNow = false; await page.waitForTimeout(15000);
      // The avatar has landed when it is near the spot and its height has stopped changing over some frames.
      const seen = () => page.evaluate(() => ({ look: [...(globalThis.labLook ?? [1e9, 1e9, 1e9])], n: globalThis.labFrames ?? 0 }));
      let was = await seen(), calm = 0; for (let i = 0; i < 300 && calm < 3; i++) { await page.waitForTimeout(1500); const is = await seen(); if (is.n < was.n + 6) continue; calm = Math.hypot(is.look[0] - s.eye[0], is.look[2] + s.eye[1]) < 200 && Math.abs(is.look[1] - was.look[1]) < 0.05 ? calm + 1 : 0; was = is; }
      if (calm < 3) process.exitCode = 1; console.log(tag, "landed", calm >= 3, was.look.map((v) => +v.toFixed(1)).join()); }
    if (s.eye) await page.evaluate(([[x, y, up], [a, b, high], fov]) => { const foot = globalThis.labLook[1] - 1.4; globalThis.labEye = { at: [x, foot + up, -y], to: [a, foot + high, -b], fov }; }, [s.eye, s.to, s.fov ?? 62]);
    else await page.evaluate((c) => { globalThis.labEye = null; window.city.setCamera(c); }, s.camera);
    await page.waitForTimeout(6000); await quiet();
    await page.screenshot({ path: join(out, `${s.name}-${tag}.jpg`), type: "jpeg", quality: 88, timeout: 300000 }).catch((e) => console.log(tag, s.name, "failed", String(e).slice(0, 200)));
    costs[`${s.name}-${tag}`] = await page.evaluate(() => { let bytes = 0, parts = 0, boards = null; globalThis.labScene?.traverse((o) => { if (o.name === "boards") boards = Object.values(o.geometry.attributes).reduce((n, a) => n + a.array.byteLength, 0); const g = o.geometry; if (g) { parts++; for (const a of Object.values(g.attributes)) bytes += a.array?.byteLength ?? 0; } }); return { ...globalThis.labCost, shapesMB: +(bytes / 1e6).toFixed(1), parts, boardsBytes: boards }; });
    console.log(new Date().toISOString(), await page.evaluate(() => globalThis.labFrames), s.name, tag, JSON.stringify(costs[`${s.name}-${tag}`]));
  }
  await ctx.close();
}
writeFileSync(join(out, "costs.json"), JSON.stringify(costs, null, 1)); await browser.close(); server.close();
