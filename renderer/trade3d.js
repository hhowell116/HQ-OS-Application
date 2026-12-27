// Trading floor room: five desks on an isometric line, drawn with the three.js bundled in vendor/nebula-lib.js.
// World units equal the mockup's pixels, so desk i sits at x = (i - 2) * 235. Text is HTML (trade.js), not textures.
(function () {
  "use strict";
  const VIEW = { w: 1160, h: 248, cy: -19 }; // visible area in world units; cy = how far the view centre sits above the desk tops
  const GAP = 235, ELEV = Math.asin(48 / 84), UP = Math.cos(ELEV); // vertical world units shrink by UP on screen
  const deskX = (i) => (i - 2) * GAP;

  function create(host, reduce) {
    if (!window.NebulaLib) return null;
    const { THREE } = window.NebulaLib;
    let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return null; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement; canvas.setAttribute("aria-hidden", "true"); host.prepend(canvas);
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 6000);
    camera.position.set(0, Math.sin(ELEV) * 2000, Math.cos(ELEV) * 2000); camera.lookAt(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334448, 2.4));
    const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(-300, 600, 400); scene.add(sun);

    const root = new THREE.Group(); scene.add(root);
    const lambert = () => new THREE.MeshLambertMaterial();
    const basic = () => new THREE.MeshBasicMaterial();
    const line = basic(), desks = [], shared = { side: lambert(), top: lambert(), leg: lambert() };
    const box = (g, w, h, d, m, x, y, z, ry) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (ry) o.rotation.y = ry; g.add(o); return o; };
    const HALF = 84 / Math.SQRT2, SIDE = HALF * 2, Q = Math.PI / 4, TOP = 12 / UP;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(GAP * 4, 3, 3), line); bar.position.set(0, -TOP, 0); root.add(bar);

    function figure(g, x, z, mat) {
      const f = new THREE.Group(); f.position.set(x, 0, z);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(9, 22, 4, 16), mat); body.position.y = 20; f.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(8.5, 20, 14), mat); head.position.y = 52; f.add(head);
      g.add(f); return f;
    }
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group(); g.position.x = deskX(i); root.add(g);
      const d = { g, figs: [], slab: lambert(), edge: basic(), fig: lambert(), scr: basic(), pair: null };
      // platform: a square turned 45 degrees, with a thin rim
      box(g, SIDE, TOP, SIDE, d.slab, 0, -TOP / 2, 0, Q);
      const rim = new THREE.Group(); rim.rotation.y = Q; g.add(rim);
      for (const s of [-1, 1]) { box(rim, SIDE + 1.8, 1.8, 1.8, d.edge, 0, 0.4, s * HALF); box(rim, 1.8, 1.8, SIDE + 1.8, d.edge, s * HALF, 0.4, 0); }
      // one figure behind the desk, or two facing each other across it for the debate
      const solo = new THREE.Group(), duo = new THREE.Group(); g.add(solo, duo);
      d.figs.push(figure(solo, 0, -28, d.fig)); d.figs.push(figure(duo, -38, -2, d.fig), figure(duo, 38, -2, d.fig));
      const desk = new THREE.Group(); desk.position.set(0, 0, 8); desk.rotation.y = Q; g.add(desk);
      box(desk, 40, 5, 40, shared.top, 0, 16, 0); box(desk, 30, 14, 30, shared.leg, 0, 7, 0);
      box(solo, 28, 19, 3, d.scr, 24, 27, 6, -Q); box(solo, 4, 7, 4, shared.side, 24, 16, 6);
      box(duo, 17, 2, 17, d.scr, 0, 20, 8, Q);
      d.solo = solo; d.duo = duo; desks.push(d);
    }

    // ---------- colours come from the app theme ----------
    const css = (n, f) => { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || f; };
    const rgb = (n, f) => { const a = css(n, f).split(",").map(Number); return new THREE.Color().setRGB(a[0] / 255, a[1] / 255, a[2] / 255, THREE.SRGBColorSpace); };
    let pal, active = -1;
    function theme() {
      const acc = rgb("--acc-rgb", "25,227,208"), bg = rgb("--bg-rgb", "3,8,12");
      const grey = (h) => new THREE.Color(h), mix = (a, b, k) => a.clone().lerp(b, k);
      pal = { acc, slab: mix(grey("#121d22"), acc, 0.02), slabOn: mix(grey("#10242a"), acc, 0.07), edge: mix(grey("#2c3f46"), bg, 0.05), fig: grey("#6f868b"), figOn: grey("#d6e8e8"), scr: grey("#48606a") };
      shared.top.color.set("#3a5058"); shared.leg.color.set("#24363d"); shared.side.color.set("#24363d");
      line.color.copy(mix(bg, grey("#4a636b"), 0.45));
      paint();
    }
    function paint() {
      desks.forEach((d, i) => { const on = i === active; d.slab.color.copy(on ? pal.slabOn : pal.slab); d.edge.color.copy(on ? pal.acc : pal.edge); d.fig.color.copy(on ? pal.figOn : pal.fig); d.scr.color.copy(on ? pal.acc : pal.scr); if (!on) d.figs.forEach((f) => (f.position.y = 0)); });
    }

    // ---------- layout: fit the mockup's frame into whatever space the page gives us ----------
    let cw = 0, ch = 0, scale = 1;
    function resize() {
      const w = host.clientWidth, h = host.clientHeight; if (w < 4 || h < 4) return false;
      if (w !== cw || h !== ch) { cw = w; ch = h; renderer.setSize(w, h); }
      scale = Math.min(w / VIEW.w, h / VIEW.h);
      const hw = w / scale / 2, hh = h / scale / 2; camera.left = -hw; camera.right = hw; camera.top = hh - VIEW.cy; camera.bottom = -hh - VIEW.cy; camera.updateProjectionMatrix();
      return true;
    }
    // screen position of a point given in the mockup's terms: x in world units, y in screen units above the desk tops
    const screen = (x, up) => ({ x: cw / 2 + x * scale, y: ch / 2 - (up + VIEW.cy) * scale });

    // ---------- loop: only while visible, and only when something is moving ----------
    let raf = 0, on = false, prev = 0, frames = 0;
    const draw = () => { frames++; renderer.render(scene, camera); };
    const moving = () => on && active >= 0 && !document.hidden && !reduce.matches;
    function frame(t) {
      raf = 0; if (!moving()) return; raf = requestAnimationFrame(frame);
      if (t - prev < 32) return; prev = t;
      const d = desks[active], k = (1 - Math.cos((t / 1600) * Math.PI * 2)) / 2; d.figs.forEach((f) => (f.position.y = (k * 3) / UP)); draw();
    }
    function kick() { if (!on) return; draw(); if (moving() && !raf) raf = requestAnimationFrame(frame); }
    document.addEventListener("visibilitychange", () => { if (on) kick(); });
    theme();

    return {
      screen, deskX,
      get scale() { return scale; }, get running() { return !!raf; }, get frames() { return frames; },
      pairs(list) { desks.forEach((d, i) => { d.solo.visible = !list[i]; d.duo.visible = !!list[i]; }); },
      set(i) { if (i !== active) { active = i; paint(); } kick(); },
      theme() { theme(); kick(); },
      resize() { const ok = resize(); if (ok) kick(); return ok; },
      show(v) { on = v; if (!v) { cancelAnimationFrame(raf); raf = 0; return; } resize(); kick(); },
    };
  }
  window.HQTrade3D = { create, deskX };
})();
