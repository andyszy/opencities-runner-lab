const { createRequire } = await import("node:module"), { chromium } = createRequire(`${process.env.ROOT}/package.json`)("playwright-core");
const b = await chromium.launch({ args: process.env.SOFT ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] }), page = await b.newPage();
console.log("RENDERER", await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"), e = g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); }));
await b.close();
