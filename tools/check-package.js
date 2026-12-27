// Fails when a root .js file the app loads is missing from build.files in package.json (it would be left out of the installer). Run: npm run check
const fs = require("fs"), path = require("path"), root = path.join(__dirname, "..");
const files = require("../package.json").build.files, seen = new Set(), missing = [];
(function walk(f) {
  if (seen.has(f)) return; seen.add(f);
  if (!files.includes(f)) missing.push(f);
  const src = fs.readFileSync(path.join(root, f), "utf8");
  for (const m of src.matchAll(/require\("\.\/([\w-]+)(?:\.js)?"\)|path\.join\(__dirname, "([\w-]+)\.js"\)/g)) { const n = (m[1] || m[2]) + ".js"; if (fs.existsSync(path.join(root, n))) walk(n); }
})("main.js");
if (missing.length) { console.error("Not in package.json build.files: " + missing.join(", ")); process.exit(1); }
console.log("package check ok: " + [...seen].join(", "));
