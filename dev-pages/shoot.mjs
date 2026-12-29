// Pictures of /dev/queue and /dev/metrics at a desktop and a phone width, and the metrics in a right-to-left language.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const [site, out] = process.argv.slice(2);
const { chromium } = createRequire(`${site}/site/package.json`)("playwright-core");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const sizes = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 } };
const shots = [["queue", "desktop", "en"], ["queue", "phone", "en"], ["metrics", "desktop", "en"], ["metrics", "phone", "en"], ["metrics", "phone", "ar"], ["queue", "desktop", "ja"], ["metrics?w=7d", "desktop", "en"], ["metrics?w=30d", "phone", "en"], ["metrics?w=all", "desktop", "en"], ["metrics?w=all", "phone", "he"]];
for (const [page, size, locale] of shots) {
  const { width, height, ...more } = sizes[size];
  const context = await browser.newContext({ viewport: { width, height }, locale, ...more });
  const tab = await context.newPage(), started = Date.now();
  const answer = await tab.goto(`http://localhost:3517/dev/${page}`, { waitUntil: "networkidle" });
  await tab.waitForTimeout(500);
  const name = `${page.replace("?w=", "-")}-${size}-${locale}`;
  await tab.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  const meta = await tab.evaluate(() => ({ robots: document.querySelector('meta[name="robots"]')?.content ?? null, dir: document.documentElement.dir, lang: document.documentElement.lang, canvas: document.querySelectorAll("canvas").length, scripts: [...document.scripts].map((s) => s.src).filter(Boolean).length, wide: document.documentElement.scrollWidth > innerWidth }));
  console.log(name, answer.status(), `${Date.now() - started} ms`, JSON.stringify(meta));
  if (page === "queue" && locale === "en" && size === "desktop") writeFileSync(`${out}/queue.txt`, await tab.innerText("main"));
  if (page.startsWith("metrics") && locale === "en") writeFileSync(`${out}/${name}.txt`, await tab.innerText("main"));
  await context.close();
}
await browser.close();
