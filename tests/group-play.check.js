/* Pass-and-play smoke check: node tests/group-play.check.js   (or: npm run test:group)

   Plays a real group round in WebKit as an iPhone, through the screen only: sets up two players on the players
   card, then swings on the pad (drag down, flick up) for whoever is up, taps every hand-off banner, and moves on
   at each hole card until the final card. On the way it reloads the page mid-hole, to check the round comes back
   on the right player. It fails on any page error, a stuck screen, or a solo setting (round, wind, green speed,
   bag) that the group round changed. Screenshots of the key moments go to tests/layout-shots/group-*.png.
   Shots are random, so each run plays differently; it checks the flow, not the scores.
   Options: --holes=3 (default) | 6 | 9 | 18 | par3   --players=2..4   --game=stroke|skins|match   --headed */
const path = require("path");
const fs = require("fs");
const { webkit, devices } = require("playwright");
const { serveRoot } = (() => {
  // The same tiny static server as layout.check.js.
  const http = require("http");
  const ROOT = path.resolve(__dirname, "..");
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
  return { serveRoot: () => new Promise(r => { const s = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" });
    fs.createReadStream(f).pipe(res);
  }); s.listen(0, "127.0.0.1", () => r(s)); }) };
})();

const arg = (k, d) => { const a = process.argv.find(x => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : d; };
const HOLES = arg("holes", "3"), NPLAYERS = +arg("players", "2"), GAME = arg("game", "skins");
const SHOTS = path.join(__dirname, "layout-shots");
const SOLO_KEYS = ["golf.fox-hollow.sim.v1", "golf.fox-hollow.wind.v1", "golf.fox-hollow.plan.v1", "foxhollow.stimp", "golf.sim.bag"];

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serveRoot(), base = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await webkit.launch({ headless: !process.argv.includes("--headed") });
  const ctx = await browser.newContext({ ...devices["iPhone 15"], deviceScaleFactor: 1, isMobile: false, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push("page error: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
  const shot = name => page.screenshot({ path: path.join(SHOTS, `group-${name}.png`) });
  const vis = sel => page.locator(sel).first().isVisible().catch(() => false);
  const fail = msg => { throw new Error(msg); };

  // A solo practice round with a set wind and green speed, so we can check the group round leaves them alone.
  await page.goto(base + "?sim=1");
  await page.evaluate(() => {
    localStorage.setItem("golf.fox-hollow.wind.v1", JSON.stringify({ mode: "manual", manual: { mph: 12, from: 90, gust: null }, expo: 0.75, date: "2026-12-09", tee: "08:00", forecasts: {} }));
    localStorage.setItem("foxhollow.stimp", "10"); localStorage.setItem("golf.sim.bag", JSON.stringify("default"));
  });
  await page.reload();
  await page.waitForSelector("#sim .sim-pad", { state: "visible", timeout: 30000 });
  const soloBefore = await page.evaluate(keys => keys.map(k => localStorage.getItem(k)), SOLO_KEYS);

  // The players card.
  await page.click('#sim [data-a="card"]');
  await page.click('#sim [data-a="gp-setup"]');
  await page.waitForSelector("#sim .sg-players");
  for (let i = 2; i < NPLAYERS; i++) await page.click('#sim [data-a="gp-add"]');
  const names = ["Me", "Dana", "Joe", "Sam"];
  for (let i = 1; i < NPLAYERS; i++) await page.fill(`#sim input[data-gp="name"][data-i="${i}"]`, names[i]);
  await page.click('#sim [data-a="gp-char"][data-i="1"]');
  await shot("players-picker");
  await page.click('#sim [data-a="gp-pick"][data-i="1"][data-c="hen"]');
  await page.click(`#sim [data-a="gp-holes"][data-v="${HOLES}"]`);
  await page.click(`#sim [data-a="gp-game"][data-v="${GAME}"]`);
  await shot("players");
  await page.click('#sim [data-a="gp-teeoff"]');

  const pad = page.locator("#simPad");
  async function swing() {
    const b = await pad.boundingBox(), x = b.x + b.width / 2, y = b.y + 30;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let k = 1; k <= 8; k++) await page.mouse.move(x, y + k * 11);        // the backswing: about a full pull
    for (let k = 1; k <= 3; k++) await page.mouse.move(x, y + 88 - k * 30);   // the flick
    await page.mouse.up();
  }
  let swings = 0, banners = 0, holes = 0, reloaded = false, stuck = 0, sawBig = false, padSheet = 0;
  const sheetH = () => page.evaluate(() => Math.round(document.getElementById("simBot").getBoundingClientRect().height));
  const t0 = Date.now();
  while (Date.now() - t0 < 12 * 60e3) {
    await page.waitForTimeout(300);
    if (errors.length) break;
    if (await vis('#sim .sim-card:not([hidden]) [data-a="gp-round"]') || await vis('#sim .sim-card:not([hidden]) .sg-round')) {
      if (await vis('#sim .sim-card:not([hidden]) [data-a="gp-round"]')) await page.click('#sim .sim-card [data-a="gp-round"]');
      await page.waitForTimeout(400); break;
    }
    if (await vis('#sim .sim-card:not([hidden]) [data-a="gp-next"]')) {
      holes++; if (holes === 1) await shot("hole-card");
      await page.click('#sim .sim-card [data-a="gp-next"]'); continue;
    }
    if (await vis('#sim [data-a="ho-go"]')) {
      banners++;
      // The banner stands in for the bag row and the pad: the sheet, and so the map, keep their height.
      const hb = await sheetH();
      if (padSheet && Math.abs(hb - padSheet) > 1) errors.push(`the sheet is ${hb}px with the banner and ${padSheet}px with the pad: the map jumps between turns`);
      if (banners === 2) await shot("handoff");
      if (!sawBig && await vis("#sim .sg-result.big")) { sawBig = true; await shot("handoff-big"); }
      // Once, mid-hole: close the page and come back. The round must resume on the same player, behind a banner.
      if (!reloaded && swings >= 3) {
        reloaded = true;
        const before = await page.locator("#sim .sg-goname").first().textContent();
        await page.reload(); await page.waitForSelector('#sim [data-a="ho-go"]', { timeout: 30000 });
        const after = await page.locator("#sim .sg-goname").first().textContent();
        if (before !== after) fail(`resume: the banner said "${before}" before the reload and "${after}" after`);
      }
      await page.click('#sim [data-a="ho-go"]'); continue;
    }
    if (await vis("#simPad") && !(await pad.getAttribute("class")).includes("off")) {
      if (!padSheet && !(await vis("#simCmp"))) padSheet = await sheetH();
      await swing(); swings++; stuck = 0;
      await page.waitForTimeout(2600);
      if (swings === 1) await shot("first-shot");
      continue;
    }
    if (++stuck > 60) { await shot("stuck"); fail("stuck: no pad, banner or card for 18 s"); }
  }
  await shot("final-card");
  const final = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("golf.fox-hollow.simgroup.v1")); const r = s.rounds[0]; return { route: r.route, at: r.at, game: r.game }; });
  const soloAfter = await page.evaluate(keys => keys.map(k => localStorage.getItem(k)), SOLO_KEYS);
  SOLO_KEYS.forEach((k, i) => { if (soloBefore[i] !== soloAfter[i]) errors.push(`solo setting ${k} changed: ${soloBefore[i]} -> ${soloAfter[i]}`); });
  if (!await vis("#sim .sg-round")) errors.push("never reached the final card");

  // Back to solo: the solo round, wind and green speed are as they were.
  if (await vis('#sim [data-a="gp-end"]')) {
    await page.click('#sim [data-a="gp-end"]');
    const w = await page.evaluate(() => ({ stimp, wind: document.querySelector("#simWind").textContent.replace(/\s+/g, " ").trim() }));
    if (w.stimp !== 10) errors.push("solo green speed not restored: " + w.stimp);
    if (!/9 mph.*from the E/.test(w.wind)) errors.push("solo wind not restored: " + w.wind);   // 12 mph typed in, played at 75%
    await shot("back-to-solo");
  }
  console.log(`${GAME}, ${NPLAYERS} players, route ${final.route.join(",")}: ${swings} swings, ${banners} hand-offs, ${holes + 1} hole cards, resumed mid-hole: ${reloaded}`);
  await browser.close(); srv.close();
  if (errors.length) { console.log("FAIL"); errors.forEach(e => console.log("  - " + e)); process.exit(1); }
  console.log("ok");
})().catch(e => { console.log("FAIL " + e.message); process.exit(1); });
