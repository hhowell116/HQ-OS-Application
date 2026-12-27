# HQ OS resource limits: keeps Claude's work under a share of this PC's CPU and memory, using a Windows job object.
# It reads one process id per line and answers "ready", then "ok <pid>" or "err <pid> <code>". It ends when HQ OS closes. Started by limits.js.
param([uint32]$Cpu = 0, [uint64]$RamBytes = 0)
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
[HqJob]::Init($Cpu, $RamBytes)
[Console]::Out.WriteLine('ready')
while ($null -ne ($l = [Console]::In.ReadLine())) { $n = 0; if ([int]::TryParse($l, [ref]$n)) { $r = [HqJob]::Add($n); if ($r) { [Console]::Out.WriteLine("err $n $r") } else { [Console]::Out.WriteLine("ok $n") } } }
