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
/** The practice round's players card with n players, long names included (pass-and-play). */
async function groupSetup(page, n) {
  await page.waitForSelector("#sim .sim-pad", { state: "visible", timeout: 30000 });
  await page.click('#sim [data-a="card"]'); await page.click('#sim [data-a="gp-setup"]');
  for (let i = 2; i < n; i++) await page.click('#sim [data-a="gp-add"]');
  const names = ["Me", "Bartholomew", "Dana", "Jo"];
  for (let i = 1; i < n; i++) await page.fill(`#sim input[data-gp="name"][data-i="${i}"]`, names[i]);
}
/** One full swing on the pad: drag down, flick up. */
async function swing(page) {
  const b = await page.locator("#simPad").boundingBox(), x = b.x + b.width / 2, y = b.y + 30;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(x, y + k * 11);
  for (let k = 1; k <= 3; k++) await page.mouse.move(x, y + 88 - k * 30);
  await page.mouse.up();
}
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
/** Putting you can learn: with the caddy's read on, dragging the pad says what the putt plays like and the pad shows its scale. */
async function puttPadCheck(page) {
  const probs = [];
  await page.evaluate(() => {
    const line = HOLES[1].line, a = line[0], b = line[line.length - 1];
    const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const shots = [{ club: "Driver", from: a, to: at(0.55), k: "fairway", lie: "Fairway", own: true, pen: 0 },
      { club: "7i", from: at(0.55), to: at(0.97), k: "green", lie: "Green", own: true, pen: 0 }];
    localStorage.setItem(`golf.${COURSE_ID}.sim.v1`, JSON.stringify({ cur: "t", rounds: [{ id: "t", date: "2026-01-01", hole: 1, holes: { 1: { shots, done: false } } }] }));
  });
  await page.reload({ waitUntil: "domcontentloaded" }); await ready(page);
  await page.waitForSelector("#simPad"); await page.waitForTimeout(1500);
  const scale = () => page.evaluate(() => document.querySelector(".sim-padscale").textContent);
  const before = await scale();
  if (!/^(10|30|60|90) ft pad$/.test(before)) probs.push(`the pad shows no scale label before the read ("${before}")`);
  await page.click("[data-a=read]"); await page.waitForTimeout(800);
  const plays = await page.evaluate(() => { const m = /plays like (\d+) ft/.exec((document.querySelector(".sim-readchip") || {}).textContent || ""); return m ? +m[1] : 0; });
  if (!plays) probs.push("the read chip does not say 'plays like N ft'");
  const pad = await page.locator("#simPad").boundingBox();
  const x = pad.x + pad.width / 2, y = pad.y + 10;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(x, y + 50 * i / 6);
  const txt = await page.evaluate(() => document.querySelector(".sim-padtxt").textContent);
  const sc = await scale();
  if (!/^Pace \d+ ft · plays like \d+ ft/.test(txt) || (plays && !txt.includes(`plays like ${plays} ft`))) probs.push(`the pad text while dragging is "${txt}", want "Pace N ft · plays like ${plays} ft"`);
  if (!/^(10|30|60|90) ft pad$/.test(sc)) probs.push(`the pad scale label is "${sc}"`);
  await page.screenshot({ path: path.join(SHOTS, `${page.tag || "x"}-putt-pad.png`) });
  const pr = await page.evaluate(() => { const t = document.querySelector(".sim-padtxt").getBoundingClientRect(), m = document.querySelector(".sim-meter").getBoundingClientRect(); return t.scrollWidth > t.width + 1 || document.querySelector(".sim-padtxt").scrollWidth > document.querySelector(".sim-padtxt").clientWidth + 1; });
  if (pr) probs.push("the pad text is clipped");
  await page.mouse.up();
  return probs;
}
/** One drag-down-then-flick on the swing pad: `pull` px back, then a quick flick up. */
async function flick(page, pull) {
  const pad = await page.locator("#simPad").boundingBox();
  const x = pad.x + pad.width / 2, y = pad.y + 10;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x, y + pull * i / 8);
  for (let i = 1; i <= 4; i++) await page.mouse.move(x, y + pull - (pull + 30) * i / 4);
  await page.mouse.up();
}
const rect = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, shown: getComputedStyle(e).display !== "none" && r.width > 0 }; }, sel);
const overlaps = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
/** Play one shot from the tee. The result must stand by the ball (not in a toast over the green), on screen, off the flag,
    and stay put; the toast at the top of the map must be empty. */
async function resultCheck(page) {
  const probs = [];
  await page.waitForTimeout(1500);
  await flick(page, 80);
  await page.waitForSelector(".sim-result", { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);   // the camera settles, and the label must still be there a moment later
  const lbl = await rect(page, ".sim-result");
  if (!lbl) return ["no result label after the shot"];
  const vw = await page.evaluate(() => innerWidth), map = await rect(page, "#map");
  if (!lbl.shown) probs.push("the result label is hidden");
  if (lbl.l < 0 || lbl.r > vw + 0.5) probs.push(`the result label runs off the sides of the screen (${Math.round(lbl.l)}..${Math.round(lbl.r)} of ${vw})`);
  // (A landscape phone leaves the map a thin strip, too short for any label: that is the bottom sheet's height, checked elsewhere.)
  if (map.b - map.t > 3 * (lbl.b - lbl.t) && (lbl.t < map.t - 0.5 || lbl.b > map.b + 0.5)) probs.push("the result label runs outside the map");
  const pin = await rect(page, ".mk-pin");
  if (pin && overlaps(lbl, { l: pin.l - 4, r: pin.r + 4, t: pin.t - 4, b: pin.b + 4 })) probs.push("the result label covers the flag");
  if (await page.evaluate(() => !document.querySelector(".sim-result").classList.contains("maplibregl-marker"))) probs.push("the result label lost its map-marker classes");
  const said = await page.evaluate(() => (document.getElementById("simLive") || {}).textContent || "");
  const shown = await page.evaluate(() => document.querySelector(".sim-result").textContent);
  if (!said || said !== shown) probs.push(`screen readers get "${said}" but the label says "${shown}"`);
  if (await page.evaluate(() => document.getElementById("toast").classList.contains("show") && /carry|ft left/.test(document.getElementById("toast").textContent))) probs.push("the shot result is also in the toast");
  // What the swing did: a second line, "Straight · 98%" or "Started 4° left, curved right · 102%"; two lines in all.
  const lines = shown.split("\n");
  if (!/^(Straight|Started \d+° (left|right)|Curved (left|right)).* · \d+%/.test(lines[1] || "")) probs.push(`the result label has no swing line (it says "${shown.replace(/\n/g, " / ")}")`);
  if (lbl.b - lbl.t > 52) probs.push(`the result label is ${Math.round(lbl.b - lbl.t)}px tall: more than two lines`);
  return probs;
}
/** A tap on the map far past the selected club says so, in a toast, and still moves the target. A tap inside its
    range stays quiet. */
async function tapFarCheck(page) {
  const probs = [];
  await page.waitForTimeout(1500);
  const r = await page.evaluate(async () => {
    const SL = window.SimLogic, a = HOLES[1].line[0], b = pinOf(1), brg = SL.bearingOf(a, b);
    const toast = () => { const t = document.getElementById("toast"); return t.classList.contains("show") ? t.textContent : ""; };
    const out = {};
    await new Promise(r => setTimeout(r, 3800));   // the "Practice round" toast first goes
    window.Sim.onMapTap(SL.dest(a, brg, 100 * SL.YD)); out.near = toast();
    await new Promise(r => setTimeout(r, 3800));   // and any toast from that one
    window.Sim.onMapTap(SL.dest(a, brg, 600 * SL.YD)); out.far = toast();
    out.aim = document.querySelector(".sim-aimlbl") ? document.querySelector(".sim-aimlbl").textContent : "";
    return out;
  });
  if (r.near) probs.push(`a tap inside the club's range still toasted "${r.near}"`);
  if (!/^Past your \w+.*\d+ yds/.test(r.far)) probs.push(`a tap 600 yds out toasted "${r.far}", not "Past your <club>: N yds"`);
  if (!/^\d+ yds$/.test(r.aim) || +r.aim.replace(/\D/g, "") < 500) probs.push(`the target did not move to the tapped spot (it reads "${r.aim}")`);
  return probs;
}
/** Finish a hole: the ball starts about a foot from the cup, and a short putt ends it. A second later the card slides up
    from the bottom: it must be there, anchored to the bottom of the screen, and clear of the flag. */
async function holeCardCheck(page) {
  const probs = [];
  await page.evaluate(() => {
    const b = offset(pinOf(1), 0.35, 0.1);
    const r = { id: "layoutcheck", date: new Date().toISOString().slice(0, 10), hole: 1, holes: { 1: { done: false, shots: [
      { club: "Driver", from: HOLES[1].line[0], to: b, k: "green", lie: "Green", own: true, pen: 0, yds: 300, carry: 280 }] } } };
    localStorage.setItem("golf." + COURSE_ID + ".sim.v1", JSON.stringify({ rounds: [r], cur: r.id }));
  });
  await page.reload({ waitUntil: "domcontentloaded" }); await ready(page);
  await page.waitForSelector("#simPad", { timeout: 15000 }); await page.waitForTimeout(1800);
  const doneText = () => { const e = document.querySelector(".sim-result"); return !!e && /hole|good|Picked/i.test(e.textContent); };
  for (let k = 0; k < 6; k++) {
    await flick(page, 16);
    await page.waitForSelector(".sim-result", { timeout: 20000 }).catch(() => {});
    if (await page.evaluate(doneText)) {
      if (await page.evaluate(() => !document.querySelector("#simCard").hidden)) probs.push("the hole card was up straight away, before the last putt could drop");
      break;
    }
    await page.waitForTimeout(400);
  }
  await page.waitForSelector("#simCard:not([hidden]) .sim-cardin", { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(700);   // the slide
  const card = await rect(page, "#simCard .sim-cardin");
  if (!card || !card.shown) return probs.concat("the hole-finished card never opened");
  const vw = await page.evaluate(() => innerWidth), vh = await page.evaluate(() => innerHeight), pin = await rect(page, ".mk-pin");
  if (Math.abs(card.b - vh) > 2) probs.push(`the hole card is not at the bottom of the screen (its bottom is ${Math.round(card.b)} of ${vh})`);
  if (card.l < -1 || card.r > vw + 1) probs.push("the hole card runs off the sides");
  if (vh > vw && card.t < vh * 0.4) probs.push(`the hole card takes ${Math.round((vh - card.t) / vh * 100)}% of the screen`);
  if (pin && overlaps(card, pin)) probs.push("the hole card covers the flag");   // a sideways phone docks it to the right, beside the map
  for (const a of ["nexthole", "replay", "close"]) if (!await page.locator(`#simCard [data-a="${a}"], #simCard [data-a="round"]`).count()) probs.push("the hole card lacks its " + a + " button");
  return probs;
}
/** A calmer green, practice round only: with the ball on the green, earlier shots' lines fade; the slope arrows are thinned;
    a caddy read hides the contours. Leaving the sim must put the play screen's green layers back exactly as they were,
    so they are compared with a play-screen page loaded beside it that never opened the sim. */
async function greenCalmCheck(page) {
  const probs = [];
  const layers = () => ({
    vis: map.getLayoutProperty("green-contours", "visibility") || "visible", op: map.getPaintProperty("green-contours", "line-opacity"),
    f: JSON.stringify([map.getFilter("green-contours"), map.getFilter("green-arrows"), map.getFilter("green-arrows-casing")]),
    aw: map.getPaintProperty("green-arrows", "line-width") });
  const arrows = () => map.queryRenderedFeatures({ layers: ["green-arrows"] }).length;
  const url = page.url().replace(/\?.*$/, "");
  const ref = await page.context().newPage();
  await ref.goto(url, { waitUntil: "domcontentloaded" }); await ready(ref);
  const orig = await ref.evaluate(layers);
  await ref.close();
  await page.evaluate(() => {
    const line = HOLES[1].line, a = line[0], b = line[line.length - 1];
    const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const shots = [{ club: "Driver", from: a, to: at(0.55), k: "fairway", lie: "Fairway", own: true, pen: 0, aim: at(0.5), total: 230 },
      { club: "7i", from: at(0.55), to: at(0.97), k: "green", lie: "Green", own: true, pen: 0 }];
    localStorage.setItem(`golf.${COURSE_ID}.sim.v1`, JSON.stringify({ cur: "t", rounds: [{ id: "t", date: "2026-01-01", hole: 1, holes: { 1: { shots, done: false } } }] }));
  });
  page.leaving = true;
  await page.reload({ waitUntil: "domcontentloaded" }); await ready(page);
  page.leaving = false;
  await page.waitForSelector("#simPad", { timeout: 15000 }); await page.waitForTimeout(2500);
  const past = () => map.getPaintProperty("sim-past", "line-opacity");
  const full = await page.evaluate(() => map.querySourceFeatures("green-lines", { filter: ["==", ["get", "k"], "arrow"] }).length);
  const shown = await page.evaluate(arrows);
  if (!(await page.evaluate(past) <= 0.25)) probs.push("earlier shots' lines are not faded on the green");
  if (!(await page.evaluate(() => map.getFilter("green-arrows").length > 2))) probs.push("the slope arrows are not thinned in the practice round");
  if (full && shown > full * 0.7) probs.push(`too many slope arrows on the practice green (${shown} of ${full})`);
  if ((await page.evaluate(layers)).vis !== "visible") probs.push("the contours are hidden before any read");
  await page.click("[data-a=read]"); await page.waitForTimeout(1500);
  if ((await page.evaluate(layers)).vis !== "none") probs.push("the contours stay on while a caddy read is shown");
  await page.evaluate(() => Sim.onMapTap([HOLES[1].line[HOLES[1].line.length - 1][0] + 0.00001, HOLES[1].line[HOLES[1].line.length - 1][1]]));   // a new target drops the read
  await page.waitForTimeout(600);
  if ((await page.evaluate(layers)).vis !== "visible") probs.push("the contours did not come back when the read went");
  await page.click("[data-a=read]"); await page.waitForTimeout(1500);
  await page.evaluate(() => Sim.close()); await page.waitForTimeout(800);
  const back = await page.evaluate(layers);
  for (const k of Object.keys(orig)) if (back[k] !== orig[k]) probs.push(`after leaving the practice round the play screen's green layers differ (${k}: ${orig[k]} before, ${back[k]} after)`);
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
  { name: "practice-players-card", url: "?sim=1", run: async p => { await groupSetup(p, 4); await p.click('#sim [data-a="gp-char"][data-i="2"]'); } },
  { name: "practice-group-handoff", url: "?sim=1", run: async p => { await groupSetup(p, 4); await p.click('#sim [data-a="gp-teeoff"]'); await swing(p); await p.waitForSelector('#sim [data-a="ho-go"]', { timeout: 15000 });
    // The tee-off toast mid-fade reads as low contrast: check the banner once it has gone.
    await p.waitForFunction(() => !document.getElementById("toast").classList.contains("show"), null, { timeout: 15000 }); await p.waitForTimeout(500); } },
  { name: "practice-swing", url: "?sim=1", run: async p => { await p.waitForTimeout(1500); return swingCheck(p); } },
  { name: "practice-sheet", url: "?sim=1", run: async (p, tag) => sheetCheck(p, tag) },
  { name: "practice-putt-pad", url: "?sim=1", run: puttPadCheck },
  { name: "practice-shot-result", url: "?sim=1", run: resultCheck },
  { name: "practice-tap-far", url: "?sim=1", run: tapFarCheck },
  { name: "practice-hole-card", url: "?sim=1", run: holeCardCheck },
  { name: "practice-green-calm", url: "?sim=1", run: greenCalmCheck },
  { name: "spooky-brook-map", url: "?course=spooky-brook", run: async p => { await midRound(p); await toDetails(p); } },
  { name: "grassy-hill-map", url: "?course=grassy-hill", run: async p => { await midRound(p); await toDetails(p); } },
  { name: "group-page", url: "group/", run: async () => {}, plain: true },
  // The pass-and-play screens on their own page, no map (tests/group-ui-preview.html).
  ...["topbar", "topbar-long", "players", "handoff", "handoff-big", "handoff-wet", "handoff-worst", "hole", "round", "round18"].map(s =>
    ({ name: "group-ui-" + s, url: "tests/group-ui-preview.html?s=" + s, run: async () => {}, plain: true })),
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
