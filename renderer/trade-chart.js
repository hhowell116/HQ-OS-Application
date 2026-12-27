// Trading floor helpers and price chart: line or candles, hover and arrow-key values, entry / stop / target lines whose
// labels never sit on each other. Bars come from the engine through hq.tradeChart; all text goes in with textContent.
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const h = (tag, props, ...kids) => { const e = document.createElement(tag); Object.assign(e, props || {}); e.append(...kids); return e; };
  const sv = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.append(e); return e; };

  // ---------- formatting ----------
  const usd = (n, sign) => (n == null ? "" : (sign ? (n < 0 ? "\u2212" : "+") : n < 0 ? "\u2212" : "") + "$" + Math.abs(Math.round(n)).toLocaleString("en-US"));
  const price = (n) => (n == null ? "" : "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const pct = (n) => (n == null ? "" : (n > 0 ? "\u25b2 +" : n < 0 ? "\u25bc \u2212" : "") + Math.abs(n).toFixed(2) + "%"); // arrow and sign: never colour alone
  const tone = (n) => (n > 0 ? "up" : n < 0 ? "dn" : "");
  const toDate = (v) => { if (v == null || v === "") return null; const d = new Date(typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v + "T12:00:00" : v); return isNaN(d) ? null : d; };
  const day = (v) => { const d = toDate(v); return d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : String(v || ""); };
  const clock = (d) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const when = (v) => { const d = toDate(v); if (!d) return ""; return (d.toDateString() === new Date().toDateString() ? "today" : day(d)) + " at " + clock(d); };
  const age = (v) => { const d = toDate(v); return d ? Date.now() - d : Infinity; };
  // old = more than 20 minutes behind while the market is open, or older than a long weekend
  const stale = (asOf, market) => !!toDate(asOf) && (age(asOf) > 4 * 86400000 || (market === "open" && age(asOf) > 20 * 60000));
  // what the second line on a price chart is (engine lib/chart.js): the day's average traded price so far, or the 50 day average close
  const avgName = (tf, lastT) => (tf === "1D" ? "Average price " + (new Date(lastT).toDateString() === new Date().toDateString() ? "today" : "that day") : tf === "5D" ? "Average price, restarting each day" : "Average of the last 50 days");
  window.HQTradeUI = { avgName, h, sv, usd, price, pct, tone, toDate, day, clock, when, age, stale };

  // ---------- bars: cached for a minute, one request per stock and range ----------
  const cache = new Map();
  function load(ticker, tf) {
    const key = ticker + "|" + tf, hit = cache.get(key);
    if (hit && Date.now() - hit.at < 60000) return hit.p;
    const p = Promise.resolve().then(() => hq.tradeChart({ ticker, tf })).catch(() => null).then((d) => d || { ok: false, err: "The chart could not be loaded." });
    const entry = { at: Date.now(), p }; cache.set(key, entry);
    if (cache.size > 60) cache.delete(cache.keys().next().value);
    p.then((d) => { if (!d.ok && cache.get(key) === entry) cache.delete(key); });
    return p;
  }

  const stamp = (t, tf) => { const d = new Date(t); return tf === "1D" ? clock(d) : tf === "5D" ? d.toLocaleDateString("en-US", { weekday: "short" }) + " " + clock(d) : d.toLocaleDateString("en-US", tf === "1Y" ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" }); };
  const axis = (t, tf) => { const d = new Date(t); return tf === "1D" ? clock(d) : tf === "5D" ? d.toLocaleDateString("en-US", { weekday: "short", day: "numeric" }) : d.toLocaleDateString("en-US", tf === "1Y" ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" }); };

  // mount(host, {mini}) -> { show({bars, avg, levels:[{kind, v}], kind, tf, name}), message(text) }
  function mount(host, opts) {
    const mini = !!(opts && opts.mini);
    host.classList.add("tr-pc");
    const svg = sv("svg", { role: "img" }), msg = h("p", { className: "tr-pc-msg" }), tip = h("div", { className: "tr-tip" });
    if (!mini) svg.setAttribute("tabindex", "0");
    host.replaceChildren(svg, msg, tip);
    let M = null, plot = null, at = null;

    function draw() {
      plot = null; svg.replaceChildren(); tip.style.opacity = 0;
      if (!M) return;
      const W = Math.round(host.clientWidth), H = Math.round(host.clientHeight); if (W < 40 || H < 30) return;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const bars = M.bars, n = bars.length, levels = (M.levels || []).filter((l) => l.v > 0), candles = M.kind === "candles" && !mini;
      const l = mini ? 2 : 56, r = levels.length ? (mini ? 92 : 108) : mini ? 2 : 12, t = 8, b = mini ? 6 : 22;
      let lo = Math.min(...bars.map((x) => (candles ? x.l : x.c))), hi = Math.max(...bars.map((x) => (candles ? x.h : x.c)));
      const span = hi - lo || hi * 0.01 || 1;
      for (const v of levels) if (v.v > lo - span * 2 && v.v < hi + span * 2) { lo = Math.min(lo, v.v); hi = Math.max(hi, v.v); } // far-away levels stay off the scale
      const pad = (hi - lo) * 0.07 || 0.5; lo -= pad; hi += pad;
      const x = (i) => (n === 1 ? l + (W - l - r) / 2 : l + 2 + ((W - l - r - 4) * i) / (n - 1)), y = (v) => t + ((H - t - b) * (hi - v)) / (hi - lo);
      plot = { x, y, n, W, l, r };
      if (!mini) {
        for (let k = 0; k <= 3; k++) { const v = lo + ((hi - lo) * k) / 3; sv("line", { x1: l, x2: W - r, y1: y(v), y2: y(v), class: "grid" }, svg); sv("text", { x: l - 8, y: y(v) + 4, "text-anchor": "end" }, svg).textContent = v >= 1000 ? v.toFixed(0) : v.toFixed(v >= 100 ? 1 : 2); }
        [...new Set([0, Math.floor((n - 1) / 2), n - 1])].forEach((i, k, a) => (sv("text", { x: x(i), y: H - 5, "text-anchor": a.length === 1 || (k && k < a.length - 1) ? "middle" : k ? "end" : "start" }, svg).textContent = axis(bars[i].t, M.tf)));
      }
      const path = (vals, cls) => { let d = "", on = false; vals.forEach((v, i) => { if (v == null) { on = false; return; } d += (on ? "L" : "M") + x(i).toFixed(1) + " " + y(Math.max(lo, Math.min(hi, v))).toFixed(1); on = true; }); if (d) sv("path", { d, class: cls }, svg); };
      if (M.avg && !mini) path(M.avg, "avg");
      if (candles) {
        const step = (W - l - r - 4) / Math.max(1, n - 1), bw = Math.max(1, Math.min(9, step * 0.64));
        bars.forEach((q, i) => {
          const up = q.c >= q.o, cls = up ? "cu" : "cd"; // up = hollow, down = filled
          sv("line", { x1: x(i), x2: x(i), y1: y(q.h), y2: y(Math.max(q.o, q.c)), class: cls }, svg);
          sv("line", { x1: x(i), x2: x(i), y1: y(Math.min(q.o, q.c)), y2: y(q.l), class: cls }, svg);
          sv("rect", { x: x(i) - bw / 2, y: y(Math.max(q.o, q.c)), width: bw, height: Math.max(1, Math.abs(y(q.o) - y(q.c))), class: cls }, svg);
        });
      } else if (n === 1) sv("circle", { cx: x(0), cy: y(bars[0].c), r: 3.5, class: "pt" }, svg);
      else path(bars.map((q) => q.c), "price");
      // levels: line at the true price, label pushed apart from its neighbours
      const gap = mini ? 12 : 16, top = t + 4, bottom = H - b - 1;
      const tags = levels.map((v) => ({ kind: v.kind, name: v.name, v: v.v, off: v.v > hi ? 1 : v.v < lo ? -1 : 0, y: Math.max(top, Math.min(bottom, y(v.v))) })).sort((a, z) => a.y - z.y || z.v - a.v);
      tags.forEach((q, i) => { q.ly = i ? Math.max(q.y, tags[i - 1].ly + gap) : q.y; });
      for (let i = tags.length - 1, lim = bottom; i >= 0; i--) { tags[i].ly = Math.min(tags[i].ly, lim); lim = tags[i].ly - gap; }
      for (const q of tags) {
        const name = q.name ? q.name : q.kind === "stop" ? "Stop" : q.kind === "target" ? "Target" : "Entry";
        if (!q.off) sv("line", { x1: l, x2: W - r, y1: y(q.v), y2: y(q.v), class: "lv " + q.kind }, svg);
        if (!q.off && Math.abs(q.ly - q.y) > 1) sv("line", { x1: W - r, x2: W - r + 5, y1: y(q.v), y2: q.ly, class: "lead " + q.kind }, svg);
        sv("text", { x: W - r + 8, y: q.ly + 4, class: "tag " + q.kind }, svg).textContent = `${name} ${price(q.v)}${q.off > 0 ? " \u2191" : q.off < 0 ? " \u2193" : ""}`;
      }
      if (!mini) sv("line", { y1: t, y2: H - b, class: "cross", opacity: 0 }, svg);
      const last = bars[n - 1];
      svg.setAttribute("aria-label", `${M.name || "Price"} ${M.tf || ""} chart. Last ${price(last.c)}, ${stamp(last.t, M.tf)}. ${tags.map((q) => `${q.kind} ${price(q.v)}`).join(", ")}.${mini ? "" : " Use arrow keys to read values."}`);
    }

    function read(i) {
      if (!plot || mini) return; at = Math.max(0, Math.min(plot.n - 1, i)); const bars = M.bars, q = bars[at];
      const rows = [h("span", {}, "Close ", h("b", { textContent: price(q.c) })), h("span", { textContent: `Open ${price(q.o)}` }), h("span", { textContent: `High ${price(q.h)} \u00b7 Low ${price(q.l)}` })];
      if (q.v != null) rows.push(h("span", { textContent: "Shares traded " + q.v.toLocaleString("en-US") }));
      if (M.avg && M.avg[at] != null) rows.push(h("span", { textContent: `${avgName(M.tf, bars[bars.length - 1].t)} ${price(M.avg[at])}` }));
      tip.replaceChildren(h("span", { textContent: stamp(q.t, M.tf) }), ...rows); tip.style.opacity = 1;
      const px = plot.x(at); tip.style.left = Math.max(0, px > plot.W / 2 ? px - tip.offsetWidth - 12 : px + 12) + "px";
      const c = svg.querySelector(".cross"); c.setAttribute("x1", px); c.setAttribute("x2", px); c.setAttribute("opacity", 1);
    }
    const hide = () => { tip.style.opacity = 0; const c = svg.querySelector(".cross"); if (c) c.setAttribute("opacity", 0); };
    if (!mini) {
      svg.onpointermove = (e) => { if (!plot) return; const q = svg.getBoundingClientRect(), px = e.clientX - q.left; read(plot.n === 1 ? 0 : Math.round(((px - plot.x(0)) / (plot.x(plot.n - 1) - plot.x(0))) * (plot.n - 1))); };
      svg.onpointerleave = hide; svg.onblur = hide; svg.onfocus = () => { if (plot) read(at == null ? plot.n - 1 : at); };
      svg.onkeydown = (e) => { if (!plot) return; const to = e.key === "ArrowLeft" ? (at == null ? plot.n : at) - 1 : e.key === "ArrowRight" ? (at == null ? -1 : at) + 1 : e.key === "Home" ? 0 : e.key === "End" ? plot.n - 1 : null; if (to != null) { e.preventDefault(); read(to); } };
    }
    new ResizeObserver(() => draw()).observe(host);
    return {
      show(model) { M = model; at = null; msg.textContent = ""; msg.hidden = true; svg.style.display = ""; draw(); },
      message(text) { M = null; plot = null; svg.replaceChildren(); svg.removeAttribute("aria-label"); svg.style.display = "none"; tip.style.opacity = 0; msg.textContent = text; msg.hidden = false; },
    };
  }

  window.HQTradeChart = { mount, load };
})();
