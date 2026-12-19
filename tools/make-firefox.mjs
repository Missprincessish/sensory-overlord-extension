// Builds the Firefox version from the same extension/ folder: dist/firefox/ and dist/sensory-overlord-firefox-<version>.zip
// Firefox differences: background runs as a script (no service worker), it needs an add-on id and must declare
// what data it collects, and counting must be opt-in (off until the person turns on "Count my use").
// Usage: node tools/make-firefox.mjs
import fs from "fs"; import path from "path"; import { execFileSync } from "child_process";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const src = root + "/extension", out = root + "/dist/firefox";
fs.rmSync(out, { recursive: true, force: true }); // dist/ is a build folder (git-ignored), rebuilt every time
fs.cpSync(src, out, { recursive: true, filter: f => !f.includes("/icons/src") && !f.endsWith(".DS_Store") });

const m = JSON.parse(fs.readFileSync(out + "/manifest.json", "utf8"));
// Both: Firefox runs the scripts, Chrome/Edge would use the service worker.
m.background = { service_worker: "src/background.js", scripts: ["src/sites.js", "src/background.js"] };
m.browser_specific_settings = { gecko: {
  id: "sensory-overlord@synhumanitylabs.com",
  strict_min_version: "140.0",
  data_collection_permissions: {
    required: ["none"],                                    // nothing is collected just by installing it
    optional: ["websiteContent", "technicalAndInteraction"], // asked only when used: TLDR (page words), "Count my use" (anonymous counts)
  },
} };
fs.writeFileSync(out + "/manifest.json", JSON.stringify(m, null, 2));

// Counting starts OFF on Firefox (Mozilla requires opt-in).
for (const f of ["src/background.js", "src/popup.js", "src/content.js"]) {
  const p = out + "/" + f; let s = fs.readFileSync(p, "utf8");
  s = s.replace(/analytics: true/g, "analytics: false");
  fs.writeFileSync(p, s);
}
const zip = `${root}/dist/sensory-overlord-firefox-${m.version}.zip`;
fs.rmSync(zip, { force: true });
execFileSync("zip", ["-qr", zip, "."], { cwd: out });
console.log("built", zip);
