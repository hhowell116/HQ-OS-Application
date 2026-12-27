// Runs a build step up to 3 times and puts the end of its log in a public GitHub warning, so a failure can be read without signing in.
// For steps that trip over GitHub's machine (files still locked after a download, network). A real fault still fails every try.
// Usage: node tools/ci-retry.js "<step name>" "<command line>"
const { spawnSync } = require("child_process");
const [name, cmd] = process.argv.slice(2), TRIES = 3, WAIT = process.env.CI_RETRY_WAIT ? +process.env.CI_RETRY_WAIT : 20;
if (!name || !cmd) { console.error("usage: ci-retry <name> <command>"); process.exit(2); }
for (let i = 1; i <= TRIES; i++) {
  const r = spawnSync(cmd, { shell: true, encoding: "utf8", maxBuffer: 1 << 28 });
  const out = (r.stdout || "") + (r.stderr || ""); process.stdout.write(out);
  if (r.status === 0) process.exit(0);
  const tail = out.trimEnd().split(/\r?\n/).slice(-25).join("\n").replace(/%/g, "%25").replace(/\r/g, "").replace(/\n/g, "%0A");
  console.log("\n::warning title=" + name + " failed (try " + i + " of " + TRIES + ", code " + r.status + ")::" + (tail || (r.error && r.error.message) || "no output"));
  if (i < TRIES) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, WAIT * 1000);
}
process.exit(1);
