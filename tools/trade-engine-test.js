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
  ok("both floors get a fresh state", await wait(() => ["short", "long"].every((f) => st(f).updatedAt && st(f).updatedAt !== orig(f)), 120000), st("short"));
  await ev('HQView("trade")');
  for (const f of ["short", "long"]) {
    await ev(`HQTrade.setFloor("${f}")`); const want = "$" + Math.round(st(f).equity).toLocaleString("en-US");
    ok(f + " floor shows the engine's balance", await until(`document.body.innerText.includes(${JSON.stringify(want)})`), want); await shot("real-" + f);
  }
  await ev('document.querySelector("#tr-stop").click()');
  ok("Stop reaches both real floors", await wait(() => st("short").stopped === true && st("long").stopped === true, 15000)); await shot("real-stopped");
  await sleep(1500); await ev('document.querySelector("#tr-stop").click()');
  ok("Resume reaches both real floors", await wait(() => st("short").stopped === false && st("long").stopped === false, 15000));
  // V2 engines also write watch.json and queue.json and take "chart" and "answer"
  const json = (f, n) => { try { return JSON.parse(fs.readFileSync(path.join(data, f, n), "utf8")); } catch (e) { return null; } };
  if (await wait(() => json("long", "watch.json") && json("short", "watch.json"), 60000)) {
    for (const f of ["short", "long"]) {
      await ev(`HQTrade.setFloor("${f}"); HQTrade.setTab("stocks")`);
      const count = JSON.parse(fs.readFileSync(path.join(data, f, "watch.json"), "utf8")).stocks.length;
      ok(f + " floor lists all of the engine's stocks", count > 8 && await until(`document.querySelectorAll(".tr-row").length === ${count}`, 20000), count);
      ok(f + " floor draws a real chart", await until(`document.querySelector(".tr-detail .tr-pc path.price") !== null`, 40000), await ev(`document.querySelector(".tr-detail .tr-pc-msg").textContent`));
      await shot("real-stocks-" + f);
    }
    // a made-up suggestion at the real price, to see the real "answer" command reach the screen (copy only)
    const s = json("long", "watch.json").stocks.find((x) => x.ticker === "AAPL"), now = Date.now();
    const item = { id: "l-test-AAPL", ticker: "AAPL", name: "Apple", side: "buy", createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 86400000).toISOString(), status: "waiting", answeredAt: null, reason: null, priceThen: s.price, priceNow: s.price,
      plan: { entry: s.price, stop: Math.round(s.price * 80) / 100, target: null, dollars: 1000, maxLoss: 1000 }, why: "Test suggestion on a copy of the data.", for: [], against: [], tester: null, filings: null };
    for (const n of ["queue.json", "queue.bak.json"]) F.write(path.join(data, "long", n), JSON.stringify({ v: 1, floor: "long", updatedAt: new Date().toISOString(), items: [item] }));
    await ev('HQTrade.setFloor("long"); HQTrade.setMode("live")');
    ok("the real queue file shows a card", await until(`document.querySelector('.tr-q[data-id="l-test-AAPL"]') !== null`, 10000));
    await ev(`document.querySelector('.tr-q[data-id="l-test-AAPL"] .tr-yes').click()`);
    ok("the real answer command answers", await until(`/Approved|Expired|Not saved/.test(document.querySelector('.tr-q[data-id="l-test-AAPL"] .tr-result').textContent)`, 40000));
    const shown = await ev(`document.querySelector('.tr-q[data-id="l-test-AAPL"] .tr-result').textContent`), saved = json("long", "queue.json").items.find((x) => x.id === item.id).status;
    console.log("     screen:", shown, "| queue.json:", saved);
    ok("the screen says what queue.json says", shown.startsWith(saved === "approved" ? "Approved" : saved === "expired" ? "Expired" : "Not saved"));
    await shot("real-answer");
  } else console.log("     (this engine writes no watch.json: V2 checks skipped)");
  ok("no console errors", !T.errors.length, T.errors);
  console.log(bad ? "FAILED " + bad : "PASSED"); T.app.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
