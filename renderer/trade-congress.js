// Trading floor, Congress tab (long floor only): what members of Congress reported buying, what the mirror bot did
// about it, and whether filings changed what the main Long bot decided. Everything comes from mirror.json as cleaned by
// trade-ipc.js; nothing about the bots' decisions is worked out here. All data text goes in with textContent.
(function () {
  "use strict";
  const { h, sv, usd, price, toDate, day, when } = window.HQTradeUI;
  const DID = { held: "Bought", buying: "Buys at next open", waiting: "Waiting", skipped: "Skipped", full: "No room", excluded: "Never-buy list", cancelled: "Cancelled" };
  const ACTION = { ordered: "Ordered", bought: "Bought", sold: "Sold", skipped: "Skipped", cancelled: "Cancelled" };
  const EFFECT = { for: "\u25b2 A point for", against: "\u25bc A point against", none: "\u2013 No point" };
  const FIRST = { signals: 5, filings: 4, actions: 3, influence: 5 };

  const count = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
  const between = (a, b) => { const x = toDate(a), y = toDate(b); return x && y ? Math.round((y - x) / 86400000) : null; };
  const ageOf = (d) => { const x = toDate(d); if (!x) return null; const now = new Date(); now.setHours(12, 0, 0, 0); return Math.max(0, Math.round((now - x) / 86400000)); };
  const oldText = (d) => { const n = ageOf(d); return n == null ? "" : n === 0 ? "today" : count(n, "day") + " old"; };
  const lateText = (n) => (n == null ? "" : n <= 0 ? "published the same day" : "published " + count(n, "day") + " after the trade");
  const tradeLine = (r) => [r.traded ? "traded " + day(r.traded) + " (" + oldText(r.traded) + ")" : "", r.published ? "published " + day(r.published) + (between(r.traded, r.published) != null ? ", " + count(between(r.traded, r.published), "day") + " later" : "") : ""].filter(Boolean).join(", ");
  const sideWord = (s) => (s === "sell" ? "sold" : "bought");
  const counts = (x) => (x.buyers == null ? "" : count(x.buyers, "member") + " bought" + (x.sellers == null ? "" : ", " + x.sellers + " sold"));
  const outcome = (x) => cap(x.note.replace(/^Not bought( today)?: /, ""));
  const changedText = (c) => (c === true ? "It changed the decision" : c === false ? "Same decision without it" : "Not known if it changed anything");
  const tone = (n) => (n > 0 ? "up" : n < 0 ? "dn" : "");

  // ---------- the side panel: one signal, holding or scored stock ----------
  // -> { title, sub, rows, chart: {ticker, levels} } or null
  function content(m, what) {
    if (!m) return null;
    const t = what.mirrorHold || what.mirrorSignal || what.mirrorEffect;
    if (what.mirrorEffect) {
      const x = (m.influence || []).find((o) => o.ticker === t); if (!x) return null;
      return {
        title: t, sub: x.name, chart: { ticker: t }, rows: [["What the filings did", x.text], ["Effect on the score", EFFECT[x.effect] + (x.points ? " (" + count(Math.abs(x.points), "point") + ")" : "")], ["Did it change anything?", changedText(x.changed)],
          ["Score", x.bull != null && x.bear != null ? x.bull + " for, " + x.bear + " against" : ""], ["The main bot\u2019s decision", cap(x.decision)], ["Filings counted", x.buys != null && x.sells != null ? count(x.buys, "buy") + ", " + count(x.sells, "sale") : ""]].filter((r) => r[1]),
      };
    }
    const held = m.holdings.find((o) => o.ticker === t), sig = m.signals.find((o) => o.ticker === t);
    const x = what.mirrorHold ? held : sig; if (!x) return null;
    // an older engine sends no member list with a signal: the newest filings name them
    const filed = sig && sig.members.length ? sig.members : m.recent.filter((r) => r.ticker === t);
    const times = new Map(); // the same line filed twice is shown once
    for (const r of filed) { const text = `${r.member}${r.chamber ? " (" + r.chamber + ")" : ""}: ${sideWord(r.side)}${r.amount ? " " + r.amount : ""}\n${cap(tradeLine(r))}`; times.set(text, (times.get(text) || 0) + 1); }
    const lines = [...times].map(([text, n]) => text + (n > 1 ? `\nFiled ${n} times` : ""));
    const rows = what.mirrorHold
      ? [["Gain or loss", usd(x.pnl, 1)], ["Why", x.why], ["Bought", x.bought ? day(x.bought) : ""], ["Entry price", price(x.entry)], ["Price now", price(x.last)], ["Stop", price(x.stop)], ["Newest filing", x.newestFiling ? day(x.newestFiling) : ""], ["Members who reported buying", lines.length ? "" : x.members.join("\n")]]
      : [["What the bot did", x.note], ["Buy rule", x.need || counts(x)], ["Newest trade", x.newestTrade ? cap(oldText(x.newestTrade)) + " (" + day(x.newestTrade) + "), " + lateText(x.delayDays) : ""]];
    rows.push(["What was filed", lines.slice(0, 3).join("\n\n")]);
    return { title: t, sub: what.mirrorHold ? "Held by the mirror bot" : x.name, rows: rows.filter((r) => r[1]), more: lines.length > 3 ? { label: `Show all ${lines.length} filings`, text: lines.slice(3).join("\n\n") } : null, chart: { ticker: t, stop: held && held.stop, entry: held && held.entry } };
  }

  // ---------- the small line chart: this test against the same money in the S&P 500 ----------
  function line(points, closed) { // closed: say the line ends at a market close
    const W = 600, H = 90, all = points.flatMap((p) => [p.mirror, p.spy]), lo = Math.min(...all), span = Math.max(...all) - lo || 1, last = points[points.length - 1];
    const s = sv("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", class: "tr-cline", role: "img", "aria-label": `${day(points[0].d)} to ${day(last.d)}. This test ${usd(last.mirror)}, the same money in the S&P 500 ${usd(last.spy)}.` });
    for (const [k, cls] of [["spy", "spy"], ["mirror", "own"]]) sv("path", { class: cls, d: points.map((p, i) => (i ? "L" : "M") + ((W * i) / (points.length - 1)).toFixed(1) + " " + (H - 5 - ((H - 10) * (p[k] - lo)) / span).toFixed(1)).join("") }, s);
    const key = (cls, text) => h("span", { className: "tr-key" }, h("i", { className: cls }), text);
    return h("div", {}, s, h("p", { className: "tr-ckey" }, key("own", `This test ${usd(last.mirror)}`), key("spy", `Same money in the S&P 500 ${usd(last.spy)}`), h("span", { textContent: `${day(points[0].d)} to ${closed ? "the close on " : ""}${day(last.d)}` })));
  }

  // ---------- the page ----------
  // ctx: { open(what) }
  function create(root, ctx) {
    const all = {}; let memo = "", data = null;
    const p = (text, cls) => h("p", { className: cls || "tr-empty", textContent: text });
    const b = (text) => h("b", { textContent: text });
    const span = (text, cls) => h("span", { className: cls || "", textContent: text });
    const small = (text, cls) => h("small", { className: cls || "", textContent: text });
    function row(key, cls, what, ...kids) {
      const e = h("button", { type: "button", className: "tr-crow " + cls, onclick: () => ctx.open(what) }, ...kids); e.dataset.k = key; return e;
    }
    function short(id, items, make) {
      const n = FIRST[id], out = (all[id] ? items : items.slice(0, n)).map(make);
      if (items.length > n) {
        const more = h("button", { type: "button", className: "tr-link", textContent: all[id] ? "Show fewer" : `Show all ${items.length}`, onclick: () => { all[id] = !all[id]; memo = ""; paint(data); } });
        more.dataset.k = "more-" + id; out.push(more);
      }
      return out;
    }
    const section = (title, ...kids) => h("section", {}, h("h2", { textContent: title }), ...kids);

    function found(m) {
      const rows = m.signals.length
        ? short("signals", m.signals, (x) => row("s-" + x.ticker, "sig", { mirrorSignal: x.ticker },
          h("span", { className: "tr-cwho" }, b(x.ticker), small(x.name)),
          h("span", { className: "tr-cwhat" }, span(x.need || counts(x)), small([x.newestTrade ? "Newest trade " + oldText(x.newestTrade) : "", lateText(x.delayDays)].filter(Boolean).join(", "))),
          h("span", { className: "tr-cdid" }, b(DID[x.status] || "Bot"), small(outcome(x)))))
        : [p(m.source.ok ? "No stock has enough reported buying right now. It takes at least 2 members buying within 45 days, and more buyers than sellers." : "No signals to show.")];
      const feed = m.recent.length
        ? [h("h3", { textContent: "Newest filings" }), ...short("filings", m.recent, (r) => h("p", { className: "tr-cfile" }, span(`${r.member}${r.chamber ? " (" + r.chamber + ")" : ""} ${sideWord(r.side)} ${r.ticker}${r.amount ? ", " + r.amount : ""}`), small([r.traded ? "Trade " + oldText(r.traded) : "", lateText(between(r.traded, r.published))].filter(Boolean).join(", "))))]
        : [];
      return section("1. What members of Congress reported buying", h("h3", { textContent: "Stocks that meet the rule" }), ...rows, ...feed);
    }

    function did(m) {
      const kids = [];
      const value = [m.equity != null ? "Worth " + usd(m.equity) + (m.startEquity != null ? ", started with " + usd(m.startEquity) : "") : "", m.vsSpy != null ? usd(m.vsSpy, 1) + " against the S&P 500" : ""].filter(Boolean).join(" \u00b7 ");
      if (value) kids.push(p(value, "tr-cvalue"));
      if (m.equityLine && m.equityLine.length > 1) kids.push(line(m.equityLine));
      else kids.push(p(m.equityLine ? "The line chart starts after two trading days." : "This engine does not draw the line against the S&P 500 yet."));
      kids.push(h("h3", { textContent: "Owns now" }), ...(m.holdings.length ? m.holdings.map((o) => row("h-" + o.ticker, "hold", { mirrorHold: o.ticker }, b(o.ticker), span(o.bought ? "Bought " + day(o.bought) : "Held"), h("em", { textContent: usd(o.pnl, 1), className: tone(o.pnl) }))) : [p("Nothing right now.")]));
      kids.push(h("h3", { textContent: "Latest actions" }));
      if (!m.decisions) kids.push(p("This engine does not keep a list of its actions yet."));
      else if (!m.decisions.length) kids.push(p("No actions yet."));
      else kids.push(...short("actions", m.decisions.slice().reverse(), (d) => h("p", { className: "tr-cact" }, b(`${ACTION[d.action]} ${d.ticker}`), span(cap(d.reason.replace(/^(Not bought|Sold): /, ""))), small(d.ts ? day(d.ts) : ""))));
      return section("2. What the mirror bot did", ...kids);
    }

    function influence(m) {
      const title = "3. Did filings change the main Long bot?";
      if (!m.influence) return section(title, p(m.influenceNote || "This engine does not say yet whether filings changed a decision."));
      if (!m.influence.length) return section(title, p(m.influenceNote || "The main Long bot has not scored any stock yet."));
      const n = m.influence.filter((x) => x.changed === true).length, unknown = m.influence.filter((x) => x.changed == null).length;
      const sum = (n ? `Yes: filings changed ${count(n, "decision")}` : "No decision changed because of filings") + `, out of ${count(m.influence.length, "stock")} it looked at last.` + (unknown ? ` Not known for ${unknown}.` : "");
      const rank = (x) => (x.changed === true ? 0 : x.effect !== "none" ? 1 : 2);
      const list = m.influence.slice().sort((a, z) => rank(a) - rank(z));
      return section(title, p(sum, "tr-csum"), ...short("influence", list, (x) => row("i-" + x.ticker, "inf", { mirrorEffect: x.ticker },
        h("span", { className: "tr-cwho" }, b(x.ticker), small(x.name)), span(EFFECT[x.effect], "tr-ceff"), span(changedText(x.changed), x.changed === true ? "tr-cyes" : "tr-cno"))));
    }

    function paint(d) {
      data = d;
      const m = d.mirror, broken = d.bad.includes("mirror.json");
      const sig = JSON.stringify([m && Object.assign({}, m, { updatedAt: 0 }), broken, d.loading, new Date().toDateString()]);
      const stamp = root.querySelector(".tr-stamp");
      if (sig === memo) { if (stamp && m && m.updatedAt) stamp.textContent = "Checked " + when(m.updatedAt); return; }
      memo = sig;
      const focus = root.contains(document.activeElement) ? document.activeElement.dataset.k : "";
      const kids = [p(`A test with its own ${m && m.startEquity != null ? usd(m.startEquity) + " of " : ""}paper money: it copies stocks that members of Congress report buying. Those reports become public late, often weeks after the trade.`, "tr-cintro")];
      if (!m) kids.push(p(d.loading ? "Reading the filings." : broken ? "The Congress data file can\u2019t be read. Nothing is shown until the engine writes a good one." : "No Congress data yet. It shows up after the engine is updated and has run.", "tr-cstate"));
      else {
        if (broken) kids.push(p("The Congress data file can\u2019t be read; showing the last good copy.", "tr-cwarn"));
        if (!m.source.ok) kids.push(p([m.source.note || "The filings source is not answering.", m.source.asOf ? "Last good data " + when(m.source.asOf) + "." : "No good data yet."].join(" "), "tr-cwarn"));
        if (m.updatedAt) kids.push(p("Checked " + when(m.updatedAt), "tr-stamp"));
        kids.push(found(m), did(m), influence(m));
      }
      root.replaceChildren(h("div", { className: "tr-ccol" }, ...kids));
      if (focus) { const e = root.querySelector(`[data-k="${CSS.escape(focus)}"]`); if (e) e.focus({ preventScroll: true }); }
    }
    return { paint, reset() { memo = ""; } };
  }

  window.HQTradeCongress = { create, content, line, count, cap };
})();
