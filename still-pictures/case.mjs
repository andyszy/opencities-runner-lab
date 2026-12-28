// Takes the pictures of one place, exactly as `npm run ready` does: node case.mjs new|old place out landmarks seconds exit|end
import { readFileSync } from "node:fs";
const [which, place, out, count, seconds, ending] = process.argv.slice(2), { ROOT } = process.env, began = Date.now(), took = () => `${Math.round((Date.now() - began) / 1000)} s`;
const { missing, pictures } = await import(`${ROOT}/site/scripts/${which === "old" ? "old-" : ""}pull-request.mjs`);
const landmarks = JSON.parse(readFileSync(`${ROOT}/places/${place}/place.json`, "utf8")).landmarks.slice(0, +count);
const shots = await pictures("http://localhost:3517", place, landmarks, out, { seconds: +seconds });
for (const s of shots) console.log(`  ${s.name}: ${s.file ?? `NO PICTURE. ${s.problem}`}`);
console.log(`  pictures() came back after ${took()}${missing ? `, ${missing(shots, landmarks).length} missing` : ""}`);
if (ending === "exit") process.exit(0);
// What keeps Node alive, for as long as it stays.
setInterval(() => console.log(`  still running after ${took()}: ${process.getActiveResourcesInfo().filter((r) => r !== "Timeout").join(", ") || "nothing"}`), 15_000).unref();
