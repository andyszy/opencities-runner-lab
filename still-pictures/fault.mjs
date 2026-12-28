// Loaded before the code under test, so that code runs unchanged. Picks how the browser draws on this computer, and breaks it on request.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
const BROWSER = /ms-playwright|chrome-headless-shell|google\/chrome|Google Chrome/;
const { ROOT, FAULT, SOFT } = process.env, me = process.argv[1] ?? "";
if (me.endsWith("/speed.mjs")) { console.log("speed is not part of this test"); process.exit(0); }
if (ROOT && /(case|ready)\.mjs$/.test(me)) {
  const { chromium } = createRequire(join(ROOT, "package.json"))("playwright-core"), launch = chromium.launch.bind(chromium);
  let n = 0;
  chromium.launch = async (o = {}) => {
    const args = SOFT ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : o.args;
    const browser = await launch({ ...o, args }), first = !n++, open = browser.newContext.bind(browser);
    console.log(`  browser ${n} started, ${browser.version()}`);
    browser.newContext = async (x) => {
      const c = await open(x);
      // These hold for every browser of the run.
      if (FAULT === "near-404") await c.route(/\/near\//, (r) => r.fulfill({ status: 404, body: "" }));
      if (FAULT === "near-slow") await c.route(/\/near\//, async (r) => { await new Promise((go) => setTimeout(go, 20_000)); await r.continue().catch(() => {}); });
      if (FAULT === "error") await c.addInitScript(() => addEventListener("load", () => { throw new Error("made up for this test"); }));
      if (first && FAULT === "blank") await c.addInitScript(() => { for (const f of ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced", "drawRangeElements"]) WebGL2RenderingContext.prototype[f] = () => {}; });
      if (first && FAULT === "lost") await c.addInitScript(() => setInterval(() => { const m = document.querySelector('canvas[aria-label^="3D map of"]'); if (m && !window.gone && performance.now() > 1500) { window.gone = true; m.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(); } }, 200));
      // Something over the map that never stops changing.
      if (first && FAULT === "moving") await c.addInitScript(() => addEventListener("DOMContentLoaded", () => { const d = document.createElement("div"); d.style.cssText = "position:fixed;inset:0;z-index:99;pointer-events:none"; document.documentElement.append(d); let k = 0; setInterval(() => { d.style.background = `rgba(${k = (k + 60) % 256},0,0,.5)`; }, 90); }));
      return c;
    };
    if (first && FAULT === "stall") setTimeout(() => {
      const all = spawnSync("ps", ["-axo", "pid=,ppid=,pgid=,command="], { encoding: "utf8" }).stdout.split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean);
      const mine = all.filter((p) => BROWSER.test(p[4]) && !/^\S*node\s/.test(p[4]));
      console.log(`  froze ${mine.length}: ${mine.map((p) => `${p[1]}/group ${p[3]}${/crashpad/.test(p[4]) ? " crashpad" : ""}`).join(", ")}`);
      for (const p of mine) process.kill(+p[1], "SIGSTOP");
    }, 4000);
    return browser;
  };
}
