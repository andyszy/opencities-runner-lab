// Runs the cases one after another, each as a command of its own, and says when each one ended: node run.mjs checkout out [cases]
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [root, out, ...only] = process.argv.slice(2), here = import.meta.dirname, soft = process.env.KIND !== "mac";
mkdirSync(out, { recursive: true });
const log = []; const say = (t) => { process.stdout.write(t); log.push(t); writeFileSync(join(out, "log.txt"), log.join("")); };
const env = { ...process.env, ROOT: root, ...(soft && { SOFT: "1" }) };
const BROWSER = /ms-playwright|chrome-headless-shell|google\/chrome|Google Chrome/;
const left = () => spawnSync("ps", ["-axo", "pid=,stat=,command="], { encoding: "utf8" }).stdout.split("\n").map((l) => l.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/)).filter((p) => p && BROWSER.test(p[3]) && !/^\S*node\s/.test(p[3]) && !p[2].startsWith("Z"));
const go = (name, command, args, { fault, limit = 600, more = {} } = {}) => new Promise((done) => {
  if (only.length && !only.includes(name)) return done();
  say(`\n== ${name}\n`);
  const began = Date.now(), p = spawn(command, args, { cwd: root, env: { ...env, NODE_OPTIONS: `--import=${join(here, "fault.mjs")}`, ...(fault && { FAULT: fault }), ...more }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let over = false; const t = setTimeout(() => { over = true; try { process.kill(-p.pid, "SIGKILL"); } catch { /* gone */ } }, limit * 1000);
  p.stdout.on("data", (d) => say(String(d))); p.stderr.on("data", (d) => say(String(d)));
  p.on("exit", (code) => setTimeout(() => {
    clearTimeout(t);
    const l = left();
    say(`-- ${name}: ${over ? `NEVER ENDED, stopped by the test after ${limit} s` : `the command ended by itself after ${Math.round((Date.now() - began) / 1000 - 2)} s with ${code}`}. Browser processes left: ${l.length}${l.map((x) => `\n     ${x[2]} ${x[3].slice(0, 110)}`).join("")}\n`);
    for (const x of l) try { process.kill(+x[1], "SIGKILL"); } catch { /* gone */ }
    done();
  }, 2000));
});
const test = (name, which, place, count, seconds, ending, o) => go(name, "node", [join(here, "case.mjs"), which, place, join(out, name), count, seconds, ending].map(String), o);
await go("renderer", "node", [join(here, "renderer.mjs")]);
// Each case in the browser that comes with Playwright, and with -chrome in full Chrome.
for (const [tail, more] of [["", {}], ["-chrome", { CHANNEL: "chrome" }]]) {
  const o = { more, limit: 1000 };
  await test(`torbay-old${tail}`, "old", "ca/torbay", 5, 90, "end", o);
  await test(`torbay-new${tail}`, "new", "ca/torbay", 5, 90, "exit", o);
  await test(`amsterdam-old${tail}`, "old", "nl/amsterdam", 5, 90, "end", o);
  await test(`amsterdam-new${tail}`, "new", "nl/amsterdam", 5, 90, "exit", o);
  await test(`rexburg-old${tail}`, "old", "us/rexburg", 5, 90, "end", o);
  await test(`rexburg-new${tail}`, "new", "us/rexburg", 5, 90, "exit", o);
  await test(`near-slow-old${tail}`, "old", "us/rexburg", 2, 90, "end", { ...o, fault: "near-slow" });
  await test(`near-slow${tail}`, "new", "us/rexburg", 2, 90, "exit", { ...o, fault: "near-slow" });
  await test(`near-404${tail}`, "new", "us/rexburg", 2, 90, "exit", { ...o, fault: "near-404" });
  await test(`error${tail}`, "new", "ca/torbay", 1, 90, "exit", { ...o, fault: "error" });
  await test(`blank${tail}`, "new", "ca/torbay", 1, 90, "exit", { ...o, fault: "blank" });
  await test(`lost${tail}`, "new", "ca/torbay", 1, 90, "exit", { ...o, fault: "lost" });
  await test(`moving${tail}`, "new", "ca/torbay", 1, 40, "exit", { ...o, fault: "moving" });
  await test(`stall-end${tail}`, "new", "ca/torbay", 1, 40, "end", { ...o, fault: "stall", limit: 300 });
  await test(`stall-exit${tail}`, "new", "ca/torbay", 1, 40, "exit", { ...o, fault: "stall", limit: 300 });
}
// The whole command, against the site that is already running. Names, tests and speed are not what this tries, so they are skipped.
const bin = join(out, "../bin"); mkdirSync(bin, { recursive: true });
const npm = spawnSync("which", ["npm"], { encoding: "utf8" }).stdout.trim();
writeFileSync(join(bin, "npm"), `#!/bin/sh\ncase "$*" in *languages*|test|*typecheck*) echo skipped; exit 0;; esac\nexec ${npm} "$@"\n`); chmodSync(join(bin, "npm"), 0o755);
spawnSync("git", ["config", `url.${root}.insteadOf`, "https://github.com/william-wei-zhu/opencities.git"], { cwd: root });
const ready = { limit: 1200, more: { PATH: `${bin}:${process.env.PATH}` } };
await go("ready", "node", ["site/scripts/ready.mjs", "ca/torbay"], ready);
await go("ready-stall", "node", ["site/scripts/ready.mjs", "ca/torbay"], { ...ready, fault: "stall", more: { ...ready.more, CHANNEL: "chrome" } });
await go("ready-large", "node", ["site/scripts/ready.mjs", "nl/amsterdam"], { ...ready, limit: 1500 });
// Without a running site the command starts one itself, for people who develop.
if (!only.length || only.includes("ready-dev")) { spawnSync("sh", ["-c", "kill $(lsof -ti tcp:3517 -s tcp:listen)"]); await new Promise((r) => setTimeout(r, 3000)); }
await go("ready-dev", "node", ["site/scripts/ready.mjs", "us/rexburg"], { ...ready, limit: 1500 });
if (existsSync(join(root, ".cache/ready"))) cpSync(join(root, ".cache/ready"), join(out, "ready"), { recursive: true });
