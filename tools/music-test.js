// The song bar: reads title and cover from Windows and sends play/pause, next and back. Uses its own silent player, never your music. Run: electron tools/music-test.js reader | bar [outDir for screenshots]
const { app, BrowserWindow } = require("electron"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const ID = "HQOS.MusicTest", part = process.argv[2], out = process.argv[3], tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hqmusic-")); app.setPath("userData", path.join(tmp, "ud")); app.setAppUserModelId(ID);
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
const { NowPlaying } = require("../system.js"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (n, v, x) => { console.log((v ? "ok   " : "FAIL ") + n + (v || x === undefined ? "" : " " + JSON.stringify(x))); if (!v) fails++; };
const until = async (f, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(150); } return false; };
const PAGE = `<canvas id=c width=256 height=256></canvas><script>
const n=8000*30,b=new DataView(new ArrayBuffer(44+n*2)),w=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));w(0,"RIFF");b.setUint32(4,36+n*2,true);w(8,"WAVEfmt ");b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,8000,true);b.setUint32(28,16000,true);b.setUint16(32,2,true);b.setUint16(34,16,true);w(36,"data");b.setUint32(40,n*2,true);
const a=new Audio(URL.createObjectURL(new Blob([b],{type:"audio/wav"})));a.loop=true;let i=0;window.log=[];const x=c.getContext("2d");x.fillStyle="#d33";x.fillRect(0,0,256,256);
const M=navigator.mediaSession,set=()=>M.metadata=new MediaMetadata({title:"Tëst Song "+i,artist:"Nobody",artwork:[{src:c.toDataURL("image/png"),sizes:"256x256",type:"image/png"}]});
M.setActionHandler("nexttrack",()=>{i++;log.push("next");set()});M.setActionHandler("previoustrack",()=>{i--;log.push("prev");set()});M.setActionHandler("play",()=>a.play());M.setActionHandler("pause",()=>a.pause());window.go=()=>a.play().then(set);window.paused=()=>a.paused;
</script>`;
app.on("window-all-closed", () => {});
async function reader() {
    fs.writeFileSync(path.join(tmp, "p.html"), PAGE); const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } }); await w.loadFile(path.join(tmp, "p.html")); const ev = (c) => w.webContents.executeJavaScript(c, true);
    await ev("go()"); let m = null, n = 0; const now = new NowPlaying((d) => { m = d; n++; }, ["-App", ID]); now.start(); const proc = now.proc;
    ok("title and artist", await until(() => m && m.title === "Tëst Song 0" && m.artist === "Nobody" && m.playing), m);
    ok("cover", await until(() => m && /^data:image\/(png|jpeg);base64,.{50}/.test(m.cover)), m && m.cover);
    now.control("next"); ok("skip", await until(() => m && m.title === "Tëst Song 1"), m && m.title);
    now.control("prev"); ok("back", await until(() => m && m.title === "Tëst Song 0"), m && m.title);
    now.control("toggle"); ok("pause", (await until(() => m && !m.playing)) && (await ev("paused()"))); now.control("toggle"); ok("play", (await until(() => m && m.playing)) && !(await ev("paused()")));
    now.control("format c:"); ok("only the three commands get through", (await ev("log.join()")) === "next,prev");
    await sleep(2500); const n0 = n, cpu = () => +execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${proc.pid}).CPU`]), c0 = cpu(); await sleep(8000); const used = (cpu() - c0) / 8;
    ok("quiet when nothing changes", n === n0, n - n0); ok("light: under 3% of one core", used < 0.03, used); console.log("     " + (used * 100).toFixed(1) + "% of one core");
    now.stop(); ok("script ends when HQ OS closes", await until(() => proc.exitCode !== null, 4000)); w.destroy();
}
async function bar() {
    await until(() => BrowserWindow.getAllWindows().length); await sleep(4500); const W = BrowserWindow.getAllWindows()[0]; W.setSize(1600, 950); const E = (c) => W.webContents.executeJavaScript(c, true);
    await E("try{setView&&setView('hq')}catch(e){}"); W.webContents.sendInputEvent({ type: "keyDown", keyCode: "F1" }); await sleep(900);
    W.webContents.send("music", { title: "A Fairly Long Song Title To Check The Width Of The Bar", artist: "Some Artist", playing: true, app: "Spotify", next: true, prev: false, cover: "" });
    await E(`document.querySelector("#viz").classList.add("on");document.querySelector("#core-wrap").classList.add("viz-on")`); await sleep(700);
    const box = () => E(`(()=>{const r=(s)=>{const q=document.querySelector(s).getBoundingClientRect();return{t:q.top,b:q.bottom,l:q.left,r:q.right,h:q.height}};return{m:r("#music"),v:r("#viz"),g:r(".core-label"),small:document.querySelector("#core-wrap").classList.contains("small")}})()`);
    const shot = async (f) => { if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, f), (await W.webContents.capturePage()).toPNG()); } };
    for (const small of [false, true]) {
      await E(`document.querySelector("#core-wrap").classList.toggle("small",${small})`); await sleep(500); const b = await box(), tag = small ? "chat open" : "chat closed";
      ok(tag + ": bar sits right above the wave", b.m.h > 20 && b.m.b <= b.v.t + 1 && b.v.t - b.m.b < 30, b); if (!small) ok(tag + ": greeting is clear of the bar", b.g.b <= b.m.t + 1, b); await shot("music-" + (small ? "small" : "big") + ".png");
    }
    await E(`document.querySelectorAll(".music .mc button").forEach(b=>b.click())`); await sleep(300); ok("buttons send play/pause and next; back is off when the player has none", sent.join() === "toggle,next", sent);
    W.webContents.send("music", null); await sleep(200); ok("hidden when nothing plays", await E(`document.querySelector("#music").classList.contains("hidden")`));
}
const setup = () => { const root = path.join(tmp, "Projects"); fs.mkdirSync(path.join(root, "Alpha", "Notes"), { recursive: true }); fs.mkdirSync(app.getPath("userData"), { recursive: true }); fs.writeFileSync(path.join(app.getPath("userData"), "settings.json"), JSON.stringify({ projectsRoot: root, music: false, audio: false }));
  NowPlaying.prototype.start = () => {}; NowPlaying.prototype.control = (c) => sent.push(c); require("../data.js").scanAgents = async () => []; require("../main.js"); };
const sent = []; if (part === "bar") setup(); // the app must load before Electron is ready
app.whenReady().then(async () => { try { await (part === "bar" ? bar() : reader()); } catch (e) { fails++; console.log("FAIL exception " + (e && e.stack)); } console.log("fails", fails); app.exit(fails ? 1 : 0); });
