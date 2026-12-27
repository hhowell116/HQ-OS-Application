// Right-click menu for text: spelling suggestions, add to dictionary, cut/copy/paste. Windows only gives suggestions on right-click,
// so a fix picked here is remembered (settings.typoFixes) and renderer/typo.js then applies it while typing.
const { Menu } = require("electron");
const learnable = (w, to) => /^[a-z']{3,}$/.test(w) && /^[a-z' ]{2,}$/i.test(to);
function items(p, wc, getSettings, save) {
  const s = getSettings(), out = [], sep = () => { if (out.length && out[out.length - 1].type !== "separator") out.push({ type: "separator" }); };
  if (p.isEditable) {
    if (p.misspelledWord) {
      for (const to of (p.dictionarySuggestions || []).slice(0, 5)) out.push({ label: to, click: () => { wc.replaceMisspelling(to); if (learnable(p.misspelledWord, to)) save({ typoFixes: Object.assign({}, s.typoFixes, { [p.misspelledWord]: to }) }); } });
      if (!out.length) out.push({ label: "No suggestions", enabled: false });
      sep(); out.push({ label: "Add \"" + p.misspelledWord.slice(0, 40) + "\" to dictionary", click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }); sep();
    }
    const f = p.editFlags || {};
    out.push({ label: "Undo", accelerator: "Ctrl+Z", enabled: !!f.canUndo, click: () => wc.undo() }, { type: "separator" }, { label: "Cut", accelerator: "Ctrl+X", enabled: !!f.canCut, click: () => wc.cut() }, { label: "Copy", accelerator: "Ctrl+C", enabled: !!f.canCopy, click: () => wc.copy() },
      { label: "Paste", accelerator: "Ctrl+V", enabled: !!f.canPaste, click: () => wc.paste() }, { label: "Select all", accelerator: "Ctrl+A", enabled: !!f.canSelectAll, click: () => wc.selectAll() });
    sep(); out.push({ label: "Auto-correct", type: "checkbox", checked: s.autoCorrect !== false, click: () => save({ autoCorrect: s.autoCorrect === false }) });
  } else if ((p.selectionText || "").trim()) out.push({ label: "Copy", accelerator: "Ctrl+C", click: () => wc.copy() });
  return out;
}
function attach(win, getSettings, save) {
  win.webContents.on("context-menu", (_, p) => { const t = items(p, win.webContents, getSettings, save); if (t.length) Menu.buildFromTemplate(t).popup({ window: win }); });
}
module.exports = { attach, items };
