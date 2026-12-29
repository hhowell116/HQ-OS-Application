// Trading floor screen: floor buttons, balance, five desks, then Stocks (trade-stocks.js) or Account; Live is the
// yes / no queue (trade-live.js). The Trade project's chat docks on the right (console-dock.js).
// Everything shown comes from the Trade project's data files (window.hq.trade*). All data text goes in with textContent.
(function () {
  "use strict";
  const view = document.getElementById("trade-view");
  if (!view || !window.hq || !hq.tradeRead) return;
  const $ = (s) => view.querySelector(s);
  const { h, sv, usd, price, toDate, day, when, age } = window.HQTradeUI;
  const FLOORS = ["short", "long"], NAMES = { short: "Short term", long: "Long term" }, CHAT_KEY = "hq.trade.chat";
  const DESKS = {
    short: [["scout", "Scout", "Watches price, volume and news for something unusual."], ["debate", "Bull and Bear", "One argues to buy, the other argues to pass."], ["tester", "Tester", "Checks how the same setup did in the past, after costs."], ["risk", "Risk", "Sets the size and the stop. Fixed rules, can always say no."], ["trader", "Trader", "Places the order and closes it at the stop, target or end of day."]],
    long: [["researcher", "Researcher", "Reads earnings, balance sheets and company filings."], ["mirror", "Mirror", "Follows public trades by Congress, insiders and big funds."], ["debate", "Bull and Bear", "One argues to own it for years, the other argues to pass."], ["risk", "Risk", "Limits how much sits in one company or industry."], ["buyer", "Buyer", "Buys in small steps on a schedule."]],
  };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const S = { on: false, floor: "short", mode: "paper", data: { short: null, long: null }, replay: { key: "", ideas: [], i: 0, k: 0 }, hold: null, timer: 0, poll: 0, side: null, table: false, ci: null, plot: null, memo: {}, note: null, busy: false, back: "home", tab: "stocks", tick: 0,
    chat: (() => { try { return localStorage.getItem(CHAT_KEY) === "1"; } catch (e) { return false; } })() };
  const F = () => S.data[S.floor] || { project: true, engine: false, running: false, state: null, events: [], equity: [], watch: null, queue: null, trades: [], mirror: null, strength: null, bad: [], loading: true };
  const changed = (k, v) => { const s = JSON.stringify(v); if (S.memo[k] === s) return false; S.memo[k] = s; return true; };

  // ---------- what the desks are doing ----------
  const desksOf = () => { const st = F().state, own = DESKS[S.floor]; return own.map((d, i) => { const x = st && st.desks[i]; return { id: (x && x.id) || d[0], name: (x && x.name) || d[1], job: (x && x.job) || d[2] }; }); };
  function deskIndex(desks, ...values) {
    for (const v of values) {
      if (typeof v === "number" && isFinite(v)) return Math.max(0, Math.min(4, Math.round(v)));
      if (!v) continue; const k = String(v).toLowerCase(); const i = desks.findIndex((d) => d.id.toLowerCase() === k || d.name.toLowerCase() === k); if (i >= 0) return i;
    }
    return -1;
  }
  function recentIdeas(events) {
    const by = new Map();
    for (const e of events) { if (!e.ideaId || !e.text) continue; const list = by.get(e.ideaId) || []; list.push(e); by.delete(e.ideaId); by.set(e.ideaId, list); } // newest idea ends up last
    return [...by.values()].slice(-3).reverse();
  }
  const liveIdea = (st) => !!(st && st.idea && st.idea.result === "working" && age(st.updatedAt) < 15 * 60000);
  const bad = (result) => result === "passed" || result === "rejected";
  // -> { say, small, desk (lit desk or -1), ticker, no, resume }
  function scene() {
    const f = F(), st = f.state, desks = desksOf(), none = { desk: -1, ticker: "", no: false };
    if (f.loading) return Object.assign(none, { say: "Reading the floor.", small: "" });
    if (!f.project) return Object.assign(none, { say: "There is no Trade project on this PC.", small: "" });
    if (!st) {
      if (f.bad.includes("state.json")) return Object.assign(none, { say: "The floor\u2019s data file can\u2019t be read.", small: "Nothing is shown until the engine writes a good one." });
      return Object.assign(none, { say: "Nothing to show yet.", small: f.engine ? (f.running ? "The engine is running and has not written any data." : "The engine is not running.") : "The trading engine is not set up yet." });
    }
    if (st.stopped) return Object.assign(none, { say: "Trading is stopped.", small: (st.stopReason ? st.stopReason + " " : "") + "No new orders. Open positions keep their stops." });
    if (st.data && !st.data.ok) return Object.assign(none, { say: st.say || st.data.note || "Market data is missing or old, so no new trades.", small: st.data.asOf ? "Last good data " + when(st.data.asOf) : "" });
    if (liveIdea(st)) {
      const mine = f.events.filter((e) => e.ideaId === st.idea.id), e = mine[mine.length - 1];
      const i = deskIndex(desks, e && e.desk, st.idea.step, e && e.step);
      if (i >= 0) return { say: st.say || (e && e.text) || "", small: desks[i].name + " on " + st.idea.ticker, desk: i, ticker: st.idea.ticker, no: false, sold: false };
    }
    const ideas = S.replay.ideas, idea = ideas[S.replay.i];
    if (idea) {
      const k = S.hold != null ? Math.min(S.hold, idea.length - 1) : Math.min(S.replay.k, idea.length - 1), e = idea[k], i = deskIndex(desks, e.desk, e.step);
      const t = when(e.ts), sold = e.result === "sold";
      const what = sold ? "Sale of " + e.ticker : i >= 0 ? desks[i].name + " on " + e.ticker : e.ticker;
      return { say: e.text, small: "Earlier" + (t ? ", " + t : "") + " \u00b7 " + what, desk: i, ticker: i >= 0 ? e.ticker : "", no: bad(e.result), sold, earlier: true };
    }
    return Object.assign(none, { say: st.say || "Nothing to do right now.", small: "" });
  }
  function syncReplay() {
    const ideas = recentIdeas(F().events), key = S.floor + "|" + ideas.map((x) => x[0].ideaId + ":" + x.length).join(",");
    if (key === S.replay.key) return;
    S.replay = { key, ideas, i: 0, k: reduce.matches && ideas[0] ? ideas[0].length - 1 : 0 };
  }
  function step() {
    const r = S.replay, idea = r.ideas[r.i]; if (!idea || S.hold != null || reduce.matches || document.hidden || S.mode !== "paper") return;
    const st = F().state; if (!st || st.stopped || liveIdea(st) || (st.data && !st.data.ok)) return;
    if (r.k < idea.length - 1) r.k++; else { r.k = 0; r.i = (r.i + 1) % r.ideas.length; }
    paintScene();
  }

  // ---------- desks ----------
  const host = $("#tr-scene"), card = $("#tr-card"), say = $("#tr-say");
  let room = null;
  const deskBtns = [0, 1, 2, 3, 4].map((i) => { const b = h("button", { className: "tr-desk" }, h("span", { className: "tr-nm" }));
    b.onclick = () => { if (S.floor !== "long" || desksOf()[i].id !== "mirror") return openSide({ desk: i }); const s = scene(); openCongress(s.desk === i ? s.ticker : ""); }; host.append(b); return b; });
  function place() {
    if (!S.on || S.mode !== "paper") return;
    if (!room) return void host.classList.add("flat"); // no WebGL: the desk names still work as a plain row
    if (!room.resize()) return;
    deskBtns.forEach((b, i) => {
      const a = room.screen(room.deskX(i) - 92, 72), z = room.screen(room.deskX(i) + 92, -70);
      Object.assign(b.style, { left: a.x + "px", top: a.y + "px", width: z.x - a.x + "px", height: z.y - a.y + "px" });
      b.firstChild.style.top = room.screen(0, -68).y - a.y + "px";
    });
    placeCard();
  }
  let cardAt = 0;
  function placeCard() { if (!room) return; const p = room.screen(room.deskX(cardAt), 102); card.style.transform = `translate(${p.x}px,${Math.max(18, p.y)}px) translate(-50%,-50%)`; }
  function paintScene() {
    const desks = desksOf(), s = scene();
    deskBtns.forEach((b, i) => { b.firstChild.textContent = desks[i].name; b.setAttribute("aria-label", desks[i].name + (S.floor === "long" && desks[i].id === "mirror" ? ", open the Congress page" : ", details") + (s.desk === i ? ", working now" : "")); b.classList.toggle("on", s.desk === i); });
    if (room) { room.pairs(desks.map((d) => d.id === "debate" || d.name === "Bull and Bear")); room.set(s.desk); }
    const show = s.desk >= 0 && !!s.ticker;
    if (show) { const jump = !card.classList.contains("on"); if (jump) card.classList.add("jump"); cardAt = s.desk; card.textContent = (s.sold ? "Sold " : "") + s.ticker; placeCard(); if (jump) { void card.offsetWidth; card.classList.remove("jump"); } }
    card.classList.toggle("on", show); card.classList.toggle("no", show && s.no);
    if (changed("say", [s.say, s.small])) say.replaceChildren(s.say, h("small", { textContent: s.small }));
    const st = F().state, other = FLOORS.filter((n) => S.data[n] && S.data[n].state).filter((n) => S.data[n].state.stopped);
    const one = $("#tr-resume-one"); one.hidden = !(st && st.stopped && other.length === 1);
  }

  // ---------- header, balance, holdings ----------
  const waiting = (floor) => { const q = S.data[floor] && S.data[floor].queue, now = Date.now(); return q ? q.items.filter((it) => window.HQTradeLive.open(it, now)).length : 0; };
  function badge(el, n) { el.textContent = n || ""; el.hidden = !n; el.title = n ? n + " waiting for your answer" : ""; el.setAttribute("aria-label", el.title); }
  // the floor you are on is named; the other one is a button that says where it goes
  function floorButtons(box, current, inRoom) {
    box.querySelectorAll("button").forEach((b) => {
      const f = b.dataset.v, here = f === current && !inRoom;
      b.setAttribute("aria-pressed", String(here));
      b.firstChild.textContent = here ? NAMES[f] + " floor" : inRoom ? "Open " + NAMES[f] + " floor \u2192" : "Go to " + NAMES[f] + " \u2192";
      badge(b.lastChild, waiting(f));
    });
  }
  // Congress and Strength are tabs of the long floor only; without watch.json there is no Stocks tab, and without
  // strength.json no Strength tab
  const hasStrength = () => !!F().strength || F().bad.includes("strength.json");
  const tabs = () => [F().watch ? "stocks" : "", "account", S.floor === "long" ? "congress" : "", S.floor === "long" && hasStrength() ? "strength" : ""].filter(Boolean);
  const tabNow = () => (tabs().includes(S.tab) ? S.tab : tabs()[0]);
  function paintHead() {
    const f = F(), st = f.state;
    floorButtons($("#tr-floor"), S.floor);
    view.querySelectorAll("#tr-mode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.mode)));
    badge($("#tr-livebadge"), waiting(S.floor));
    view.classList.toggle("tr-live", S.mode === "live");
    view.dataset.tab = tabNow();
    view.querySelectorAll("#tr-tabs button").forEach((b) => { const on = b.dataset.v === tabNow(); b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; b.hidden = !tabs().includes(b.dataset.v); });
    $("#tr-tabs").hidden = tabs().length < 2;
    const older = $("#tr-older"); older.hidden = !!f.watch || !st || tabNow() === "congress" || tabNow() === "strength";
    older.textContent = f.bad.includes("watch.json") ? "The stock list can\u2019t be read." : "The stock list and its charts show up after the engine is updated and has run.";
    paintRoom();
    const stop = $("#tr-stop"); stop.textContent = S.busy ? (allStopped() ? "Resuming\u2026" : "Stopping\u2026") : allStopped() ? "Resume trading" : "Stop trading"; stop.disabled = S.busy;
    const n = $("#tr-note"), note = S.note; n.textContent = note ? note.text : ""; n.className = "tr-note" + (note ? (note.ok ? " ok" : " err") : "");
    const eq = $("#tr-eq"), sub = $("#tr-eqd");
    const has = !!(st && st.equity != null);
    eq.textContent = has ? usd(st.equity) : f.loading ? "" : "No balance yet"; eq.classList.toggle("none", !has);
    const bits = [];
    if (st) {
      const parts = [st.today != null ? usd(st.today, 1) + " today" : "", st.vsSpy != null ? usd(st.vsSpy, 1) + " against the S&P 500" : ""].filter(Boolean);
      if (parts.length) bits.push(parts.join(", "));
      if (st.market === "closed") bits.push("Market closed");
      if (f.bad.length) bits.push("Some data can\u2019t be read; showing the last good copy");
      else if (f.engine && !f.running && age(st.updatedAt) > 15 * 60000) bits.push("Engine not running, last update " + when(st.updatedAt));
      else if (!f.engine && st.updatedAt) bits.push("Last update " + when(st.updatedAt));
    }
    sub.textContent = bits.join(" \u00b7 ");
  }
  function paintClosed() {
    const list = F().trades;
    if (!changed("closed", [S.floor, list])) return;
    $("#tr-closedbox").hidden = !list.length;
    $("#tr-closed").replaceChildren(...list.slice(0, 20).map((t) => h("div", { className: "tr-hold" },
      h("b", { textContent: t.ticker }), h("span", { textContent: [t.exitTs ? day(t.exitTs) : "", t.reason].filter(Boolean).join(" \u00b7 ") }), h("em", { textContent: (t.pnl > 0 ? "Made " : t.pnl < 0 ? "Lost " : "") + usd(Math.abs(t.pnl)), className: t.pnl > 0 ? "up" : t.pnl < 0 ? "dn" : "" }))));
  }
  // ---------- the Congress mirror: long floor only. Account keeps one line; the rest is on the Congress tab ----------
  const mirrorNow = () => (S.floor === "long" ? F().mirror : null);
  function paintMirror() {
    const m = mirrorNow(), box = $("#tr-mirror");
    if (!changed("mirror", [S.floor, m && [m.equity, m.vsSpy]])) return;
    box.hidden = !m; if (!m) return box.replaceChildren();
    const value = [m.equity != null ? usd(m.equity) : "", m.vsSpy != null ? usd(m.vsSpy, 1) + " against the S&P 500" : ""].filter(Boolean).join(" \u00b7 ");
    box.replaceChildren(h("span", { textContent: "Congress mirror, a separate test" + (value ? ": " + value : "") + ". " }), h("button", { type: "button", className: "tr-link", textContent: "Open Congress page", onclick: () => openCongress() }));
  }
  // the Congress page, on one stock when we know which
  function openCongress(ticker) {
    closeSide(); S.mode = "paper"; live.leave(); S.floor = "long"; S.tab = "congress"; view.scrollTop = 0; paint();
    $("#tr-tabs [data-v=congress]").focus({ preventScroll: true });
    load("long").then(() => {
      const m = mirrorNow(); if (!m || !ticker || !S.on || tabNow() !== "congress") return;
      const what = m.signals.some((x) => x.ticker === ticker) ? { mirrorSignal: ticker } : m.holdings.some((x) => x.ticker === ticker) ? { mirrorHold: ticker } : (m.influence || []).some((x) => x.ticker === ticker) ? { mirrorEffect: ticker } : null;
      if (what) openSide(what);
    });
  }
  function paintHolds() {
    const st = F().state, list = st ? st.holdings : [];
    if (!changed("holds", [S.floor, list, !!st])) return;
    $("#tr-holds").replaceChildren(...(list.length ? list.map((o) => h("button", { className: "tr-hold", onclick: () => openSide({ hold: o.ticker }) },
      h("b", { textContent: o.ticker }), h("span", { textContent: o.plan }), h("em", { textContent: usd(o.pnl, 1), className: o.pnl > 0 ? "up" : o.pnl < 0 ? "dn" : "" })))
      : [h("p", { className: "tr-empty", textContent: st ? "Nothing held right now." : "Nothing to show yet." })]));
  }
  function paintLock() {
    const st = F().state, p = st && st.proof;
    const trades = p ? p.needTrades : S.floor === "short" ? 50 : 0, need = p ? p.need : 60; // the long floor trades too rarely to need a trade count
    $("#tr-lockp").textContent = `The ${S.floor} term floor has to beat the S&P 500 on paper, after costs, ` + (trades ? `for ${need} trading days and over ${trades} closed trades. Both are needed.` : `for ${need} trading days.`) + " Then you decide whether to unlock it.";
    $("#tr-lockbar").hidden = !p; if (p) $("#tr-lockfill").style.width = Math.min(100, (p.days / p.need) * 100) + "%";
    $("#tr-lockn").textContent = p ? `${p.days} of ${p.need} days` : "No paper days recorded yet.";
    const two = !!(p && trades); $("#tr-lockbar2").hidden = !two; $("#tr-lockn2").hidden = !two;
    if (two) { $("#tr-lockfill2").style.width = Math.min(100, (p.trades / trades) * 100) + "%"; $("#tr-lockn2").textContent = `${p.trades} of ${trades} closed trades`; }
  }

  // ---------- chart ----------
  const chartEl = $("#tr-chart"), tipEl = $("#tr-tip"), tblEl = $("#tr-tbl"), emptyEl = $("#tr-nochart");
  function spColor() { // keep the S&P line apart from a violet or blue-violet accent
    const [r, g, b] = getComputedStyle(document.documentElement).getPropertyValue("--acc-rgb").split(",").map(Number), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn || 1;
    const hue = ((mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
    return hue > 215 && hue < 300 ? "#d99a3d" : "#8a7bf0";
  }
  function paintChart(force) {
    if (!S.on || S.mode !== "paper" || tabNow() !== "account") return;
    const data = F().equity, W = Math.round(chartEl.parentElement.clientWidth), H = Math.max(170, Math.min(300, Math.round(chartEl.parentElement.clientHeight)));
    view.style.setProperty("--sp", spColor());
    if (!changed("chart", [S.floor, data, W, H, S.table]) && !force) return;
    const has = data.length > 0; emptyEl.hidden = has; $("#tr-tb").hidden = !has; chartEl.style.display = has && !S.table ? "" : "none"; tblEl.hidden = !has || !S.table;
    $("#tr-tb").textContent = S.table ? "Show chart" : "Show table";
    hideTip(); S.plot = null; chartEl.replaceChildren(); tblEl.replaceChildren();
    if (!has || !W) return;
    tblEl.append(h("table", {}, h("tr", {}, ...["Day", "This floor", "S&P 500"].map((q) => h("th", { textContent: q }))), ...[...data].reverse().map((p) => h("tr", {}, ...[day(p.d), usd(p.floor), usd(p.spy)].map((q) => h("td", { textContent: q }))))));
    const n = data.length, last = data[n - 1], l = 58, r = 74, t = 10, b = 24;
    chartEl.setAttribute("viewBox", `0 0 ${W} ${H}`); chartEl.style.height = H + "px";
    chartEl.setAttribute("aria-label", `This floor ${usd(last.floor)}, S&P 500 ${usd(last.spy)}, on ${day(last.d)}. Use arrow keys to read each day.`);
    const all = data.flatMap((p) => [p.floor, p.spy]), min = Math.min(...all), max = Math.max(...all);
    const raw = Math.max(max - min, 50) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), gap = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw);
    const lo = Math.floor(min / gap) * gap, hi = Math.max(lo + gap, Math.ceil(max / gap) * gap);
    const x = (i) => (n === 1 ? l + (W - l - r) / 2 : l + ((W - l - r) * i) / (n - 1)), y = (v) => t + ((H - t - b) * (hi - v)) / (hi - lo);
    S.plot = { x, W, n, data };
    const label = (v) => (gap >= 100 && hi >= 1000 ? "$" + (v / 1000).toFixed(1) + "K" : "$" + Math.round(v).toLocaleString("en-US"));
    for (let v = lo; v <= hi + gap / 2; v += gap) { sv("line", { x1: l, x2: W - r, y1: y(v), y2: y(v), class: "grid" }, chartEl); sv("text", { x: l - 8, y: y(v) + 4, "text-anchor": "end" }, chartEl).textContent = label(v); }
    [...new Set([0, Math.floor((n - 1) / 2), n - 1])].forEach((i, k, a) => (sv("text", { x: x(i), y: H - 4, "text-anchor": a.length === 1 || (k && k < a.length - 1) ? "middle" : k ? "end" : "start" }, chartEl).textContent = day(data[i].d)));
    for (const [key, color] of [["spy", "var(--sp)"], ["floor", "var(--acc)"]]) {
      sv("path", { d: data.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[key]).toFixed(1)).join(""), fill: "none", style: `stroke:${color}`, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, chartEl);
      sv("circle", { cx: x(n - 1), cy: y(last[key]), r: 4.5, class: "dot", style: `fill:${color}` }, chartEl);
    }
    sv("text", { x: x(n - 1) + 11, y: y(last.floor) + 4, class: "end" }, chartEl).textContent = usd(last.floor);
    sv("line", { id: "tr-cross", y1: t, y2: H - b, class: "cross", opacity: 0 }, chartEl);
  }
  function showTip(i) {
    const P = S.plot; if (!P) return; S.ci = Math.max(0, Math.min(P.n - 1, i)); const p = P.data[S.ci];
    const row = (color, v, name) => { const k = h("i"); k.style.background = color; return h("span", { className: "tr-key" }, k, h("b", { textContent: usd(v) }), name); };
    tipEl.replaceChildren(day(p.d), row("var(--acc)", p.floor, "This floor"), row("var(--sp)", p.spy, "S&P 500")); tipEl.style.opacity = 1;
    const px = P.x(S.ci); tipEl.style.left = (px > P.W / 2 ? px - tipEl.offsetWidth - 12 : px + 12) + "px";
    const c = chartEl.querySelector("#tr-cross"); c.setAttribute("x1", px); c.setAttribute("x2", px); c.setAttribute("opacity", 1);
  }
  function hideTip() { tipEl.style.opacity = 0; const c = chartEl.querySelector("#tr-cross"); if (c) c.setAttribute("opacity", 0); }
  chartEl.onpointermove = (e) => { const P = S.plot; if (!P) return; const q = chartEl.getBoundingClientRect(), px = e.clientX - q.left; showTip(P.n === 1 ? 0 : Math.round(((px - P.x(0)) / (P.x(P.n - 1) - P.x(0))) * (P.n - 1))); };
  chartEl.onpointerleave = hideTip; chartEl.onblur = hideTip; chartEl.onfocus = () => showTip(S.ci == null || !S.plot ? (S.plot ? S.plot.n - 1 : 0) : S.ci);
  chartEl.onkeydown = (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); showTip((S.ci || 0) + (e.key === "ArrowLeft" ? -1 : 1)); } };
  $("#tr-tb").onclick = () => { S.table = !S.table; paintChart(true); };

  // ---------- side panel ----------
  const sideEl = $("#tr-side");
  function queueContent(id) {
    const it = F().queue && F().queue.items.find((x) => x.id === id); if (!it) return null;
    const p = it.plan || {}, status = window.HQTradeLive.shownAs(it, Date.now()), said = { waiting: window.HQTradeLive.left(it, Date.now()), approved: "You said yes. Nothing was bought. " + window.HQTradeLive.byHand(it, S.floor), declined: "You said no.", expired: "Expired, not approved. " + (it.status === "expired" ? it.reason : "It ran out of time.") };
    const rows = [["Now", said[status]], ["Why", it.why], ["Buy", usd(p.dollars)], ["Price then", price(it.priceThen)], ["Price now", price(it.priceNow)], ["Entry", price(p.entry)], ["Stop", window.HQTradeStocks.noStop(S.floor, it.plan, it.source) ? "No fixed stop. It sells if it stays below " + price(p.stop) : price(p.stop)], ["Target", price(p.target)], [window.HQTradeStocks.lossName(window.HQTradeStocks.noStop(S.floor, it.plan, it.source)), usd(p.maxLoss)], ["Note", window.HQTradeStocks.noStop(S.floor, it.plan, it.source) ? "" : "A sudden price jump can lose more."],
      ["For", it.for.join("\n")], ["Against", it.against.join("\n")], ["This kind of trade, in the past", window.HQTradeStocks.testerText(it.tester)], ["Filings", it.filings]];
    return { title: it.ticker, sub: it.name + (it.source === "mirror" ? " \u00b7 Congress" : ""), rows: rows.filter((r) => r[1]) };
  }
  function sideContent() {
    if (S.side.item != null) return queueContent(S.side.item);
    if (S.side.mirrorHold || S.side.mirrorSignal || S.side.mirrorEffect) return window.HQTradeCongress.content(mirrorNow(), S.side);
    if (S.side.strength) return S.floor === "long" ? window.HQTradeStrength.content(F().strength, S.side.strength) : null;
    if (S.side.desk != null) {
      const d = desksOf()[S.side.desk], rows = [];
      for (const list of recentIdeas(F().events)) { const e = [...list].reverse().find((x) => deskIndex(desksOf(), x.desk, x.step) === S.side.desk); if (e) rows.push([e.ticker + (e.result === "sold" ? " \u00b7 sale" : "") + (when(e.ts) ? " \u00b7 " + when(e.ts) : ""), e.text]); }
      return { title: d.name, sub: d.job, rows: rows.length ? rows : [["Recent ideas", "Nothing from this desk yet."]] };
    }
    const o = F().state && F().state.holdings.find((x) => x.ticker === S.side.hold); if (!o) return null;
    const rows = [["Gain or loss", usd(o.pnl, 1)], ["Plan", o.plan], ["Limit", typeof o.limit === "number" ? usd(o.limit) : o.limit], ["Bought", o.bought ? day(o.bought) : ""], ["Paid", o.cost != null ? price(o.cost) : ""], ["Shares", o.qty != null ? String(+o.qty.toFixed(4)) : ""], ["Entry price", price(o.entry)], ["Price now", price(o.last)], ["Stop", price(o.stop)], ["Target", price(o.target)]];
    return { title: o.ticker, sub: o.why, rows: rows.filter((r) => r[1]) };
  }
  function paintSide() {
    if (!S.side) return; const c = sideContent(); if (!c) return closeSide();
    if (!changed("side", c)) return;
    $("#tr-sb").replaceChildren(h("h3", { textContent: c.title }), h("p", { textContent: c.sub }), h("dl", {}, ...c.rows.flatMap(([a, b]) => [h("dt", { textContent: a }), h("dd", { textContent: b })])), ...(c.more ? [h("details", { className: "tr-sidemore" }, h("summary", { textContent: c.more.label }), h("p", { textContent: c.more.text }))] : []), ...(c.chart ? [sideChart(c.chart)] : []));
  }
  function sideChart(want) { // one year of prices under the facts
    const host = h("div", { className: "tr-sidechart" }), chart = window.HQTradeChart.mount(host);
    chart.message("Loading the chart\u2026");
    window.HQTradeChart.load(want.ticker, "1Y").then((d) => {
      if (!host.isConnected) return;
      if (!d.ok || !d.bars.length) return chart.message(d.ok ? d.note || "No price history." : d.err);
      chart.show({ bars: d.bars, levels: window.HQTradeStocks.levels("short", want.entry != null ? { entry: want.entry, stop: want.stop, target: null } : null), tf: "1Y", name: want.ticker });
    });
    return h("div", {}, h("p", { className: "tr-asof", textContent: "Price over the last year" }), host);
  }
  let opener = null;
  function openSide(what) { opener = document.activeElement; S.side = what; delete S.memo.side; paintSide(); sideEl.classList.add("open"); $("#tr-x").focus({ preventScroll: true }); }
  function closeSide() { if (!S.side) return false; S.side = null; sideEl.classList.remove("open"); if (opener && opener.isConnected && S.on) opener.focus({ preventScroll: true }); return true; }
  $("#tr-x").onclick = closeSide;

  // ---------- stop / resume ----------
  const allStopped = () => { const seen = FLOORS.map((n) => S.data[n] && S.data[n].state).filter(Boolean); return seen.length > 0 && seen.every((s) => s.stopped); };
  async function command(resume, floors) {
    if (S.busy) return; S.busy = true; S.note = null; paintHead();
    const res = [];
    for (const floor of floors) { try { res.push(Object.assign({ floor }, await (resume ? hq.tradeResume : hq.tradeStop)(floor))); } catch (e) { res.push({ floor, ok: false, err: String((e && e.message) || e) }); } }
    await Promise.all(FLOORS.map(load));
    S.busy = false; clearTimeout(S.noteT);
    const fail = res.filter((r) => !r.ok);
    if (!fail.length) S.note = { ok: true, text: resume ? "Trading resumed." : "Stopped. No new orders on either floor." };
    else if (fail.every((r) => r.noEngine)) S.note = { ok: false, text: "No trading engine is set up here, so nothing is trading." };
    else S.note = { ok: false, text: (resume ? "Resume failed on " : "Stop FAILED on ") + fail.map((r) => r.floor + " term").join(" and ") + ". " + fail[0].err + (resume ? "" : " Trading may still be running.") };
    paint();
    if (!fail.length) S.noteT = setTimeout(() => { S.note = null; if (S.on) paintHead(); }, 8000); // failures stay until the next try
  }
  $("#tr-stop").onclick = () => command(allStopped(), FLOORS);
  $("#tr-resume-one").onclick = () => command(true, [S.floor]);

  // ---------- stocks and queue ----------
  const stocks = window.HQTradeStocks.create($("#tr-stocks"), { congress: (t) => openCongress(t) });
  const congress = window.HQTradeCongress.create($("#tr-cong"), { open: (what) => openSide(what) });
  const strength = window.HQTradeStrength.create($("#tr-str"), { open: (what) => openSide(what) });
  const live = window.HQTradeLive.create($("#tr-queue"), {
    details: (id) => openSide({ item: id }),
    congress: (t) => openCongress(t),
    answer: async (floor, id, answer) => { const res = await hq.tradeAnswer({ floor, id, answer }); await load(floor); return res; },
  });
  function setTab(t) { S.tab = ["account", "congress", "strength"].includes(t) ? t : "stocks"; closeSide(); view.scrollTop = 0; paint(); if (S.tab === "account") requestAnimationFrame(() => paintChart(true)); }
  $("#tr-tabs").onclick = (e) => { const v = e.target.dataset.v; if (v) setTab(v); };
  $("#tr-tabs").onkeydown = (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const l = tabs(); setTab(l[(l.indexOf(tabNow()) + (e.key === "ArrowRight" ? 1 : l.length - 1)) % l.length]); $("#tr-tabs [aria-selected=true]").focus(); } };

  // ---------- chat: the app's own chat, docked on the right, always on the Trade project's conversation ----------
  const panel = document.getElementById("tr-chat"), chatHost = document.getElementById("tr-chatb"), chatBtn = $("#tr-chatbtn");
  let chatSeq = 0, opening = false;
  async function syncChat(focus) {
    const p = project(), want = S.on && S.chat && !!p;
    chatBtn.hidden = !p; chatBtn.setAttribute("aria-pressed", String(!!want));
    panel.classList.toggle("hidden", !want); document.body.classList.toggle("tr-chat-open", want);
    if (!want) { chatSeq++; opening = false; HQDock.release("trade"); return; }
    const ready = () => HQDock.owner() === "trade" && HQApp().cur === p.id;
    if (ready()) { if (focus) document.getElementById("input").focus(); return; }
    if (opening) return;
    opening = true; const my = ++chatSeq;
    try {
      if (HQApp().cur !== p.id) { HQDock.release("trade"); await selectProject(p.id); } // show it only once it is the right conversation
      if (my !== chatSeq || !S.on || !S.chat || HQApp().cur !== p.id) return;
      HQDock.take("trade", chatHost);
      requestAnimationFrame(HQDock.settle);
      if (focus) document.getElementById("input").focus();
    } finally { if (my === chatSeq) opening = false; }
  }
  function setChat(on, focus) { S.chat = !!on; try { localStorage.setItem(CHAT_KEY, on ? "1" : "0"); } catch (e) {} syncChat(focus); }
  chatBtn.onclick = () => setChat(!S.chat, !S.chat);
  document.getElementById("tr-chatx").onclick = () => { setChat(false); chatBtn.focus(); };

  // a dot on the Chat button when a reply arrived while it was closed (the set is tower-chat.js's)
  function paintDot() {
    const p = project(), T = window.HQTowerChat, docked = HQDock.owner() === "trade";
    if (p && T && docked && T.unread.delete(p.id)) T.paintBtn();
    const on = !!(p && T && !docked && T.unread.has(p.id));
    chatBtn.lastElementChild.hidden = !on; chatBtn.setAttribute("aria-label", on ? "Chat, new reply" : "Chat");
  }
  hq.on("chat", () => setTimeout(() => { if (S.on) paintDot(); }, 0));

  // ---------- the same floor buttons inside the Trade rooms of the tower ----------
  let roomBar = null, roomSide = "";
  function paintRoom() {
    if (!roomBar) return;
    roomBar.classList.toggle("hidden", !roomSide);
    if (roomSide) floorButtons(roomBar, roomSide, true);
  }
  function room_(side) {
    const tower = document.getElementById("tower-view"); if (!tower) return;
    if (!roomBar) {
      roomBar = h("div", { id: "tw-floors", className: "tr-floors hidden" }, ...FLOORS.map((f) => { const b = h("button", { type: "button", onclick: () => window.HQTrade.open(f) }, h("span"), h("i", { className: "tr-badge" })); b.dataset.v = f; return b; }));
      tower.append(roomBar);
    }
    if (side === roomSide) return;
    roomSide = side || ""; paintRoom(); if (roomSide) FLOORS.forEach(load);
  }

  // ---------- painting and data ----------
  function paint() {
    if (!S.on) return;
    syncReplay(); paintHead();
    if (S.mode === "live") { paintLock(); live.paint(S.floor, F()); return paintSide(); }
    paintScene(); paintSide();
    if (tabNow() === "stocks") stocks.paint(S.floor, F()); else if (tabNow() === "congress") congress.paint(F()); else if (tabNow() === "strength") strength.paint(F()); else { paintHolds(); paintMirror(); paintClosed(); paintChart(); }
  }
  const seq = { short: 0, long: 0 };
  async function load(floor) {
    const my = ++seq[floor];
    try { const d = await hq.tradeRead(floor); if (my === seq[floor] && d) S.data[floor] = d; } catch (e) {}
    if (floor === S.floor) paint(); else if (S.on) paintHead();
    paintRoom();
  }
  function setFloor(f) { if (!FLOORS.includes(f)) return; const was = S.floor; S.floor = f; if (was !== f) { closeSide(); S.ci = null; } paint(); load(f); }
  function setMode(m) { S.mode = m === "live" ? "live" : "paper"; if (S.mode !== "live") live.leave(); closeSide(); paint(); if (S.mode === "paper") requestAnimationFrame(() => { place(); stocks.redraw(); paintChart(true); }); }
  const picked = (e) => { const b = e.target.closest("button"); return b && b.dataset.v; };
  $("#tr-floor").onclick = (e) => { const v = picked(e); if (v) setFloor(v); };
  $("#tr-mode").onclick = (e) => { const v = picked(e); if (v) setMode(v); };
  $("#tr-team").onclick = () => { const p = project(); if (!p) return; window.HQView("tower"); if (window.HQTower) HQTower.room(p.id, S.floor); };
  const isTrade = (p) => !!p && /(^|[\\/])trade$/i.test(p.folder || "");
  const project = () => (window.HQApp ? (HQApp().projects || []).find(isTrade) : null);

  function show(on) {
    if (on === S.on) return;
    S.on = on; clearInterval(S.timer); clearInterval(S.poll); clearInterval(S.tick);
    if (!on) { closeSide(); live.leave(); syncChat(); if (room) room.show(false); return; }
    if (!room && window.HQTrade3D) { room = HQTrade3D.create(host, reduce); if (room && window.HQTheme) HQTheme.onAccent(() => { room.theme(); if (S.on) paintChart(true); }); }
    S.note = null; S.memo = {}; congress.reset(); strength.reset(); if (room) room.show(true);
    $("#tr-team").hidden = !project();
    paint(); requestAnimationFrame(() => { place(); paintChart(true); syncChat(); }); FLOORS.forEach(load);
    S.timer = setInterval(step, 3200); S.poll = setInterval(() => FLOORS.forEach(load), 15000);
    // time left counts down, a suggestion that runs out drops off the badges, and the chat stays on the Trade project
    S.tick = setInterval(() => { syncChat(); paintDot(); if (document.hidden) return; paintHead(); if (S.mode === "live") live.tick(); }, 1000);
  }
  new ResizeObserver(() => { if (!S.on) return; view.classList.toggle("tr-narrow", view.clientWidth < 1080); place(); paintChart(); if (S.mode === "paper" && tabNow() === "stocks") stocks.redraw(); }).observe(view);
  new ResizeObserver(() => { if (S.on) place(); }).observe(host);
  hq.on("trade", (m) => { if (m && FLOORS.includes(m.floor) && S.on) load(m.floor); });
  addEventListener("keydown", (e) => {
    if (!S.on) return;
    const docked = HQDock.owner() === "trade", key = e.key.toLowerCase();
    if (e.ctrlKey && !e.altKey && project()) { // the HQ chat shortcuts, for the docked chat
      if (key === "k") { e.preventDefault(); setChat(true, true); return; }
      if (docked && key === "n" && !e.shiftKey) { e.preventDefault(); newConv(); return; }
      if (docked && key === "h" && e.shiftKey) { e.preventDefault(); document.getElementById("btn-handoff").click(); return; }
    }
    if (e.key !== "Escape" || e.defaultPrevented || (e.target && e.target.id === "rename-in")) return; // the mic and the rename box take their own Esc
    if (document.querySelector("#vpop, #needs-pop:not(.hidden), #acc-pop:not(.hidden), #rules-ov:not(.hidden), #rev-ov:not(.hidden)")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (docked && panel.contains(e.target)) {
      const S2 = HQApp(), typed = /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.value;
      if (TTS.started) return stopSpeech();
      if (S2.conv && S2.conv.busy) return void hq.chatStop(S2.conv.id);
      if (typed) return; // half-typed text stays where it is
      setChat(false); return chatBtn.focus();
    }
    if (!closeSide()) window.HQView(S.back);
  }, true);

  window.HQTrade = {
    show, setFloor, setMode, setTab, setChat, isTrade, openCongress, openSide, closeSide, room: room_,
    open(floor) { if (floor) S.floor = floor; if (S.on) setFloor(S.floor); else window.HQView("trade"); },
    from(v) { if (v !== "trade") S.back = v; },
    hold(k) { S.hold = k; if (S.on) paintScene(); }, // screenshots and tests: freeze the replay on one step
    state: S,
    debug: () => ({ on: S.on, floor: S.floor, mode: S.mode, tab: tabNow(), chat: S.chat, dock: HQDock.owner(), raf: !!(room && room.running), frames: room ? room.frames : 0, room: !!room }),
  };
})();
