// Auto-correct and the right-click menu, in the real app window with a temp profile. Run: node_modules/electron/dist/electron.exe tools/typing-test.js
const { app, BrowserWindow } = require("electron"), fs = require("fs"), os = require("os"), path = require("path");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hqos-typing-")), root = path.join(tmp, "Projects"); fs.mkdirSync(path.join(root, "Alpha", "Notes"), { recursive: true });
fs.writeFileSync(path.join(tmp, "settings.json"), JSON.stringify({ projectsRoot: root, startView: "hq", teamOfferDone: true })); app.setPath("userData", tmp); process.env.HQ_TEST_HIDDEN = "1";
let fails = 0; const ok = (n, v, x) => { console.log((v ? "ok   " : "FAIL ") + n + (v || x === undefined ? "" : " -> " + JSON.stringify(x))); if (!v) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), saved = () => JSON.parse(fs.readFileSync(path.join(tmp, "settings.json"), "utf8"));
require("../main.js");
app.whenReady().then(async () => {
  try {
    await sleep(3500); const win = BrowserWindow.getAllWindows()[0], wc = win.webContents, ev = (c) => wc.executeJavaScript(c, true), errs = [];
    wc.on("console-message", (e) => { if (e.level === "error") errs.push(e.message); });
    await ev(`HQView("hq"); document.querySelector("#btn-hide") && S.hideChat && document.querySelector("#btn-hide").click(); 0`); await sleep(400);
    const box = "document.querySelector('#input')", val = () => ev(box + ".value");
    const type = async (t) => { for (const c of t) { if (c === "\b") { wc.sendInputEvent({ type: "keyDown", keyCode: "Backspace" }); wc.sendInputEvent({ type: "keyUp", keyCode: "Backspace" }); } else wc.sendInputEvent({ type: "char", keyCode: c }); } await sleep(250); };
    const fresh = async (t) => { await ev(`${box}.value = ""; ${box}.focus(); 0`); await type(t); return val(); };
    win.focus(); wc.focus();
    const same = async (n, t, want) => { const got = await fresh(t); ok(n, got === want, got); };
    await same("fixes a typo on space", "teh cat ", "the cat ");
    await same("keeps capitals", "Teh TEH ", "The THE ");
    await same("fixes before punctuation", "is it rihgt? yes", "is it right? yes");
    await same("full stop then space", "i dont. ok ", "i don't. ok ");
    await same("leaves normal words, short forms and names", "u r gonna use hqos npm form ", "u r gonna use hqos npm form ");
    await same("leaves code, paths, files and commands", "`teh ` ./teh teh.js foo_teh ", "`teh ` ./teh teh.js foo_teh ");
    await same("leaves slash commands", "/teh dont ", "/teh dont ");
    await same("backspace puts the original back, and it stays", "wierd \bcat wierd ", "wierd cat wierd ");
    await ev(`${box}.value = "say teh"; ${box}.focus(); ${box}.setSelectionRange(7, 7); window.__sent = null; ${box}.addEventListener("keydown", (e) => { if (e.key === "Enter") { window.__sent = ${box}.value; e.preventDefault(); e.stopImmediatePropagation(); } }, { once: true, capture: true }); ${box}.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); 0`);
    ok("fixes the last word before Enter sends it", (await ev("window.__sent")) === "say the", await ev("window.__sent"));

    // the menu: built from what Windows reports on a real right-click
    const T = require("../typing.js"); let settings = {}, saves = 0; const calls = [];
    const fake = { replaceMisspelling: (w) => calls.push(w), session: { addWordToSpellCheckerDictionary: (w) => calls.push("+" + w) }, undo() {}, cut() {}, copy() {}, paste() {}, selectAll() {} };
    const build = (p) => T.items(p, fake, () => settings, (kv) => { saves++; Object.assign(settings, kv); }), flags = { canPaste: true, canCopy: false };
    await fresh("mispeling "); await sleep(1500); const r = await ev(`(() => { const b = ${box}.getBoundingClientRect(); return [b.left + 25, b.top + 16]; })()`);
    const got = new Promise((res) => { wc.once("context-menu", (e, p) => res(p)); setTimeout(() => res(null), 4000); });
    const { Menu } = require("electron"), real = Menu.buildFromTemplate; let popped = null; Menu.buildFromTemplate = (t) => { popped = t; return { popup() {} }; };
    for (const ty of ["mouseDown", "mouseUp"]) wc.sendInputEvent({ type: ty, x: Math.round(r[0]), y: Math.round(r[1]), button: "right", clickCount: 1 });
    const p = await got; Menu.buildFromTemplate = real; ok("right-click opens the menu", !!(p && popped && popped.some((i) => i.label === "Paste")));
    ok("Windows reports the misspelled word with suggestions", !!(p && p.misspelledWord && p.dictionarySuggestions.length), p && [p.misspelledWord, p.dictionarySuggestions]);
    if (popped && p && p.misspelledWord) { popped[0].click(); await sleep(500); ok("picking one replaces the word", (await val()).trim() === popped[0].label, await val()); ok("and it is remembered", (saved().typoFixes || {}).mispeling === popped[0].label); await same("so it is fixed next time while typing", "mispeling ", popped[0].label + " ");
      await type("\b"); await sleep(300); ok("backspace also forgets it", (await val()) === "mispeling " && !("mispeling" in (saved().typoFixes || {})), [await val(), saved().typoFixes]); }
    const m = build({ isEditable: true, misspelledWord: "hqos", dictionarySuggestions: [], editFlags: flags }); m.find((i) => /Add/.test(i.label || "")).click(); ok("add to dictionary", calls.includes("+hqos") && m[0].label === "No suggestions");
    ok("plain text: only copy; nothing selected: no menu", build({ isEditable: false, selectionText: "x" }).length === 1 && !build({ isEditable: false, selectionText: "" }).length);
    await ev("hq.set({ autoCorrect: false })"); await sleep(200); // not a setting pages may change
    ok("pages can't flip it", saved().autoCorrect === undefined);
    popped = null; Menu.buildFromTemplate = (t) => { popped = t; return { popup() {} }; }; wc.sendInputEvent({ type: "mouseDown", x: Math.round(r[0]), y: Math.round(r[1]), button: "right", clickCount: 1 }); wc.sendInputEvent({ type: "mouseUp", x: Math.round(r[0]), y: Math.round(r[1]), button: "right", clickCount: 1 }); await sleep(600); Menu.buildFromTemplate = real;
    popped.find((i) => i.label === "Auto-correct").click(); await sleep(300); await same("the menu switch turns it off", "teh ", "teh ");
    ok("no console errors", !errs.length, errs.slice(0, 3));
  } catch (e) { fails++; console.log("FAIL exception " + (e && e.stack)); }
  console.log("fails", fails); app.exit(fails ? 1 : 0);
});
