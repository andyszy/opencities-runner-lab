// Pictures of /dev/decisions at a desktop and a phone width and in right-to-left languages, then one pass that chooses, writes a note and copies the JSON.
// It also writes down every address the page asked for, so anything sent elsewhere shows up.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const [site, out] = process.argv.slice(2);
const { chromium } = createRequire(`${site}/site/package.json`)("playwright-core");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const sizes = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 } };
const shots = [["fixture", 3517, "desktop", "en"], ["fixture", 3517, "phone", "en"], ["fixture", 3517, "desktop", "ar"], ["fixture", 3517, "phone", "he"], ["fixture", 3517, "desktop", "ja"], ["live", 3518, "desktop", "en"], ["live", 3518, "phone", "en"]];
const hosts = new Set();
// "load", not "networkidle": a picture that GitHub serves slowly must not stop every other shot. Each shot fails on its own.
const open = async (tab, port) => { const a = await tab.goto(`http://localhost:${port}/dev/decisions`, { waitUntil: "load", timeout: 60000 }); await tab.waitForTimeout(1000);
  // Scroll to the end and back, so pictures that load lazily are in the count and the full-page picture.
  await tab.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
  await tab.waitForTimeout(3000); return a; };
for (const [what, port, size, locale] of shots) try {
  const { width, height, ...more } = sizes[size];
  const context = await browser.newContext({ viewport: { width, height }, locale, ...more });
  const tab = await context.newPage(), started = Date.now();
  tab.on("request", (r) => hosts.add(`${r.method()} ${new URL(r.url()).host}`));
  const answer = await open(tab, port);
  const name = `${what}-${size}-${locale}`;
  await tab.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  const meta = await tab.evaluate(() => ({ robots: document.querySelector('meta[name="robots"]')?.content ?? null, dir: document.documentElement.dir, lang: document.documentElement.lang, cards: document.querySelectorAll("main section[id^=pr-]").length, pictures: [...document.images].filter((i) => i.closest("figure")).length, shown: [...document.images].filter((i) => i.closest("figure") && i.naturalWidth > 0).length, canvas: document.querySelectorAll("canvas").length, wide: document.documentElement.scrollWidth > innerWidth }));
  console.log(name, answer.status(), `${Date.now() - started} ms`, answer.headers()["content-security-policy"]?.match(/img-src[^;]*/)?.[0], JSON.stringify(meta));
  if (what === "fixture" && size === "desktop" && locale === "en") writeFileSync(`${out}/${name}.txt`, await tab.innerText("main"));
  await context.close();
} catch (e) { console.log("failed:", what, size, locale, e.message.split("\n")[0]); }
// Choose, write a note, take the recommendations, copy, then reload and see that the choices stayed.
const context = await browser.newContext({ viewport: sizes.desktop, locale: "en", permissions: ["clipboard-read", "clipboard-write"] });
const tab = await context.newPage();
tab.on("request", (r) => hosts.add(`${r.method()} ${new URL(r.url()).host}`));
await open(tab, 3517);
await tab.locator("#pr-928 input[type=radio]").nth(1).check();
await tab.locator("#pr-928 textarea").fill("Only after #1090 is green. <script>alert(1)</script>");
await tab.getByRole("button", { name: "Take every recommendation" }).click();
await tab.getByRole("button", { name: "Copy decisions as JSON" }).click();
await tab.waitForTimeout(500);
writeFileSync(`${out}/copied.json`, await tab.evaluate(() => navigator.clipboard.readText()));
await tab.reload({ waitUntil: "load" });
await tab.waitForTimeout(3000);
console.log("after reload, 928 is", await tab.locator("#pr-928 input[type=radio]:checked").getAttribute("value"), "with note", JSON.stringify(await tab.locator("#pr-928 textarea").inputValue()));
await tab.locator("#pr-928").scrollIntoViewIfNeeded();
await tab.screenshot({ path: `${out}/chosen-desktop-en.png` });
await browser.close();
writeFileSync(`${out}/requests.txt`, [...hosts].sort().join("\n") + "\n");
console.log("every request:", [...hosts].sort().join(", "));
