// Deleting and reordering projects, against a TEMP projects root. The Recycle Bin and the question are stubbed unless REAL_BIN=1.
// Run: node_modules/electron/dist/electron.exe tools/projects-test.js
const { app, BrowserWindow, dialog, shell } = require("electron"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hqos-del-")), root = path.join(tmp, "Projects");
for (const n of ["Alpha", "Beta", "Gamma", "Delta", "Busy One", "Trade"]) { fs.mkdirSync(path.join(root, n, "Notes"), { recursive: true }); fs.writeFileSync(path.join(root, n, "Notes", n + " To-Do.md"), "# " + n + " To-Do\n\n## Next\n"); }
const repo = path.join(root, "Gamma", "code"); fs.mkdirSync(repo); execFileSync("git", ["init", "-q", repo]); fs.writeFileSync(path.join(repo, "a.txt"), "x");
fs.writeFileSync(path.join(tmp, "settings.json"), JSON.stringify({ projectsRoot: root, startView: "hq", teamOfferDone: true, last: "alpha", archived: ["delta"] }));
app.setPath("userData", tmp); process.env.HQ_TEST_HIDDEN = "1";
let fails = 0; const ok = (n, v, x) => { console.log((v ? "ok   " : "FAIL ") + n + (v || x === undefined ? "" : " -> " + JSON.stringify(x))); if (!v) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), saved = () => JSON.parse(fs.readFileSync(path.join(tmp, "settings.json"), "utf8")), has = (n) => fs.existsSync(path.join(root, n));
const { Chats } = require("../chat.js"), realBusy = Chats.prototype.busyIn; let lateBusy = false;
Chats.prototype.busyIn = function (f) { return /busy one/i.test(f) || lateBusy ? [{}] : realBusy.call(this, f); };
let asked = [], answer = 1, during = null; dialog.showMessageBox = async (w, o) => { asked.push(o); if (during) during(); return { response: answer }; };
const binned = [], realTrash = shell.trashItem.bind(shell); let locked = false;
const trash = async (p) => { if (locked) throw new Error("in use"); if (process.env.REAL_BIN) await realTrash(p); else fs.renameSync(p, path.join(tmp, "bin-" + path.basename(p))); binned.push(path.basename(p)); };
try { shell.trashItem = trash; } catch (e) {} if (shell.trashItem !== trash) Object.defineProperty(shell, "trashItem", { value: trash });
require("../main.js");
app.whenReady().then(async () => {
  try {
    await sleep(3500); const wc = BrowserWindow.getAllWindows()[0].webContents, ev = (c) => wc.executeJavaScript(c, true), errs = []; wc.on("console-message", (e) => { if (e.level === "error") errs.push(e.message); });
    const names = () => ev(`[...document.querySelectorAll("#projects .proj:not(.archived) .n > span:first-child")].map(e=>e.textContent).join()`), del = (id) => ev(`hq.projectDelete(${JSON.stringify(id)})`);
    const menu = async (name, label) => { await ev(`[...document.querySelectorAll("#projects .proj")].find(e=>e.textContent.includes(${JSON.stringify(name)})).dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:60,clientY:200}))`); const l = await ev(`[...document.querySelectorAll(".projmenu button")].map(b=>b.textContent).join()`); if (label) await ev(`[...document.querySelectorAll(".projmenu button")].find(b=>b.textContent===${JSON.stringify(label)}).click()`); else await ev(`document.querySelector(".projmenu").remove()`); await sleep(500); return l; };
    const drag = (a, b, part, end) => ev(`(async()=>{const c=(n)=>[...document.querySelectorAll("#projects .proj")].find(e=>e.textContent.includes(n)),A=c(${JSON.stringify(a)}),B=c(${JSON.stringify(b)}),r=B.getBoundingClientRect(),dt=new DataTransfer(),y=r.top+r.height*${part},f=(t,el)=>el.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+20,clientY:y}));f("dragstart",A);f("dragover",B);const line=B.className;await loadProjects();const alive=A.isConnected;if(${!end})f("drop",B);f("dragend",A);return [line,alive]})()`);
    ok("starts in name order", (await names()) === "Alpha,Beta,Busy One,Gamma,Trade", await names());
    const d1 = await drag("Gamma", "Alpha", 0.2); await sleep(300);
    ok("drag up: line above, card survives a refresh, lands first", /drop-a/.test(d1[0]) && d1[1] && (await names()) === "Gamma,Alpha,Beta,Busy One,Trade", [d1, await names()]);
    await drag("Gamma", "Beta", 0.8); await sleep(300); ok("drag down lands after", (await names()) === "Alpha,Beta,Gamma,Busy One,Trade", await names());
    await drag("Gamma", "Alpha", 0.2, true); await sleep(200); ok("letting go elsewhere changes nothing", (await names()) === "Alpha,Beta,Gamma,Busy One,Trade");
    ok("menu", (await menu("Beta", "Move up")) === "Rename…,Move up,Move down,Archive,Delete…"); ok("Move up works", (await names()) === "Beta,Alpha,Gamma,Busy One,Trade", await names());
    ok("order is saved and used everywhere", saved().projOrder[0] === "beta" && (await ev(`hq.projects().then(p=>p[0].id)`)) === "beta");
    fs.mkdirSync(path.join(root, "Aaa New", "Notes"), { recursive: true }); await ev("loadProjects()"); ok("a new project goes to the bottom", /,Aaa New$/.test(await names()), await names());
    const rn = await ev(`hq.projectRename({id:"beta",name:"Bravo"})`); await ev("loadProjects()"); ok("rename keeps its place", rn.ok && /^Bravo,Alpha/.test(await names()), await names());

    ok("busy project refused without asking", /still working/.test((await del("busy-one")).err) && !asked.length); ok("unknown and odd ids refused", !(await del("../x")).ok && !(await del(null)).ok && !asked.length);
    const c = await del("alpha"); ok("cancel keeps it; Cancel is the default", c.cancelled && has("Alpha") && asked[0].defaultId === 1 && asked[0].cancelId === 1 && !/NOT ON GITHUB/.test(asked[0].detail));
    await del("gamma"); ok("warns about work not on GitHub", /NOT ON GITHUB YET: code: 1 changed file/.test(asked[1].detail), asked[1].detail);
    answer = 0; during = () => { lateBusy = true; }; const l = await del("alpha"); during = null; lateBusy = false; ok("work started while asking: refused", /still working/.test(l.err) && has("Alpha"), l);
    locked = true; const k = await del("alpha"); locked = false; ok("locked folder: clear message, nothing lost", /Close it/.test(k.err) && has("Alpha") && /Alpha/.test(await names()));
    await ev(`selectProject("alpha")`); await menu("Alpha", "Delete…"); await sleep(900);
    ok("delete from the menu", !has("Alpha") && binned.join() === "Alpha" && !/Alpha/.test(await names()) && !saved().projOrder.includes("alpha"), [binned, await names()]);
    ok("moves on to another project", (await ev("S.cur")) === "bravo", await ev("S.cur"));
    await ev("S.showArch=true;renderProjects()"); await menu("Delta", "Delete…"); await sleep(500); ok("archived projects can be deleted too", !has("Delta") && !saved().archived.length);
    if (process.env.REAL_BIN) ok("really in the Recycle Bin", execFileSync("powershell", ["-NoProfile", "-Command", "(New-Object -ComObject Shell.Application).Namespace(10).Items() | % { $_.Name + '|' + $_.ExtendedProperty('System.Recycle.DeletedFrom') }"], { encoding: "utf8" }).includes("Alpha|" + root));
    ok("no console errors", !errs.length, errs.slice(0, 3));
  } catch (e) { fails++; console.log("FAIL exception " + (e && e.stack)); }
  console.log("fails", fails); app.exit(fails ? 1 : 0);
});
