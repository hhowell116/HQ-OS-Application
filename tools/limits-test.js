// Proves the CPU and memory caps with a dummy load that is capped before it starts. Low caps keep the test itself light. Run: node tools/limits-test.js
// Run from a chat that is already capped, the CPU share comes out lower: Windows applies a nested cap as a share of the outer one.
const os = require("os"), { spawn } = require("child_process"), { Limits } = require("../limits.js");
let fails = 0; const ok = (n, v, x) => { console.log((v ? "ok   " : "FAIL ") + n + (x === undefined ? "" : " (" + x + ")")); if (!v) fails++; };
const say = (m) => console.log("     " + m), RUN = 5000, cores = os.cpus().length;
// Each load program waits for "go", then: BUSY starts one busy child per core (children must inherit the cap) and adds up the CPU time they really got.
const BUSY = `process.stdin.once("data",()=>{const c=require("child_process");let sum=0,left=${cores};for(let i=0;i<${cores};i++){let o="";const k=c.spawn(process.execPath,["-e","const t=Date.now();while(Date.now()-t<${RUN});const u=process.cpuUsage();console.log((u.user+u.system)/1000)"]);k.stdout.on("data",d=>o+=d);k.on("close",()=>{sum+=+o||0;if(!--left){console.log(sum);process.exit()}})}})`;
const MEM = `process.stdin.once("data",()=>{const a=[];try{for(let i=0;i<40;i++)a.push(Buffer.alloc(100*1048576,1));console.log("got "+a.length)}catch(e){console.log("stopped "+a.length)}process.exit()})`;
async function load(L, code) {
  const p = spawn(process.execPath, ["-e", code]); let out = ""; p.stdout.on("data", (d) => (out += d)); const done = new Promise((r) => p.on("close", r));
  const joined = await L.add(p.pid); p.stdin.write("go\n"); await done; return { joined, out: out.trim() };
}
(async () => {
  const L = new Limits(() => ({ maxCpu: 25, maxRam: 0 }), say), M = new Limits(() => ({ maxCpu: 0, maxRam: 5 }), say);
  const b = await load(L, BUSY), used = Math.round((100 * +b.out) / (RUN * cores));
  ok("process joins the capped group", b.joined);
  ok("full load on every core stays at or under the 25% cap", used > 3 && used <= 29, used + "% used");
  const m = await load(M, MEM); ok("a program asking for 4 GB is stopped at the cap", m.joined && !/got/.test(m.out), m.out || "ended");
  ok("bad process id fails cleanly", (await L.add(99999999)) === false);
  const off = new Limits(() => ({ maxCpu: 0, maxRam: 0 })); ok("0 turns it off", (await off.add(process.pid)) === false && !off.proc);
  L.stop(); M.stop(); console.log("fails", fails); process.exit(fails ? 1 : 0);
})();
