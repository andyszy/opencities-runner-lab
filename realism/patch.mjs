// Gives the measuring page each landmark's box, so the camera can frame it. Only in this lab, never on the site.
import { readFileSync, writeFileSync } from "node:fs";
const file = "packages/opencities/src/engine/view.ts", code = readFileSync(file, "utf8"), at = "    spotOf(id: string): [lat: number, lon: number] | null {";
if (!code.includes(at)) throw new Error("spotOf not found");
writeFileSync(file, code.replace(at, `    boxOf(id: string) { const m = solids().filter((o) => o.id === id); if (!m.length) return null; const b = m.reduce((o, x) => o.union(x.box), new THREE.Box3()); return [b.min.y, b.max.y, b.max.x - b.min.x, b.max.z - b.min.z]; },\n` + at));
