// Trading floor, Live page: the queue of buys waiting for a yes or no. A card never moves while the page is open: once
// answered or expired it shows the result in its own place. What it says always comes from queue.json.
(function () {
  "use strict";
  const { h, usd, price, when, toDate, stale } = window.HQTradeUI;
  const SAID = { approved: "You said yes", declined: "You said no", expired: "Expired" };

  const expired = (it, now) => { const d = toDate(it.expiresAt); return !!d && d.getTime() <= now; };
  const open = (it, now) => it.status === "waiting" && !expired(it, now || Date.now());
  // past its time counts as expired here at once, whether or not the engine has caught up
  const shownAs = (it, now) => (it.status === "waiting" && expired(it, now) ? "expired" : it.status);
  const RAN_OUT = "It ran out of time.";
  function left(it, now) {
    const d = toDate(it.expiresAt); if (!d) return "";
    const min = Math.floor((d - now) / 60000);
    return min < 0 ? "Time is up" : min < 1 ? "Under a minute left" : min < 120 ? min + " min left" : "Open until " + when(d);
  }
  const byHand = (it, floor) => { const p = it.plan; return p ? `To place it by hand: buy ${p.dollars != null ? usd(p.dollars) + " of " : ""}${it.ticker} near ${price(p.entry)}${window.HQTradeStocks.noStop(floor, p, it.source) ? ". There is no fixed stop" : ", stop " + price(p.stop)}${p.target != null ? ", target " + price(p.target) : ""}.` : ""; };

  // ctx: { answer(floor, id, "yes"|"no") -> {ok, err}, details(id) }
  function create(root, ctx) {
    let floor = "short", data = null, showAll = false;
    const cards = new Map(), sending = new Set(), errors = new Map();
    const title = h("h2", {}), safety = h("p", { className: "tr-safety", textContent: "Yes saves your answer. It does not buy anything yet." });
    const note = h("p", { className: "tr-qnote" }), grid = h("div", { className: "tr-grid" });
    const emptyBox = h("div", { className: "tr-qempty" }, h("b", { textContent: "Nothing is waiting for your answer." }), h("span", { textContent: "When a buy passes every check, it shows up here." }));
    const past = h("div", { className: "tr-past" });
    root.replaceChildren(h("div", { className: "tr-qh" }, title, safety), note, grid, emptyBox, past);

    async function send(it, yn) {
      const key = floor + "|" + it.id, f = floor;
      if (sending.has(key)) return;
      if (!open(it)) return paint(floor, data); // ran out since it was painted (the PC may have slept)
      sending.add(key); errors.delete(key); paint(floor, data);
      let res; try { res = await ctx.answer(f, it.id, yn); } catch (e) { res = { ok: false, err: "The answer could not be sent." }; }
      sending.delete(key); if (!res || !res.ok) errors.set(key, (res && res.err) || "The answer could not be saved.");
      paint(floor, data);
    }

    function makeCard(it) {
      const btn = (yn, text) => {
        const b = h("button", { type: "button", className: "tr-" + yn, textContent: text });
        // Enter never answers yes: it takes a click or the space bar
        if (yn === "yes") b.onkeydown = (e) => { if (e.key === "Enter" || e.repeat) e.preventDefault(); };
        b.onclick = (e) => { e.stopPropagation(); send(c.item, yn); };
        return b;
      };
      const c = { item: it, chartKey: "" };
      c.time = h("span", { className: "tr-time" });
      const tag = it.source === "mirror" ? [h("button", { type: "button", className: "tr-tag", textContent: "Congress \u2192", title: "From the Congress mirror, which has its own paper money. Opens the Congress page.", onclick: (e) => { e.stopPropagation(); ctx.congress(it.ticker); } })] : [];
      c.host = h("div", { className: "tr-mini" });
      c.asof = h("p", { className: "tr-asof" });
      c.facts = h("dl", {}); c.why = h("p", { className: "tr-why" });
      c.no = btn("no", "No"); c.yes = btn("yes", "Yes");
      c.acts = h("div", { className: "tr-acts" }, c.no, c.yes);
      c.result = h("p", { className: "tr-result", hidden: true }); c.result.setAttribute("role", "status");
      c.more = h("button", { type: "button", className: "tr-link", textContent: "Full detail", onclick: (e) => { e.stopPropagation(); ctx.details(c.item.id); } });
      c.el = h("article", { className: "tr-q" }, h("header", {}, h("b", { textContent: it.ticker }), h("span", { textContent: it.name }), c.time), c.host, h("div", { className: "tr-asofrow" }, c.asof, ...tag), c.facts, c.why, h("div", { className: "tr-slot" }, c.acts, c.result), c.more);
      c.el.dataset.id = it.id;
      c.el.onclick = (e) => { if (!e.target.closest("button") && !getSelection().toString()) ctx.details(c.item.id); };
      c.chart = window.HQTradeChart.mount(c.host, { mini: true });
      c.chart.message("Loading the chart\u2026");
      return c;
    }

    async function paintMini(c) {
      const it = c.item, tf = floor === "short" ? "1D" : "1M", mine = it.id + "|" + Math.floor(Date.now() / 60000);
      if (c.chartKey === mine || !root.clientWidth) return; c.chartKey = mine;
      const d = await window.HQTradeChart.load(it.ticker, tf);
      if (c.chartKey !== mine) return;
      if (!d.ok || !d.bars.length) { c.asof.textContent = ""; return c.chart.message(d.ok ? d.note || "No price history." : d.err); }
      const p = it.plan;
      c.chart.show({ bars: d.bars, levels: window.HQTradeStocks.levels(it.source === "mirror" ? "short" : floor, p && { entry: p.entry, stop: p.stop, target: null }), tf, name: it.ticker });
      const old = stale(d.asOf, data && data.state && data.state.market) || !!d.note;
      c.asof.classList.toggle("old", old);
      c.asof.textContent = d.asOf ? (old ? "Old data, as of " : "As of ") + when(d.asOf) : "";
    }

    function paintCard(c, broken) {
      const it = c.item, key = floor + "|" + it.id, now = Date.now(), p = it.plan, status = shownAs(it, now), live = status === "waiting", busy = sending.has(key);
      const none = window.HQTradeStocks.noStop(floor, p, it.source);
      const facts = [["Buy", p && p.dollars != null ? usd(p.dollars) : "not set"], ["Stop", none ? "No fixed stop" : p ? price(p.stop) : "not set"], [window.HQTradeStocks.lossName(none), p && p.maxLoss != null ? usd(p.maxLoss) : "not set"]];
      const sig = JSON.stringify(facts);
      if (c.sig !== sig) { c.sig = sig; c.facts.replaceChildren(...facts.map(([a, b]) => h("div", {}, h("dt", { textContent: a }), h("dd", { textContent: b })))); }
      c.why.textContent = it.why;
      c.time.textContent = live ? left(it, now) : SAID[status];
      c.el.classList.toggle("done", !live);
      c.el.dataset.status = status;
      c.acts.hidden = !live;
      const off = !live || busy || broken || !(data && data.engine);
      c.yes.disabled = off; c.no.disabled = off;
      let text = "";
      if (status === "approved") text = "Approved. Nothing was bought. " + byHand(it, floor) + ((/ The market is closed[^.]*\./.exec(it.reason) || [""])[0]);
      else if (status === "declined") text = "Declined. Nothing was bought.";
      else if (status === "expired") text = "Expired, not approved. " + (it.status === "expired" ? it.reason : RAN_OUT);
      else if (busy) text = "Sending your answer\u2026";
      else if (errors.has(key)) text = "Not saved. " + errors.get(key);
      else if (!(data && data.engine)) text = "There is no engine here, so it can\u2019t be answered.";
      if (c.result.textContent !== text) c.result.textContent = text;
      c.result.hidden = !text; c.result.classList.toggle("err", errors.has(key) && live);
      c.result.classList.toggle("yes", status === "approved");
    }

    function paint(f, d) {
      if (f !== floor) leave();
      floor = f; data = d;
      const q = data && data.queue, now = Date.now(), items = q ? q.items : [], broken = !!(data && data.bad.includes("queue.json"));
      // cards: the ones waiting now, plus those already on screen, oldest first, so new ones only ever appear at the end
      for (const it of [...items].sort((a, b) => (toDate(a.createdAt) || 0) - (toDate(b.createdAt) || 0))) {
        const c = cards.get(it.id);
        if (c) c.item = it;
        else if (open(it, now)) { const n = makeCard(it); cards.set(it.id, n); grid.append(n.el); }
      }
      for (const [id, c] of cards) if (!items.some((x) => x.id === id)) { c.el.remove(); cards.delete(id); }
      for (const c of cards.values()) { paintCard(c, broken); paintMini(c); }
      const waiting = items.filter((it) => open(it, now)).length;
      title.textContent = waiting ? `Waiting for your answer (${waiting})` : "Waiting for your answer";
      note.textContent = !data || data.loading ? "" : broken ? "The queue file can\u2019t be read. Answering is off until it can." : !q ? "This engine has not made a queue yet. It shows up after the engine is updated and has run." : "";
      note.hidden = !note.textContent;
      grid.hidden = !cards.size; emptyBox.hidden = !!cards.size || !q;
      const done = items.filter((it) => !open(it, now) && !cards.has(it.id)).sort((a, b) => (toDate(b.answeredAt || b.createdAt) || 0) - (toDate(a.answeredAt || a.createdAt) || 0));
      const sig = JSON.stringify([showAll, done.map((x) => [x.id, shownAs(x, now)])]);
      if (past.dataset.sig !== sig) {
        past.dataset.sig = sig; past.hidden = !done.length;
        const rows = (showAll ? done : done.slice(0, 4)).map((it) => h("button", { type: "button", className: "tr-ans", onclick: () => ctx.details(it.id) },
          h("b", { textContent: it.ticker }), h("span", { className: "tr-said", textContent: SAID[shownAs(it, now)] }), h("span", { textContent: it.status === "expired" ? it.reason : shownAs(it, now) === "expired" ? RAN_OUT : "" }), h("small", { textContent: when(it.answeredAt || it.createdAt) })));
        const more = h("button", { type: "button", className: "tr-link", textContent: showAll ? "Show fewer" : `Show all ${done.length}`, hidden: done.length <= 4, onclick: () => { showAll = !showAll; paint(floor, data); } });
        past.replaceChildren(h("h2", { textContent: "Answered" }), ...rows, more);
      }
    }
    // leaving the page (or floor) lets answered cards drop into the list below
    function leave() { grid.replaceChildren(); cards.clear(); errors.clear(); showAll = false; delete past.dataset.sig; }
    return { paint, leave, tick() { if (data) paint(floor, data); } };
  }

  window.HQTradeLive = { create, open, shownAs, left, byHand, SAID };
})();
