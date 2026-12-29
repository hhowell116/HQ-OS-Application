// Trading floor, Strength tab (long floor only): a separate paper test that owns the strongest, steadiest big stocks.
// Everything comes from strength.json as cleaned by trade-ipc.js; nothing about the bot's choices is worked out here.
// All data text goes in with textContent.
(function () {
  "use strict";
  const { h, usd, price, toDate, day, when, age } = window.HQTradeUI;
  const { line, count, cap } = window.HQTradeCongress;
  const ACTION = { ordered: "Ordered", bought: "Bought", sold: "Sold", skipped: "Skipped", cancelled: "Cancelled" };
  const FIRST = { ranks: 10, actions: 3 };
  const OLD = 36 * 3600000; // the engine rewrites the file while it runs

  const status = (x) => ({ held: "Held", buying: "Buys at next open", selling: "Sells at next open", full: "No room" })[x.status] || (x.rank > 10 ? "Below the top 10" : "Not bought");
  const tone = (n) => (n > 0 ? "up" : n < 0 ? "dn" : "");
  const ret = (n) => (n == null ? "" : (n < 0 ? "\u2212" : "+") + Math.abs(n).toFixed(1) + "%");
  const past = (d) => { const x = toDate(d), now = new Date(); now.setHours(0, 0, 0, 0); return !!x && x < now; };

  // ---------- the side panel: one ranked or held stock ----------
  // -> { title, sub, rows, chart: {ticker, entry} } or null
  function content(m, t) {
    if (!m) return null;
    const held = m.holdings.find((o) => o.ticker === t), x = m.ranks.find((o) => o.ticker === t);
    if (!held && !x) return null;
    const rows = [
      ["Now", x ? status(x) : "Held"], ["Why", x ? x.why : held.why], ["Rank", x ? String(x.rank) : "Not in the top " + (m.ranks.length || 30)], ["12-month return", x ? ret(x.return12) : ""],
      ...(held ? [["Gain or loss", usd(held.pnl, 1)], ["Why it was bought", x ? held.why : ""], ["Bought", held.bought ? day(held.bought) : ""], ["Entry price", price(held.entry)], ["Price now", price(held.last)], ["Dividends", held.dividends ? price(held.dividends) : ""], ["When it is sold", held.note]] : []),
    ];
    return { title: t, sub: (held && held.name) || (x && x.name) || "", rows: rows.filter((r) => r[1]), chart: { ticker: t, entry: held && held.entry } };
  }

  // ---------- the page ----------
  // ctx: { open(what) }
  function create(root, ctx) {
    const all = {}; let memo = "", data = null;
    const p = (text, cls) => h("p", { className: cls || "tr-empty", textContent: text });
    const b = (text) => h("b", { textContent: text });
    const span = (text, cls) => h("span", { className: cls || "", textContent: text });
    const small = (text, cls) => h("small", { className: cls || "", textContent: text });
    const section = (title, ...kids) => h("section", {}, h("h2", { textContent: title }), ...kids);
    function row(key, cls, ticker, ...kids) {
      const e = h("button", { type: "button", className: "tr-crow " + cls, onclick: () => ctx.open({ strength: ticker }) }, ...kids); e.dataset.k = key; return e;
    }
    function short(id, items, make) {
      const n = FIRST[id], out = (all[id] ? items : items.slice(0, n)).map(make);
      if (items.length > n) {
        const more = h("button", { type: "button", className: "tr-link", textContent: all[id] ? "Show fewer" : `Show all ${items.length}`, onclick: () => { all[id] = !all[id]; memo = ""; paint(data); } });
        more.dataset.k = "more-" + id; out.push(more);
      }
      return out;
    }

    function owns(m) {
      const kids = [];
      const value = [m.equity != null ? "Worth " + usd(m.equity) + (m.startEquity != null ? ", started with " + usd(m.startEquity) : "") : "", m.vsSpy != null ? usd(m.vsSpy, 1) + " against the S&P 500" : ""].filter(Boolean).join(" \u00b7 ");
      if (value) kids.push(p(value, "tr-cvalue"));
      if (m.dividends > 0) kids.push(p(`Includes ${price(m.dividends)} of dividends. The past tests counted none.`, "tr-snote"));
      const points = (m.equityLine || []).map((x) => ({ d: x.d, mirror: x.strength, spy: x.spy }));
      if (points.length > 1) {
        const last = points[points.length - 1];
        // the line has one point a market day, so during a day it can trail the value above it
        kids.push(line(points, m.equity != null && usd(m.equity) !== usd(last.mirror)));
      } else kids.push(p("The line chart starts after two trading days."));
      kids.push(h("h3", { textContent: "Owns now" }), ...(m.holdings.length ? m.holdings.map((o) => row("h-" + o.ticker, "hold", o.ticker, b(o.ticker), span([o.name, o.bought ? "bought " + day(o.bought) : ""].filter(Boolean).join(" \u00b7 "), "tr-sname"), h("em", { textContent: usd(o.pnl, 1), className: tone(o.pnl) }))) : [p("Nothing right now.")]));
      kids.push(h("h3", { textContent: "Latest actions" }));
      if (!m.actions.length) kids.push(p("No actions yet."));
      else kids.push(...short("actions", m.actions.slice().reverse(), (d) => h("p", { className: "tr-cact" }, b(`${ACTION[d.action]} ${d.ticker}`), span(cap(d.reason.replace(/^(Not bought|Sold): /, ""))), small(d.ts ? day(d.ts) : ""))));
      return section("What it owns", ...kids);
    }

    function ranking(m) {
      if (!m.ranks.length) return section("The ranking", p("No ranking yet."));
      return section("The ranking", p("Strongest and steadiest first, as of the last check. The return covers 12 months, leaving out the most recent one.", "tr-snote"),
        ...short("ranks", m.ranks, (x) => row("r-" + x.ticker, "rank", x.ticker, span(String(x.rank), "tr-srank"),
          h("span", { className: "tr-cwho" }, b(x.ticker), small(x.name)),
          span(x.return12 == null ? "" : ret(x.return12) + " in 12 months", "tr-sret"),
          span(status(x), x.status === "held" || x.status === "buying" || x.status === "selling" ? "tr-cyes" : "tr-cno"))));
    }

    // the file's own word on what could not be done, and how old it is
    function warnings(m, broken) {
      const out = [];
      if (broken) out.push("The Strength data file can\u2019t be read; showing the last good copy.");
      if (!m.source.ok) out.push([m.source.note || "The price source is not answering.", m.source.asOf ? "Last good prices " + day(m.source.asOf) + "." : "No good prices yet."].join(" "));
      if (age(m.updatedAt) > OLD) out.push((when(m.updatedAt) ? "Last updated " + when(m.updatedAt) + "." : "It does not say when it was last updated.") + " The engine may not be running, so this can be old.");
      if (past(m.nextCheck)) out.push(`The check for ${day(m.nextCheck)} has not run yet.`);
      return out.map((t) => p(t, "tr-cwarn"));
    }

    function paint(d) {
      data = d;
      const m = d.strength, broken = d.bad.includes("strength.json");
      const sig = JSON.stringify([m && Object.assign({}, m, { updatedAt: 0 }), broken, m && age(m.updatedAt) > OLD, d.loading, new Date().toDateString()]);
      if (sig === memo) return;
      memo = sig;
      const focus = root.contains(document.activeElement) ? document.activeElement.dataset.k : "";
      const start = m && m.startEquity != null ? m.startEquity : 10000;
      const kids = [p(`A test with its own ${usd(start)} of paper money that owns up to 10 of the strongest, steadiest big stocks and checks once a month.`, "tr-cintro"), p("In past tests it came close to passing but did not, so it is not proven.", "tr-cintro")];
      if (!m) kids.push(p(d.loading ? "Reading the test." : broken ? "The Strength data file can\u2019t be read. Nothing is shown until the engine writes a good one." : "No Strength data yet.", "tr-cstate"));
      else {
        kids.push(...warnings(m, broken));
        const checked = !!m.asOf;
        if (checked) {
          kids.push(p([`Checked ${day(m.asOf)}.`, m.nextCheck && !past(m.nextCheck) ? `Next check after the close on ${day(m.nextCheck)}.` : ""].filter(Boolean).join(" "), "tr-stamp"));
          // what happens at the next open, a stop, a late run: the engine's own sentence, without repeating what is above
          const note = m.note === m.source.note ? "" : m.note.replace(/\s*Next check is after the close on [^.]*\./, "").trim();
          if (note) kids.push(p(note, "tr-snote"));
          if (m.late && !/ran late/.test(note)) kids.push(p("The last check ran late. Its trades wait for the first open after it ran.", "tr-snote"));
        }
        if (!checked && !m.holdings.length && !m.ranks.length) {
          const coming = m.nextCheck && !past(m.nextCheck);
          kids.push(h("div", { className: "tr-qempty" }, b(coming ? `First check: ${day(m.nextCheck)}` : "No check has run yet"),
            span((coming && m.note !== m.source.note && m.note.replace(/^First check is [^.]*\.\s*/, "")) || "What it owns and the ranking show up after the first check.")));
        } else kids.push(owns(m), ranking(m));
      }
      root.replaceChildren(h("div", { className: "tr-ccol" }, ...kids));
      if (focus) { const e = root.querySelector(`[data-k="${CSS.escape(focus)}"]`); if (e) e.focus({ preventScroll: true }); }
    }
    return { paint, reset() { memo = ""; } };
  }

  window.HQTradeStrength = { create, content };
})();
