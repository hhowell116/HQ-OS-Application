// Artifact pane backend (main process). Serves files to the sandboxed pane over hqart://f/<abs path>, reads them as text,
// writes "open as artifact" code blocks to userData/artifacts, and watches the open artifact's folder for live reload.
// Allowed: anything FX.safe() allows (inside the projects root, never the vault/hidden names) plus userData/artifacts.
const fs = require("fs"), path = require("path"), { pathToFileURL } = require("url");
const sep = path.sep, lc = (s) => s.toLowerCase();
// Page CSP for everything served over hqart: local assets only, no remote loads, no nested frames, no form posts.
const PAGE_CSP = "default-src hqart: data: blob:; script-src hqart: 'unsafe-inline'; style-src hqart: 'unsafe-inline'; img-src hqart: data: blob:; media-src hqart: data: blob:; font-src hqart: data:; connect-src hqart:; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'self'";

module.exports = function init({ ipcMain, protocol, net, shell, userData, FX, send }) {
  const tmpDir = path.join(userData, "artifacts");
  const inTmp = (f) => { const t = lc(tmpDir) + sep, l = lc(f); return l.startsWith(t); };
  // Path check shared by the protocol, read, stat, open and watch.
  const ok = (p) => {
    if (typeof p !== "string" || !p || p.includes("\0")) return null;
    const f = path.resolve(p);
    if (inTmp(f)) return f;
    return FX.safe(f);
  };

  protocol.handle("hqart", async (req) => {
    let f = ""; try { f = decodeURIComponent(new URL(req.url).pathname.slice(1)); } catch (e) {}
    f = ok(f);
    if (!f) return new Response("denied", { status: 403 });
    try { if (!fs.statSync(f).isFile()) return new Response("not a file", { status: 404 }); } catch (e) { return new Response("not found", { status: 404 }); }
    let r; try { r = await net.fetch(pathToFileURL(f).toString(), { headers: req.headers }); } catch (e) { return new Response("error", { status: 500 }); }
    const h = new Headers(r.headers);
    h.set("Content-Security-Policy", PAGE_CSP); h.set("Cache-Control", "no-store"); h.set("Access-Control-Allow-Origin", "*"); h.set("X-Content-Type-Options", "nosniff");
    const ext = path.extname(f).toLowerCase();
    if ((ext === ".md" || ext === ".csv" || ext === ".tsv" || ext === ".txt") && !h.get("content-type")) h.set("Content-Type", "text/plain; charset=utf-8");
    if (ext === ".svg") h.set("Content-Type", "image/svg+xml");
    return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
  });

  const stat = (p) => {
    const f = ok(p); if (!f) return { ok: false, err: "outside the projects folder" };
    try { const st = fs.statSync(f); if (!st.isFile()) return { ok: false, err: "not a file" }; return { ok: true, path: f, size: st.size, mtime: st.mtimeMs, tmp: inTmp(f) }; } catch (e) { return { ok: false, err: "file not found" }; }
  };
  const read = (p) => {
    const s = stat(p); if (!s.ok) return s;
    if (s.size > 2e6) return { ok: false, err: "file too large to show as text" };
    try { return { ok: true, path: s.path, text: fs.readFileSync(s.path, "utf8"), mtime: s.mtime }; } catch (e) { return { ok: false, err: "cannot read file" }; }
  };
  // "open as artifact": write a code block to userData/artifacts/<hash>.<ext> (same block = same file).
  const EXT = new Set(["html", "svg", "md", "csv", "txt", "json"]);
  const temp = ({ ext, text }) => {
    ext = String(ext || "html").toLowerCase().replace(/[^a-z]/g, ""); if (!EXT.has(ext)) ext = "txt";
    text = String(text || ""); if (!text || text.length > 2e6) return { ok: false, err: "block is empty or too large" };
    try {
      fs.mkdirSync(tmpDir, { recursive: true });
      const h = require("crypto").createHash("sha1").update(ext + "\0" + text).digest("hex").slice(0, 12);
      const f = path.join(tmpDir, h + "." + ext);
      if (!fs.existsSync(f)) fs.writeFileSync(f, text);
      // tidy: drop temp artifacts older than 14 days
      for (const n of fs.readdirSync(tmpDir)) { const q = path.join(tmpDir, n); try { if (Date.now() - fs.statSync(q).mtimeMs > 14 * 864e5) fs.unlinkSync(q); } catch (e) {} }
      return { ok: true, path: f };
    } catch (e) { return { ok: false, err: "could not write the block" }; }
  };

  // One watcher: the folder of the artifact that is showing (relative css/img/js change too). Debounced.
  let w = null, wDir = "", wT = 0;
  const unwatch = () => { clearTimeout(wT); if (w) { try { w.close(); } catch (e) {} } w = null; wDir = ""; };
  const watch = (p) => {
    unwatch(); if (!p) return true;
    const s = stat(p); if (!s.ok) return false;
    const dir = path.dirname(s.path); wDir = dir;
    try { w = fs.watch(dir, () => { clearTimeout(wT); wT = setTimeout(() => send("art-changed", { dir }), 250); }); w.on("error", () => { w = null; }); } catch (e) { w = null; return false; }
    return true;
  };
  const unwatchUnder = (folder) => { const f = lc(String(folder)); if (wDir && (lc(wDir) === f || lc(wDir).startsWith(f + sep))) unwatch(); };

  ipcMain.handle("art-stat", (_, p) => stat(p));
  ipcMain.handle("art-read", (_, p) => read(p));
  ipcMain.handle("art-temp", (_, o) => temp(o || {}));
  ipcMain.handle("art-watch", (_, p) => watch(p));
  ipcMain.handle("art-open", (_, p) => { const f = ok(p); if (!f || !fs.existsSync(f)) return false; shell.openPath(f); return true; });
  return { unwatchUnder, unwatch, ok, tmpDir };
};
