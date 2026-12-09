/* Phone layout check: node tests/layout.check.js   (or: npm run test:layout)

   Opens the app in WebKit (Safari's engine; every iPhone browser runs on it) set up as real iPhones, walks it
   through the screens a round actually goes through, and MEASURES each one rather than eyeballing it: page
   wider than the screen, anything running off screen, text fields and dropdowns under 16px, text too faint to read
   (WCAG AA contrast). Every state runs in light mode on all phones, then again in dark mode (the phone set to a
   dark appearance) on the phones named in DARK_PHONES. The rules live in
   layout-debug.js, the same file the phone uses with ?debug=1, so the check and the phone never disagree.

   Writes a screenshot of every state to tests/layout-shots/ and exits non-zero on any failure.
   Options: --chromium  also run Chrome's engine, to compare (first: npx playwright install chromium)
            --only=<text>  run only states whose name contains <text>
            --dark-all     run the dark pass on every phone, not just DARK_PHONES
   Not a real iPhone: WebKit on Windows/Linux draws form controls differently from iOS. A pass here is
   strong evidence, not proof; the last word is the phone (open the app with ?debug=1, see README). */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { webkit, chromium, devices } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const SHOTS = path.join(__dirname, "layout-shots");
const args = process.argv.slice(2);
const ONLY = (args.find(a => a.startsWith("--only=")) || "").slice(7);
const ENGINES = [["webkit", webkit]].concat(args.includes("--chromium") ? [["chromium", chromium]] : []);
const PHONES = ["iPhone SE", "iPhone 15", "iPhone 15 Pro Max", "iPhone 15 landscape"];
const DARK_PHONES = args.includes("--dark-all") ? PHONES : ["iPhone 15"];   // dark mode changes colours, not layout, so one phone covers it

/* ---------- a tiny static server, so the check needs nothing else running ---------- */
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };
function serve() {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv)));
}

/* ---------- the states a round goes through ---------- */
const ready = page => page.waitForFunction(() => typeof mapTap === "function" && window.Play, null, { timeout: 30000 });
/** Two shots on hole 1 along its line, like the screenshot that started this: "in progress", ball mid-hole. */
const midRound = page => page.evaluate(() => {
  const line = HOLES[1].line, a = line[0], b = line[line.length - 1];
  const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  mapTap(at(0.55)); mapTap(at(0.8));
});
const toDetails = page => page.evaluate(() => window.Play.hide(true));
/** In the practice round, the golfer must stand by the ball through the swing: at the top of the backswing and while
    the ball flies. (A pose class once wiped the marker's own classes and the golfer left the screen mid-swing.) */
async function swingCheck(page) {
  const probs = [];
  const golfer = async when => {
    const r = await page.evaluate(() => {
      const g = document.querySelector(".sim-golfer"), b = document.querySelector(".sim-ball");
      if (!g || !b) return null;
      const gr = g.getBoundingClientRect(), br = b.getBoundingClientRect();
      return { w: gr.width, gx: gr.left + gr.width / 2, gy: gr.bottom, bx: br.left + br.width / 2, by: br.top + br.height / 2, shown: getComputedStyle(g).display !== "none", mk: g.classList.contains("maplibregl-marker") };
    });
    if (!r) { probs.push(`${when}: no golfer or ball on the map`); return; }
    if (!r.mk) probs.push(`${when}: the golfer lost its map-marker classes (MapLibre no longer positions it)`);
    if (!r.shown || !r.w) probs.push(`${when}: the golfer is hidden`);
    else if (Math.hypot(r.gx - r.bx, r.gy - r.by) > 60) probs.push(`${when}: the golfer is ${Math.round(Math.hypot(r.gx - r.bx, r.gy - r.by))}px from where the ball was`);
  };
  const pad = await page.locator("#simPad").boundingBox();
  const x = pad.x + pad.width / 2, y = pad.y + 10;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x, y + 9 * i);
  await golfer("top of the backswing");
  const ball = await page.evaluate(() => { const b = document.querySelector(".sim-ball").getBoundingClientRect(); return [b.left, b.top]; });
  for (let i = 1; i <= 4; i++) await page.mouse.move(x, y + 90 - 35 * i);
  await page.mouse.up();
  await page.waitForTimeout(300);
  // In flight the ball has moved on: compare with where it was hit from.
  const r = await page.evaluate(([bx, by]) => {
    const g = document.querySelector(".sim-golfer"); if (!g) return null;
    const gr = g.getBoundingClientRect();
    return { w: gr.width, d: Math.hypot(gr.left + gr.width / 2 - bx, gr.bottom - by), mk: g.classList.contains("maplibregl-marker") };
  }, ball);
  if (r && !r.mk) probs.push("in flight: the golfer lost its map-marker classes (MapLibre no longer positions it)");
  if (!r || !r.w) probs.push("in flight: the golfer is hidden");
  else if (r.d > 70) probs.push(`in flight: the golfer is ${Math.round(r.d)}px from where the ball was hit`);
  await page.waitForFunction(() => !document.querySelector("#simPad.off"), null, { timeout: 15000 }).catch(() => {});
  return probs;
}

/** The practice round's bottom sheet must not change height between shots, and must leave the map most of the screen.
    Plays through the states that used to make it grow: the tee (wind line, Which club?), a rough lie after one shot (long
    note, Save as my plan, Mulligan), the green with the caddy's read, Which club? open, and the hole finished.
    Each state is seeded into localStorage and the page reloaded, so it doesn't depend on a lucky swing. */
const MAP_SHARE = 0.60;   // of the viewport height, iPhone 15 portrait
async function sheetCheck(page, tag) {
  const probs = [], seen = [];
  const url = page.url();
  const seed = kind => page.evaluate(kind => {
    const line = HOLES[1].line, a = line[0], b = line[line.length - 1];
    const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const shot = (to, k, lie, x) => ({ club: "Driver", from: a, to, k, lie, own: true, pen: 0, aim: at(0.5), total: 230, ...x });
    const shots = kind === "rough" ? [shot(at(0.6), "rough", "Rough")]
      : kind === "green" || kind === "done" ? [shot(at(0.55), "fairway", "Fairway"), { club: "7i", from: at(0.55), to: at(0.97), k: "green", lie: "Green", own: true, pen: 0 }] : [];
    if (kind === "done") shots.push({ club: "Putter", from: at(0.97), to: b, k: "green", lie: "Green", own: true, pen: 0, holed: true });
    localStorage.setItem(`golf.${COURSE_ID}.sim.v1`, JSON.stringify({ cur: "t", rounds: [{ id: "t", date: "2026-01-01", hole: 1, holes: { 1: { shots, done: kind === "done" } } }] }));
    localStorage.setItem(`golf.${COURSE_ID}.wind.v1`, JSON.stringify({ mode: "manual", manual: { mph: 14, from: 300, gust: null } }));   // the wind line and Wind aim chip: the worst case
  }, kind);
  const steps = [
    ["tee", "tee", async () => {}],
    ["rough-after-shot", "rough", async () => {}],
    ["green-caddy-read", "green", async () => { await page.click("[data-a=read]"); await page.waitForTimeout(800); }],
    ["which-club-open", "tee", async () => { await page.click("[data-a=which]"); await page.waitForSelector(".sim-cmpc.best", { timeout: 60000 }); }],
    ["hole-finished", "done", async () => {}],
  ];
  for (const [name, kind, act] of steps) {
    await seed(kind);
    page.leaving = true;
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await ready(page); await page.waitForSelector("#simPad"); await page.waitForTimeout(1500);
    page.leaving = false;
    await act();
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => ({ map: document.getElementById("map").getBoundingClientRect().height, bot: document.getElementById("simBot").getBoundingClientRect().height, vh: innerHeight }));
    seen.push({ name, ...m });
    await page.screenshot({ path: path.join(SHOTS, `${tag}-sheet-${name}.png`) });
    if (page.phoneName === "iPhone 15" && m.map < MAP_SHARE * m.vh) probs.push(`${name}: the map is ${Math.round(m.map)}px, ${Math.round(100 * m.map / m.vh)}% of the ${m.vh}px screen; want at least ${MAP_SHARE * 100}%`);
  }
  const h0 = seen[0].bot;
  seen.forEach(s => { if (Math.abs(s.bot - h0) > 1) probs.push(`the sheet is ${Math.round(s.bot)}px at "${s.name}" but ${Math.round(h0)}px at "${seen[0].name}": it must not change height`); });
  console.log(`     sheet ${seen.map(s => `${s.name} ${Math.round(s.bot)}px/map ${Math.round(100 * s.map / s.vh)}%`).join(" · ")}`);
  return probs;
}
const STATES = [
  { name: "play-fresh", url: "", run: async () => {} },
  { name: "play-midround", url: "", run: midRound },
  { name: "map-fresh", url: "", run: toDetails },
  { name: "map-midround", url: "", run: async p => { await midRound(p); await toDetails(p); } },
  { name: "map-menu-open", url: "", run: async p => { await midRound(p); await toDetails(p); await p.evaluate(() => { document.getElementById("menu").open = true; }); } },
  { name: "map-all-holes", url: "", run: async p => { await toDetails(p); await p.click("#viewBtn"); } },
  { name: "map-green", url: "", run: async p => { await midRound(p); await toDetails(p); await p.click("#greenBtn"); } },
  { name: "map-long-name", url: "", run: async p => { await midRound(p); await toDetails(p);
    await p.evaluate(() => { const i = document.getElementById("rName"); i.value = "Saturday morning with Dad and the whole crew"; i.dispatchEvent(new Event("input")); }); } },
  { name: "practice-round", url: "?sim=1", run: async () => {} },
  { name: "practice-swing", url: "?sim=1", run: async p => { await p.waitForTimeout(1500); return swingCheck(p); } },
  { name: "practice-sheet", url: "?sim=1", run: async (p, tag) => sheetCheck(p, tag) },
  { name: "spooky-brook-map", url: "?course=spooky-brook", run: async p => { await midRound(p); await toDetails(p); } },
  { name: "grassy-hill-map", url: "?course=grassy-hill", run: async p => { await midRound(p); await toDetails(p); } },
  { name: "group-page", url: "group/", run: async () => {}, plain: true },
].filter(s => !ONLY || s.name.includes(ONLY));

/* WebKit on Windows divides the window by the display scaling (125% turns a 393px iPhone into 314px), and in
   mobile mode it then lays the page out at the raw window width while reporting the scaled one, so no window
   size fixes both. So where scaling is found: mobile mode off (touch stays on), window enlarged by the
   scaling, and the page lays out at the phone's true width. Flex and form-control sizing, which is what these
   checks catch, is the same either way. With no display scaling (Linux, a 100% Windows screen) the phone is
   emulated as-is. */
const scalingOf = new Map();   // per browser: each engine handles display scaling its own way
async function phoneContext(browser, dev) {
  if (!scalingOf.has(browser)) {
    const probe = await browser.newContext({ viewport: { width: 400, height: 400 }, isMobile: false });
    const pg = await probe.newPage();
    const scaling = 400 / await pg.evaluate(() => innerWidth);
    await probe.close();
    scalingOf.set(browser, scaling);
    if (Math.abs(scaling - 1) > 0.01) console.log(`(display scaling ${Math.round(scaling * 100)}% found: phones run with mobile mode off, window sized to the phone's width)\n`);
  }
  const k = scalingOf.get(browser);
  if (Math.abs(k - 1) < 0.01) return browser.newContext(dev);
  return browser.newContext({ ...dev, isMobile: false, hasTouch: true,
    viewport: { width: Math.round(dev.viewport.width * k), height: Math.round(dev.viewport.height * k) } });
}

/* ---------- the measurements: layout-debug.js, which the pages load themselves ---------- */
async function measure(page) {
  if (!await page.evaluate(() => typeof window.layoutProblems === "function"))
    await page.addScriptTag({ path: path.join(ROOT, "layout-debug.js") });
  return page.evaluate(() => { const r = window.layoutProblems(); return { vw: r.vw, problems: r.problems.map(p => p.text) }; });
}

/* ---------- run ---------- */
(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  let failed = 0, ran = 0;
  for (const [engineName, engine] of ENGINES) {
    const browser = await engine.launch();
    for (const [phone, scheme] of PHONES.map(p => [p, "light"]).concat(DARK_PHONES.map(p => [p, "dark"]))) {
      const dev = { ...devices[phone], deviceScaleFactor: 1, colorScheme: scheme };   // 1: screenshots for checking, not for show
      if (engineName === "chromium") delete dev.defaultBrowserType;
      for (const st of STATES) {
        const ctx = await phoneContext(browser, dev);
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", e => { if (!page.leaving) errors.push(e.message); });   // (not the map workers WebKit aborts when a state reloads the page on purpose)
        const tag = `${engineName} · ${phone}${scheme === "dark" ? " · dark" : ""} · ${st.name}`;
        let res, extra = [];
        try {
          await page.goto(base + st.url, { waitUntil: "domcontentloaded" });
          if (!st.plain) await ready(page);
          page.phoneName = phone;
          extra = (await st.run(page, `${engineName}-${phone.replace(/\s+/g, "-")}${scheme === "dark" ? "-dark" : ""}`)) || [];
          await page.waitForTimeout(400);   // let renders and transitions settle
          res = await measure(page);
          const want = dev.viewport.width;
          if (Math.abs(res.vw - want) > 2) res.problems.unshift(`check setup: page saw a ${res.vw}px screen, wanted ${want}px; results don't describe this phone`);
          await page.screenshot({ path: path.join(SHOTS, `${engineName}-${phone.replace(/\s+/g, "-")}${scheme === "dark" ? "-dark" : ""}-${st.name}.png`) });
        } catch (e) {
          res = { problems: ["could not run: " + e.message.split("\n")[0]] };
        }
        res.problems.push(...extra, ...errors.map(m => "page error: " + m));
        ran++;
        if (res.problems.length) {
          failed++;
          console.log(`FAIL ${tag}`);
          res.problems.forEach(p => console.log("     - " + p));
        } else {
          console.log(`ok   ${tag}`);
        }
        await ctx.close();
      }
    }
    await browser.close();
  }
  srv.close();
  console.log(`\n${ran - failed}/${ran} passed. Screenshots: ${path.relative(process.cwd(), SHOTS)}`);
  process.exit(failed ? 1 : 0);
})();
