// Trading floor, Stocks tab: every stock on the floor's list on the left, the chosen one with its chart and facts on
// the right. Facts open on click. Everything comes from watch.json as cleaned by trade-ipc.js.
(function () {
  "use strict";
  const { h, sv, usd, price, pct, tone, when, stale, avgName } = window.HQTradeUI;
  const STATUS = { thinking: "Thinking", waiting: "Waiting", held: "Held", close: "Almost", watching: "Watching", passed: "Passed" };
  const ORDER = Object.keys(STATUS), TFS = ["1D", "5D", "1M", "1Y"], FIRST = 8;

  function spark(values) {
    const s = sv("svg", { viewBox: "0 0 60 22", class: "tr-spark", "aria-hidden": "true" });
    if (values.length > 1) { const lo = Math.min(...values), span = Math.max(...values) - lo || 1; sv("path", { d: values.map((v, i) => (i ? "L" : "M") + ((60 * i) / (values.length - 1)).toFixed(1) + " " + (20 - (18 * (v - lo)) / span).toFixed(1)).join("") }, s); }
    return s;
  }
  const testerText = (t) => (t ? (t.wonPct != null ? `Made money in ${Math.round(t.wonPct)}% of ${t.cases} past cases` : `${t.cases} past cases`) + (t.avg != null ? `, ${t.avg > 0 ? "+" : t.avg < 0 ? "\u2212" : ""}${Math.abs(t.avg).toFixed(2)}% on average after costs.` : ".") : "");
  // a long term plan has no target and no fixed stop: its "stop" is the average it has to stay above
  // (a Congress mirror plan has no target either, but its stop is a real one)
  const noStop = (floor, p, source) => source !== "mirror" && floor === "long" && !!p && p.target == null;
  const lossName = (none) => (none ? "Amount at risk" : "Loss if the stop hits");
  const planText = (p, floor) => (p ? [p.dollars != null ? "Buy " + usd(p.dollars) : "", "entry near " + price(p.entry), noStop(floor, p) ? "no fixed stop" : "stop " + price(p.stop), p.target != null ? "target " + price(p.target) : "", p.maxLoss != null ? lossName(noStop(floor, p)).toLowerCase() + " " + usd(p.maxLoss) : ""].filter(Boolean).join(" \u00b7 ") : "");
  const levels = (floor, p, stop) => (p ? [["entry", p.entry], ["stop", stop === false ? null : p.stop], ["target", p.target]].filter((x) => x[1] != null).map(([k, v]) => ({ kind: k, v, name: k === "stop" && noStop(floor, p) ? "Sell line" : "" })) : []);

  function create(root, ctx) {
    const sel = { short: "", long: "" }, tfs = { short: "1D", long: "1Y" }, all = { short: false, long: false }, open = new Set();
    let kind = "line", floor = "short", data = null, order = [], orderKey = "", want = "", drawn = "", memo = "";

    const stamp = h("p", { className: "tr-stamp" }), rows = h("div", { className: "tr-rows" }), more = h("button", { className: "tr-link tr-more", type: "button" });
    const left = h("div", { className: "tr-list" }, stamp, rows, more);
    const head = h("div", { className: "tr-dh" });
    const tfRow = h("div", { className: "tr-seg tr-tf", role: "group" }, ...TFS.map((t) => h("button", { type: "button", textContent: t, onclick: () => { tfs[floor] = t; paint(floor, data); } })));
    tfRow.setAttribute("aria-label", "Chart range");
    const kindBtn = h("button", { type: "button", className: "tr-link", onclick: () => { kind = kind === "line" ? "candles" : "line"; drawn = ""; paint(floor, data); } });
    const key = h("span", { className: "tr-avgkey" }, h("i"), h("span"));
    const host = h("div", { className: "tr-chartbox" }), asof = h("p", { className: "tr-asof" }), note = h("p", { className: "tr-why" }), more2 = h("div", { className: "tr-facts" });
    const right = h("div", { className: "tr-detail" }, head, h("div", { className: "tr-tools" }, tfRow, kindBtn, key), host, asof, note, more2);
    const empty = h("p", { className: "tr-empty", textContent: "No stocks are on this floor\u2019s list." });
    root.replaceChildren(left, right, empty);
    const chart = window.HQTradeChart.mount(host);

    more.onclick = () => { all[floor] = !all[floor]; paint(floor, data); };
    rows.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const list = [...rows.children], i = list.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault(); const to = list[i + (e.key === "ArrowDown" ? 1 : -1)]; if (to) { to.focus(); to.click(); }
    });

    const stocks = () => (data && data.watch ? data.watch.stocks : []);
    const chosen = () => stocks().find((s) => s.ticker === sel[floor]);

    function paintList() {
      const byName = new Map(stocks().map((s) => [s.ticker, s]));
      const sorted = [...byName.values()].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.near - a.near).map((s) => s.ticker);
      // while the pointer or keyboard is in the list the order holds still, so nothing moves under a click
      const hold = orderKey === floor && (rows.matches(":hover") || rows.contains(document.activeElement));
      order = hold ? order.filter((t) => byName.has(t)).concat(sorted.filter((t) => !order.includes(t))) : sorted; orderKey = floor;
      if (!byName.has(sel[floor])) sel[floor] = order[0] || "";
      let shown = all[floor] ? order : order.slice(0, FIRST);
      if (sel[floor] && !shown.includes(sel[floor])) shown = shown.concat(sel[floor]);
      const old = new Map([...rows.children].map((e) => [e.dataset.t, e]));
      shown.forEach((t, i) => {
        const s = byName.get(t); let row = old.get(t);
        if (!row) { row = h("button", { type: "button", className: "tr-row", onclick: () => { sel[floor] = t; paint(floor, data); } }); row.dataset.t = t; }
        const sig = JSON.stringify([floor, s.name, s.price, s.changePct, s.status, s.spark]);
        if (row.dataset.sig !== sig) {
          row.dataset.sig = sig;
          row.replaceChildren(h("span", { className: "tr-r1" }, h("b", { textContent: t }), h("small", { textContent: s.name })), spark(s.spark),
            h("span", { className: "tr-r3" }, h("span", { textContent: price(s.price) || "no price" }), h("small", { textContent: pct(s.changePct), className: tone(s.changePct) })),
            h("span", { className: "tr-stat st-" + s.status, textContent: STATUS[s.status] }));
        }
        row.setAttribute("aria-pressed", String(t === sel[floor]));
        if (rows.children[i] !== row) rows.insertBefore(row, rows.children[i] || null);
        old.delete(t);
      });
      old.forEach((e) => e.remove());
      more.hidden = order.length <= FIRST; more.textContent = all[floor] ? "Show fewer" : `Show all ${order.length}`;
    }

    function section(id, title, kids) {
      const d = h("details", { open: open.has(id) }, h("summary", { textContent: title }), ...kids);
      d.ontoggle = () => (d.open ? open.add(id) : open.delete(id));
      return d;
    }
    const ul = (list) => h("ul", {}, ...list.map((x) => h("li", { textContent: x.charAt(0).toUpperCase() + x.slice(1) })));

    function paintDetail() {
      const s = chosen(); right.hidden = !s; if (!s) return;
      const market = data.watch.market, old = stale(s.asOf, market);
      tfRow.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === tfs[floor])));
      kindBtn.textContent = kind === "line" ? "Show candles" : "Show line";
      const sig = JSON.stringify([floor, s, old]);
      if (sig === memo) return; memo = sig;
      head.replaceChildren(h("h3", { textContent: s.ticker }), h("span", { className: "tr-dn", textContent: [s.name, s.group].filter(Boolean).join(" \u00b7 ") }),
        h("b", { textContent: price(s.price) }), h("span", { className: tone(s.changePct), textContent: pct(s.changePct) }));
      note.textContent = s.note;
      const facts = [];
      if (s.plan) facts.push(h("p", { className: "tr-planline", textContent: planText(s.plan, floor) }));
      const unknown = s.checks.filter((c) => c.ok === null).length;
      if (s.checks.length) facts.push(section("checks", `Entry checks: ${s.checks.filter((c) => c.ok).length} of ${s.checks.length} met` + (unknown ? `, ${unknown} not known yet` : ""), [h("ul", { className: "tr-checks" }, ...s.checks.map((c) => h("li", { className: c.ok === true ? "met" : c.ok === null ? "unknown" : "" }, h("b", { textContent: c.ok === true ? "\u2713 Met" : c.ok === null ? "? Not known" : "\u2717 Not met" }), h("span", { textContent: c.label + (c.value ? ": " + c.value : "") }))))]));
      if (s.for.length || s.against.length) facts.push(section("sides", "For and against" + (s.score ? `: ${s.score.bull} for, ${s.score.bear} against` : ""), [h("h4", { textContent: "For" }), ul(s.for.length ? s.for : ["Nothing."]), h("h4", { textContent: "Against" }), ul(s.against.length ? s.against : ["Nothing."])]));
      if (s.tester) facts.push(section("tester", "This kind of trade, in the past", [h("p", { textContent: testerText(s.tester) })]));
      if (s.filings) facts.push(section("filings", "Filings", [h("p", { textContent: s.filings })]));
      if (s.mirror) facts.push(section("mirror", "Congress mirror", [h("p", { textContent: s.mirror }), h("button", { type: "button", className: "tr-link", textContent: "Open on the Congress page", onclick: () => ctx.congress(s.ticker) })]));
      more2.replaceChildren(...facts);
    }

    function levelsFor(s) {
      return levels(floor, s.plan || ((data.state && data.state.holdings) || []).find((x) => x.ticker === s.ticker));
    }
    function keyLine(name) { key.hidden = !name; key.lastChild.textContent = name || ""; }
    async function paintChart() {
      const s = chosen(); if (!s || !root.clientWidth) return; // loaded only when it is on screen
      const tf = tfs[floor], key = floor + "|" + s.ticker + "|" + tf, market = data.watch.market;
      if (key !== want) { want = key; drawn = ""; keyLine(); chart.message("Loading the chart\u2026"); asof.textContent = ""; asof.classList.remove("old"); }
      const d = await window.HQTradeChart.load(s.ticker, tf);
      if (key !== want) return; // another stock or range was picked meanwhile
      if (!d.ok || !d.bars.length) { drawn = ""; asof.textContent = ""; keyLine(); return chart.message(d.ok ? d.note || "There is no price history for this range." : d.err); }
      const now = chosen(); if (!now) return;
      const levels = levelsFor(now), sig = JSON.stringify([key, kind, levels, d.asOf, d.bars.length, d.bars[d.bars.length - 1].c]);
      const old = stale(d.asOf, market) || !!d.note;
      asof.classList.toggle("old", old);
      asof.textContent = [old ? "Old data." : "", d.note || "", d.asOf ? "Prices as of " + when(d.asOf) + "." : ""].filter(Boolean).join(" ");
      keyLine(d.avg ? avgName(tf, d.bars[d.bars.length - 1].t) : "");
      if (sig !== drawn) { drawn = sig; chart.show({ bars: d.bars, avg: d.avg, levels, kind, tf, name: s.ticker }); }
    }

    function paint(f, d) {
      if (f !== floor) { memo = ""; drawn = ""; want = ""; }
      floor = f; data = d;
      const list = stocks(), w = data && data.watch;
      empty.hidden = !!list.length; left.hidden = !list.length; if (!list.length) { right.hidden = true; return; }
      stamp.textContent = (data.bad.includes("watch.json") ? "The list can\u2019t be read; showing the last good copy. " : "") + (w.updatedAt ? "Checked " + when(w.updatedAt) : "");
      paintList(); paintDetail(); paintChart();
    }
    return { paint, reset() { memo = ""; drawn = ""; }, redraw() { drawn = ""; if (data) paintChart(); } };
  }

  window.HQTradeStocks = { create, testerText, planText, noStop, lossName, levels };
})();
