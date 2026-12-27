// Live agents sit in the right panel (in place of the old team board) and stay in view; projects get the whole left panel. Run: electron tools/live-agents-test.js [outDir for screenshots]
const { app, BrowserWindow } = require("electron"), fs = require("fs"), os = require("os"), path = require("path");
const out = process.argv[2], tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hqlive-")), root = path.join(tmp, "Projects"), ud = path.join(tmp, "ud"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
["Fitness", "HQOS", "Health Tracker", "IOS Apps", "Lumen", "Misc", "Trade"].forEach((n) => { const s = n.toLowerCase().replace(/ /g, "-"); fs.mkdirSync(path.join(root, n, "Notes"), { recursive: true }); fs.mkdirSync(path.join(root, n, ".claude", "agents"), { recursive: true }); fs.writeFileSync(path.join(root, n, ".claude", "agents", s + "-helper.md"), "---\nname: " + s + "-helper\ndescription: x\n---\n"); fs.writeFileSync(path.join(root, n, "Notes", n + " To-Do.md"), "# To-Do\n\n## Next\n" + "- [ ] One" + "\n"); });
fs.mkdirSync(ud, { recursive: true }); fs.writeFileSync(path.join(ud, "settings.json"), JSON.stringify({ projectsRoot: root, music: false, audio: false })); app.setPath("userData", ud);
require("../data.js").scanAgents = async () => []; require("../system.js").NowPlaying.prototype.start = () => {}; require("../main.js");
let fails = 0; const ok = (n, v, x) => { console.log((v ? "ok   " : "FAIL ") + n + (v || x === undefined ? "" : " " + JSON.stringify(x))); if (!v) fails++; };
app.whenReady().then(async () => {
  try {
    await sleep(4500); const w = BrowserWindow.getAllWindows()[0], wc = w.webContents, ev = (c) => wc.executeJavaScript(c, true), errs = []; wc.on("console-message", (e) => { if (e.level === "error") errs.push(e.message); });
    const shot = async (f) => { if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, f), (await wc.capturePage()).toPNG()); } };
    const crew = (n) => ev(`renderLive(Array.from({length:${n}},(_,i)=>({id:"a"+i,kind:i%3?"agent":"chat",name:"lumen-builder-"+i,proj:"Lumen",status:"running",start:Date.now()-60000*i,step:"Working on part "+i})))`);
    await ev(`setView("hq");selectProject("fitness")`); await sleep(1200);
    ok("team board is gone, live agents are in the right panel only", await ev(`!/TEAM BOARD/.test(document.body.textContent)&&!!document.querySelector(".right #live-ag")&&!document.querySelector(".left #live-ag")`));
    const long = () => ev(`(()=>{const l=document.querySelector("#p-next");l.textContent="";for(let i=0;i<40;i++){const d=document.createElement("div");d.textContent="Task "+i;l.append(d)}})()`);
    const seen = () => ev(`(()=>{const R=document.querySelector(".right").getBoundingClientRect(),b=document.querySelector(".live-box").getBoundingClientRect(),h=document.querySelector(".live-h").getBoundingClientRect(),q=document.querySelector(".right");return{ok:h.top>=R.top&&b.bottom<=R.bottom+1&&b.height<R.height*.45,scrolls:q.scrollHeight>q.clientHeight+5,b:[b.top,b.bottom],R:[R.top,R.bottom]}})()`);
    for (const [W, H] of [[1920, 1040], [1366, 768]]) {
      w.unmaximize(); await sleep(300); w.setSize(W, H); await sleep(700); await long(); const t = W + "x" + H;
      await crew(3); let s = await seen(); ok(t + ": in view above a long to-do list", s.ok && s.scrolls, s); await ev(`document.querySelector(".right").scrollTop=99999`); await sleep(150); s = await seen(); ok(t + ": in view when scrolled down", s.ok, s);
      ok(t + ": the last list is not covered", await ev(`document.querySelector("#files").getBoundingClientRect().bottom<=document.querySelector(".live-box").getBoundingClientRect().top+1`)); await ev(`document.querySelector(".right").scrollTop=0`);
      await crew(14); s = await seen(); ok(t + ": 14 agents scroll inside their own box", s.ok && (await ev(`(()=>{const l=document.querySelector("#live-ag");return l.scrollHeight>l.clientHeight})()`)), s); await crew(3);
      const p = await ev(`(()=>{const l=document.querySelector("#projects");return{win:innerWidth+"x"+innerHeight,need:[...l.children].reduce((a,c)=>Math.max(a,c.getBoundingClientRect().bottom),0)-l.getBoundingClientRect().top,have:l.clientHeight,n:l.querySelectorAll(".proj").length}})()`); console.log("     projects " + JSON.stringify(p)); if (H > 1000) ok(t + ": all 7 projects fit without scrolling", p.n === 7 && p.need <= p.have, p);
      await shot("live-" + W + ".png");
    }
    await ev(`document.querySelector("#live-ag .la").click()`); await sleep(400); ok("clicking an agent opens the tower", await ev(`!document.querySelector("#tower-view").classList.contains("hidden")`));
    ok("no console errors", !errs.length, errs.slice(0, 3));
  } catch (e) { fails++; console.log("FAIL exception " + (e && e.stack)); }
  console.log("fails", fails); app.exit(fails ? 1 : 0);
});
