// Fixture Trade project for trade-test.js and trade-shots.js: made-up sample data in the engine's file format, plus
// a stand-in engine/run.js (loop, stop, resume). Never used by the app itself.
const fs = require("fs"), path = require("path");

const ENGINE = `const fs = require("fs"), path = require("path");
const data = path.join(__dirname, "..", "data"), [cmd, floor] = process.argv.slice(2);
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
const project = (root, name) => write(path.join(root, name, "Notes", name + " To-Do.md"), "# " + name + " To-Do\n\n## Next\n");
const engine = (root) => write(path.join(root, "Trade", "engine", "run.js"), ENGINE);
function data(root, floor, over) {
  const d = path.join(root, "Trade", "data", floor);
  write(path.join(d, "state.json"), JSON.stringify(state(floor, over))); write(path.join(d, "events.jsonl"), events(floor)); write(path.join(d, "equity.json"), JSON.stringify(equity(floor)));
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
module.exports = { boot, project, engine, data, state, write };
