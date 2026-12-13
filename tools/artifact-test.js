// Artifact pane test + screenshots. Hidden Electron (opacity 0), temp userData and temp projects root. Not part of the app.
// node_modules/electron/dist/electron.exe tools/artifact-test.js <outDir>
const { app, BrowserWindow, nativeImage, net } = require("electron");
const fs = require("fs"), os = require("os"), path = require("path");
const out = process.argv[2] || path.join(__dirname, "shots");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hqos-art-"));
const root = path.join(tmp, "Projects");
const w = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
// sample files
const D = "Demo/Notes/art";
w(D + "/page.html", '<!doctype html><html><head><link rel="stylesheet" href="style.css"><title>Page</title></head><body><h1 id="h">Hello artifact</h1><p id="p">version one</p><img id="im" src="pic.png" width="120"><script src="app.js"></script></body></html>');
w(D + "/style.css", "body{background:rgb(10,40,70);color:#9fe;font-family:sans-serif;padding:20px} h1{color:rgb(255,200,0)}");
w(D + "/app.js", 'document.getElementById("p").setAttribute("data-js","ran");');
w(D + "/note.md", "---\ntitle: x\n---\n# Sample note\n\nSome **bold** text and a link to [[Other Note]].\n\n![pic](pic.png)\n\n- one\n- two\n\n```js\nconst a = 1;\n```\n");
w("Demo/Notes/Other Note.md", "# Other\nback");
w(D + "/data.csv", 'name,qty,note\nwidget,4,"has, comma"\ngadget,9,plain\n');
w(D + "/code.js", "function hi() {\n  return 42;\n}\n");
w(D + "/evil.html", '<!doctype html><body><img id="r" src="https://example.com/x.png"><script>window.__fetchOk="pending";fetch("https://example.com/").then(()=>{document.title="net-ok"}).catch(()=>{document.title="net-blocked"})</script></body>');
w("Demo/Notes/Review/Sample shot.md", '---\ntitle: "Sample shot"\nstatus: "needs-review"\ncreated: "2026-12-12T10:00:00"\n---\nA review sample.\n');
const pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 44>>stream\nBT /F1 24 Tf 40 100 Td (PDF artifact) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R/Size 6>>\n%%EOF";
w(D + "/doc.pdf", pdf);
// wav: 0.5s sine
{ const n = 4000, b = Buffer.alloc(44 + n * 2); b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 6) * 8000), 44 + i * 2); fs.writeFileSync(path.join(root, D, "tone.wav"), b); }
// png 200x120 gradient
{ const W = 200, H = 120, buf = Buffer.alloc(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; buf[i] = 40 + x; buf[i + 1] = 120; buf[i + 2] = 255 - y * 2; buf[i + 3] = 255; } fs.writeFileSync(path.join(root, D, "pic.png"), nativeImage.createFromBitmap(buf, { width: W, height: H }).toPNG()); }
try { const g = path.join(__dirname, "..", "..", "gifs", "asta-demon.mp4"); if (fs.existsSync(g)) fs.copyFileSync(g, path.join(root, D, "clip.mp4")); } catch (e) {}
const real = path.join(process.env.APPDATA, "HQ OS");
let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(real, "settings.json"), "utf8")); } catch (e) {}
s.projectsRoot = root; s.filesOpen = true; s.filesW = 260; s.projects = [{ id: "demo", name: "Demo", folder: path.join(root, "Demo"), review: path.join(root, "Demo", "Notes", "Review"), todo: "", agents: "", daily: "" }]; s.last = "demo"; s.theme = s.theme || "cyan";
fs.writeFileSync(path.join(tmp, "settings.json"), JSON.stringify(s));
app.setPath("userData", tmp);
require("../main.js");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
app.whenReady().then(async () => {
  try {
    await sleep(3000);
    const win = BrowserWindow.getAllWindows()[0]; win.setOpacity(0); win.setIgnoreMouseEvents(true); win.showInactive(); const wc = win.webContents; const ev = (c) => wc.executeJavaScript(c);
    const errs = []; wc.on("console-message", (e) => { const lvl = e.level, msg = e.message; if ((lvl === "error" || lvl === 3) && !/Failed to load resource|ERR_BLOCKED|net::|Content Security Policy/.test(msg)) errs.push(msg); });
    if (win.isMaximized()) win.unmaximize(); win.setBounds({ x: 0, y: 0, width: 1600, height: 900 }); await sleep(1500);
    fs.mkdirSync(out, { recursive: true });
    const shot = async (n) => fs.writeFileSync(path.join(out, n), (await wc.capturePage()).toPNG());
    const frameOf = (re) => wc.mainFrame.framesInSubtree.find((f) => re.test(f.url));
    const P = (n) => path.join(root, D, n);
    await ev(`window.HQView("hq")`); await sleep(800);
    await ev(`document.head.appendChild(Object.assign(document.createElement("style"),{textContent:"*{transition:none!important;animation:none!important}"}))`);
    ok(await ev(`document.getElementById("conwrap") && document.getElementById("conwrap").contains(document.getElementById("console"))`), "console wrapped in #conwrap");
    
    await ev(`S.hideChat=false; renderLog();`); await sleep(300);
    // fake chat messages (decorated like renderMsg does)
    await ev(`(()=>{ const log=document.getElementById("log"); log.textContent="";
      const m = renderMsg({r:"asst", blocks:[{k:"text", text: ${JSON.stringify("I built the page at " + P("page.html") + " and notes in [[Other Note]]. See `" + P("note.md") + "` for details.\n\n```html\n<!doctype html><html><body style=\"background:#123;color:#fd0;font:28px sans-serif\"><h1>Block artifact</h1><button onclick=\"this.textContent='clicked'\">go</button></body></html>\n```\n\n```js\nconst x = 1;\n```\n")}}]});
      log.append(renderMsg({r:"user", text:"show me the page"}), m); })()`);
    await sleep(900);
    ok((await ev(`document.querySelectorAll("#log a.art-link").length`)) >= 3, "paths and [[link]] became links: " + await ev(`document.querySelectorAll("#log a.art-link").length`));
    ok((await ev(`document.querySelectorAll("#log .art-open").length`)) === 1, "html block has 'open as artifact' (js block does not)");
    ok(await ev(`!!document.querySelector("#log a.art-link.wl")`), "[[wiki link]] present");
    const baseH = await ev(`document.getElementById("console").getBoundingClientRect().height`); console.log("console class", await ev(`document.getElementById("console").className + " " + JSON.stringify(document.getElementById("conwrap").getBoundingClientRect())`));
    // 1. open page.html via chat link
    await ev(`document.querySelector('#log a.art-link:not(.wl)').click()`); await sleep(1500);
    ok(await ev(`!document.getElementById("artpane").classList.contains("hidden") && document.querySelectorAll(".ap-tab").length===1`), "pane opened from chat link, 1 tab");
    ok(await ev(`document.querySelector(".ap-frame").getAttribute("sandbox")==="allow-scripts"`), "iframe sandbox=allow-scripts only");
    let fr = frameOf(/hqart:.*page\.html/); ok(!!fr, "html frame loaded from hqart");
    if (fr) {
      ok((await fr.executeJavaScript(`getComputedStyle(document.body).backgroundColor`)) === "rgb(10, 40, 70)", "relative css applied");
      ok((await fr.executeJavaScript(`document.getElementById("im").naturalWidth`)) === 200, "relative image loaded");
      ok((await fr.executeJavaScript(`document.getElementById("p").getAttribute("data-js")`)) === "ran", "relative script ran");
    }
    await shot("art-html-beside-chat.png");
    // live reload
    fs.writeFileSync(P("page.html"), fs.readFileSync(P("page.html"), "utf8").replace("version one", "version TWO")); await sleep(1800);
    fr = frameOf(/hqart:.*page\.html/); ok(fr && (await fr.executeJavaScript(`document.getElementById("p").textContent`)) === "version TWO", "auto reload on file change");
    fs.writeFileSync(P("style.css"), "body{background:rgb(70,10,40)}"); await sleep(1800);
    fr = frameOf(/hqart:.*page\.html/); ok(fr && (await fr.executeJavaScript(`getComputedStyle(document.body).backgroundColor`)) === "rgb(70, 10, 40)", "auto reload on css asset change");
    // view source + reload button
    await ev(`document.querySelectorAll(".ap-b")[1].click()`); await sleep(500);
    ok((await ev(`(document.querySelector(".ap-pre")||{}).textContent||""`)).includes("version TWO"), "view source shows file text");
    await ev(`document.querySelectorAll(".ap-b")[1].click()`); await sleep(400);
    await ev(`document.querySelectorAll(".ap-b")[0].click()`); await sleep(900); ok(!!frameOf(/hqart:.*page\.html/), "reload button re-renders");
    // chat usable
    await ev(`(()=>{const t=document.getElementById("input"); t.focus(); t.value="hello while artifact open"; t.dispatchEvent(new Event("input"));})()`);
    ok(await ev(`(()=>{const t=document.getElementById("input"), r=t.getBoundingClientRect(); return t.value==="hello while artifact open" && r.width>150 && r.height>10 && r.right <= document.getElementById("artpane").getBoundingClientRect().left+1})()`), "chat input usable and left of the pane");
    await ev(`document.getElementById("input").value=""`);
    const cr = await ev(`JSON.stringify([document.getElementById("console").getBoundingClientRect().width, document.getElementById("artpane").getBoundingClientRect().width])`); console.log("widths console/pane", cr);
    // 2. block -> artifact
    await ev(`document.querySelector("#log .art-open").click()`); await sleep(1400);
    ok((await ev(`document.querySelectorAll(".ap-tab").length`)) === 2, "block opened as 2nd tab");
    fr = frameOf(/hqart:.*artifacts/); ok(fr && (await fr.executeJavaScript(`document.querySelector("h1").textContent`)) === "Block artifact", "block rendered from userData/artifacts");
    if (fr) { await fr.executeJavaScript(`document.querySelector("button").click()`); ok((await fr.executeJavaScript(`document.querySelector("button").textContent`)) === "clicked", "block script runs inside the sandbox"); }
    // 3. wiki link in chat -> note tab
    await ev(`document.querySelector("#log a.art-link.wl").click()`); await sleep(1200);
    ok((await ev(`document.querySelector(".ap-tab.on .ap-tn").textContent`)) === "Other Note.md", "[[link]] opened note in new tab");
    // markdown, tabs
    await ev(`HQArtifact.open(${JSON.stringify(P("note.md"))})`); await sleep(1200);
    ok(await ev(`!!document.querySelector(".ap-md h1") && document.querySelectorAll(".ap-md a.fx-wl").length===1`), "markdown rendered, wikilink present");
    ok(await ev(`(()=>{const i=document.querySelector(".ap-md img"); return !!i && i.src.startsWith("hqart:") && i.naturalWidth===200})()`), "markdown relative image loads");
    await ev(`document.querySelector(".ap-md a.fx-wl").click()`); await sleep(900);
    ok((await ev(`document.querySelector(".ap-tab.on .ap-tn").textContent`)) === "Other Note.md", "wikilink inside markdown artifact switches to existing tab");
    await ev(`HQArtifact.open(${JSON.stringify(P("note.md"))})`); await sleep(800);
    await shot("art-markdown-tabs.png");
    // other kinds
    const kinds = [["pic.png", `(()=>{const i=document.querySelector(".ap-imgw img");return i&&i.complete&&i.naturalWidth===200})()`, "png"],
      ["data.csv", `document.querySelectorAll(".ap-csv tr").length===3 && document.querySelector(".ap-csv td").textContent==="widget" && document.querySelectorAll(".ap-csv tr")[1].children[2].textContent==="has, comma"`, "csv table (quoted comma)"],
      ["code.js", `document.querySelector(".ap-pre").textContent.includes("return 42") && document.querySelector(".ap-gut").textContent.startsWith("1")`, "code with line numbers"],
      ["tone.wav", `!!document.querySelector(".ap-audw .rv-aud")`, "audio player"]];
    if (fs.existsSync(P("clip.mp4"))) kinds.push(["clip.mp4", `(()=>{const v=document.querySelector("video.ap-vid");return !!v && v.readyState>=1 && v.duration>0})()`, "mp4 video"]);
    for (const [f, chk, label] of kinds) { await ev(`HQArtifact.open(${JSON.stringify(P(f))})`); await sleep(1300); ok(await ev(chk), label); }
    await ev(`HQArtifact.open(${JSON.stringify(P("doc.pdf"))})`); await sleep(2500);
    ok(!!frameOf(/hqart:.*doc\.pdf/), "pdf frame loads"); await shot("art-pdf.png");
    // svg
    const svgp = P("shape.svg"); fs.writeFileSync(svgp, '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#f0a"/><script>alert(1)</script></svg>');
    await ev(`HQArtifact.open(${JSON.stringify(svgp)})`); await sleep(900);
    ok(await ev(`(()=>{const i=document.querySelector(".ap-imgw img");return i&&i.complete&&i.naturalWidth===120})()`), "svg renders as image (scripts inert)");
    // security
    await ev(`HQArtifact.open(${JSON.stringify(P("evil.html"))})`); await sleep(2000);
    fr = frameOf(/hqart:.*evil\.html/);
    ok(fr && (await fr.executeJavaScript(`document.title`)) === "net-blocked", "remote fetch from artifact blocked by CSP");
    ok(fr && (await fr.executeJavaScript(`document.getElementById("r").naturalWidth`)) === 0, "remote image blocked");
    ok((await ev(`hq.art("stat","C:\\\\Windows\\\\win.ini")`)).ok === false, "art-stat refuses outside projects root");
    ok((await ev(`hq.art("read","C:\\\\Windows\\\\win.ini")`)).ok === false, "art-read refuses outside projects root");
    ok((await net.fetch("hqart://f/C:/Windows/win.ini")).status === 403, "hqart refuses outside projects root (403)");
    ok((await net.fetch("hqart://f/" + path.join(root, "Demo", "Notes", "art", "page.html").replace(/\\/g, "/"))).status === 200, "hqart serves a project file (200)");
    ok((await ev(`hq.art("stat", ${JSON.stringify(path.join(root, "..", "settings.json"))})`)).ok === false, "art-stat refuses ../ escape");
    ok(await ev(`(()=>{HQArtifact.open("https://example.com/x"); return true})()`) && (await sleep(500), await ev(`document.querySelector(".ap-body button").textContent==="open in browser" && !document.querySelector(".ap-frame")`)), "remote URL shows 'open in browser' card, nothing loaded");
    // 4. files context menu + review
    await ev(`(async()=>{ const r=[...document.querySelectorAll("#fx-tree .fx-row.dir")].find(e=>/Demo$/.test(e.dataset.path)); if(r) r.click(); })()`); await sleep(900);
    await ev(`(()=>{ const r=[...document.querySelectorAll("#fx-tree .fx-row.dir")].find(e=>/Notes$/.test(e.dataset.path)); if(r && !document.querySelector('#fx-tree .fx-row[data-path$="Other Note.md"]')) r.click(); })()`); await sleep(900);
    const row = await ev(`!!document.querySelector('#fx-tree .fx-row.file[data-path$="Other Note.md"]')`); ok(row, "files tree shows the note");
    if (row) {
      await ev(`HQArtifact.close()`); await sleep(300);
      await ev(`document.querySelector('#fx-tree .fx-row.file[data-path$="Other Note.md"]').dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:60,clientY:200}))`); await sleep(300);
      const items = await ev(`[...document.querySelectorAll("#fx-menu .fx-mi")].map(e=>e.textContent)`); ok(items.includes("Open beside chat"), "files menu has 'Open beside chat': " + items.join("|"));
      await ev(`[...document.querySelectorAll("#fx-menu .fx-mi")].find(e=>e.textContent==="Open beside chat").click()`); await sleep(1000);
      ok(await ev(`document.querySelector(".ap-tab.on .ap-tn").textContent==="Other Note.md"`), "files menu opens the note beside chat");
    }
    await ev(`(async()=>{ await loadReview(); })()`); await sleep(900);
    const nrev = await ev(`REV.items.length`); ok(nrev >= 1, "review items loaded: " + nrev);
    if (nrev) {
      ok(await ev(`!!document.querySelector("#p-rev .rev-beside")`), "review row has 'open beside chat' button");
      await ev(`document.querySelector("#p-rev .rev-beside").click()`); await sleep(900);
      ok(await ev(`document.querySelector(".ap-tab.on .ap-tn").textContent==="Sample shot" && !!document.querySelector(".ap-rev .ap-md")`), "review item opens in the pane");
    }
    // divider, swap, maximize, Esc
    await ev(`HQArtifact.open(${JSON.stringify(P("page.html"))})`); await sleep(1200);
    const rect = async (id) => JSON.parse(await ev(`JSON.stringify(document.getElementById(${JSON.stringify(id)}).getBoundingClientRect())`));
    const g0 = await rect("art-grip"), p0 = await rect("artpane");
    await ev(`(()=>{const g=document.getElementById("art-grip"); const r=g.getBoundingClientRect(); g.dispatchEvent(new MouseEvent("mousedown",{bubbles:true,clientX:r.left+5,clientY:r.top+50})); document.dispatchEvent(new MouseEvent("mousemove",{bubbles:true,clientX:r.left+55,clientY:r.top+50})); document.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));})()`); await sleep(300);
    const p1 = await rect("artpane"); ok(Math.abs((p0.width - p1.width) - 50) < 14, "divider drag widens the pane: " + Math.round(p0.width) + " -> " + Math.round(p1.width));
    ok(await ev(`+localStorage.getItem("hq.art.w") > 300`), "width remembered");
    await ev(`document.querySelectorAll(".ap-b")[3].click()`); await sleep(400);
    const cl = await rect("console"), pl = await rect("artpane"); ok(pl.left < cl.left && (await ev(`localStorage.getItem("hq.art.side")`)) === "left", "swap puts the pane on the left and remembers it");
    await ev(`document.getElementById("input").value="typing on swapped layout"`); ok(await ev(`document.getElementById("input").getBoundingClientRect().width>150`), "chat still usable after swap");
    await ev(`document.getElementById("input").value=""`);
    await shot("art-swapped-sides.png");
    await ev(`document.querySelectorAll(".ap-b")[4].click()`); await sleep(400);
    ok(await ev(`document.getElementById("conwrap").classList.contains("art-max") && document.getElementById("console").getBoundingClientRect().width===0`), "maximize hides the chat");
    await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))`); await sleep(300);
    ok(await ev(`!document.getElementById("conwrap").classList.contains("art-max") && !document.getElementById("artpane").classList.contains("hidden")`), "Esc restores from maximize first");
    await ev(`document.body.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))`); await sleep(300);
    ok(await ev(`document.getElementById("artpane").classList.contains("hidden")`), "Esc closes the pane");
    await sleep(500); console.log("END", await ev(`JSON.stringify({c:document.getElementById("console").className, w:document.getElementById("conwrap").className, wr:document.getElementById("conwrap").getBoundingClientRect(), cr:document.getElementById("console").getBoundingClientRect(), cw:document.getElementById("core-wrap").className, b:document.body.className, disp:getComputedStyle(document.querySelector(".center")).display})`)); const endH = await ev(`document.getElementById("console").getBoundingClientRect().height`); ok(Math.abs(endH - baseH) < 3, "chat height back to normal after close (" + Math.round(baseH) + " vs " + Math.round(endH) + ")");
    ok(errs.length === 0, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
  } catch (e) { console.log("ERR", e.stack || e.message); fails++; }
  console.log("fails", fails); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {} app.exit(fails ? 1 : 0);
});
