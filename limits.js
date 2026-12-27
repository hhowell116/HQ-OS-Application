// Keeps Claude's work from taking over the PC. Every chat process joins one Windows job object with a hard CPU cap and a
// memory cap; whatever it starts (tests, builds, agents) joins the same job automatically, so the caps cover all chats together.
// The caps are a share of the whole PC. Other programs are not touched. settings.maxCpu / settings.maxRam change them (percent, 0 = off).
const os = require("os");
const { runScript } = require("./ps-script.js");

const DEF = { cpu: 70, ram: 40 };
const pct = (v, d) => { const n = v === undefined || v === null || v === "" ? d : Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : d; };
// scripts/limits.ps1 holds the job handle and reads one process id per line. It answers "ready", then "ok <pid>" or "err <pid> <code>".

class Limits {
  constructor(getSettings, log) { this.getSettings = getSettings || (() => ({})); this.log = log || (() => {}); this.proc = null; this.wait = new Map(); this.fails = 0; }
  caps() { const s = this.getSettings() || {}; return { cpu: pct(s.maxCpu, DEF.cpu), ram: pct(s.maxRam, DEF.ram) }; }
  start() {
    if (this.proc || process.platform !== "win32" || this.fails > 2) return;
    const { cpu, ram } = this.caps(); if (!cpu && !ram) return;
    let p; try { p = runScript("limits.ps1", ["-Cpu", String(cpu), "-RamBytes", String(Math.floor((os.totalmem() * ram) / 100))]); } catch (e) { this.fails = 9; return; }
    this.proc = p; let buf = "";
    p.stdin.on("error", () => {});
    p.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const [k, pid, code] = buf.slice(0, i).trim().split(" "); buf = buf.slice(i + 1);
      if (k === "ready") { this.fails = 0; this.log("limits on: cpu " + cpu + "% ram " + ram + "%"); } else if (k === "ok" || k === "err") { if (k === "err") this.log("limits: pid " + pid + " error " + code); const w = this.wait.get(+pid); this.wait.delete(+pid); if (w) w(k === "ok"); } } });
    const gone = (why) => { if (this.proc !== p) return; this.proc = null; this.fails++; this.log("limits helper stopped: " + why); for (const w of this.wait.values()) w(false); this.wait.clear(); };
    p.on("error", (e) => gone(e.message)); p.on("exit", (c) => gone("code " + c));
  }
  // Resolves true once the process is capped. Low priority is set first: it is instant, children inherit it, and it still helps if the job is not allowed on this PC.
  add(pid) {
    if (!pid) return Promise.resolve(false);
    try { os.setPriority(pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) {}
    this.start(); if (!this.proc) return Promise.resolve(false);
    return new Promise((res) => { this.wait.set(pid, res); this.proc.stdin.write(pid + "\n"); });
  }
  stop() { const p = this.proc; this.proc = null; if (p) try { p.stdin.end(); } catch (e) {} }
}

module.exports = { Limits };
