// Gives the measuring page each landmark's box, so the camera can frame it. Only in this lab, never on the site.
import { readFileSync, writeFileSync } from "node:fs";
const file = "packages/opencities/src/engine/view.ts", code = readFileSync(file, "utf8"), at = "    setCamera(pose: CameraPose) {";
if (!code.includes(at)) throw new Error("setCamera not found");
const spot = code.includes("    spotOf(id: string)") ? "" : `    spotOf(id: string): [lat: number, lon: number] | null {
      if (parkSights[id]) return parkSights[id].at;
      const mine = solids().filter((o) => o.id === id);
      if (!mine.length) return null;
      const c = mine.reduce((o, m) => o.union(m.box), new THREE.Box3()).getCenter(new THREE.Vector3());
      return [place.center[0] - c.z / 111320, place.center[1] + c.x / (111320 * Math.cos((place.center[0] * Math.PI) / 180))];
    },\n`;
const seen = `    framingOf(id: string, n = 9) {
      camera.updateMatrixWorld(); const all = solids(), mine = all.filter((o) => o.id === id); if (!mine.length) return null;
      const b = mine.reduce((o, x) => o.union(x.box), new THREE.Box3()), others = [...all, ...(streaming ? mapWalls() : walls())];
      let x0 = 1, x1 = -1, y0 = 1, y1 = -1, behind = false;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const v = new THREE.Vector3(x, y, z).project(camera); if (v.z > 1) behind = true; x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const cut = x0 < -1 || x1 > 1 || y0 < -1 || y1 > 1;
      x0 = Math.max(x0, -1); x1 = Math.min(x1, 1); y0 = Math.max(y0, -1); y1 = Math.min(y1, 1);
      const caster = new THREE.Raycaster(); let could = 0, did = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        caster.setFromCamera(new THREE.Vector2(x0 + ((i + 0.5) / n) * (x1 - x0), y0 + ((j + 0.5) / n) * (y1 - y0)), camera);
        if (pick(caster.ray, mine)?.id !== id) continue; could++;
        if (pick(caster.ray, others, city.ground)?.id === id) did++;
      }
      const inside = all.some((o) => o.id !== id && !o.open && o.box.containsPoint(camera.position)) || city.ground(camera.position.x, camera.position.z) > camera.position.y - 2;
      return { could, did, frac: could ? did / could : 0, area: Math.max(0, (x1 - x0) * (y1 - y0)) / 4, cut, behind, inside, fov: camera.fov, aspect: camera.aspect };
    },\n`;
writeFileSync(file, code.replace(at, spot + seen + `    boxOf(id: string) { const m = solids().filter((o) => o.id === id); if (!m.length) return null; const b = m.reduce((o, x) => o.union(x.box), new THREE.Box3()); return [b.min.y, b.max.y, b.max.x - b.min.x, b.max.z - b.min.z]; },\n` + at));
