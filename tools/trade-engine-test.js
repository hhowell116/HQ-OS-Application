// The trading floor against the REAL engine: copies <Trade>/engine and <Trade>/data to a temp projects root, never touches the original.
// Run: node_modules/electron/dist/electron.exe tools/trade-engine-test.js <Trade folder> <outDir>   (about a minute)
const fs = require("fs"), path = require("path");
const F = require("./trade-fixture");
const src = process.argv[2], out = process.argv[3];
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? "PASS " : "FAIL ") + n + (c || x === undefined ? "" : " " + JSON.stringify(x))); };
(async () => {
  const T = await F.boot("hqos-trade-real-", (root) => {
    F.project(root, "Alpha"); F.project(root, "Trade");
    for (const d of ["engine", "data"]) fs.cpSync(path.join(src, d), path.join(root, "Trade", d), { recursive: true, filter: (f) => !/loop\.lock$|[\\/](archive|replay)$/.test(f) });
  });
  const { ev, sleep, until, root, wc } = T, data = path.join(root, "Trade", "data");
  const st = (f) => { try { return JSON.parse(fs.readFileSync(path.join(data, f, "state.json"), "utf8")); } catch (e) { return {}; } };
  const wait = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(200); } return false; };
  const shot = async (n) => { if (!out) return; fs.mkdirSync(out, { recursive: true }); await sleep(1200); fs.writeFileSync(path.join(out, n + ".png"), (await wc.capturePage()).toPNG()); };
  const orig = (f) => { try { return JSON.parse(fs.readFileSync(path.join(src, "data", f, "state.json"), "utf8")).updatedAt; } catch (e) { return ""; } }; // the original: the copy may be updated before we look
  ok("the app starts the real engine loop", await wait(() => fs.existsSync(path.join(data, "loop.lock")), 15000));
  ok("both floors get a fresh state", await wait(() => ["short", "long"].every((f) => st(f).updatedAt && st(f).updatedAt !== orig(f)), 25000), st("short"));
  await ev('HQView("trade")');
  for (const f of ["short", "long"]) {
    await ev(`HQTrade.setFloor("${f}")`); const want = "$" + Math.round(st(f).equity).toLocaleString("en-US");
    ok(f + " floor shows the engine's balance", await until(`document.body.innerText.includes(${JSON.stringify(want)})`), want); await shot("real-" + f);
  }
  await ev('document.querySelector("#tr-stop").click()');
  ok("Stop reaches both real floors", await wait(() => st("short").stopped === true && st("long").stopped === true, 15000)); await shot("real-stopped");
  await sleep(1500); await ev('document.querySelector("#tr-stop").click()');
  ok("Resume reaches both real floors", await wait(() => st("short").stopped === false && st("long").stopped === false, 15000));
  ok("no console errors", !T.errors.length, T.errors);
  console.log(bad ? "FAILED " + bad : "PASSED"); T.app.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
