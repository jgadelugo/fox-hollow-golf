/* Layout debug: finds what doesn't fit on a phone screen. One set of rules, used two ways:
   - on the phone: open the app with ?debug=1 (also works on group/). Anything that runs off screen gets a red
     outline, and a box at the bottom lists the problems with the page and screen widths, so one screenshot
     says exactly what broke. Tap the box to hide it for a few seconds.
   - in the check: tests/layout.check.js loads this file into WebKit and calls window.layoutProblems().
   The rules:
     - the page is no wider than the screen (iPhone Safari lets you pan a page that overflows, even with
       overflow:hidden, which is how the whole screen "slides" sideways);
     - no visible control or text sits partly off screen (inside a box that clips or scrolls sideways, like the
       row of clubs, it only has to be inside that box);
     - no visible text field or dropdown has text under 16px (iPhone Safari zooms the page in when one is tapped);
     - text is readable: WCAG AA contrast between the text colour and what is behind it, 4.5:1 (3:1 for large
       text: 24px and up, or 18.66px and up in bold). The background is the element's own and its ancestors'
       background-colors, blended down to the first (nearly) opaque one. Left out on purpose: disabled controls
       (allowed to be dim), anything over the map (inside it, or an overlay with a see-through background that
       overlaps it: the colour behind it is the map, which can't be measured), text on a background-image,
       images, svg and canvas, and colours the browser reports in a form this can't read.
   The map and its markers are skipped: they move with the map and may sit off screen on purpose. */
(function () {
  function label(e) {
    const cls = typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/).join(".") : "";
    const txt = (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28);
    return e.tagName.toLowerCase() + (e.id ? "#" + e.id : "") + cls + (txt ? ` "${txt}"` : "");
  }
  function shown(e) {
    for (let x = e; x && x !== document.body; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) return false;
    }
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function clippedBy(e) {
    for (let x = e.parentElement; x && x !== document.body && x !== document.documentElement; x = x.parentElement) {
      if (/hidden|clip|auto|scroll/.test(getComputedStyle(x).overflowX)) return x;
    }
    return null;
  }
  const skip = e => e.closest("#map, .maplibregl-map, svg, canvas, #layoutDebug");

  // ---- contrast ----
  function parseColor(s) {
    const m = /^rgba?\(([^)]+)\)$/.exec((s || "").trim());
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
    if (p.length < 3 || p.slice(0, 3).some(isNaN)) return null;
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 && !isNaN(p[3]) ? p[3] : 1 };
  }
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  function lum(c) {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  /** The colour behind e's text, or null when it can't be known (background image, or a see-through panel over the map). */
  function backdrop(e) {
    const map = document.getElementById("map"), mr = map ? map.getBoundingClientRect() : null;
    const layers = [];
    for (let x = e; x; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.backgroundImage !== "none") return null;
      const c = parseColor(cs.backgroundColor);
      if (!c) return null;
      if (c.a > 0) {
        if (c.a < 0.9 && mr && /absolute|fixed/.test(cs.position)) {
          const r = x.getBoundingClientRect();
          if (r.left < mr.right && r.right > mr.left && r.top < mr.bottom && r.bottom > mr.top) return null;
        }
        layers.push(c);
        if (c.a >= 0.99) break;
      }
    }
    let bg = layers.length && layers[layers.length - 1].a >= 0.99 ? layers.pop() : { r: 255, g: 255, b: 255, a: 1 };
    while (layers.length) bg = over(layers.pop(), bg);
    return bg;
  }
  function contrastProblems(problems) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const done = new Set();
    // Dropdowns and text fields show their value without a text node, so they are checked as themselves.
    const targets = [...document.querySelectorAll("select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden])")];
    for (let t; (t = walker.nextNode());) if (t.parentElement && t.nodeValue.trim()) targets.push(t.parentElement);
    for (const e of targets) {
      if (done.has(e)) continue;
      done.add(e);
      if (skip(e) || e.closest("script, style, img, option, [disabled], [aria-disabled=true], :disabled") || !shown(e)) continue;
      const cs = getComputedStyle(e);
      const fg = parseColor(cs.color), bg = backdrop(e);
      if (!fg || !bg) continue;
      let op = 1;
      for (let x = e; x && x !== document.documentElement; x = x.parentElement) op *= +getComputedStyle(x).opacity;
      const text = over({ ...fg, a: fg.a * op }, bg);
      const fs = parseFloat(cs.fontSize), large = fs >= 24 || (fs >= 18.66 && +cs.fontWeight >= 700);
      const need = large ? 3 : 4.5, got = ratio(text, bg);
      if (got < need - 0.005) problems.push({ text: `${label(e)} text contrast ${got.toFixed(1)}:1 (needs ${need}:1)`, el: e });
    }
  }

  /** Returns { vw, page, problems: [{ text, el }] }. */
  window.layoutProblems = function () {
    const vw = document.documentElement.clientWidth;
    const se = document.scrollingElement || document.documentElement;
    const page = Math.max(se.scrollWidth, document.body.scrollWidth);
    const problems = [];
    if (page > vw + 1) problems.push({ text: `page is ${page}px wide on a ${vw}px screen (it can slide sideways)`, el: null });
    const seen = [];
    for (const e of document.body.querySelectorAll("*")) {
      if (skip(e) || !shown(e)) continue;
      let r = e.getBoundingClientRect();
      const c = clippedBy(e);
      if (c) { const cr = c.getBoundingClientRect(); r = { left: Math.max(r.left, cr.left), right: Math.min(r.right, cr.right) }; }
      if (r.right <= r.left || (r.left >= -1 && r.right <= vw + 1)) continue;
      if (seen.some(s => s.contains(e))) continue;   // report the outermost offender, not every child inside it
      seen.push(e);
      problems.push({ text: `${label(e)} runs off screen (${Math.round(r.left)}..${Math.round(r.right)}px of ${vw}px)`, el: e });
    }
    // A control cut off by a box that clips (not one that scrolls) can't be fully seen or reliably tapped.
    for (const e of document.body.querySelectorAll("button, a[href], select, input, textarea, summary")) {
      if (skip(e) || !shown(e) || seen.some(s => s.contains(e))) continue;
      const r = e.getBoundingClientRect();
      for (let x = e.parentElement; x && x !== document.body && x !== document.documentElement; x = x.parentElement) {
        const ox = getComputedStyle(x).overflowX;
        if (/auto|scroll/.test(ox)) break;   // inside a row that scrolls sideways (the bag of clubs): reachable
        if (!/hidden|clip/.test(ox)) continue;
        const cr = x.getBoundingClientRect();
        if (r.left < cr.left - 1 || r.right > cr.right + 1) {
          problems.push({ text: `${label(e)} is cut off by ${label(x).split(" ")[0]} (${Math.round(r.left)}..${Math.round(r.right)}px, box ${Math.round(cr.left)}..${Math.round(cr.right)}px)`, el: e });
          break;
        }
      }
    }
    for (const e of document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), select, textarea")) {
      if (skip(e) || !shown(e)) continue;
      const fs = parseFloat(getComputedStyle(e).fontSize);
      if (fs < 16) problems.push({ text: `${label(e)} has ${fs}px text: iPhone Safari zooms in when it is tapped`, el: e });
    }
    contrastProblems(problems);
    return { vw, page, problems };
  };

  if (!/[?&]debug=1\b/.test(location.search)) return;
  const box = document.createElement("div");
  box.id = "layoutDebug";
  box.style.cssText = "position:fixed;left:4px;right:4px;bottom:calc(4px + env(safe-area-inset-bottom,0px));z-index:99999;max-height:40vh;overflow:auto;" +
    "background:rgba(0,0,0,.86);color:#fff;font:12px/1.35 ui-monospace,Menlo,monospace;padding:6px 8px;border-radius:8px;white-space:pre-wrap;pointer-events:auto";
  box.onclick = () => { box.style.display = "none"; setTimeout(() => { box.style.display = ""; }, 4000); };
  let marked = [];
  function paint() {
    marked.forEach(e => { e.style.outline = ""; });
    const { vw, page, problems } = window.layoutProblems();
    marked = problems.map(p => p.el).filter(Boolean);
    marked.forEach(e => { e.style.outline = "2px solid red"; e.style.outlineOffset = "-2px"; });
    const vv = window.visualViewport;
    const head = `screen ${vw}px · page ${page}px · zoom ${vv ? vv.scale.toFixed(2) : "?"} · panned ${vv ? Math.round(vv.offsetLeft) : 0}px · ${new Date().toLocaleTimeString()}`;
    box.textContent = head + "\n" + (problems.length ? problems.map(p => "✗ " + p.text).join("\n") : "✓ everything fits");
    box.style.borderLeft = "4px solid " + (problems.length ? "#ff5a4f" : "#5fd16a");
  }
  const start = () => { document.body.appendChild(box); paint(); setInterval(paint, 1500); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  window.addEventListener("resize", paint);
  if (window.visualViewport) visualViewport.addEventListener("resize", paint);
})();
