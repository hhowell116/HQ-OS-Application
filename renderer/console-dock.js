// The one place that moves the chat (#console) out of HQ and back. Tower and trading floor both dock it here, so it can
// never have two owners, and the reader's place in the log survives the move. Loaded after app.js and artifact.js.
(function () {
  "use strict";
  const con = document.getElementById("console"), log = document.getElementById("log");
  if (!con || !log) return;
  let marker = null, owner = null, lost = null, top = 0, shown = 0;

  // Moving or hiding an element forgets its scroll, so keep the last place seen.
  log.addEventListener("scroll", () => { if (log.clientHeight) top = log.scrollTop; });
  function settle() {
    if (!log.clientHeight) return;
    log.scrollTop = S.follow === false ? top : log.scrollHeight;
  }
  new ResizeObserver(() => { const h = log.clientHeight; if (h && !shown) settle(); shown = h; }).observe(log);

  function move(put) {
    const at = log.clientHeight ? log.scrollTop : top, focus = con.contains(document.activeElement) ? document.activeElement : null;
    put();
    top = at; settle(); requestAnimationFrame(settle);
    if (focus && focus.isConnected && focus.offsetParent) focus.focus({ preventScroll: true });
  }

  window.HQDock = {
    owner: () => owner,
    settle,
    // onLost runs when somebody else takes the chat, so the old owner can tidy its own panel
    take(name, host, onLost) {
      if (owner === name && con.parentNode === host) return;
      const old = owner !== name ? lost : null;
      if (!marker) { marker = document.createComment("console-home"); con.before(marker); }
      owner = name; lost = onLost || null;
      move(() => host.append(con));
      if (old) old();
    },
    release(name) {
      if (owner !== name) return false;
      owner = null; lost = null;
      const m = marker; marker = null;
      if (m && m.parentNode) move(() => m.replaceWith(con));
      return true;
    },
  };
})();
