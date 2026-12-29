// Trading floor test on a temp user-data folder and a fixture projects root (nothing real is read or written).
// Run: node_modules/electron/dist/electron.exe tools/trade-test.js
const fs = require("fs"), path = require("path");
const F = require("./trade-fixture");
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };

(async () => {
  const T = await F.boot("hqos-trade-", (root) => { F.project(root, "Alpha"); F.chat(root, "alpha", "Alpha", 3); F.chat(root, "trade", "Trade", 30); });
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
    ok(await ev(`document.querySelector('#tabs [data-view="trade"]').offsetWidth === 0`), "no project: no TRADING FLOOR tab");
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
    await ev(`HQView("hq")`); await sleep(200); await click('#tabs [data-view="trade"]'); await sleep(600);
    ok(await ev(`document.body.classList.contains("in-trade") && [...document.querySelectorAll("#tabs .on")].map(e=>e.textContent).join() === "TRADING FLOOR" && document.querySelector('#tabs [data-view="trade"]').offsetWidth > 0`), "the TRADING FLOOR tab opens it and lights up");
    if (process.env.SHOT) { const b = T.app && require("electron").BrowserWindow.getAllWindows()[0]; fs.writeFileSync(process.env.SHOT, (await b.webContents.capturePage({ x: 0, y: 0, width: 1100, height: 130 })).toPNG()); }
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

    // ---------- an engine from before V2: no watch.json, queue.json or trades.json ----------
    ok(await has("#tr-older", "after the engine is updated") && (await ev(`document.querySelector("#tr-tabs").hidden && document.querySelector("#trade-view").dataset.tab === "account"`)), "older engine: the account screen with a short note");
    ok(await until(`document.querySelectorAll("#tr-chart path").length === 2 && document.querySelectorAll("#tr-holds .tr-hold").length === 3`), "older engine: chart lines and holdings");
    await click('#tr-mode [data-v="live"]'); await sleep(300);
    ok(await has("#tr-queue", "has not made a queue yet") && (await ev(`!document.querySelector(".tr-q") && document.querySelector(".tr-qempty").hidden && getComputedStyle(document.querySelector(".tr-lock")).display === "flex"`)), "older engine: Live says so, keeps the proof line, shows no error");
    await click('#tr-mode [data-v="paper"]');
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
    await click("#tr-holds .tr-hold"); ok(await has("#tr-sb", "Gain or loss"), "holding details"); await click("#tr-x");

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

    // ---------- V2 files: floor buttons and badges ----------
    F.v2(root, "short"); F.v2(root, "long");
    ok(await until(`document.querySelectorAll(".tr-row").length === 12`, 12000), "stocks: all shown without a click");
    ok(await ev(`document.querySelector("#trade-view").dataset.tab === "stocks" && !document.querySelector("#tr-tabs").hidden && document.querySelector("#tr-older").hidden`), "stocks tab is the default");
    const floorText = () => ev(`[...document.querySelectorAll("#tr-floor button")].map(b => b.textContent).join(" | ")`);
    ok((await floorText()) === "Short term floor3 | Go to Long term \u21922", "floor buttons name this floor and where the other goes, with waiting counts: " + await floorText());
    ok((await text("#tr-livebadge")) === "3", "Live button badge");
    const order = () => ev(`[...document.querySelectorAll(".tr-row b")].map(b => b.textContent).join()`);
    ok((await order()).startsWith("AMD,SMH,XLE,NVDA,AAPL,MSFT,META,JPM,"), "sorted by status, then how near: " + await order());
    ok(await ev(`(()=>{const l=document.querySelector(".tr-list"),r=[...document.querySelectorAll(".tr-row")].pop();r.scrollIntoView({block:"nearest"});const a=l.getBoundingClientRect(),b=r.getBoundingClientRect(),v=b.bottom<=a.bottom+1&&b.bottom<=innerHeight+1;l.scrollTop=0;return v})()`), "stocks: the last one can be scrolled to");

    // ---------- one stock and its chart ----------
    const svg = ".tr-detail .tr-pc svg", tags = () => ev(`[...document.querySelectorAll("${svg} text.tag")].map(t => ({ s: t.textContent, y: +t.getAttribute("y") }))`);
    ok(await until(`document.querySelector("${svg} path.price") !== null`), "chart draws");
    let tg = await tags(); ok(tg.length === 3 && ["Entry", "Stop", "Target"].every((n) => tg.some((t) => t.s.startsWith(n))), "entry, stop and target lines are labelled");
    ok(tg.map((t) => t.y).sort((a, b) => a - b).every((y, i, a) => !i || y - a[i - 1] >= 15), "line labels never sit on each other");
    ok((await text(".tr-asof")).startsWith("Prices as of today"), "chart says when its prices are from");
    await ev(`document.querySelector("${svg}").focus(); document.querySelector("${svg}").dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",bubbles:true,cancelable:true}))`);
    ok((await text(".tr-detail .tr-tip")).includes("Close $"), "stock chart reads with the keyboard");
    await ev(`document.querySelector("${svg}").dispatchEvent(new PointerEvent("pointermove",{clientX:document.querySelector("${svg}").getBoundingClientRect().left+200,bubbles:true}))`);
    ok((await text(".tr-detail .tr-tip")).includes("High $"), "stock chart reads on hover");
    await ev(`document.activeElement.blur(); [...document.querySelectorAll(".tr-tools button")].find(b => b.textContent === "Show candles").click()`);
    ok(await until(`document.querySelectorAll("${svg} rect.cu, ${svg} rect.cd").length > 20`), "candles");
    ok((await ev(`document.querySelectorAll(".tr-facts details[open]").length`)) === 0 && (await has(".tr-facts", "This kind of trade, in the past")), "facts stay closed until asked; past results are about the kind of trade");
    await ev(`[...document.querySelectorAll(".tr-row")].find(r => r.textContent.startsWith("MSFT")).click()`);
    ok(await has(".tr-facts", "1 not known yet") && (await ev(`document.querySelectorAll(".tr-checks li.unknown").length`)) === 1, "an unknown check is not shown as failed");

    // a late reply for a stock that is no longer picked is dropped
    F.write(trade("engine", "slow-COIN"), "1");
    await ev(`[...document.querySelectorAll(".tr-row")].find(r => r.textContent.startsWith("COIN")).click()`); await sleep(150);
    await ev(`[...document.querySelectorAll(".tr-row")].find(r => r.textContent.startsWith("JPM")).click()`); await sleep(2500);
    ok((await ev(`document.querySelector("${svg}").getAttribute("aria-label")`)).startsWith("JPM"), "late chart reply dropped");
    fs.rmSync(trade("engine", "slow-COIN"));
    F.write(trade("engine", "nochart"), "1"); await ev(`[...document.querySelectorAll(".tr-tools button")].find(b => b.textContent === "5D").click()`);
    ok(await has(".tr-detail .tr-pc-msg", "can\u2019t draw charts yet"), "no chart command: an honest message, no error");
    fs.rmSync(trade("engine", "nochart")); await ev(`[...document.querySelectorAll(".tr-tools button")].find(b => b.textContent === "1M").click()`);
    ok(await until(`document.querySelector("${svg}").getAttribute("aria-label")?.includes(" 1M ")`), "another range loads");
    const bad1 = await ev(`Promise.all([["../x","1D"],["AAPL","9Y"],["ZZZZ","1D"],["--help","1D"]].map(([ticker,tf]) => hq.tradeChart({ticker,tf}))).then(r => r.map(x => x.ok))`);
    ok(bad1.every((v) => v === false), "chart: ticker and range are whitelisted");
    ok((await ev(`Promise.all([{floor:"live",id:"s-AMD",answer:"yes"},{floor:"short",id:"--x",answer:"yes"},{floor:"short",id:"s-AMD",answer:"maybe"},{floor:"short",id:"nope",answer:"yes"},null].map(a => hq.tradeAnswer(a))).then(r => r.every(x => x.ok === false))`)), "answer: floor, id and answer are whitelisted");

    // ---------- account tab ----------
    await click('#tr-tabs [data-v="account"]'); await sleep(300);
    ok((await ev(`document.querySelectorAll("#tr-chart path").length === 2 && document.querySelectorAll("#tr-holds .tr-hold").length === 3 && document.querySelectorAll("#tr-closed .tr-hold").length === 4`)) && (await has("#tr-closed", "Lost $12")), "account: value chart, holdings, closed trades in words");
    await click('#tr-tabs [data-v="stocks"]');

    // ---------- Live queue ----------
    const Q = () => JSON.parse(fs.readFileSync(trade("data", "short", "queue.json"), "utf8")).items;
    const st = (id) => Q().find((x) => x.id === id).status;
    const card = (id, sel) => `document.querySelector('.tr-q[data-id="${id}"] ${sel || ""}')`;
    await click('#tr-mode [data-v="live"]'); await sleep(600);
    ok((await ev(`[...document.querySelectorAll(".tr-q")].map(c => c.dataset.id).join()`)) === "s-AMD,s-SMH,s-XLE", "three cards, oldest first");
    ok(await has("#tr-queue", "Yes saves your answer. It does not buy anything yet."), "the Yes line is shown");
    ok(await has(".tr-q", "Loss if the stop hits") && (await has(".tr-q", "min left")), "card: buy, stop, most to lose, time left");
    ok(await until(`${card("s-AMD", ".tr-mini path.price")} !== null`), "card has a small chart");
    ok((await ev(`!document.activeElement.classList.contains("tr-yes")`)), "Yes is not focused");
    await ev(`${card("s-AMD", ".tr-yes")}.focus()`);
    T.wc.sendInputEvent({ type: "keyDown", keyCode: "Enter" }); T.wc.sendInputEvent({ type: "char", keyCode: "\r" }); T.wc.sendInputEvent({ type: "keyUp", keyCode: "Enter" }); await sleep(900);
    ok(st("s-AMD") === "waiting", "a stray Enter does not say yes");
    await click('.tr-q[data-id="s-AMD"] .tr-link'); ok(await has("#tr-sb", "Price then") && (await has("#tr-sb", "This kind of trade")), "full detail on click"); await click("#tr-x");

    F.write(trade("engine", "noprice"), "1"); await ev(`${card("s-AMD", ".tr-yes")}.click()`);
    ok(await has('.tr-q[data-id="s-AMD"]', "The price could not be checked") && st("s-AMD") === "waiting" && (await ev(`!${card("s-AMD", ".tr-yes")}.disabled`)), "no price: stays waiting, shows the engine's reason, can try again");
    fs.rmSync(trade("engine", "noprice")); F.write(trade("engine", "ignore"), "1"); await ev(`${card("s-AMD", ".tr-yes")}.click()`);
    ok(await has('.tr-q[data-id="s-AMD"]', "does not show your answer", 12000) && !(await has('.tr-q[data-id="s-AMD"]', "Approved.", 200)), "never approved unless the queue says so");
    fs.rmSync(trade("engine", "ignore")); F.write(trade("engine", "slowanswer"), "1");
    const tops = () => ev(`[...document.querySelectorAll(".tr-q .tr-slot")].map(e => Math.round(e.getBoundingClientRect().top + e.closest("#trade-view").scrollTop)).join()`);
    const before = await tops();
    await ev(`${card("s-AMD", ".tr-yes")}.click()`);
    ok(await ev(`${card("s-AMD", ".tr-yes")}.disabled && ${card("s-AMD", ".tr-no")}.disabled`) && (await has('.tr-q[data-id="s-AMD"]', "Sending your answer")), "buttons are off while sending");
    ok(await has('.tr-q[data-id="s-AMD"]', "Approved. Nothing was bought. To place it by hand: buy $1,000 of AMD", 12000) && st("s-AMD") === "approved", "yes: the engine's real result");
    fs.rmSync(trade("engine", "slowanswer"));
    await ev(`${card("s-SMH", ".tr-no")}.click()`);
    ok(await has('.tr-q[data-id="s-SMH"]', "Declined") && st("s-SMH") === "declined", "no: declined");
    F.queue(root, "short", Q().concat(F.item("short", "AAPL", { createdAt: new Date().toISOString() })));
    ok(await until(`document.querySelectorAll(".tr-q").length === 4`), "a new suggestion arrives");
    ok((await tops()).startsWith(before) && (await ev(`[...document.querySelectorAll(".tr-q")].map(c => c.dataset.id).join()`)) === "s-AMD,s-SMH,s-XLE,s-AAPL", "nothing moved: answered cards stay put and the new one is at the end");
    ok((await text("#tr-livebadge")) === "2", "badge follows the queue");

    // time runs out while the screen is open (the same clock check covers waking from sleep): no engine needed
    F.queue(root, "short", Q().map((x) => (x.id === "s-XLE" ? Object.assign(x, { expiresAt: new Date(Date.now() + 2500).toISOString() }) : x)));
    await sleep(4500);
    ok(st("s-XLE") === "waiting" && (await ev(`${card("s-XLE")}.dataset.status === "expired" && ${card("s-XLE", ".tr-yes")}.disabled && ${card("s-XLE", ".tr-acts")}.hidden`)) && (await has('.tr-q[data-id="s-XLE"]', "Expired")), "expired at once by the screen's own clock");
    await click('#tr-mode [data-v="paper"]'); await click('#tr-mode [data-v="live"]'); await sleep(300);
    ok((await ev(`document.querySelectorAll(".tr-q").length`)) === 1 && (await has(".tr-past", "You said yes")) && (await has(".tr-past", "It ran out of time")), "on the next visit answered ones are listed below");

    F.queue(root, "short", [F.item("short", "AAPL", { why: evil, name: evil })]);
    ok(await has(".tr-grid", "onerror") && (await ev(`!window.__pwn && !document.querySelector("#trade-view img")`)), "queue text stays text");
    F.write(trade("data", "short", "queue.json"), "{ \"v\": 1, \"it");
    ok(await has("#tr-queue", "can\u2019t be read") && (await ev(`document.querySelector(".tr-q .tr-yes").disabled`)), "corrupt queue: last good copy, answering off");
    F.queue(root, "short", []); await click('#tr-mode [data-v="paper"]'); await click('#tr-mode [data-v="live"]');
    ok(await has("#tr-queue", "Nothing is waiting for your answer"), "empty queue says so");
    await click('#tr-mode [data-v="paper"]');
    F.write(trade("data", "short", "watch.json"), "[[["); await sleep(2600);
    ok(await has(".tr-stamp", "last good copy") && (await ev(`document.querySelectorAll(".tr-row").length >= 8`)), "corrupt watch list: keeps the last good one");
    F.write(trade("data", "short", "watch.json"), JSON.stringify({ v: 1, stocks: [null, 7, { ticker: "../x" }, { ticker: "OK", price: "1", checks: "no", for: 3, spark: ["a"], plan: { entry: "x" } }] })); await sleep(2600);
    ok((await order()) === "OK" && T.errors.length === 0, "wrong types in the watch list are ignored");
    F.v2(root, "short");

    // ---------- wording, average line, chat dot ----------
    await ev(`HQTrade.setFloor("short"); HQTrade.setTab("stocks")`); await sleep(600);
    ok((await ev(`[...document.querySelectorAll(".trs-none, .tr-stat.st-close")].map(e => e.textContent)[0]`)) === "Almost", "status reads Almost, not Close");
    await ev(`[...document.querySelectorAll(".tr-tools button")].find(b => b.textContent === "1D").click()`);
    ok(await has(".tr-avgkey", "Average price today"), "the average line is named (day)");
    await ev(`[...document.querySelectorAll(".tr-tools button")].find(b => b.textContent === "1Y").click()`);
    ok(await has(".tr-avgkey", "Average of the last 50 days"), "and named for the long ranges");
    await click('#tr-mode [data-v="live"]'); await sleep(400);
    ok((await has(".tr-q", "Loss if the stop hits")) && !(await text("#trade-view")).includes("Most it can lose"), "cards: loss if the stop hits");
    await click(".tr-q .tr-link"); ok((await text("#tr-sb")).split("A sudden price jump can lose more.").length === 2, "full detail says a jump can lose more, once"); await click("#tr-x");
    ok(!(await ev(`!!document.querySelector(".tr-tag")`)), "no Congress tag on the other bot's buys");
    await click('#tr-mode [data-v="paper"]');
    await ev(`HQTrade.setChat(false); HQTowerChat.unread.add("trade")`);
    ok(await until(`!document.querySelector("#tr-chatbtn .tr-dot").hidden`), "Chat button shows an unread dot");
    await click("#tr-chatbtn"); await until(`HQDock.owner() === "trade"`);
    ok(await until(`document.querySelector("#tr-chatbtn .tr-dot").hidden && !HQTowerChat.unread.has("trade")`), "opening the chat clears it");
    await click("#tr-chatbtn");

    // ---------- Congress page ----------
    await ev(`HQTrade.setTab("account")`); await sleep(300);
    ok(await ev(`document.querySelector("#tr-mirror").hidden && document.querySelector("#tr-tabs [data-v=congress]").hidden`), "congress: never on the Short floor");
    F.v2(root, "long"); await ev(`HQTrade.setFloor("long")`);
    ok(await has("#tr-mirror", "$5,062 \u00b7 +$31 against the S&P 500", 10000) && (await has("#tr-mirror", "Open Congress page")), "account keeps one line that links to the page");
    await click("#tr-mirror .tr-link");
    const cong = "#tr-cong", heads = () => ev(`[...document.querySelectorAll("#tr-cong h2")].map(e => e.textContent.slice(0, 2)).join("")`);
    ok(await has(cong, "Those reports become public late") && (await heads()) === "1.2.3.", "congress: the page, three questions in order, the late-filing note");
    ok((await text(cong)).split("public late").length === 2, "congress: the test and lateness note is said once");
    ok((await ev(`document.querySelectorAll(".tr-crow.sig").length`)) === 5 && (await has(cong, "Show all 6")), "congress: five signals, then Show all");
    ok(await has(cong, "Newest trade 31 days old, published 28 days after the trade") && (await has(cong, "4 buyers (2 needed), 1 seller")), "congress: age, lateness and the buy rule");
    ok(await has(cong, "Buys at next open") && (await has(cong, "We already have 5 stocks")) && (await has(cong, "It trades too thinly")), "congress: outcomes in plain words");
    await ev(`document.querySelector('[data-k="more-signals"]').focus()`); await click('[data-k="more-signals"]'); ok(await has(cong, "AMZN is on your never-buy list") && (await ev(`document.activeElement.dataset.k`)) === "more-signals", "congress: never-buy stock with its reason; focus stays on the button");
    ok((await ev(`document.querySelectorAll(".tr-cfile").length`)) === 4 && (await has(cong, "Member One (Senate) bought GE")), "congress: a short feed of filings");
    ok(await has(cong, "against the S&P 500") && (await ev(`document.querySelectorAll(".tr-cline path").length`)) === 2 && (await ev(`document.querySelectorAll(".tr-crow.hold").length`)) === 2 && (await has(cong, "Ordered GE")), "congress: results, line chart, holdings, actions");
    ok(await has(cong, "Yes: filings changed 1 decision, out of 8 stocks") && (await has(cong, "\u25b2 A point for")) && (await has(cong, "\u25bc A point against")) && (await has(cong, "Same decision without it")) && (await has(cong, "Not known if it changed anything")), "congress: what filings did to the main bot, in words");
    await ev(`document.querySelector('[data-k="s-GE"]').focus()`); await click('[data-k="s-GE"]');
    ok((await has("#tr-sb", "Member One (Senate): bought")) && (await has("#tr-sb", "published 28 days after the trade")) && (await has("#tr-sb", "days old")) && (await has("#tr-sb", "Show all 4 filings")), "congress: members, amounts, dates and delay on click");
    ok(await until(`document.querySelector("#tr-side .tr-sidechart path.price") !== null`), "congress: chart in the panel");
    await key("Escape"); ok((await ev(`document.activeElement.dataset.k`)) === "s-GE", "congress: Esc closes and returns to the row");
    await click('[data-k="i-GE"]'); ok(await has("#tr-sb", "It changed the decision") && (await has("#tr-sb", "4 for, 2 against")), "congress: effect details"); await click("#tr-x");

    // the Mirror desk and the Congress tag open the page, on the stock
    await ev(`HQTrade.setTab("stocks")`); await sleep(300); await ev(`[...document.querySelectorAll(".tr-desk")][1].click()`);
    ok(await until(`HQTrade.debug().tab === "congress"`), "the Mirror desk opens the Congress page");
    await ev(`HQTrade.closeSide(); HQTrade.setTab("stocks")`); await ev(`[...document.querySelectorAll(".tr-row")].find(r => r.textContent.startsWith("GE")).click()`);
    ok(await has(".tr-facts", "Congress mirror: 4 members") && (await has(".tr-facts", "Open on the Congress page")), "the stock's fact links to the page");
    await click('#tr-mode [data-v="live"]'); await sleep(400);
    ok((await ev(`[...document.querySelectorAll(".tr-q")].filter(c => c.querySelector(".tr-tag")).map(c => c.dataset.id).join()`)) === "m-ORCL", "mirror: tag on its queue item only");
    ok((await ev(`document.querySelector('.tr-q[data-id="m-ORCL"] dl').textContent`)) === "Buy$1,000Stop$152.40Loss if the stop hits$200" && (await ev(`document.querySelector('.tr-q[data-id="l-GE"] dl').textContent`)) === "Buy$1,000StopNo fixed stopAmount at risk$1,000", "mirror has a real stop; a plain long plan has an amount at risk");
    await click(".tr-q .tr-tag");
    ok(await until(`HQTrade.debug().mode === "paper" && HQTrade.debug().tab === "congress"`) && (await has("#tr-sb", "We own it on paper")) && (await has("#tr-sb h3", "ORCL")), "the Congress tag opens the page on that stock");
    await click("#tr-x");

    // honest states, hostile and wrong data
    const mir = (o) => F.write(trade("data", "long", "mirror.json"), JSON.stringify(F.mirror(o)));
    mir({ source: { ok: false, note: "The filings source did not answer.", asOf: new Date().toISOString() }, signals: [] });
    ok(await has(cong, "did not answer. Last good data today") && (await has(cong, "No signals to show")), "congress: source down with its note and last good time");
    mir({ signals: [] }); ok(await has(cong, "No stock has enough reported buying"), "congress: no signals");
    const old = F.mirror(); for (const k of ["decisions", "equityLine", "influence"]) delete old[k]; old.signals.forEach((s) => { delete s.need; delete s.members; });
    F.write(trade("data", "long", "mirror.json"), JSON.stringify(old));
    ok(await has(cong, "does not say yet whether filings changed") && (await has(cong, "does not keep a list of its actions")) && (await has(cong, "does not draw the line")) && (await has(cong, "4 members bought, 1 sold")), "congress: an older engine's missing fields are said, not guessed");
    await click('[data-k="s-GE"]'); ok(await has("#tr-sb", "Member One (Senate): bought"), "older engine: members come from the newest filings"); await click("#tr-x");
    mir({ influence: null, influenceNote: "The Long bot has not scored any stock yet." }); ok(await has(cong, "has not scored any stock yet"), "congress: the engine's note when there is no influence");
    const bad2 = F.mirror(); bad2.signals[0].name = evil; bad2.signals[0].need = evil; bad2.decisions.push({ ticker: "GE", action: "hack", reason: "x" }, null); bad2.equityLine = [{ d: "x" }]; bad2.influence = [{ ticker: "GE", effect: "maybe" }, 7];
    F.write(trade("data", "long", "mirror.json"), JSON.stringify(bad2));
    ok(await has(cong, "onerror") && (await ev(`!window.__pwn && !document.querySelector("#trade-view img") && !document.querySelector(".tr-cline")`)), "congress: data stays text, wrong types are dropped");
    ok((await ev(`hq.tradeRead("long").then(d => d.mirror.decisions.length === 5 && d.mirror.influence.length === 0 && d.mirror.equityLine.length === 0)`)), "congress: every new field is checked");
    F.write(trade("data", "long", "mirror.json"), "{"); ok(await has(cong, "showing the last good copy"), "congress: corrupt file keeps the last good copy");
    fs.rmSync(trade("data", "long", "mirror.json")); ok(await has(cong, "No Congress data yet", 10000), "congress: no data file yet");
    await ev(`HQTrade.setTab("stocks"); HQTrade.setFloor("short")`);

    // ---------- Strength page ----------
    const str = "#tr-str", sfile = trade("data", "long", "strength.json");
    const put = (o, first) => F.write(sfile, JSON.stringify(F.strength(o, first)));
    const strTab = () => ev(`document.querySelector("#tr-tabs [data-v=strength]").hidden`);
    await ev(`HQTrade.setFloor("long")`); await sleep(400);
    ok(await strTab(), "strength: no tab while the engine has no strength.json");
    put(); ok(await until(`!document.querySelector("#tr-tabs [data-v=strength]").hidden`, 10000), "strength: the tab appears with the file");
    await ev(`HQTrade.setFloor("short")`); await sleep(400); ok(await strTab(), "strength: never on the Short floor");
    await ev(`HQTrade.setFloor("long")`); await click('#tr-tabs [data-v="strength"]');
    ok(await has(str, "came close to passing but did not, so it is not proven") && (await has(str, "owns up to 10")) && (await has(str, "Checked ")) && (await has(str, "Next check after the close on")), "strength: what it is, that it is not proven, checked and next check");
    ok((await text(str + " .tr-cvalue")) === "Worth $10,326, started with $10,000 \u00b7 +$294 against the S&P 500" && (await has(str + " .tr-ckey", "This test $10,326")) && (await has(str + " .tr-ckey", "S&P 500 $10,032")), "strength: headline numbers match the chart legend");
    ok((await ev(`document.querySelectorAll("#tr-str .tr-cline path").length === 2 && document.querySelectorAll("#tr-str .tr-crow.hold").length === 10`)) && (await has(str, "Includes $3.42 of dividends")) && (await has(str, "At the next open: 1 sale, up to 1 buy.")), "strength: line chart, ten holdings, dividends shown apart, what is next");
    const rankRows = () => ev(`document.querySelectorAll("#tr-str .tr-crow.rank").length`);
    ok((await rankRows()) === 10 && (await has(str, "Show all 30")) && (await has(str, "+55.5% in 12 months")) && (await has(str, "Buys at next open")) && (await has(str, "No room")), "strength: the first ten of the ranking with status in words");
    await ev(`document.querySelector('[data-k="more-ranks"]').focus()`); await click('[data-k="more-ranks"]');
    ok((await rankRows()) === 30 && (await ev(`document.activeElement.dataset.k`)) === "more-ranks" && (await has(str, "Below the top 10")), "strength: Show all 30, focus stays on the button");
    await ev(`document.querySelector('[data-k="r-NVDA"]').focus()`); await click('[data-k="r-NVDA"]');
    ok((await has("#tr-sb h3", "NVDA")) && (await has("#tr-sb", "We own it. It stays while in the top 30.")) && (await has("#tr-sb", "Gain or loss")) && (await until(`document.querySelector("#tr-side .tr-sidechart path.price") !== null`)), "strength: why and the price chart in the side panel");
    await key("Escape"); ok((await ev(`document.activeElement.dataset.k`)) === "r-NVDA", "strength: Esc returns to the row");
    await click('[data-k="h-CVX"]'); ok(await has("#tr-sb", "Not in the top 30"), "strength: a holding that fell out says so"); await click("#tr-x");
    for (const w of [1200, 1600]) {
      await T.size(w, 800); await ev(`HQTrade.setChat(true)`); await until(`HQDock.owner() === "trade"`); await sleep(400);
      ok(await ev(`(() => { const t = [...document.querySelectorAll("#tr-tabs button")].filter(b => !b.hidden), v = document.querySelector("#trade-view").getBoundingClientRect(); return t.length === 4 && t.every(b => b.offsetTop === t[0].offsetTop && b.getBoundingClientRect().right <= v.right) && [...document.querySelectorAll("#tr-str .tr-crow")].every(r => r.scrollWidth <= r.clientWidth + 1); })()`), "strength: tabs and rows fit at " + w + " with the chat open");
      await ev(`HQTrade.setChat(false)`);
    }

    put(null, true);
    ok(await has(str, "First check: ") && (await has(str, "First buys at the open on Jan 4")) && !(await has(str, "Worth", 200)) && (await ev(`!document.querySelector("#tr-str .tr-crow, #tr-str .tr-cline")`)), "strength: before the first check, a quiet page with the date and no numbers");
    put({ source: { ok: false, note: "Alpaca prices could not be read, so nothing was done. It tries again.", asOf: "2026-01-02" }, note: "Alpaca prices could not be read, so nothing was done. It tries again." });
    ok(await has(str, "It tries again. Last good prices Jan 2.") && (await text(str)).split("It tries again").length === 2, "strength: a failed source, said once with its last good day");
    put({ updatedAt: "2026-01-02T20:00:00.000Z" }); ok(await has(str, "engine may not be running"), "strength: an old file says so");
    put({ nextCheck: "2026-01-30" }); ok(await has(str, "The check for Jan 30 has not run yet.") && !(await has(str, "Next check after", 200)), "strength: an overdue check is not called next");
    put({ late: true }); ok(await has(str, "The last check ran late"), "strength: a late check is said");
    const odd = F.strength(); odd.ranks[0].name = evil; odd.ranks[1].status = "hack"; odd.ranks.push(null, { ticker: "../x" }); odd.holdings[0].pnl = "9"; odd.equityLine = [{ d: "x" }]; odd.actions = [{ ticker: "GE", action: "hack" }, 7]; odd.note = "x".repeat(5000);
    F.write(sfile, JSON.stringify(odd));
    ok(await has(str, "onerror") && (await ev(`!window.__pwn && !document.querySelector("#trade-view img") && !document.querySelector("#tr-str .tr-cline")`)), "strength: data stays text");
    ok(await ev(`hq.tradeRead("long").then(d => { const s = d.strength; return s.ranks.length === 29 && s.holdings[0].pnl === null && s.actions.length === 0 && s.equityLine.length === 0 && s.note.length === 300; })`), "strength: wrong types are dropped and lengths capped");
    F.write(sfile, "{"); ok(await has(str, "showing the last good copy"), "strength: a corrupt file keeps the last good copy");
    fs.rmSync(sfile); ok(await until(`document.querySelector("#tr-tabs [data-v=strength]").hidden && HQTrade.debug().tab !== "strength"`, 10000), "strength: no file, no tab");
    F.write(sfile, JSON.stringify({ v: 99 })); ok(await until(`!document.querySelector("#tr-tabs [data-v=strength]").hidden`, 10000), "strength: a file it can't read still has its tab");
    await click('#tr-tabs [data-v="strength"]'); ok(await has(str, "can\u2019t be read. Nothing is shown") && !(await has(str, "Worth", 200)), "strength: and says so, with no numbers");
    fs.rmSync(sfile);
    await T.size(1600, 900); await ev(`HQTrade.setTab("stocks"); HQTrade.setFloor("short")`);

    // ---------- docked chat ----------
    const where = () => ev(`(() => { const c = document.querySelector("#console"), p = c.parentElement; return [p.id || p.className, document.querySelectorAll("#console").length, HQDock.owner(), HQApp().cur].join() })()`);
    const log = (code) => ev(`(() => { const l = document.querySelector("#log"); ${code} })()`);
    await ev(`HQView("hq")`); await ev(`selectProject("alpha")`); await ev(`S.hideChat = false; openConv("chat-alpha")`); await sleep(400);
    await ev(`(() => { const i = document.querySelector("#input"); i.value = "note for alpha"; })()`);
    await ev(`HQView("trade")`); await click("#tr-chatbtn"); await until(`HQDock.owner() === "trade"`);
    ok((await where()) === "tr-chatb,1,trade,trade", "chat docks in the trade view on the Trade project: " + await where());
    ok((await ev(`document.querySelector("#input").value`)) === "" , "another project's half-typed text does not come along");
    ok(await has("#log", "Answer 30"), "the Trade conversation");
    ok(await ev(`(() => { const a = document.querySelector("#tr-chat").getBoundingClientRect(), b = document.querySelector("#trade-view").getBoundingClientRect(); return b.right <= a.left + 1; })()`), "the layout makes room: nothing is covered");
    await log(`l.dispatchEvent(new WheelEvent("wheel")); l.scrollTop = 300;`); await sleep(200);
    await ev(`(() => { const i = document.querySelector("#input"); i.value = "half typed"; })()`);
    const top = () => log("return Math.round(l.scrollTop)");
    let kept = true, single = true; const trail = [];
    for (let i = 0; i < 12; i++) {
      const to = ["hq", "tower", "home", "trade"][i % 4];
      if (to !== "trade") { await ev(`HQView("${to}")`); await sleep(i % 3 ? 250 : 20);
        const w = await where(); if (w.split(",")[2] === "trade") { single = false; trail.push(to + ":" + w); }
        if (to === "hq" && !w.startsWith("conwrap,1,")) { single = false; trail.push(w); } }
      await ev(`HQView("trade")`); await sleep(i % 2 ? 250 : 20);
      await until(`HQDock.owner() === "trade"`); await sleep(80);
      const t = await top(), v = await ev(`document.querySelector("#input").value`); if (Math.abs(t - 300) > 2 || v !== "half typed") { kept = false; trail.push(to + " top " + t + " " + v); }
    }
    ok(single, "leaving always gives the chat back " + trail.join(" | ").slice(0, 300));
    ok(kept, "scroll place and typed text survive 12 moves " + trail.join(" | ").slice(0, 300));
    await ev(`HQView("hq")`); await sleep(400);
    ok((await where()).startsWith("conwrap,1,,trade") && Math.abs((await top()) - 300) <= 2, "back in HQ: same place, same scroll " + await where() + " " + await top());
    await ev(`selectProject("alpha")`); await sleep(400);
    ok((await ev(`document.querySelector("#input").value`)) === "note for alpha", "the other project gets its own text back");
    await ev(`HQView("trade")`); await until(`HQDock.owner() === "trade"`);
    ok((await where()) === "tr-chatb,1,trade,trade" && (await ev(`document.querySelector("#input").value`)) === "half typed", "remembered open; Trade and its text again");
    await click('#tr-mode [data-v="live"]'); ok((await where()).startsWith("tr-chatb,1,trade"), "stays on Live");
    await click('#tr-floor [data-v="long"]'); ok((await where()).startsWith("tr-chatb,1,trade"), "stays on the other floor");
    await click('#tr-floor [data-v="short"]'); await click('#tr-mode [data-v="paper"]');
    await key("Escape"); await ev(`HQView("trade")`); await until(`HQDock.owner() === "trade"`);
    await ev(`document.querySelector("#input").value = ""; document.querySelector("#input").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))`);
    ok((await ev(`HQDock.owner() === null && !HQTrade.debug().chat && document.body.classList.contains("in-trade")`)), "Esc in the chat closes it first");
    await ev(`dispatchEvent(new KeyboardEvent("keydown",{key:"k",ctrlKey:true,bubbles:true}))`); await until(`HQDock.owner() === "trade"`);
    ok((await where()).startsWith("tr-chatb,1,trade"), "Ctrl+K opens it");
    // straight from the trade view into the tower's own chat and back
    await click("#tr-team"); await sleep(2800); await ev(`HQTowerChat.open(true)`); await sleep(700);
    ok((await where()) === "twc-b,1,tower,trade", "tower chat takes it: " + await where());
    await ev(`HQView("trade")`); await until(`HQDock.owner() === "trade"`); await sleep(400);
    ok((await where()) === "tr-chatb,1,trade,trade" && (await ev(`!HQTowerChat.isOpen()`)), "and hands it back");
    ok((await ev(`(() => { HQTowerChat.open(true); return HQDock.owner(); })()`)) === "trade", "a hidden tower can't take it");

    // ---------- the floor buttons inside the Trade room ----------
    await click("#tr-team"); await sleep(2800);
    ok((await ev(`[...document.querySelectorAll("#tw-floors button")].map(b => b.firstChild.textContent).join()`)) === "Open Short term floor \u2192,Open Long term floor \u2192" && (await ev(`getComputedStyle(document.querySelector("#tw-floors")).display`)) === "flex", "tower room has both floor buttons");
    await ev(`document.querySelector('#tw-floors [data-v="long"]').click()`); await sleep(400);
    ok((await ev(`HQTrade.debug().on && HQTrade.debug().floor`)) === "long", "and they open the floor");
    await ev(`HQTrade.setChat(false); HQTrade.setFloor("short")`); await sleep(300);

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
    ok(await ev(`(() => { const v = document.querySelector("#trade-view"); return getComputedStyle(v.querySelector(".tr-lock")).display === "flex" && getComputedStyle(v.querySelector(".tr-low")).display === "none" && getComputedStyle(v.querySelector(".tr-stocks")).display === "none"; })()`), "live: only the queue and the locked proof");
    ok((await text("#tr-lockn2")) === "33 of 50 closed trades" && (await has("#tr-lockp", "Both are needed")), "live: trades needed too on short");
    ok((await text("#tr-lockn")) === "41 of 60 days" && (await ev(`document.querySelectorAll(".tr-lock button, .tr-lock input, .tr-lock a").length`)) === 0, "live: progress, and nothing to unlock with");
    ok((await ev(`Object.keys(hq).filter(k => /^trade/.test(k)).join()`)) === "tradeRead,tradeStop,tradeResume,tradeAnswer,tradeChart", "live: no order call exists");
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
