// Artifact pane: opens a file/block/review item beside the chat (chat | divider | artifact). Content is shown through
// hqart:// (sandboxed iframe for HTML, <img>/<video>/<audio> for media, text rendered in the shell for md/code/csv).
// All file access goes through hq.art / hq.files in the main process (inside the projects folder only).
(() => {
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const note = (m, bad) => { if (typeof toast === "function") toast(m, !!bad); };
  const ls = { get: (k, d) => { try { const v = localStorage.getItem("hq.art." + k); return v === null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("hq.art." + k, v); } catch (e) {} } };
  const A = { tabs: [], cur: -1, side: ls.get("side", "right") === "left" ? "left" : "right", w: +ls.get("w", 0) || 0, max: false, seq: 0 };
  const EXT = {
    html: "html", htm: "html", md: "md", markdown: "md", png: "img", jpg: "img", jpeg: "img", gif: "img", webp: "img", bmp: "img", ico: "img", avif: "img", svg: "svg", pdf: "pdf",
    mp3: "aud", wav: "aud", ogg: "aud", m4a: "aud", flac: "aud", mp4: "vid", webm: "vid", mov: "vid", m4v: "vid", csv: "csv", tsv: "csv",
  };
  const kindOf = (p) => EXT[(p.split(".").pop() || "").toLowerCase()] || "text";
  const base = (p) => String(p).split(/[\\/]/).pop();
  const dirOf = (p) => String(p).replace(/[\\/][^\\/]*$/, "");
  const norm = (p) => String(p || "").replace(/\//g, "\\").toLowerCase();
  // hqart://f/C:/dir/file.html : hierarchical, so relative css/img/js next to the file resolve to the same folder.
  const urlOf = (p) => "hqart://f/" + String(p).replace(/\\/g, "/").split("/").map(encodeURIComponent).join("/").replace(/^([A-Za-z])%3A/, "$1:");

  // ---------- DOM ----------
  const con = document.getElementById("console"); if (!con) return;
  const wrap = mk("div"); wrap.id = "conwrap"; con.parentNode.insertBefore(wrap, con); wrap.append(con);
  const grip = mk("div", "hidden"); grip.id = "art-grip"; grip.title = "Drag to resize (double-click to reset)";
  const pane = mk("section", "hidden"); pane.id = "artpane"; pane.tabIndex = -1;
  const tabs = mk("div", "ap-tabs"), bar = mk("div", "ap-bar"), body = mk("div", "ap-body");
  const ttl = mk("span", "ap-ttl"), sp = mk("span", "ap-sp");
  const btn = (txt, title, fn) => { const b = mk("button", "ghost ap-b", txt); b.title = title; b.onclick = fn; return b; };
  const bReload = btn("↻", "Reload (also reloads by itself when the file changes)", () => render(true));
  const bSrc = btn("</>", "View source / rendered", () => { const t = cur(); if (t) { t.src = !t.src; render(false); } });
  const bExt = btn("↗", "Open in the default app", () => { const t = cur(); if (t && t.path) hq.art("open", t.path); });
  const bSwap = btn("⇄", "Swap sides (chat / artifact)", () => setSide(A.side === "right" ? "left" : "right"));
  const bMax = btn("⤢", "Maximize / restore", () => setMax(!A.max));
  const bClose = btn("✕", "Close artifact pane (Esc)", () => closePane());
  bar.append(ttl, sp, bReload, bSrc, bExt, bSwap, bMax, bClose);
  pane.append(tabs, bar, body); wrap.append(grip, pane);

  const cur = () => A.tabs[A.cur] || null;
  const isOpen = () => !pane.classList.contains("hidden");
  function layout() {
    wrap.classList.toggle("art-on", isOpen()); wrap.classList.toggle("art-left", A.side === "left"); wrap.classList.toggle("art-max", A.max);
    document.body.classList.toggle("art-open", isOpen());
    if (isOpen()) { const rw = wrap.getBoundingClientRect().width || 900; const w = A.w || Math.round(rw * 0.5); pane.style.flexBasis = Math.max(300, Math.min(w, rw - 340)) + "px"; }
    bMax.textContent = A.max ? "⤡" : "⤢";
  }
  function setSide(s) { A.side = s; ls.set("side", s); layout(); }
  function setMax(m) { A.max = m; layout(); }
  function closePane() { A.tabs = []; A.cur = -1; A.max = false; pane.classList.add("hidden"); grip.classList.add("hidden"); body.textContent = ""; hq.art("watch", "").catch(() => {}); layout(); if (typeof renderLog === "function") renderLog(); }
  grip.onmousedown = (e) => {
    e.preventDefault(); document.body.classList.add("art-drag");
    const mv = (ev) => { const r = wrap.getBoundingClientRect(); const w = A.side === "right" ? r.right - ev.clientX : ev.clientX - r.left; A.w = Math.max(300, Math.min(r.width - 340, Math.round(w))); pane.style.flexBasis = A.w + "px"; };
    const up = () => { document.removeEventListener("mousemove", mv); document.removeEventListener("mouseup", up); document.body.classList.remove("art-drag"); ls.set("w", A.w); };
    document.addEventListener("mousemove", mv); document.addEventListener("mouseup", up);
  };
  grip.ondblclick = () => { A.w = 0; ls.set("w", 0); layout(); };
  window.addEventListener("resize", () => { if (isOpen()) layout(); });

  // ---------- tabs ----------
  function renderTabs() {
    tabs.textContent = "";
    A.tabs.forEach((t, i) => {
      const e = mk("div", "ap-tab" + (i === A.cur ? " on" : "")); e.title = t.path || t.url || t.title;
      e.append(mk("span", "ap-tn", t.title)); const x = mk("span", "ap-tx", "✕"); x.title = "Close tab";
      x.onclick = (ev) => { ev.stopPropagation(); closeTab(i); }; e.append(x);
      e.onclick = () => { A.cur = i; renderTabs(); render(false); };
      e.onauxclick = (ev) => { if (ev.button === 1) closeTab(i); };
      tabs.append(e);
    });
  }
  function closeTab(i) {
    A.tabs.splice(i, 1); if (!A.tabs.length) return closePane();
    if (A.cur >= A.tabs.length) A.cur = A.tabs.length - 1; else if (i < A.cur) A.cur--;
    renderTabs(); render(false);
  }
  function show(t) {
    const i = A.tabs.findIndex((x) => x.key === t.key);
    if (i >= 0) { A.cur = i; } else { A.tabs.push(t); A.cur = A.tabs.length - 1; }
    const was = isOpen(); pane.classList.remove("hidden"); grip.classList.remove("hidden"); const cw = document.getElementById("core-wrap"); if (cw) cw.classList.add("small"); // give the chat/pane the height
    if (document.body.className.split(/\s+/).some((c) => /^in-/.test(c)) && typeof window.HQView === "function") window.HQView("hq");
    layout(); renderTabs(); render(false);
    if (!was) pane.focus({ preventScroll: true });
  }

  // ---------- open ----------
  async function openPath(p, o) {
    o = o || {};
    if (/^https?:\/\//i.test(p)) return show({ key: p, url: p, title: p.replace(/^https?:\/\//, "").slice(0, 40), kind: "remote", rev: 0 });
    const s = await hq.art("stat", p);
    if (!s.ok) return note("Can't open: " + s.err, true);
    show({ key: s.path.toLowerCase(), path: s.path, title: o.title || base(s.path), kind: kindOf(s.path), src: false, rev: 0, tmp: s.tmp });
  }
  function openReviewItem(it, proj) { show({ key: "rev:" + proj + ":" + it.key, title: it.title, kind: "review", rev: 0, item: it }); }

  // ---------- render ----------
  async function render(reload) {
    const t = cur(); if (!t) return;
    if (reload) t.rev++;
    const seq = ++A.seq, keep = reload ? body.scrollTop : 0;
    ttl.textContent = t.path || t.url || t.title; ttl.title = ttl.textContent;
    bSrc.classList.toggle("hidden", !["html", "md", "svg"].includes(t.kind)); bSrc.classList.toggle("on", !!t.src);
    bExt.classList.toggle("hidden", !t.path); bReload.classList.toggle("hidden", t.kind === "remote" || t.kind === "review");
    body.textContent = ""; body.className = "ap-body k-" + t.kind;
    hq.art("watch", t.path && !t.tmp ? t.path : "").catch(() => {});
    const fail = (m) => body.append(mk("div", "ap-msg", m));
    try {
      if (t.kind === "remote") {
        const c = mk("div", "ap-msg"); c.append(mk("div", "", "Remote pages are never loaded inside HQ."), mk("div", "ap-url", t.url));
        const b = mk("button", "primary", "open in browser"); b.onclick = () => window.open(t.url); c.append(b); return body.append(c);
      }
      if (t.kind === "review") return renderReview(t);
      const asText = t.src || t.kind === "text";
      if (t.kind === "html" && !t.src) { const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.setAttribute("referrerpolicy", "no-referrer"); f.className = "ap-frame"; f.src = urlOf(t.path) + "?r=" + t.rev; return body.append(f); }
      if (t.kind === "pdf") { const f = document.createElement("iframe"); f.className = "ap-frame"; f.src = urlOf(t.path) + "?r=" + t.rev + "#view=FitH"; return body.append(f); }
      if ((t.kind === "img" || (t.kind === "svg" && !t.src))) { const w = mk("div", "ap-imgw"), im = document.createElement("img"); im.src = urlOf(t.path) + "?r=" + t.rev; im.alt = t.title; im.onclick = () => w.classList.toggle("actual"); im.onerror = () => { w.textContent = "Could not load this image."; }; w.append(im); return body.append(w); }
      if (t.kind === "vid") { const v = document.createElement("video"); v.src = urlOf(t.path) + "?r=" + t.rev; v.controls = true; v.className = "ap-vid"; return body.append(v); }
      if (t.kind === "aud") { const w = mk("div", "ap-audw"); w.append(mk("div", "ap-audn", t.title), typeof rvPlayer === "function" ? rvPlayer(urlOf(t.path) + "?r=" + t.rev) : Object.assign(document.createElement("audio"), { src: urlOf(t.path), controls: true })); return body.append(w); }
      const r = await hq.art("read", t.path); if (seq !== A.seq) return;
      if (!r.ok) return fail(r.err + ". " + (t.path ? "Use ↗ to open it in its own app." : ""));
      if (r.text.indexOf("\u0000") >= 0) return fail("This looks like a binary file. Use ↗ to open it in its own app.");
      if (t.kind === "md" && !asText) {
        const d = mk("div", "ap-md md"); d.innerHTML = mdHtml(r.text, t.path); body.append(d);
        d.addEventListener("click", async (e) => {
          const a = e.target.closest("a"); if (!a) return;
          if (a.classList.contains("fx-wl")) { e.preventDefault(); const p = await hq.files("resolve", { from: t.path, link: a.dataset.l }); p ? openPath(p) : note("No note called “" + a.dataset.l.split("|")[0] + "” in this project", true); }
          else if (a.href && !/^https?:/i.test(a.href)) e.preventDefault();
        });
      } else if (t.kind === "csv") body.append(csvTable(r.text, /\.tsv$/i.test(t.path) ? "\t" : ","));
      else body.append(codeView(r.text));
      if (keep) body.scrollTop = keep;
    } catch (e) { fail("Could not show this file."); }
  }
  function mdHtml(src, p) {
    src = String(src || "").replace(/^﻿/, "").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
    let html = typeof rulesMd === "function" ? rulesMd(src).html : "<pre>" + src.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</pre>";
    // [[links]] and ![alt](relative image) outside code; images next to the note load through hqart (remote ones stay as text, CSP blocks them anyway)
    const img = (alt, u) => /^(https?:|data:|\/\/)/i.test(u) ? null : '<img alt="' + alt.replace(/"/g, "&quot;") + '" src="' + urlOf(dirOf(p) + "\\" + decodeURI(u.replace(/&amp;/g, "&")).replace(/\//g, "\\")) + '">';
    return html.split(/(<pre>[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>)/).map((s, i) => i % 2 ? s : s
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, u) => img(a, u) || m)
      .replace(/\[\[([^\]\n]+)\]\]/g, (_, l) => '<a class="fx-wl" data-l="' + l.replace(/"/g, "&quot;") + '">' + (l.split("|")[1] || l.split("|")[0]) + "</a>")).join("");
  }
  function codeView(text) {
    const lines = text.replace(/\r/g, "").split("\n"), cap = 5000, w = mk("div", "ap-code"), g = mk("div", "ap-gut"), c = mk("pre", "ap-pre");
    g.textContent = lines.slice(0, cap).map((_, i) => i + 1).join("\n"); c.textContent = lines.slice(0, cap).join("\n");
    w.append(g, c); if (lines.length > cap) w.append(mk("div", "ap-more", "… " + (lines.length - cap) + " more lines (open with ↗ to see all)")); return w;
  }
  function csvTable(text, d) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length && rows.length < 1001; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true; else if (ch === d) { row.push(f); f = ""; } else if (ch === "\n") { row.push(f); rows.push(row); row = []; f = ""; } else if (ch !== "\r") f += ch;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    const w = mk("div", "ap-csvw"), tb = mk("table", "ap-csv"); const cols = Math.min(60, Math.max(...rows.map((r) => r.length), 1));
    rows.forEach((r, ri) => { const tr = mk("tr"); for (let c = 0; c < cols; c++) tr.append(mk(ri === 0 ? "th" : "td", "", r[c] || "")); (ri === 0 ? (tb.tHead || tb.createTHead()) : (tb.tBodies[0] || tb.createTBody())).append(tr); });
    w.append(tb); if (rows.length > 1000) w.append(mk("div", "ap-more", "first 1000 rows shown")); return w;
  }
  function renderReview(t) {
    const it = t.item, box = mk("div", "ap-rev");
    for (const u of it.media || []) {
      const x = decodeURIComponent(u);
      if (/\.(wav|mp3|ogg|m4a|flac)$/i.test(x) && typeof rvPlayer === "function") box.append(rvPlayer(u));
      else if (/\.(mp4|webm)$/i.test(x)) { const v = document.createElement("video"); v.src = u; v.controls = true; v.className = "ap-vid"; box.append(v); }
      else { const im = document.createElement("img"); im.src = u; im.alt = it.title; im.className = "ap-rimg"; box.append(im); }
    }
    const n = mk("div", "ap-md md"); n.innerHTML = typeof md === "function" ? md(it.note) : ""; box.append(n);
    const b = mk("button", "primary", "approve / request changes…"); b.onclick = () => typeof openReview === "function" && openReview(it); box.append(b);
    body.append(box);
  }

  // ---------- live reload ----------
  let lt = 0;
  hq.on("art-changed", (d) => { const t = cur(); if (!t || !t.path || t.tmp || !d || norm(d.dir) !== norm(dirOf(t.path)) || !isOpen()) return; clearTimeout(lt); lt = setTimeout(() => render(true), 120); });

  // ---------- Esc closes (not while typing, not under another overlay) ----------
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isOpen() || e.defaultPrevented) return;
    const tg = e.target; if (tg && (tg.tagName === "INPUT" || tg.tagName === "TEXTAREA" || tg.isContentEditable)) return;
    if (document.querySelector(".rev-ov:not(.hidden), #fx-menu:not(.hidden), #vpop, #newproj:not(.hidden)")) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (A.max) setMax(false); else closePane();
  }, true); // capture: app.js sends Esc to Home otherwise

  // ---------- chat message decoration: clickable paths / [[links]], "open as artifact" on code blocks ----------
  const ABS = /[A-Za-z]:[\\/](?:[^\\/:*?"<>|\r\n`]+[\\/])*[^\\/:*?"<>|\r\n`]+?\.[A-Za-z0-9]{1,5}(?![A-Za-z0-9_])/g;
  const REL = /^(?:\.{1,2}[\\/])?[\w@ .\-]+(?:[\\/][\w@ .\-]+)*\.[A-Za-z0-9]{1,5}$/;
  const known = new Map(), inflight = new Set(); // candidate -> resolved abs path | false
  const projDir = () => { try { const p = S.projects.find((x) => x.id === S.cur); return p ? p.folder : ""; } catch (e) { return ""; } };
  const absOf = (raw) => { raw = raw.replace(/\//g, "\\"); if (/^[A-Za-z]:\\/.test(raw)) return raw; const d = projDir(); return d ? d + "\\" + raw.replace(/^\.\\/, "") : ""; };
  function mkLink(txt, abs, key) {
    const a = mk("a", "art-link", txt); a.dataset.p = abs; a.dataset.k = key; a.title = "Open beside chat: " + abs; return a;
  }
  function check(a) {
    const k = a.dataset.k; if (known.has(k)) { if (!known.get(k)) unlink(a); return; }
    if (inflight.has(k)) return; inflight.add(k);
    hq.art("stat", a.dataset.p).then((s) => { known.set(k, s.ok ? s.path : false); inflight.delete(k); document.querySelectorAll('a.art-link[data-k="' + CSS.escape(k) + '"]').forEach((x) => { if (!s.ok) unlink(x); }); }).catch(() => { known.set(k, false); inflight.delete(k); });
  }
  const unlink = (a) => { if (a.parentNode) a.replaceWith(document.createTextNode(a.textContent)); };
  const LANG = { html: "html", htm: "html", svg: "svg", md: "md", markdown: "md", csv: "csv" };
  function decorate(root) {
    if (!root) return;
    // 1. fenced code blocks
    root.querySelectorAll("pre[data-lang]").forEach((pre) => {
      const code = pre.querySelector("code"); if (!code || pre.querySelector(".art-open")) return;
      const txt = code.textContent; let ext = LANG[(pre.dataset.lang || "").toLowerCase()];
      if (!ext && !pre.dataset.lang) { const h = txt.trimStart().slice(0, 40).toLowerCase(); if (/^<!doctype html|^<html/.test(h)) ext = "html"; else if (/^<svg/.test(h)) ext = "svg"; }
      if (!ext) return;
      const b = mk("button", "ghost art-open", "▣ open as artifact"); b.title = "Render this block in the artifact pane beside the chat";
      b.onclick = async (e) => { e.stopPropagation(); const r = await hq.art("temp", { ext, text: txt }); if (!r.ok) return note(r.err, true); openPath(r.path, { title: ext + " block" }); };
      const cw = mk("div", "art-cw"); pre.replaceWith(cw); cw.append(pre, b);
    });
    // 2. inline `code` that is a whole path; 3. absolute paths and [[links]] in plain text
    const cand = [];
    root.querySelectorAll("code").forEach((c) => {
      if (c.closest("pre") || c.closest("a")) return; const t = c.textContent.trim();
      if (/^[A-Za-z]:[\\/]/.test(t) ? new RegExp("^" + ABS.source + "$").test(t) : REL.test(t) && /[\\/]|\.(md|html?|svg|png|jpe?g|gif|webp|pdf|csv|mp[34]|wav|webm|json|txt|js|css|ps1)$/i.test(t)) {
        const abs = absOf(t); if (!abs) return; const a = mkLink(c.textContent, abs, abs.toLowerCase()); a.classList.add("code"); c.textContent = ""; c.append(a); cand.push(a);
      }
    });
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement && !n.parentElement.closest("pre, a, code, button") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    for (const n of nodes) {
      const s = n.nodeValue; if (s.indexOf(":") < 0 && s.indexOf("[[") < 0) continue;
      const re = new RegExp(ABS.source + "|\\[\\[[^\\]\\n]+\\]\\]", "g"); let m, last = 0, frag = null;
      while ((m = re.exec(s))) {
        frag = frag || document.createDocumentFragment(); frag.append(s.slice(last, m.index)); last = m.index + m[0].length;
        if (m[0][0] === "[") { const l = m[0].slice(2, -2), a = mk("a", "art-link wl", l.split("|")[1] || l.split("|")[0]); a.dataset.l = l; a.title = "Open note beside chat"; frag.append(a); }
        else { const a = mkLink(m[0], m[0].replace(/\//g, "\\"), m[0].replace(/\//g, "\\").toLowerCase()); frag.append(a); cand.push(a); }
      }
      if (frag) { frag.append(s.slice(last)); n.replaceWith(frag); }
    }
    cand.forEach(check);
  }
  document.getElementById("log").addEventListener("click", async (e) => {
    const a = e.target.closest("a.art-link"); if (!a) return;
    e.preventDefault(); e.stopPropagation();
    if (a.classList.contains("wl")) {
      const d = projDir(); const p = d ? await hq.files("resolve", { from: d, link: a.dataset.l }) : null;
      return p ? openPath(p) : note("No note called “" + a.dataset.l.split("|")[0] + "” in this project", true);
    }
    openPath(a.dataset.p);
  });

  { const top = document.querySelector("#rev-ov .rev-top"), cl = document.getElementById("rv-close");
    if (top && cl) { const b = mk("button", "ghost", "⧉ beside chat"); b.title = "Open this item beside the chat"; b.onclick = () => { const i = typeof REV !== "undefined" && REV.cur; if (!i) return; const proj = S.cur; closeReview(); openReviewItem(i, proj); }; top.insertBefore(b, cl); } }
  window.HQArtifact = { open: openPath, openReview: openReviewItem, decorate, close: closePane, state: A, isOpen, setSide, setMax };
  layout();
})();
