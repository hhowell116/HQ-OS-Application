// Trading floor, main-process side: finds <projectsRoot>/Trade, keeps `engine/run.js loop` running, reads the data
// files for the floor screen and runs the stop / resume / answer / chart commands. No Trade project = everything here
// stays quiet. There is deliberately no live-trading call of any kind: "answer" only records a yes or no.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const FLOORS = ["short", "long"], FILES = ["state.json", "events.jsonl", "equity.json", "watch.json", "queue.json", "trades.json", "mirror.json", "strength.json"];
const ANSWERS = ["yes", "no"], TFS = ["1D", "5D", "1M", "1Y"], TICKER = /^[A-Z][A-Z0-9.\-]{0,9}$/, ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/;
const WATCH = ["thinking", "waiting", "held", "close", "watching", "passed"], QUEUE = ["waiting", "approved", "declined", "expired"];
const ACTIONS = ["ordered", "bought", "sold", "skipped", "cancelled"], EFFECTS = ["for", "against", "none"];
const PLACES = ["held", "buying", "selling", "next", "full"];

module.exports = ({ ipcMain, app, getSettings, send }) => {
  const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } };
  const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };
  const tradeDir = () => { const root = getSettings().projectsRoot; if (!root) return ""; const d = path.join(root, "Trade"); return isDir(d) ? d : ""; };
  const script = () => { const d = tradeDir(), s = d && path.join(d, "engine", "run.js"); return s && isFile(s) ? s : ""; };
  const env = () => Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: "1" });

  // ---------- keep the engine loop alive (restart with a growing delay after a crash) ----------
  const BASE = 2000, MAX = 300000;
  let child = null, childScript = "", delay = BASE, nextAt = 0, quitting = false, starts = 0;
  function ensure() {
    if (quitting) return;
    const s = script();
    if (child) { if (s !== childScript) { try { child.kill(); } catch (e) {} } return; } // project moved or removed
    if (!s || Date.now() < nextAt) return;
    let p; try { p = cp.spawn(process.execPath, [s, "loop"], { cwd: path.dirname(s), windowsHide: true, env: env(), stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { nextAt = Date.now() + delay; delay = Math.min(delay * 2, MAX); return; }
    child = p; childScript = s; starts++;
    const t0 = Date.now(); let buf = "", gone = false;
    p.stdout.on("data", (d) => {
      buf += d; let i;
      while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(line); if (m && m.t === "state" && FLOORS.includes(m.floor)) send("trade", { floor: m.floor }); } catch (e) {} }
      if (buf.length > 65536) buf = "";
    });
    p.stderr.on("data", () => {});
    const end = () => {
      if (gone) return; gone = true; if (child === p) child = null;
      if (Date.now() - t0 > 60000) delay = BASE;
      nextAt = Date.now() + delay; delay = Math.min(delay * 2, MAX);
      for (const floor of FLOORS) send("trade", { floor });
    };
    p.on("error", end); p.on("exit", end);
  }
  function stop() { quitting = true; if (child) { try { child.kill(); } catch (e) {} child = null; } }

  // ---------- reading: never throws, and everything handed to the page is type-checked ----------
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
  const str = (v, n = 300) => (typeof v === "string" ? v.slice(0, n) : typeof v === "number" && isFinite(v) ? String(v) : "");
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
  const arr = (v) => (Array.isArray(v) ? v : []);
  const list = (v, n) => arr(v).filter((x) => typeof x === "string" && x).slice(0, n).map((x) => x.slice(0, 300));
  const tm = (v) => (typeof v === "number" && isFinite(v) ? (v < 1e12 ? v * 1000 : v) : typeof v === "string" ? v.slice(0, 40) : null); // a time: ms, seconds or text
  const ticker = (v) => (typeof v === "string" && TICKER.test(v) ? v : "");
  const market = (v) => (v === "open" || v === "closed" ? v : "");
  function readText(f, tail) {
    const size = fs.statSync(f).size, max = 2 * 1024 * 1024;
    if (size <= max) return fs.readFileSync(f, "utf8");
    if (!tail) throw new Error("too large");
    const b = Buffer.alloc(max), fd = fs.openSync(f, "r");
    try { fs.readSync(fd, b, 0, max, size - max); } finally { fs.closeSync(fd); }
    const t = b.toString("utf8"); return t.slice(t.indexOf("\n") + 1);
  }
  function cleanState(j) {
    if (!obj(j) || j.v !== 1) return null;
    const idea = obj(j.idea), proof = obj(j.proof), data = obj(j.data);
    return {
      floor: str(j.floor, 8), updatedAt: str(j.updatedAt, 40) || num(j.updatedAt), market: market(j.market),
      stopped: j.stopped === true, stopReason: str(j.stopReason), equity: num(j.equity), startEquity: num(j.startEquity), today: num(j.today), vsSpy: num(j.vsSpy), say: str(j.say, 400),
      desks: arr(j.desks).slice(0, 5).map((d) => ({ id: str(d && d.id, 40), name: str(d && d.name, 40), job: str(d && d.job) })),
      idea: idea ? { id: str(idea.id, 80), ticker: str(idea.ticker, 12), step: typeof idea.step === "number" ? idea.step : str(idea.step, 40), result: str(idea.result, 20) } : null,
      holdings: arr(j.holdings).filter(obj).slice(0, 40).map((h) => ({ ticker: str(h.ticker, 12), plan: str(h.plan, 120), why: str(h.why), bought: str(h.bought, 40), limit: num(h.limit) == null ? str(h.limit, 80) : h.limit, pnl: num(h.pnl), cost: num(h.cost), qty: num(h.qty), entry: num(h.entry), last: num(h.last), stop: num(h.stop), target: num(h.target) })),
      proof: proof && num(proof.days) != null ? { days: Math.max(0, proof.days), need: num(proof.need) || 60, trades: Math.max(0, num(proof.trades) || 0), needTrades: Math.max(0, num(proof.needTrades) || 0), ahead: proof.ahead === true } : null,
      data: data ? { ok: data.ok !== false, note: str(data.note), asOf: str(data.asOf, 40) } : null,
    };
  }
  function extras(x) { // the facts a watched stock and a queue item share
    const p = obj(x.plan), t = obj(x.tester);
    return {
      for: list(x.for, 8), against: list(x.against, 8), filings: str(x.filings, 600),
      mirror: typeof x.mirror === "string" ? x.mirror.slice(0, 400) : "",
      plan: p && num(p.entry) != null && num(p.stop) != null ? { entry: p.entry, stop: p.stop, target: num(p.target), dollars: num(p.dollars), maxLoss: num(p.maxLoss) } : null,
      tester: t && num(t.cases) != null ? { cases: t.cases, wonPct: num(t.wonPct), avg: num(t.avg) } : null,
    };
  }
  function cleanWatch(j) {
    if (!obj(j) || j.v !== 1 || !Array.isArray(j.stocks)) return null;
    return { updatedAt: tm(j.updatedAt), market: market(j.market), stocks: j.stocks.filter((x) => obj(x) && ticker(x.ticker)).slice(0, 300).map((x) => Object.assign({
      ticker: x.ticker, name: str(x.name, 80), group: str(x.group, 40), price: num(x.price), changePct: num(x.changePct), asOf: tm(x.asOf), status: WATCH.includes(x.status) ? x.status : "watching",
      note: str(x.note, 300), near: Math.max(0, Math.min(1, num(x.near) || 0)), checks: arr(x.checks).filter(obj).slice(0, 14).map((c) => ({ label: str(c.label, 160), ok: typeof c.ok === "boolean" ? c.ok : null, value: str(c.value, 80) })),
      score: obj(x.score) && num(x.score.bull) != null && num(x.score.bear) != null ? { bull: x.score.bull, bear: x.score.bear } : null,
      spark: arr(x.spark).filter((v) => num(v) != null).slice(-60),
    }, extras(x))) };
  }
  function cleanQueue(j) {
    if (!obj(j) || j.v !== 1 || !Array.isArray(j.items)) return null;
    return { updatedAt: tm(j.updatedAt), items: j.items.filter((x) => obj(x) && typeof x.id === "string" && ID.test(x.id) && ticker(x.ticker) && x.side === "buy" && QUEUE.includes(x.status)).slice(-100).map((x) => Object.assign({
      id: x.id, ticker: x.ticker, name: str(x.name, 80), status: x.status, createdAt: tm(x.createdAt), expiresAt: tm(x.expiresAt), answeredAt: tm(x.answeredAt),
      source: x.source === "mirror" ? "mirror" : "", reason: str(x.reason), why: str(x.why), priceThen: num(x.priceThen), priceNow: num(x.priceNow),
    }, extras(x))) };
  }
  const cleanTrades = (j) => (Array.isArray(j) ? j.filter((t) => obj(t) && ticker(t.ticker) && num(t.pnl) != null).slice(-60).reverse().map((t) => ({ ticker: t.ticker, pnl: t.pnl, entry: num(t.entry), exit: num(t.exit), exitTs: tm(t.exitTs), reason: str(t.reason, 80) })) : null);
  // the Congress mirror (long floor): its own paper money, shown apart. A list an older engine never writes stays null.
  function cleanMirror(j) {
    if (!obj(j) || j.v !== 1 || !obj(j.source)) return null;
    const rows = (v, n) => arr(v).filter((x) => obj(x) && ticker(x.ticker)).slice(0, n);
    const filing = (r) => ({ member: str(r.member, 80), chamber: str(r.chamber, 20), side: str(r.side, 12), amount: str(r.amount, 60), traded: str(r.traded, 40), published: str(r.published, 40) });
    return {
      updatedAt: tm(j.updatedAt), equity: num(j.equity), startEquity: num(j.startEquity), vsSpy: num(j.vsSpy), source: { ok: j.source.ok === true, note: str(j.source.note, 300), asOf: tm(j.source.asOf) },
      holdings: rows(j.holdings, 10).map((h) => ({ ticker: h.ticker, why: str(h.why), bought: str(h.bought, 40), newestFiling: str(h.newestFiling, 40), pnl: num(h.pnl), cost: num(h.cost), qty: num(h.qty), entry: num(h.entry), last: num(h.last), stop: num(h.stop), members: list(h.members, 30) })),
      signals: rows(j.signals, 100).map((s) => ({ ticker: s.ticker, name: str(s.name, 80), buyers: num(s.buyers), sellers: num(s.sellers), newestTrade: str(s.newestTrade, 40), newestFiling: str(s.newestFiling, 40), delayDays: num(s.delayDays), status: str(s.status, 20), note: str(s.note, 300), need: str(s.need, 200), members: arr(s.members).filter((m) => obj(m) && typeof m.member === "string" && m.member).slice(0, 30).map(filing) })),
      recent: rows(j.recent, 100).map((r) => Object.assign({ ticker: r.ticker }, filing(r))),
      decisions: Array.isArray(j.decisions) ? j.decisions.filter((x) => obj(x) && ticker(x.ticker) && ACTIONS.includes(x.action)).slice(-100).map((x) => ({ ts: tm(x.ts), ticker: x.ticker, name: str(x.name, 80), action: x.action, reason: str(x.reason) })) : null,
      equityLine: Array.isArray(j.equityLine) ? j.equityLine.filter((p) => obj(p) && /^\d{4}-\d{2}-\d{2}/.test(str(p.d)) && num(p.mirror) != null && num(p.spy) != null).slice(-1500).map((p) => ({ d: p.d.slice(0, 10), mirror: p.mirror, spy: p.spy })) : null,
      influence: Array.isArray(j.influence) ? rows(j.influence, 300).filter((x) => EFFECTS.includes(x.effect)).map((x) => ({ ticker: x.ticker, name: str(x.name, 80), buys: num(x.buys), sells: num(x.sells), effect: x.effect, points: num(x.points), bull: num(x.bull), bear: num(x.bear), decision: str(x.decision, 200), changed: typeof x.changed === "boolean" ? x.changed : null, text: str(x.text, 400) })) : null,
      influenceNote: str(j.influenceNote, 300),
    };
  }
  // the strength test (long floor): its own paper money again. Not the file's shape = it can't be read.
  const date = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  function cleanStrength(j) {
    if (!obj(j) || j.v !== 1 || !obj(j.source) || !Array.isArray(j.holdings) || !Array.isArray(j.ranks)) return null;
    const rows = (v, n) => v.filter((x) => obj(x) && ticker(x.ticker)).slice(0, n);
    return {
      updatedAt: tm(j.updatedAt), asOf: date(j.asOf), nextCheck: date(j.nextCheck), late: j.late === true, note: str(j.note, 300),
      equity: num(j.equity), startEquity: num(j.startEquity), vsSpy: num(j.vsSpy), dividends: num(j.dividends),
      source: { ok: j.source.ok === true, note: str(j.source.note, 300), asOf: date(j.source.asOf) },
      holdings: rows(j.holdings, 12).map((h) => ({ ticker: h.ticker, name: str(h.name, 80), why: str(h.why), note: str(h.note), bought: date(h.bought), pnl: num(h.pnl), entry: num(h.entry), last: num(h.last), dividends: num(h.dividends) })),
      ranks: rows(j.ranks, 30).filter((x) => Number.isInteger(x.rank) && x.rank > 0 && x.rank <= 999 && PLACES.includes(x.status)).map((x) => ({ ticker: x.ticker, name: str(x.name, 80), rank: x.rank, return12: num(x.return12), status: x.status, why: str(x.why) })),
      actions: rows(arr(j.actions).filter((x) => obj(x) && ACTIONS.includes(x.action)).slice(-100), 100).map((x) => ({ ts: tm(x.ts), ticker: x.ticker, action: x.action, reason: str(x.reason) })),
      equityLine: arr(j.equityLine).filter((p) => obj(p) && date(p.d) && num(p.strength) != null && num(p.spy) != null).slice(-1500).map((p) => ({ d: p.d, strength: p.strength, spy: p.spy })),
    };
  }
  const last = {}; // last good state per file path, so one bad read does not blank the screen
  function read(floor) {
    const d = tradeDir(), out = { floor, project: !!d, engine: !!script(), running: !!child, state: null, events: [], equity: [], watch: null, queue: null, trades: [], mirror: null, strength: null, bad: [] };
    if (!d) return out;
    const at = (n) => path.join(d, "data", floor, n);
    const load = (name, fn, tail) => {
      const f = at(name); if (!isFile(f)) { delete last[f]; return undefined; }
      try { const v = fn(readText(f, tail)); if (v == null) throw new Error("bad shape"); last[f] = v; return v; }
      catch (e) { out.bad.push(name); return last[f]; }
    };
    out.state = load("state.json", (t) => cleanState(JSON.parse(t))) || null;
    out.events = load("events.jsonl", (t) => t.split("\n").slice(-2000).map((l) => {
      try { const e = JSON.parse(l); if (!obj(e)) return null; return { ts: str(e.ts, 40) || num(e.ts), ideaId: str(e.ideaId, 80), ticker: str(e.ticker, 12), step: typeof e.step === "number" ? e.step : str(e.step, 40), desk: str(e.desk, 40), text: str(e.text, 400), result: str(e.result, 20) }; } catch (x) { return null; }
    }).filter(Boolean), true) || [];
    out.equity = load("equity.json", (t) => { const j = JSON.parse(t); return Array.isArray(j) ? j.filter((p) => p && /^\d{4}-\d{2}-\d{2}/.test(str(p.d)) && num(p.floor) != null && num(p.spy) != null).slice(-1500).map((p) => ({ d: p.d.slice(0, 10), floor: p.floor, spy: p.spy })) : null; }) || [];
    // an older engine writes none of these three
    out.watch = load("watch.json", (t) => cleanWatch(JSON.parse(t))) || null;
    out.queue = load("queue.json", (t) => cleanQueue(JSON.parse(t))) || null;
    if (floor === "long") out.mirror = load("mirror.json", (t) => cleanMirror(JSON.parse(t))) || null;
    if (floor === "long") out.strength = load("strength.json", (t) => cleanStrength(JSON.parse(t))) || null;
    out.trades = load("trades.json", (t) => cleanTrades(JSON.parse(t))) || [];
    return out;
  }

  // ---------- commands ----------
  const run = (s, args, opts) => new Promise((res) => cp.execFile(process.execPath, [s, ...args], Object.assign({ cwd: path.dirname(s), windowsHide: true, timeout: 15000, env: env() }, opts), (e, so, se) => res({ err: e ? (String(se || so || e.message).trim().split("\n").pop() || "it failed").slice(0, 160) : "", out: String(so || "") })));
  const pause = () => new Promise((done) => setTimeout(done, 200));

  // stop / resume: report success only after state.json agrees
  async function command(cmd, floor) {
    if (!FLOORS.includes(floor)) return { ok: false, err: "Unknown floor" };
    const s = script(); if (!s) return { ok: false, noEngine: true, err: "There is no trading engine here." };
    const { err } = await run(s, [cmd, floor]);
    if (err) return { ok: false, err: "The engine reported: " + err };
    const want = cmd === "stop";
    for (let i = 0; i < 20; i++) {
      try { const st = JSON.parse(readText(path.join(tradeDir(), "data", floor, "state.json"))); if (st && st.stopped === want) { send("trade", { floor }); return { ok: true }; } } catch (e) {}
      await pause();
    }
    send("trade", { floor });
    return { ok: false, err: "The engine ran, but its data file does not confirm it." };
  }

  // answer: Hayden's yes or no. What happened is whatever queue.json says afterwards, never what was asked for.
  const itemOf = (floor, id) => { try { const q = cleanQueue(JSON.parse(readText(path.join(tradeDir(), "data", floor, "queue.json")))); return q && q.items.find((x) => x.id === id); } catch (e) { return null; } };
  const answering = new Set();
  async function answer(floor, id, yn) {
    if (!FLOORS.includes(floor) || typeof id !== "string" || !ID.test(id) || !ANSWERS.includes(yn)) return { ok: false, err: "That answer was not understood." };
    const s = script(); if (!s) return { ok: false, err: "There is no trading engine here, so the answer was not saved." };
    if (!itemOf(floor, id)) return { ok: false, err: "That suggestion is not in the queue any more." };
    const key = floor + "|" + id; if (answering.has(key)) return { ok: false, err: "Still sending the first answer." };
    answering.add(key);
    try {
      const r = await run(s, ["answer", floor, id, yn], { timeout: 30000 });
      let note = ""; try { note = str(JSON.parse(r.out.trim().split("\n").pop()).note, 200); } catch (e) {}
      for (let i = 0; i < (r.err ? 1 : 15); i++) {
        const it = itemOf(floor, id);
        if (it && it.status !== "waiting") return { ok: true, status: it.status, reason: it.reason };
        await pause();
      }
      return { ok: false, err: note || (r.err ? "The engine reported: " + r.err : "The engine ran, but the queue does not show your answer.") };
    } finally { answering.delete(key); send("trade", { floor }); }
  }

  // chart: the engine prints cached bars. Kept here for a minute, at most two engine calls at a time.
  const charts = new Map(), queued = []; let busy = 0;
  const known = (t) => FLOORS.some((f) => { const d = read(f); return [d.watch && d.watch.stocks, d.queue && d.queue.items, d.state && d.state.holdings, d.mirror && d.mirror.holdings, d.mirror && d.mirror.signals, d.mirror && d.mirror.influence, d.strength && d.strength.holdings, d.strength && d.strength.ranks].some((l) => (l || []).some((x) => x.ticker === t)); });
  function cleanChart(t, tf, out) {
    let j; try { j = JSON.parse(out.trim()); } catch (e) { try { j = JSON.parse(out.trim().split("\n").pop()); } catch (x) { return { ok: false, err: "The engine sent no chart." }; } }
    if (!obj(j) || j.ticker !== t || j.tf !== tf || !Array.isArray(j.bars)) return { ok: false, err: str(obj(j) && j.error, 160) || "The engine sent no chart." };
    const avg = Array.isArray(j.avg) && j.avg.length === j.bars.length ? j.avg : null, bars = [], line = [];
    j.bars.forEach((b, i) => { if (!obj(b) || tm(b.t) == null || [b.o, b.h, b.l, b.c].some((v) => num(v) == null)) return; bars.push({ t: tm(b.t), o: b.o, h: b.h, l: b.l, c: b.c, v: num(b.v) }); line.push(avg ? num(avg[i]) : null); });
    return { ok: true, ticker: t, tf, asOf: tm(j.asOf), note: str(j.note, 200), bars: bars.slice(-1200), avg: avg ? line.slice(-1200) : null };
  }
  async function chart(t, tf) {
    if (!ticker(t) || !TFS.includes(tf)) return { ok: false, err: "Unknown stock or range." };
    const s = script(); if (!s) return { ok: false, err: "There is no trading engine here to draw charts." };
    if (!known(t)) return { ok: false, err: "That stock is not on a list." };
    const key = s + "|" + t + "|" + tf, hit = charts.get(key);
    if (hit && Date.now() - hit.at < 60000) return hit.p;
    const p = (async () => {
      while (busy >= 2) await new Promise((done) => queued.push(done));
      busy++;
      try {
        const r = await run(s, ["chart", t, tf], { timeout: 25000, maxBuffer: 4 * 1024 * 1024 });
        return r.err ? { ok: false, err: /usage:/i.test(r.err) ? "This engine can\u2019t draw charts yet." : "The engine could not load this chart. " + r.err } : cleanChart(t, tf, r.out);
      } finally { busy--; const w = queued.shift(); if (w) w(); }
    })();
    charts.set(key, { at: Date.now(), p }); if (charts.size > 80) charts.delete(charts.keys().next().value);
    p.then((v) => { if (!v.ok) charts.delete(key); });
    return p;
  }

  ipcMain.handle("trade-read", (_, floor) => (FLOORS.includes(floor) ? read(floor) : null));
  ipcMain.handle("trade-stop", (_, floor) => command("stop", floor));
  ipcMain.handle("trade-resume", (_, floor) => command("resume", floor));
  ipcMain.handle("trade-answer", (_, a) => { const q = obj(a) || {}; return answer(q.floor, q.id, q.answer); });
  ipcMain.handle("trade-chart", (_, a) => { const q = obj(a) || {}; return chart(q.ticker, q.tf); });

  // watch by modification time: covers a loop started elsewhere and a project that appears later
  const seen = {};
  const tick = () => {
    ensure();
    const d = tradeDir();
    for (const floor of FLOORS) {
      const sig = d ? FILES.map((n) => { try { const s = fs.statSync(path.join(d, "data", floor, n)); return s.mtimeMs + ":" + s.size; } catch (e) { return "-"; } }).join("|") : "none";
      if (seen[floor] !== undefined && seen[floor] !== sig) send("trade", { floor });
      seen[floor] = sig;
    }
  };
  tick(); const timer = setInterval(tick, 2000);
  app.on("before-quit", stop); app.on("will-quit", () => { clearInterval(timer); stop(); });
  process.on("exit", stop); // app.exit() skips the quit events
  return { stop, info: () => ({ running: !!child, starts, pid: child && child.pid }) };
};
