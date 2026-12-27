// System vitals (CPU, RAM, Claude processes) and Windows "now playing" (scripts/nowplaying.ps1).
const os = require("os"), fs = require("fs"), path = require("path");
const { execFile } = require("child_process"), { runScript } = require("./ps-script.js");

// ---------- vitals ----------
let prevCpu = null;
function cpuPct() {
  const t = os.cpus().reduce((a, c) => { const tot = Object.values(c.times).reduce((x, y) => x + y, 0); a.idle += c.times.idle; a.tot += tot; return a; }, { idle: 0, tot: 0 });
  const p = prevCpu; prevCpu = t; if (!p) return 0;
  const dt = t.tot - p.tot; return dt > 0 ? Math.max(0, Math.min(100, 100 * (1 - (t.idle - p.idle) / dt))) : 0;
}
let claudeProcs = 0, claudeMem = 0, procAt = 0;
function countClaude() {
  if (Date.now() - procAt < 10000) return; procAt = Date.now();
  execFile("tasklist", ["/FI", "IMAGENAME eq claude.exe", "/FO", "CSV", "/NH"], { windowsHide: true, timeout: 5000 }, (err, out) => {
    if (err) return; const rows = out.split(/\r?\n/).filter((l) => /^"claude\.exe"/i.test(l));
    claudeProcs = rows.length; claudeMem = rows.reduce((a, l) => a + (parseInt((l.split('","')[4] || "").replace(/[^\d]/g, ""), 10) || 0), 0) / 1024;
  });
}
function vitals() {
  countClaude();
  const tot = os.totalmem(), free = os.freemem();
  return { cpu: Math.round(cpuPct()), ram: Math.round((100 * (tot - free)) / tot), ramUsed: (tot - free) / 1073741824, ramTot: tot / 1073741824, cores: os.cpus().length, claude: claudeProcs, claudeMem: Math.round(claudeMem), uptime: os.uptime() };
}

// ---------- now playing ----------
class NowPlaying {
  constructor(onData, args = []) { this.onData = onData; this.args = args; this.proc = null; this.failAt = 0; }
  start() {
    if (this.proc || process.platform !== "win32" || Date.now() - this.failAt < 60000) return;
    const p = this.proc = runScript("nowplaying.ps1", this.args); let buf = ""; p.stdout.setEncoding("utf8"); p.stdin.on("error", () => {});
    p.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l.startsWith("{") && this.proc === p) { try { this.handle(JSON.parse(l)); } catch (e) {} } } });
    const dead = () => { if (this.proc === p) { this.proc = null; this.failAt = Date.now(); this.onData(null); } };
    p.on("exit", dead); p.on("error", dead);
  }
  // Closing its input ends the script.
  stop() { const p = this.proc; this.proc = null; if (p) try { p.stdin.end(); } catch (e) {} }
  handle(d) {
    if (d.none || !d.title) return this.onData(null);
    const cover = d.cover ? "data:image/" + (d.cover.startsWith("iVBOR") ? "png" : "jpeg") + ";base64," + d.cover : "";
    this.onData({ title: d.title, artist: d.artist || "", playing: !!d.playing, app: appName(d.app), next: d.next !== false, prev: d.prev !== false, cover });
  }
  control(cmd) { if (!["next", "prev", "toggle"].includes(cmd)) return; this.start(); if (this.proc) this.proc.stdin.write(cmd + "\n"); }
}
function appName(id) { const a = String(id || "").split("!").pop().replace(/\.exe$/i, ""); return /spotify/i.test(a) ? "Spotify" : /msedge/i.test(a) ? "Edge" : /chrome/i.test(a) ? "Chrome" : /brave/i.test(a) ? "Browser" : /firefox/i.test(a) ? "Firefox" : /zune|music/i.test(a) ? "Media Player" : a.charAt(0).toUpperCase() + a.slice(1); }

module.exports = { vitals, NowPlaying };
