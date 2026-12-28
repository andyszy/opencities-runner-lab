// Lets the lab put the camera anywhere on a street and read what a picture cost. Only in this lab, never on the site.
import { readFileSync, writeFileSync } from "node:fs";
const file = "packages/opencities/src/engine/view.ts"; let code = readFileSync(file, "utf8");
const line = "    } else renderer.render(city.scene, camera);\n";
if (code.split(line).length !== 2) throw new Error("render line not found");
code = code.replace(line, `    } else {
      const g = globalThis as any, eye = g.labEye;
      g.labLook = [look.x, look.y, look.z];
      const keep = [camera.fov, camera.near, camera.position.clone(), camera.quaternion.clone()] as const;
      if (eye) { camera.fov = eye.fov; camera.near = 0.2; camera.position.set(...(eye.at as [number, number, number])); camera.lookAt(...(eye.to as [number, number, number])); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
      renderer.render(city.scene, camera);
      g.labCost = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }; g.labFrames = (g.labFrames ?? 0) + 1; g.labScene = city.scene;
      if (eye) { camera.fov = keep[0]; camera.near = keep[1]; camera.position.copy(keep[2]); camera.quaternion.copy(keep[3]); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); }
    }
`);
writeFileSync(file, code);
