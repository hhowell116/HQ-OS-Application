// Trading floor test on a temp user-data folder and a fixture projects root (nothing real is read or written).
// Run: node_modules/electron/dist/electron.exe tools/trade-test.js
const fs = require("fs"), path = require("path");
const F = require("./trade-fixture");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };

(async () => {
  const T = await F.boot("hqos-trade-", (root) => F.project(root, "Alpha"));
  const { ev, until, sleep, root } = T;
  const text = (sel) => ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||""`);
  const click = (sel) => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const trade = (...p) => path.join(root, "Trade", ...p);
  const has = (sel, part, ms) => until(`document.querySelector(${JSON.stringify(sel)}).textContent.includes(${JSON.stringify(part)})`, ms);
  const reload = () => ev(`loadProjects()`);
  const key = (k) => ev(`document.body.dispatchEvent(new KeyboardEvent("keydown",{key:${JSON.stringify(k)},bubbles:true,cancelable:true}))`);
  try {
    // ---------- no Trade project ----------
    await ev(`HQView("home")`); await sleep(1200);
    ok(await ev(`document.querySelector('.hm-card[data-id="stonks"]').classList.contains("hidden")`), "no project: no TRADING FLOOR card");
    await ev(`HQView("hq")`); await key("F4"); await sleep(300);
    ok(await ev(`document.body.classList.contains("in-trade") === false && document.body.classList.contains("in-tower") === false`), "no project: F4 does nothing");
    await ev(`HQView("trade")`);
    ok(await has("#tr-say", "no Trade project"), "no project: the screen says so");
    ok((await ev(`hq.tradeRead("short").then(d => d.project)`)) === false && (await ev(`hq.tradeRead("../x")`)) === null, "read: no project, floor names whitelisted");
    ok((await ev(`hq.tradeStop("live")`)).ok === false, "stop: unknown floor refused");

    // ---------- project, no engine, no data ----------
    F.project(root, "Trade"); await reload(); await ev(`HQView("hq")`); await sleep(300);
    await key("F4"); await sleep(600);
    ok(await ev(`document.body.classList.contains("in-trade")`), "F4 opens the new floor");
    ok(await has("#tr-say", "Nothing to show yet"), "no data: quiet empty state");
    ok((await text("#tr-eq")) === "No balance yet" && !/\$\d/.test(await text("#trade-view")), "no data: no numbers anywhere");
    ok((await ev(`[...document.querySelectorAll(".tr-nm")].map(e=>e.textContent).join()`)) === "Scout,Bull and Bear,Tester,Risk,Trader", "five desks in order");
    await click("#tr-stop"); ok(await has("#tr-note", "nothing is trading"), "stop without an engine says nothing is trading");

    // ---------- engine and data on both floors ----------
    F.engine(root); F.data(root, "short"); F.data(root, "long");
    ok(await until(`hq.tradeRead("short").then(d => d.engine && d.running && !!d.state)`), "engine loop started");
    ok(await has("#tr-eq", "$10,214"), "short balance shown");
    ok(await has("#tr-eqd", "+$38 today, +$83 against the S&P 500"), "today and against S&P");
    ok(await has("#tr-say", "Earlier"), "no live idea: recent ideas replay, marked earlier");
    ok((await ev(`document.querySelectorAll("#tr-chart path").length`)) === 2 && (await ev(`document.querySelectorAll(".tr-hold").length`)) === 3, "chart lines and holdings");
    await click('#tr-floor [data-v="long"]');
    ok(await has("#tr-eq", "$10,342"), "long balance shown");
    ok((await text(".tr-desk .tr-nm")) === "Researcher", "long desks");
    ok(await has("#tr-holds", "VOO"), "long holdings");
    await click('#tr-floor [data-v="short"]'); await sleep(300);
    await ev(`document.querySelector("#tr-chart").focus()`); await key("Tab");
    await ev(`document.querySelector("#tr-chart").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",bubbles:true,cancelable:true}))`);
    ok((await ev(`getComputedStyle(document.querySelector("#tr-tip")).opacity !== "" && document.querySelector("#tr-tip").style.opacity`)) === "1" && (await text("#tr-tip")).includes("S&P 500"), "chart reads with the keyboard");
    await click("#tr-tb"); ok((await ev(`document.querySelectorAll("#tr-tbl tr").length`)) === 42, "table view has every day"); await click("#tr-tb");
    await ev(`document.querySelectorAll(".tr-desk")[1].click()`);
    ok((await ev(`document.querySelector("#tr-side").classList.contains("open")`)) && (await has("#tr-sb", "Close call")), "desk opens the side panel with its ideas");
    await key("Escape"); ok(await ev(`!document.querySelector("#tr-side").classList.contains("open") && document.body.classList.contains("in-trade")`), "Esc closes the panel first");
    await click(".tr-hold"); ok(await has("#tr-sb", "Gain or loss"), "holding details"); await click("#tr-x");

    // sales are shown as sales
    await ev(`(()=>{const r=HQTrade.state.replay;r.i=r.ideas.findIndex(x=>x[0].ticker==="META");HQTrade.hold(4)})()`);
    ok((await text("#tr-card")) === "Sold META" && (await has("#tr-say", "Sale of META")) && (await has("#tr-say", "Sold at the target")), "a sale reads as a sale");
    await ev(`HQTrade.hold(null)`);

    // a live idea, with hostile text that must stay text
    const evil = '<img src=x onerror="window.__pwn=1">';
    fs.appendFileSync(trade("data", "short", "events.jsonl"), JSON.stringify({ ts: new Date().toISOString(), ideaId: "live1", ticker: "AAPL", step: 2, desk: "tester", text: evil, result: "working" }) + "\n{\"half\":");
    F.write(trade("data", "short", "state.json"), JSON.stringify(F.state("short", { idea: { id: "live1", ticker: "AAPL", step: 2, result: "working" }, say: evil })));
    ok(await has("#tr-say", "onerror"), "live idea: the engine's sentence is shown");
    ok((await ev(`!window.__pwn && !document.querySelector("#trade-view img")`)), "data text is never treated as HTML");
    ok((await text("#tr-card")) === "AAPL" && (await ev(`[...document.querySelectorAll(".tr-desk")].findIndex(b=>b.classList.contains("on"))`)) === 2, "ticker card and lit desk follow the live idea");
    ok((await ev(`hq.tradeRead("short").then(d => d.events.length)`)) === 18, "half-written event line is skipped");

    // ---------- corrupt files ----------
    F.write(trade("data", "short", "state.json"), "{ \"v\": 1, \"equ");
    ok(await has("#tr-eqd", "last good copy"), "corrupt state: keeps the last good copy and says so");
    F.write(trade("data", "long", "state.json"), "nonsense"); F.write(trade("data", "long", "equity.json"), "[{");
    await click('#tr-floor [data-v="long"]'); await sleep(2600);
    ok((await ev(`document.querySelector("#tr-eq").textContent`)).length > 0, "corrupt files after good ones do not blank or crash");
    fs.rmSync(trade("data", "long", "state.json")); await sleep(2600);
    F.write(trade("data", "long", "state.json"), "nonsense");
    ok(await has("#tr-say", "can\u2019t be read", 12000), "corrupt state with no good copy: plain message");
    F.data(root, "short"); F.data(root, "long"); await click('#tr-floor [data-v="short"]');
    ok(await has("#tr-eq", "$10,214"), "recovers when the files are good again");

    // ---------- stop / resume ----------
    const stopped = () => ["short", "long"].map((f) => JSON.parse(fs.readFileSync(trade("data", f, "state.json"), "utf8")).stopped);
    await click("#tr-stop");
    ok(await has("#tr-note", "Stopped. No new orders", 15000), "stop: confirmed");
    ok(stopped().every(Boolean) && (await text("#tr-stop")) === "Resume trading" && (await has("#tr-say", "Trading is stopped.")), "stop: both floors stopped, button offers resume");
    await click("#tr-stop"); ok(await has("#tr-note", "Trading resumed", 15000), "resume: confirmed");
    ok(stopped().every((s) => !s), "resume: both floors running");
    F.write(trade("engine", "fail"), "1"); await click("#tr-stop");
    ok((await has("#tr-note", "Stop FAILED", 15000)) && (await has("#tr-note", "lock is busy")) && (await text("#tr-stop")) === "Stop trading", "stop: an engine error is shown as a failure");
    fs.rmSync(trade("engine", "fail")); F.write(trade("engine", "ignore"), "1"); await click("#tr-stop");
    ok(await has("#tr-note", "does not confirm", 20000), "stop: exit 0 without a state change is not reported as success");
    fs.rmSync(trade("engine", "ignore"));

    // ---------- live stays locked ----------
    await click('#tr-mode [data-v="live"]');
    ok(await ev(`(() => { const v = document.querySelector("#trade-view"); return getComputedStyle(v.querySelector(".tr-lock")).display === "flex" && getComputedStyle(v.querySelector(".tr-low")).display === "none"; })()`), "live: only the locked page");
    ok((await text("#tr-lockn2")) === "33 of 50 closed trades" && (await has("#tr-lockp", "Both are needed")), "live: trades needed too on short");
    ok((await text("#tr-lockn")) === "41 of 60 days" && (await ev(`document.querySelectorAll(".tr-lock button, .tr-lock input, .tr-lock a").length`)) === 0, "live: progress, and nothing to unlock with");
    ok((await ev(`Object.keys(hq).filter(k => /^trade/.test(k)).join()`)) === "tradeRead,tradeStop,tradeResume", "live: no order call exists");
    await click('#tr-floor [data-v="long"]'); await sleep(300);
    ok((await ev(`document.querySelector("#tr-lockn2").hidden`)) && !(await text("#tr-lockp")).includes("closed trades"), "live: long needs days only");
    await click('#tr-floor [data-v="short"]'); await click('#tr-mode [data-v="paper"]');

    // ---------- switching away and back ----------
    await ev(`window.__hb = performance.now(); (function b(){ window.__hb = performance.now(); requestAnimationFrame(b); })()`);
    for (let i = 0; i < 20; i++) { await ev(`HQView(${JSON.stringify(["hq", "home", "tower"][i % 3])})`); await sleep(i % 4 ? 180 : 20); await ev(`HQView("trade")`); await sleep(i % 5 ? 160 : 10); }
    await sleep(800);
    ok((await ev(`performance.now() - window.__hb`)) < 2000 && (await ev(`HQTrade.debug().on`)), "20 switches: still responsive");
    ok(await ev(`HQTrade.debug().room`), "3D room built");
    await ev(`HQView("hq")`); const f0 = await ev(`HQTrade.debug().frames`); await sleep(1500);
    ok((await ev(`HQTrade.debug().frames`)) === f0 && !(await ev(`HQTrade.debug().raf`)), "nothing renders while hidden");

    // ---------- reduced motion ----------
    T.wc.debugger.attach(); await T.wc.debugger.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await ev(`HQView("trade")`); await sleep(800); const f1 = await ev(`HQTrade.debug().frames`), s1 = await text("#tr-say"); await sleep(4000);
    ok((await ev(`HQTrade.debug().frames`)) === f1 && (await text("#tr-say")) === s1 && !(await ev(`HQTrade.debug().raf`)), "reduced motion: nothing animates or steps by itself");
    T.wc.debugger.detach();

    // ---------- tower: two floors ----------
    await ev(`HQView("tower")`); await sleep(3000);
    const names = await ev(`HQTower.summary().floors.map(f=>f.name)`);
    ok(names.includes("Trade \u00b7 Short term") && names.includes("Trade \u00b7 Long term") && names.filter((n) => n === "Alpha").length === 1, "tower: two Trade floors: " + names.join(", "));
    const lab = (n) => ev(`[...document.querySelectorAll(".tw-lab")].find(l=>l.textContent.includes(${JSON.stringify(n)})).click()`);
    await lab("LONG TERM"); await sleep(500);
    ok((await ev(`HQTrade.debug().on && HQTrade.debug().floor`)) === "long", "tower: long floor opens the long side");
    await key("Escape"); await sleep(600);
    ok(await ev(`document.body.classList.contains("in-tower")`), "Esc goes back to the tower");
    await lab("SHORT TERM"); await sleep(500);
    ok((await ev(`HQTrade.debug().floor`)) === "short", "tower: short floor opens the short side");
    await click("#tr-team"); await sleep(2800);
    ok(await ev(`HQTower.state.mode === "int" && HQTower.state.cur.side === "short" && !HQTower.state.cur.stonks`), "team room of the Trade project still opens");
    await ev(`HQTowerChat.open(true)`); await sleep(800);
    ok(/TRADE TERMINAL/.test(await text("#twc-t")), "per-project chat works there");
    await ev(`HQTowerChat.close(); HQTower.exit()`); await sleep(1800);
    await ev(`HQTower.enter("Alpha")`); await sleep(2200);
    ok(await ev(`HQTower.state.cur.name === "Alpha" && HQTower.state.mode === "int"`), "other floors unchanged");
    await ev(`HQView("home")`); await sleep(1500);
    ok(await has('.hm-card[data-id="stonks"]', "$10,214"), "home card shows the floor");
    await click('.hm-card[data-id="stonks"]'); await sleep(500);
    ok(await ev(`document.body.classList.contains("in-trade") && !document.body.classList.contains("in-tower")`), "home card opens the new floor, never the old one");

    // ---------- engine supervision ----------
    const pidFile = trade("engine", "loop.pid"), pid = +fs.readFileSync(pidFile, "utf8");
    process.kill(pid);
    let next = pid; for (let i = 0; i < 60 && next === pid; i++) { await sleep(500); next = +fs.readFileSync(pidFile, "utf8"); }
    ok(next !== pid && alive(next), "a crashed engine loop is restarted");
    T.app.emit("before-quit"); await sleep(800);
    ok(!alive(next), "engine loop stopped on quit");

    ok(T.errors.length === 0, "no console errors " + T.errors.slice(0, 3).join(" | ").slice(0, 300));
  } catch (e) { fails++; console.log("FAIL exception", e && e.stack); }
  console.log(fails ? "FAILED " + fails : "PASSED");
  T.app.exit(fails ? 1 : 0);
})();
