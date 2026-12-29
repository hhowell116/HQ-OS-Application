// Fixture Trade project for trade-test.js and trade-shots.js: made-up sample data in the engine's file format, plus
// a stand-in engine/run.js (loop, stop, resume, answer, chart). Never used by the app itself.
// Flag files beside run.js steer it: fail, ignore, noprice (answer), nochart, slow-<TICKER>, slowanswer.
const fs = require("fs"), path = require("path");

const ENGINE = `const fs = require("fs"), path = require("path");
const data = path.join(__dirname, "..", "data"), [cmd, floor, id, choice] = process.argv.slice(2);
const flag = (n) => fs.existsSync(path.join(__dirname, n));
const save = (f, v) => { fs.writeFileSync(f + ".tmp", JSON.stringify(v)); fs.renameSync(f + ".tmp", f); };
if (cmd === "chart") { // here the next two words are the ticker and the range
  const ticker = floor, tf = id;
  if (flag("nochart")) { console.error("usage: node engine/run.js loop | tick <floor>"); process.exit(1); }
  const [n, step] = { "1D": [78, 300], "5D": [390, 300], "1M": [22, 86400], "1Y": [250, 86400] }[tf];
  let end = 100; for (const f of ["short", "long"]) { try { const x = JSON.parse(fs.readFileSync(path.join(data, f, "watch.json"), "utf8")).stocks.find((s) => s.ticker === ticker); if (x) end = x.price; } catch (e) {} }
  let r = ticker.length * 131 + ticker.charCodeAt(0) + n; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647 - 0.5;
  const c = [end]; for (let i = 1; i < n; i++) c.unshift(c[0] * (1 - rnd() * 0.004 - (n < 100 ? 0.0004 : 0.0007)));
  const now = Math.floor(Date.now() / 1000), bars = c.map((v, i) => { const o = i ? c[i - 1] : v; return { t: now - (n - 1 - i) * step, o: +o.toFixed(2), h: +(Math.max(o, v) * 1.001).toFixed(2), l: +(Math.min(o, v) * 0.999).toFixed(2), c: +v.toFixed(2), v: 1000 + i * 7 }; });
  let sum = 0; const avg = bars.map((b, i) => +((sum += b.c) / (i + 1)).toFixed(2));
  const out = JSON.stringify({ ticker, tf, asOf: new Date().toISOString(), bars, avg, note: null });
  setTimeout(() => console.log(out), flag("slow-" + ticker) ? 1500 : 0);
} else if (cmd === "answer") {
  if (flag("fail")) { console.error("lock is busy"); process.exit(1); }
  if (flag("ignore")) process.exit(0);
  const f = path.join(data, floor, "queue.json"), go = () => {
    const q = JSON.parse(fs.readFileSync(f, "utf8")), item = q.items.find((x) => x.id === id);
    let ok = true, note = "";
    if (item.status === "waiting") {
      if (Date.parse(item.expiresAt) <= Date.now()) Object.assign(item, { status: "expired", reason: "It ran out of time.", answeredAt: new Date().toISOString() });
      else if (flag("noprice") && choice === "yes") { ok = false; note = "The price could not be checked just now, so nothing was saved. Try again."; }
      else Object.assign(item, { status: choice === "yes" ? "approved" : "declined", answeredAt: new Date().toISOString(), reason: choice === "yes" ? "You said yes. Nothing was bought." : "You said no." });
      if (ok) save(f, q);
    }
    console.log(JSON.stringify({ t: "answer", floor, ok, item, note })); if (!ok) process.exitCode = 1;
  };
  setTimeout(go, flag("slowanswer") ? 1500 : 0);
} else
if (cmd === "loop") {
  if (fs.existsSync(path.join(__dirname, "crash"))) process.exit(1);
  fs.writeFileSync(path.join(__dirname, "loop.pid"), String(process.pid));
  console.log(JSON.stringify({ t: "state", floor: "short" })); setInterval(() => {}, 1000);
} else if (cmd === "stop" || cmd === "resume") {
  if (fs.existsSync(path.join(__dirname, "fail"))) { console.error("lock is busy"); process.exit(1); }
  if (fs.existsSync(path.join(__dirname, "ignore"))) process.exit(0);
  const f = path.join(data, floor, "state.json"), s = JSON.parse(fs.readFileSync(f, "utf8"));
  s.stopped = cmd === "stop"; fs.writeFileSync(f + ".tmp", JSON.stringify(s)); fs.renameSync(f + ".tmp", f);
}
`;

const DESKS = {
  short: [["scout", "Scout", "Watches price, volume and news for something unusual."], ["debate", "Bull and Bear", "One argues to buy, the other argues to pass."], ["tester", "Tester", "Checks how the same setup did in the past, after costs."], ["risk", "Risk", "Sets the size and the stop. Fixed rules, can always say no."], ["trader", "Trader", "Places the order and closes it at the stop, target or end of day."]],
  long: [["researcher", "Researcher", "Reads earnings, balance sheets and company filings."], ["mirror", "Mirror", "Follows public trades by Congress, insiders and big funds."], ["debate", "Bull and Bear", "One argues to own it for years, the other argues to pass."], ["risk", "Risk", "Limits how much sits in one company or industry."], ["buyer", "Buyer", "Buys in small steps on a schedule."]],
};
const IDEAS = {
  short: [["AMD", "rejected", ["Following NVDA higher with a short delay.", "Bull wins: the whole group is strong.", "This setup made money in 55 of 100 past cases.", "Turned down. Too similar to NVDA, which we already hold."]],
    ["TSLA", "passed", ["Up 4% on news in the last hour.", "Close call: the move may already be over.", "This setup made money in only 41 of 100 past cases. Passing."]],
    ["META", "sold", ["Volume jumped on a morning breakout.", "Bull wins: the move held.", "This setup made money in 54 of 100 past cases.", "Approved. The most this trade can lose is $100.", "Sold at the target. Made $44."]],
    ["NVDA", "bought", ["Volume is twice normal after a price breakout.", "Bull wins: buyers held the breakout level twice.", "This setup made money in 57 of 100 past cases.", "Approved. The most this trade can lose is $100.", "Bought on paper. Stop and target are set."]]],
  long: [["INTC", "passed", ["Cheap, but profit is shrinking.", "One insider bought last month.", "Bear wins: no clear sign of a turnaround. Passing."]],
    ["MSFT", "bought", ["Profit has grown steadily and debt is low.", "Two public filings show recent buys, both weeks old.", "Bull wins: fair price for steady growth.", "Approved, up to 8% of this floor.", "Bought the first of four parts on paper."]]],
};
const HOLD = (ticker, plan, pnl, why, limit, bought, cost, qty, entry, last, stop, target) => ({ ticker, plan, pnl, why, limit, bought, cost, qty, entry, last, stop, target });
const HOLDS = {
  short: [HOLD("NVDA", "Closes by end of day", 31, "Broke out on twice normal volume.", "$100", "2026-12-24", 1000, 5.5, 181.8, 187.4, 172, 195), HOLD("SPY", "Closes by end of day", 12, "Market trending up since the open.", "$80", "2026-12-24", 1000, 1.45, 689, 697, 670, 705), HOLD("XLE", "Closes by end of day", -5, "Oil prices jumped this morning.", "$75", "2026-12-24", 1000, 11, 90.9, 90.4, 84, 96)],
  long: [HOLD("VOO", "Core holding, monthly buys", 164, "Low-cost S&P 500 fund. The base of this floor.", "No stop, held for years", "2026-10-06", 4000, 6.4, 625, 650, null, null), HOLD("MSFT", "1 of 4 parts bought", 42, "Steady growth and low debt.", "8% of floor at most", "2026-12-14", 250, 0.5, 500, 584, null, null), HOLD("COST", "3 of 4 parts bought", -18, "Loyal members and steady sales.", "8% of floor at most", "2026-11-03", 750, 0.8, 937, 915, null, null)],
};
const END = { short: [10214, 10131, 38, 7], long: [10342, 10290, 21, 23] };

function equity(floor) {
  const [end, spy, today, seed] = END[floor]; let r = seed;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647 - 0.5;
  const walk = (to, v) => { const a = [0]; for (let i = 1; i < 41; i++) a.push(a[i - 1] + rnd() * v); const k = a[40]; return a.map((x, i) => Math.round(10000 + x - (k * i) / 40 + ((to - 10000) * i) / 40)); };
  const a = walk(end, 80), b = walk(spy, 66); a[39] = end - today;
  const days = []; for (let d = new Date(Date.now()); days.length < 41; d.setDate(d.getDate() - 1)) if (d.getDay() % 6) days.unshift(d.toISOString().slice(0, 10));
  return days.map((d, i) => ({ d, floor: a[i], spy: b[i] }));
}
function state(floor, over) {
  const [end, spy, today] = END[floor], ideas = IDEAS[floor], last = ideas[ideas.length - 1];
  return Object.assign({ v: 1, floor, updatedAt: new Date().toISOString(), mode: "paper", market: "open", stopped: false, stopReason: "", equity: end, startEquity: 10000, today, vsSpy: end - spy,
    desks: DESKS[floor].map(([id, name, job]) => ({ id, name, job })), idea: { id: floor + "-" + last[0], ticker: last[0], step: 4, result: "bought" },
    say: last[2][4], holdings: HOLDS[floor], proof: { days: 41, need: 60, trades: floor === "short" ? 33 : 0, needTrades: floor === "short" ? 50 : 0, ahead: true }, data: { ok: true, note: "", asOf: new Date().toISOString() } }, over || {});
}
function events(floor) {
  const ideas = IDEAS[floor]; let t = Date.now() - 3600e3; const out = [];
  for (const [ticker, result, texts] of ideas) texts.forEach((text, i) => out.push(JSON.stringify({ ts: new Date((t += 40000)).toISOString(), ideaId: floor + "-" + ticker, ticker, step: i, desk: DESKS[floor][i][0], text, result: i === texts.length - 1 ? result : "working" })));
  return out.join("\n") + "\n";
}

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

// ---------- V2 files: watch.json, queue.json, trades.json ----------
const STOCKS = {
  short: [["NVDA", "Nvidia", "chips", 187.4, 3.1, "held", 1, "We own it on paper."], ["AMD", "Advanced Micro Devices", "chips", 214.9, 2.4, "waiting", 1, "It passed every desk and is waiting for your yes or no."], ["SMH", "Chip company fund", "chips", 362.1, 1.6, "waiting", 1, "It passed every desk and is waiting for your yes or no."], ["XLE", "Energy company fund", "energy", 90.4, 0.9, "waiting", 1, "It passed every desk and is waiting for your yes or no."],
    ["AAPL", "Apple", "tech", 273.8, 0.7, "close", 0.75, "Missing: far more shares than usual are changing hands."], ["MSFT", "Microsoft", "tech", 466.8, 1.5, "close", 0.75, "Not known yet: the whole market is at or above today's average."], ["TSLA", "Tesla", "autos", 481.2, -2.2, "passed", 0.75, "Close call: the move may already be over."], ["META", "Meta", "internet", 662.3, -0.4, "watching", 0.5, "Missing: above today's average price."],
    ["JPM", "JPMorgan Chase", "banks", 327.1, 0.2, "watching", 0.5, "Missing: far more shares than usual are changing hands."], ["AMZN", "Amazon", "internet", 232.6, -0.1, "watching", 0.25, "Missing: far more shares than usual are changing hands."], ["COIN", "Coinbase Global Holdings Incorporated", "crypto", 239.7, -3.8, "watching", 0, "Missing: just rose above yesterday's high."], ["DIS", "Disney", "media", 114.2, 0, "watching", 0, "Missing: just rose above yesterday's high."]],
  long: [["MSFT", "Microsoft", "tech", 584, 0.4, "held", 1, "We own it on paper."], ["COST", "Costco", "retail", 915, -0.3, "held", 1, "We own it on paper."], ["VOO", "S&P 500 fund", "index", 650, 0.2, "held", 0.5, "It is the base of this floor and is kept."], ["GE", "GE Aerospace", "industry", 318.4, 1.1, "waiting", 1, "It passed every desk and is waiting for your yes or no."]].concat(
    ["AAPL", "NVDA", "AVGO", "GOOGL", "META", "AMZN", "ORCL", "CRM", "ADBE", "JPM", "BAC", "V", "MA", "LLY", "UNH", "JNJ", "ABBV", "MRK"].map((t, i) => [t, t + " Incorporated", "tech", 100 + i * 23.5, (i % 5) - 2, "close", 0.75, "Missing: reasons to buy clearly beat reasons to pass."])),
};
const TESTER = { cases: 100, wonPct: 57, avg: 0.42 };
function planFor(floor, price) {
  const r = (v) => Math.round(v * 100) / 100;
  return floor === "short" ? { entry: r(price * 0.999), stop: r(price * 0.994), target: r(price * 1.009), dollars: 1000, maxLoss: 6.2 } : { entry: r(price), stop: r(price * 0.86), target: null, dollars: 1000, maxLoss: 1000 };
}
function watch(floor) {
  const now = new Date().toISOString();
  return { v: 1, floor, updatedAt: now, market: "open", stocks: STOCKS[floor].map(([ticker, name, group, price, changePct, status, near, note], i) => {
    const full = status === "waiting" || status === "held" || status === "passed";
    return { ticker, name, group, price, changePct, asOf: now, status, note, near,
      checks: [{ label: "Just rose above yesterday's high", ok: near > 0, value: "$" + price + " now" }, { label: "Far more shares than usual are changing hands", ok: near >= 1, value: "4.2 times usual, needs 2" }, { label: "Above today's average price", ok: near >= 0.5, value: "" }, { label: "The whole market is at or above today's average", ok: ticker === "MSFT" && floor === "short" ? null : near >= 0.75, value: "" }],
      for: full ? ["volume is far above usual", "it is stronger than the market today"] : [], against: full ? ["it has already risen a lot today"] : [], score: full ? { bull: 4, bear: 1 } : null,
      plan: status === "held" || status === "waiting" ? planFor(floor, price) : null, tester: full && floor === "short" ? TESTER : null, filings: floor === "long" ? "Congress filings in the last 90 days: 6 buys, 7 sales. The newest was made public 2 days ago." : null,
      spark: Array.from({ length: 40 }, (_, k) => +(price * (1 + Math.sin((k + i * 7) / 6) * 0.01 + (k - 39) * changePct * 0.0002)).toFixed(2)) };
  }) };
}
function item(floor, ticker, over) {
  const s = STOCKS[floor].find((x) => x[0] === ticker) || [ticker, ticker, "", 100], now = Date.now();
  return Object.assign({ id: floor[0] + "-" + ticker, ticker, name: s[1], side: "buy", createdAt: new Date(now - 60000).toISOString(), expiresAt: new Date(now + (floor === "short" ? 14 * 60000 : 26 * 3600000)).toISOString(), status: "waiting", answeredAt: null, reason: null, priceThen: s[3], priceNow: s[3], plan: planFor(floor, s[3]),
    why: floor === "short" ? "Broke above the high of the first 30 minutes with 5.7 times the usual number of shares changing hands." : "Rose 44% in the year to a month ago and is above its average price of the last 200 days. There is no fixed stop, so the whole $1,000 is at risk.",
    for: ["volume is far above usual", "it is stronger than the market today"], against: ["it has already risen a lot today"], tester: floor === "short" ? TESTER : null, filings: null }, over || {});
}
const QUEUE = {
  short: () => [item("short", "NFLX", { status: "expired", createdAt: new Date(Date.now() - 7200000).toISOString(), answeredAt: new Date(Date.now() - 6300000).toISOString(), reason: "The price moved too far from the plan." }), item("short", "TSLA", { status: "declined", createdAt: new Date(Date.now() - 3600000).toISOString(), answeredAt: new Date(Date.now() - 3500000).toISOString(), reason: "You said no." }),
    item("short", "AMD", { createdAt: new Date(Date.now() - 180000).toISOString() }), item("short", "SMH", { createdAt: new Date(Date.now() - 120000).toISOString() }), item("short", "XLE")],
  long: () => [item("long", "GE")],
};
const TRADES = [["META", 44.1, "target"], ["XLK", -12.4, "stop"], ["JPM", 6.3, "end of day"], ["AMD", -8.2, "end of day"]].map(([ticker, pnl, reason], i) => ({ ticker, pnl, reason, entry: 100, exit: 100 + pnl / 10, qty: 10, exitTs: new Date(Date.now() - (4 - i) * 86400000).toISOString() }));
const ago = (d) => { const x = new Date(Date.now() - d * 86400000); return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }; // the local day
function mirror(over) {
  const names = ["Member One", "Member Two", "Member Three"];
  return Object.assign({ v: 1, updatedAt: new Date().toISOString(), equity: 5062, startEquity: 5000, vsSpy: 31, source: { ok: true, note: "", asOf: new Date().toISOString() },
    holdings: [["ORCL", 44, 182.5, 190.5], ["UNH", -12, 331, 327]].map(([ticker, pnl, entry, last]) => ({ ticker, pnl, why: "3 members of Congress reported buying it.", bought: ago(20), cost: 1000, qty: 1000 / entry, entry, last, stop: entry * 0.8, target: null, members: names, newestFiling: ago(22) })),
    signals: [["GE", "GE Aerospace", 4, "buying", "It is bought at the next open."], ["ORCL", "Oracle", 3, "held", "We own it on paper."], ["NVDA", "Nvidia", 3, "full", "Not bought: we already have 5 stocks."], ["AAPL", "Apple", 2, "skipped", "Not bought: it trades too thinly."], ["MSFT", "Microsoft", 2, "waiting", "Sold recently, so not bought again yet."], ["AMZN", "Amazon", 2, "excluded", "Not bought: AMZN is on your never-buy list."]]
      .map(([ticker, name, buyers, status, note]) => ({ ticker, name, buyers, sellers: 1, newestTrade: ago(31), newestFiling: ago(3), delayDays: 28, status, note, need: `${buyers} buyers (2 needed), 1 seller`,
        members: ["Member One", "Member Two", "Member Three", "Member Four"].slice(0, buyers).map((member, i) => ({ member, chamber: i ? "House" : "Senate", side: "buy", amount: "$1,001 - $15,000", traded: ago(31 + i * 4), published: ago(3 + i) })) })),
    recent: names.concat(names).map((member, i) => ({ member, chamber: i % 3 ? "House" : "Senate", ticker: ["GE", "ORCL", "NVDA"][i % 3], side: i === 2 ? "sell" : "buy", amount: "$1,001 - $15,000", traded: ago(31 + i * 4), published: ago(3 + i) })),
    decisions: [[40, "UNH", "UnitedHealth", "ordered", "2 members of Congress reported buying it."], [39, "UNH", "UnitedHealth", "bought", "Bought $1,000 on paper."], [21, "ORCL", "Oracle", "bought", "Bought $1,000 on paper."], [2, "AAPL", "Apple", "skipped", "It trades too thinly."], [1, "GE", "GE Aerospace", "ordered", "4 members of Congress reported buying it."]]
      .map(([d, ticker, name, action, reason]) => ({ ts: new Date(Date.now() - d * 86400000).toISOString(), ticker, name, action, reason })),
    equityLine: Array.from({ length: 30 }, (_, i) => ({ d: ago(29 - i), mirror: Math.round(5000 + Math.sin(i / 3) * 25 + i * 2.1), spy: Math.round(5000 + Math.sin(i / 5) * 15 + i * 1.07) })),
    influence: [["GE", "GE Aerospace", 4, 1, "for", 1, 4, 2, "Would buy", true, "4 members reported buying and 1 selling, so it got a point for."], ["MSFT", "Microsoft", 2, 1, "for", 1, 5, 1, "Held", false, "More members reported buying than selling."], ["JPM", "JPMorgan Chase", 0, 3, "against", 1, 3, 3, "Passed", null, "Members mostly reported selling."]]
      .concat(["AAPL", "COST", "V", "MA", "LLY"].map((t) => [t, t + " Incorporated", 1, 1, "none", 0, 3, 2, "Passed", false, "Buys and sales were even, so no point either way."]))
      .map(([ticker, name, buys, sells, effect, points, bull, bear, decision, changed, text]) => ({ ticker, name, buys, sells, effect, points, bull, bear, decision, changed, text })) }, over || {});
}
// strength.json as the engine writes it: after a check, or (first = true) before the first one
const ahead = (d) => ago(-d);
function strength(over, first) {
  const names = ["NVDA", "AVGO", "GE", "ORCL", "JPM", "LLY", "COST", "V", "MSFT", "META", "AMZN", "AAPL", "UNH", "MA", "ABBV", "CRM", "ADBE", "BAC", "JNJ", "MRK", "AMD", "NFLX", "XLE", "DIS", "TSLA", "GOOGL", "SMH", "COIN", "CAT", "WMT"];
  const held = [0, 1, 2, 3, 4, 5, 6, 7, 13], name = (t) => (t === "COIN" ? "Coinbase Global Holdings Incorporated" : t === "GE" ? "GE Aerospace" : t + " Incorporated");
  const note = "No stop. It is sold at the open after a month-end where it is out of the top 30.";
  const holdings = held.map((i, k) => ({ ticker: names[i], name: name(names[i]), pnl: k === 3 ? -21.4 : 48 - k * 3, why: `Ranked ${k + 1} for steady strength.`, plan: "Strength test, one buy", bought: ago(25), cost: 1001, qty: 10, entry: 95, last: 99.5, stop: null, target: null, dividends: k === 2 ? 3.42 : 0, note }))
    .concat({ ticker: "CVX", name: "Chevron", pnl: -48, why: "Ranked 9 for steady strength.", plan: "Strength test, one buy", bought: ago(25), cost: 1001, qty: 9, entry: 105, last: 99.7, stop: null, target: null, dividends: 0, note });
  const ranks = names.map((ticker, i) => { const status = held.includes(i) ? "held" : i === 8 ? "buying" : i === 9 ? "full" : "next"; return { ticker, name: name(ticker), score: 28 - i * 0.6, return12: +(55.5 - i * 1.3).toFixed(1), rank: i + 1, status, why: status === "held" ? "We own it. It stays while in the top 30." : status === "buying" ? "It is bought at the next open." : "Only the top 10 are bought." }; });
  const line = Array.from({ length: 19 }, (_, i) => ({ d: ago(18 - i), strength: +(10000 + Math.sin(i / 2) * 60 + i * 18).toFixed(2), spy: +(10000 + Math.sin(i / 4) * 30 + i * 2).toFixed(2) }));
  line[18] = { d: ago(0), strength: 10326.18, spy: 10031.86 };
  const acts = [[25, "NVDA", "bought", "Bought $1,001 at the open."], [25, "AVGO", "bought", "Bought $1,001 at the open."], [0, "CVX", "ordered", "Selling at the next open: no longer in the top 30."], [0, "MSFT", "ordered", "Ranked 9. To be bought at the next open if there is room."]]
    .map(([d, ticker, action, reason]) => ({ ts: new Date(Date.now() - d * 86400000).toISOString(), ticker, name: name(ticker), action, reason }));
  const base = first
    ? { asOf: null, equity: 10000, vsSpy: null, since: null, note: "First check is after the close on Dec 31. First buys at the open on Jan 4.", nextCheck: ahead(3), dividends: 0, holdings: [], ranks: [], actions: [], equityLine: [], source: { ok: true, note: "", asOf: null } }
    : { asOf: ago(0), equity: 10326.18, vsSpy: 294.32, since: ago(25), note: "At the next open: 1 sale, up to 1 buy.", nextCheck: ahead(28), dividends: 3.42, holdings, ranks, actions: acts, equityLine: line, source: { ok: true, note: "", asOf: ago(0) } };
  return Object.assign({ v: 1, updatedAt: new Date().toISOString(), startEquity: 10000, late: false }, base, over || {});
}
const queue = (root, floor, items) => write(path.join(root, "Trade", "data", floor, "queue.json"), JSON.stringify({ v: 1, floor, updatedAt: new Date().toISOString(), items }));
// what an engine that knows V2 writes on top of data()
function v2(root, floor) {
  const d = path.join(root, "Trade", "data", floor);
  write(path.join(d, "watch.json"), JSON.stringify(watch(floor))); queue(root, floor, QUEUE[floor]()); write(path.join(d, "trades.json"), JSON.stringify(TRADES));
  if (floor === "long") {
    write(path.join(d, "mirror.json"), JSON.stringify(mirror()));
    const w = watch(floor); w.stocks.find((s) => s.ticker === "GE").mirror = "Congress mirror: 4 members reported buying and 1 selling in the last 45 days."; write(path.join(d, "watch.json"), JSON.stringify(w));
    queue(root, floor, QUEUE.long().concat(item("long", "ORCL", { id: "m-ORCL", name: "Oracle", source: "mirror", createdAt: new Date().toISOString(), plan: { entry: 190.5, stop: 152.4, target: null, dollars: 1000, maxLoss: 200 }, why: "3 members of Congress reported buying it. The newest trade is 31 days old." })));
  }
}
const project = (root, name) => write(path.join(root, name, "Notes", name + " To-Do.md"), "# " + name + " To-Do\n\n## Next\n");
const engine = (root) => write(path.join(root, "Trade", "engine", "run.js"), ENGINE);
function data(root, floor, over) {
  const d = path.join(root, "Trade", "data", floor);
  write(path.join(d, "state.json"), JSON.stringify(state(floor, over))); write(path.join(d, "events.jsonl"), events(floor)); write(path.join(d, "equity.json"), JSON.stringify(equity(floor)));
}

// a saved conversation for a project, so the chat has something to scroll (call from boot's setup, before the app starts)
function chat(root, proj, name, turns) {
  const msgs = []; for (let i = 0; i < turns; i++) msgs.push({ r: "user", text: "Question " + (i + 1) + " about the floor?" }, { r: "asst", blocks: [{ k: "text", text: "Answer " + (i + 1) + ". The desks looked at it and nothing passed every check, so no order was made." }] });
  write(path.join(path.dirname(root), "chats", "chat-" + proj + ".json"), JSON.stringify({ id: "chat-" + proj, title: name + " talk", proj, projName: name, cwd: path.join(root, name), model: "", sessionId: "", created: Date.now(), updated: Date.now(), msgs }));
}

// Boots the app hidden on a temp user-data folder and a fixture projects root. Returns helpers once the window is ready.
async function boot(prefix, setup) {
  const { app, BrowserWindow, dialog, shell } = require("electron"), os = require("os");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), prefix)), root = path.join(tmp, "Projects");
  fs.mkdirSync(root); setup(root);
  fs.writeFileSync(path.join(tmp, "settings.json"), JSON.stringify({ projectsRoot: root, music: false, audio: false }));
  app.setPath("userData", tmp);
  process.env.HQ_TEST_HIDDEN = "1"; process.env.HQ_TEAM_NORUN = "1"; process.env.HQ_PROJECTS_ROOT = root;
  dialog.showErrorBox = () => {}; shell.writeShortcutLink = () => true;
  require("../main.js");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await app.whenReady(); await sleep(1500);
  const win = BrowserWindow.getAllWindows()[0], wc = win.webContents, errors = [];
  wc.on("console-message", (e, level, message) => { if (level >= 3 || e.level === "error") errors.push(String(e.message || message)); });
  const size = async (w, h) => { if (win.isMaximized()) win.unmaximize(); win.setMinimumSize(800, 600); win.setContentSize(w, h); await sleep(600); };
  await size(1600, 900); await sleep(2500);
  const ev = (code) => wc.executeJavaScript(code);
  const until = async (code, ms = 8000) => { const t = Date.now(); for (;;) { try { if (await ev(code)) return true; } catch (e) {} if (Date.now() - t > ms) return false; await sleep(150); } };
  return { app, win, wc, root, tmp, errors, sleep, ev, until, size };
}
module.exports = { strength, mirror, boot, chat, project, engine, data, v2, queue, item, watch, state, write };
