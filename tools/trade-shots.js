// Screenshots of the trading floor (fixture data) at 1600x900 and 1200x720.
// Run: node_modules/electron/dist/electron.exe tools/trade-shots.js <outDir>
// SIZE=1600 or SIZE=1200 does one size only. REAL_DATA=<folder with short/ and long/> adds shots of a copy of engine output.
const fs = require("fs"), path = require("path");
const F = require("./trade-fixture");
const out = process.argv[2] || path.join(__dirname, "shots");

(async () => {
  const T = await F.boot("hqos-trade-shot-", (root) => { F.project(root, "Alpha"); F.project(root, "Lumen"); F.project(root, "Trade"); F.chat(root, "trade", "Trade", 6); });
  const { sleep, root, wc } = T;
  const ev = (code) => T.ev(code).catch(async (e) => { console.log("SCRIPT FAILED", code, JSON.stringify(T.errors.slice(0, 5))); T.app.exit(1); await sleep(3000); });
  fs.mkdirSync(out, { recursive: true });
  const shot = async (name, ms) => { await sleep(ms || 900); await wc.capturePage(); await sleep(150); fs.writeFileSync(path.join(out, name + ".png"), (await wc.capturePage()).toPNG()); console.log("saved", path.join(out, name + ".png")); };
  const sizes = [[1600, 900], [1200, 720]].filter((s) => !process.env.SIZE || String(s[0]) === process.env.SIZE);
  for (const [w, h] of sizes) {
    const s = `-${w}`; await T.size(w, h);
    F.engine(root); for (const f of ["short", "long"]) { F.data(root, f); F.v2(root, f); }
    await ev(`HQView("trade"); HQTrade.setChat(false); HQTrade.setMode("paper"); HQTrade.setFloor("short"); HQTrade.setTab("stocks"); HQTrade.hold(2)`); await sleep(2500); await shot("stocks" + s);
    await ev(`(()=>{document.querySelector(".tr-facts details") && (document.querySelector(".tr-facts details").open = true); document.querySelector(".tr-detail .tr-pc svg").focus()})()`); await shot("stocks-open" + s); await ev(`document.activeElement.blur(); document.querySelector(".tr-facts details").open = false`);
    await ev(`HQTrade.setTab("account")`); await shot("account" + s);
    await ev(`HQTrade.setTab("stocks"); HQTrade.setFloor("long"); HQTrade.hold(1)`); await sleep(1500); await shot("long" + s);
    await ev(`HQTrade.setTab("account")`); await sleep(600); await shot("mirror" + s);
    await ev(`HQTrade.openSide({ mirrorSignal: "GE" })`); await shot("mirror-detail" + s); await ev(`HQTrade.closeSide(); HQTrade.setTab("stocks")`);
    await ev(`HQTrade.setFloor("short"); HQTrade.setMode("live")`); await sleep(1500); await shot("live" + s);
    await ev(`HQTrade.openSide({item:"s-AMD"})`); await shot("live-detail" + s); await ev(`HQTrade.closeSide()`);
    await ev(`document.querySelector('.tr-q[data-id="s-AMD"] .tr-yes').click()`); await sleep(2500); await shot("live-answered" + s);
    await ev(`HQTrade.setFloor("long")`); await sleep(1500); await shot("live-long" + s); await ev(`HQTrade.setFloor("short")`);
    F.queue(root, "short", []); await sleep(2600); await ev(`HQTrade.setMode("paper"); HQTrade.setMode("live")`); await shot("live-empty" + s);
    F.v2(root, "short"); await ev(`HQTrade.setMode("paper"); HQTrade.setChat(true)`); await sleep(2500); await shot("chat" + s);
    await ev(`HQTrade.setMode("live")`); await sleep(1500); await shot("chat-live" + s);
    await ev(`HQTrade.setChat(false); HQTrade.setMode("paper")`);
    // an engine from before V2: no watch.json or queue.json
    for (const f of ["short", "long"]) for (const n of ["watch.json", "queue.json", "trades.json"]) fs.rmSync(path.join(root, "Trade", "data", f, n), { force: true });
    await sleep(2600); await shot("older" + s);
    await ev(`HQTrade.setMode("live")`); await shot("older-live" + s); await ev(`HQTrade.setMode("paper")`);
    fs.rmSync(path.join(root, "Trade", "data"), { recursive: true, force: true }); fs.rmSync(path.join(root, "Trade", "engine", "run.js"), { force: true });
    await sleep(2600); await shot("empty" + s);
  }
  if (process.env.REAL_DATA) { // a copy of engine output (read only; no engine is run against it)
    await ev(`HQView("trade"); HQTrade.hold(null)`); F.engine(root);
    for (const f of ["short", "long"]) { fs.rmSync(path.join(root, "Trade", "data", f), { recursive: true, force: true }); fs.cpSync(path.join(process.env.REAL_DATA, f), path.join(root, "Trade", "data", f), { recursive: true }); }
    for (const [w, h] of sizes) { await T.size(w, h); for (const f of ["short", "long"]) { await ev(`HQTrade.setFloor("${f}"); HQTrade.setMode("paper"); HQTrade.hold(3)`); await sleep(2500); await shot("real-" + f + "-" + w); await ev(`HQTrade.setMode("live")`); await shot("real-live-" + f + "-" + w); } await ev(`HQTrade.setMode("paper")`); }
  }
  if (!process.env.SIZE || process.env.SIZE === "1600") {
    await T.size(1600, 900); F.engine(root); for (const f of ["short", "long"]) { F.data(root, f); F.v2(root, f); }
    await ev(`HQView("tower")`); await sleep(3000); await ev(`HQTower.setAz(0.55)`); await shot("tower-1600");
    await ev(`HQTrade.open("short"); document.querySelector("#tr-team").click()`); await sleep(3500); await shot("tower-room-1600");
  }
  console.log("console errors:", JSON.stringify(T.errors));
  T.app.exit(0);
})();
