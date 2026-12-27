// Screenshots of the trading floor (fixture data) at 1600x900 and 1200x720.
// Run: node_modules/electron/dist/electron.exe tools/trade-shots.js <outDir>
const fs = require("fs"), path = require("path");
const F = require("./trade-fixture");
const out = process.argv[2] || path.join(__dirname, "shots");

(async () => {
  const T = await F.boot("hqos-trade-shot-", (root) => { F.project(root, "Alpha"); F.project(root, "Lumen"); F.project(root, "Trade"); });
  const { ev, sleep, root, wc } = T;
  fs.mkdirSync(out, { recursive: true });
  const shot = async (name) => { await sleep(1300); await wc.capturePage(); await sleep(200); fs.writeFileSync(path.join(out, name + ".png"), (await wc.capturePage()).toPNG()); console.log("saved", path.join(out, name + ".png")); };
  for (const [w, h] of [[1600, 900], [1200, 720]]) {
    const s = `-${w}`; await T.size(w, h);
    fs.rmSync(path.join(root, "Trade", "data"), { recursive: true, force: true }); fs.rmSync(path.join(root, "Trade", "engine", "run.js"), { force: true });
    await ev(`HQView("trade"); HQTrade.setMode("paper"); HQTrade.setFloor("short"); HQTrade.hold(null)`); await sleep(2500); await shot("empty" + s);
    F.engine(root); F.data(root, "short"); F.data(root, "long"); await sleep(2600);
    await ev(`HQTrade.hold(2)`); await shot("short" + s);
    await ev(`(()=>{const c=document.querySelector("#tr-chart");c.focus()})()`); await shot("short-hover" + s); await ev(`document.activeElement.blur()`);
    await ev(`(()=>{const r=HQTrade.state.replay;r.i=r.ideas.findIndex(x=>x[0].ticker==="META");HQTrade.hold(4)})()`); await shot("short-sale" + s);
    await ev(`HQTrade.openSide({desk:1})`); await shot("short-desk" + s); await ev(`HQTrade.closeSide()`);
    await ev(`HQTrade.setFloor("long"); HQTrade.hold(1)`); await shot("long" + s);
    await ev(`HQTrade.setFloor("short"); HQTrade.setMode("live")`); await shot("live" + s); await ev(`HQTrade.setMode("paper"); HQTrade.setFloor("short")`);
    await ev(`document.querySelector("#tr-stop").click()`); await sleep(3500); await shot("stopped" + s);
    await ev(`document.querySelector("#tr-stop").click()`); await sleep(3500);
  }
  if (process.env.REAL_DATA) { // a copy of the engine's own output (read only; no engine is run against it)
    await ev(`HQView("trade"); HQTrade.hold(null)`);
    fs.rmSync(path.join(root, "Trade", "engine", "run.js"), { force: true });
    for (const f of ["short", "long"]) { fs.rmSync(path.join(root, "Trade", "data", f), { recursive: true, force: true }); fs.cpSync(path.join(process.env.REAL_DATA, f), path.join(root, "Trade", "data", f), { recursive: true }); }
    for (const [w, h] of [[1600, 900], [1200, 720]]) { await T.size(w, h); for (const f of ["short", "long"]) { await ev(`HQTrade.setFloor("${f}"); HQTrade.hold(3)`); await sleep(2500); await shot("real-" + f + "-" + w); } await ev(`HQTrade.setMode("live")`); await shot("real-live-" + w); await ev(`HQTrade.setMode("paper")`); }
  }
  await T.size(1600, 900);
  await ev(`HQView("tower")`); await sleep(3000); await ev(`HQTower.setAz(0.55)`); await shot("tower-1600");
  console.log("console errors:", JSON.stringify(T.errors));
  T.app.exit(0);
})();
