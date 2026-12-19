// Builds the Chrome Web Store / Edge Add-ons zip from extension/: dist/sensory-overlord-<version>.zip
// Files at the top of the zip (manifest.json first level), no icon sources, no .DS_Store.
import fs from "fs"; import path from "path"; import { execFileSync } from "child_process";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const m = JSON.parse(fs.readFileSync(root + "/extension/manifest.json", "utf8"));
if (m.description.length > 132) throw new Error(`Chrome store limit: description is ${m.description.length} characters (max 132)`);
const zip = `${root}/dist/sensory-overlord-${m.version}.zip`;
fs.rmSync(zip, { force: true });
execFileSync("zip", ["-qr", zip, ".", "-x", "icons/src/*", "*.DS_Store"], { cwd: root + "/extension" });
console.log("built", zip);
