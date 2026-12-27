// Keeps Claude's work from taking over the PC. Every chat process joins one Windows job object with a hard CPU cap and a
// memory cap; whatever it starts (tests, builds, agents) joins the same job automatically, so the caps cover all chats together.
// The caps are a share of the whole PC. Other programs are not touched. settings.maxCpu / settings.maxRam change them (percent, 0 = off).
const os = require("os");
const { spawn } = require("child_process");

const DEF = { cpu: 70, ram: 40 };
const pct = (v, d) => { const n = v === undefined || v === null || v === "" ? d : Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : d; };
// PowerShell holds the job handle and reads one process id per line. It answers "ready", then "ok <pid>" or "err <pid> <code>".
const script = (cpu, ramBytes) => `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class HqJob {
  [StructLayout(LayoutKind.Sequential)] struct Cpu { public uint Flags; public uint Rate; }
  [StructLayout(LayoutKind.Sequential)] struct Ext {
    public long PerProcessTime, PerJobTime; public uint LimitFlags; public UIntPtr MinWs, MaxWs; public uint ActiveProcesses; public UIntPtr Affinity; public uint Priority, Scheduling;
    public ulong R1, R2, R3, R4, R5, R6; public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob; }
  [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string n);
  [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr j, int c, ref Cpu i, int l);
  [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr j, int c, ref Ext i, int l);
  [DllImport("kernel32", SetLastError = true)] static extern IntPtr OpenProcess(uint a, bool i, int p);
  [DllImport("kernel32", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr j, IntPtr p);
  [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
  static IntPtr job; static uint cpuCap; static ulong ramCap;
  static void Check(bool ok) { if (!ok) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
  public static void Init(uint cpu, ulong ram) { cpuCap = cpu; ramCap = ram; job = Make(cpu, ram); }
  static IntPtr Make(uint cpu, ulong ram) {
    var job = CreateJobObject(IntPtr.Zero, null); Check(job != IntPtr.Zero);
    if (cpu > 0) { var c = new Cpu { Flags = 5, Rate = cpu * 100 }; Check(SetInformationJobObject(job, 15, ref c, Marshal.SizeOf(c))); }
    if (ram > 0) { var e = new Ext { LimitFlags = 0x200, JobMemory = (UIntPtr)ram }; Check(SetInformationJobObject(job, 9, ref e, Marshal.SizeOf(e))); }
    return job;
  }
  public static int Add(int pid) {
    var p = OpenProcess(0x0101, false, pid); if (p == IntPtr.Zero) return Marshal.GetLastWin32Error();
    int r = AssignProcessToJobObject(job, p) ? 0 : Marshal.GetLastWin32Error();
    // 5 = Claude already made its own job (it was added too late to share ours): give it a separate one with the same caps.
    if (r == 5) { var own = Make(cpuCap, ramCap); r = AssignProcessToJobObject(own, p) ? 0 : Marshal.GetLastWin32Error(); CloseHandle(own); }
    CloseHandle(p); return r;
  }
}
'@
[HqJob]::Init(${cpu}, ${ramBytes})
[Console]::Out.WriteLine('ready')
while ($null -ne ($l = [Console]::In.ReadLine())) { $n = 0; if ([int]::TryParse($l, [ref]$n)) { $r = [HqJob]::Add($n); if ($r) { [Console]::Out.WriteLine("err $n $r") } else { [Console]::Out.WriteLine("ok $n") } } }
`;

class Limits {
  constructor(getSettings, log) { this.getSettings = getSettings || (() => ({})); this.log = log || (() => {}); this.proc = null; this.wait = new Map(); this.fails = 0; }
  caps() { const s = this.getSettings() || {}; return { cpu: pct(s.maxCpu, DEF.cpu), ram: pct(s.maxRam, DEF.ram) }; }
  start() {
    if (this.proc || process.platform !== "win32" || this.fails > 2) return;
    const { cpu, ram } = this.caps(); if (!cpu && !ram) return;
    const enc = Buffer.from(script(cpu, Math.floor((os.totalmem() * ram) / 100)), "utf16le").toString("base64");
    let p; try { p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", enc], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }); } catch (e) { this.fails = 9; return; }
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
