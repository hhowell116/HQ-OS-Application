// Trading floor, main-process side: finds <projectsRoot>/Trade, keeps `engine/run.js loop` running, reads the data
// files for the floor screen and runs the stop / resume commands. No Trade project = everything here stays quiet.
// There is deliberately no live-trading call of any kind.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const FLOORS = ["short", "long"], FILES = ["state.json", "events.jsonl", "equity.json"];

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
      floor: str(j.floor, 8), updatedAt: str(j.updatedAt, 40) || num(j.updatedAt), market: j.market === "open" ? "open" : j.market === "closed" ? "closed" : "",
      stopped: j.stopped === true, stopReason: str(j.stopReason), equity: num(j.equity), startEquity: num(j.startEquity), today: num(j.today), vsSpy: num(j.vsSpy), say: str(j.say, 400),
      desks: arr(j.desks).slice(0, 5).map((d) => ({ id: str(d && d.id, 40), name: str(d && d.name, 40), job: str(d && d.job) })),
      idea: idea ? { id: str(idea.id, 80), ticker: str(idea.ticker, 12), step: typeof idea.step === "number" ? idea.step : str(idea.step, 40), result: str(idea.result, 20) } : null,
      holdings: arr(j.holdings).filter(obj).slice(0, 40).map((h) => ({ ticker: str(h.ticker, 12), plan: str(h.plan, 120), why: str(h.why), bought: str(h.bought, 40), limit: num(h.limit) == null ? str(h.limit, 80) : h.limit, pnl: num(h.pnl), cost: num(h.cost), qty: num(h.qty), entry: num(h.entry), last: num(h.last), stop: num(h.stop), target: num(h.target) })),
      proof: proof && num(proof.days) != null ? { days: Math.max(0, proof.days), need: num(proof.need) || 60, trades: Math.max(0, num(proof.trades) || 0), needTrades: Math.max(0, num(proof.needTrades) || 0), ahead: proof.ahead === true } : null,
      data: data ? { ok: data.ok !== false, note: str(data.note), asOf: str(data.asOf, 40) } : null,
    };
  }
  const last = {}; // last good state per file path, so one bad read does not blank the screen
  function read(floor) {
    const d = tradeDir(), out = { floor, project: !!d, engine: !!script(), running: !!child, state: null, events: [], equity: [], bad: [] };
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
    return out;
  }

  // ---------- stop / resume: report success only after state.json agrees ----------
  async function command(cmd, floor) {
    if (!FLOORS.includes(floor)) return { ok: false, err: "Unknown floor" };
    const s = script(); if (!s) return { ok: false, noEngine: true, err: "There is no trading engine here." };
    const err = await new Promise((res) => cp.execFile(process.execPath, [s, cmd, floor], { cwd: path.dirname(s), windowsHide: true, timeout: 15000, env: env() }, (e, so, se) => res(e ? (String(se || so || e.message).trim().split("\n").pop() || "it failed").slice(0, 160) : "")));
    if (err) return { ok: false, err: "The engine reported: " + err };
    const want = cmd === "stop";
    for (let i = 0; i < 20; i++) {
      try { const st = JSON.parse(readText(path.join(tradeDir(), "data", floor, "state.json"))); if (st && st.stopped === want) { send("trade", { floor }); return { ok: true }; } } catch (e) {}
      await new Promise((r) => setTimeout(r, 200));
    }
    send("trade", { floor });
    return { ok: false, err: "The engine ran, but its data file does not confirm it." };
  }

  ipcMain.handle("trade-read", (_, floor) => (FLOORS.includes(floor) ? read(floor) : null));
  ipcMain.handle("trade-stop", (_, floor) => command("stop", floor));
  ipcMain.handle("trade-resume", (_, floor) => command("resume", floor));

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
