/* Phone layout check: node tests/layout.check.js   (or: npm run test:layout)

   Opens the app in WebKit (Safari's engine; every iPhone browser runs on it) set up as real iPhones, walks it
   through the screens a round actually goes through, and MEASURES each one rather than eyeballing it: page
   wider than the screen, anything running off screen, text fields and dropdowns under 16px. The rules live in
   layout-debug.js, the same file the phone uses with ?debug=1, so the check and the phone never disagree.

   Writes a screenshot of every state to tests/layout-shots/ and exits non-zero on any failure.
   Options: --chromium  also run Chrome's engine, to compare (first: npx playwright install chromium)
            --only=<text>  run only states whose name contains <text>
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
  { name: "practice-group-handoff", url: "?sim=1", run: async p => { await groupSetup(p, 4); await p.click('#sim [data-a="gp-teeoff"]'); await swing(p); await p.waitForSelector('#sim [data-a="ho-go"]', { timeout: 15000 }); } },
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
    for (const phone of PHONES) {
      const dev = { ...devices[phone], deviceScaleFactor: 1 };   // 1: screenshots for checking, not for show
      if (engineName === "chromium") delete dev.defaultBrowserType;
      for (const st of STATES) {
        const ctx = await phoneContext(browser, dev);
        const page = await ctx.newPage();
        const errors = [];
        page.on("pageerror", e => errors.push(e.message));
        const tag = `${engineName} · ${phone} · ${st.name}`;
        let res;
        try {
          await page.goto(base + st.url, { waitUntil: "domcontentloaded" });
          if (!st.plain) await ready(page);
          await st.run(page);
          await page.waitForTimeout(400);   // let renders and transitions settle
          res = await measure(page);
          const want = dev.viewport.width;
          if (Math.abs(res.vw - want) > 2) res.problems.unshift(`check setup: page saw a ${res.vw}px screen, wanted ${want}px; results don't describe this phone`);
          await page.screenshot({ path: path.join(SHOTS, `${engineName}-${phone.replace(/\s+/g, "-")}-${st.name}.png`) });
        } catch (e) {
          res = { problems: ["could not run: " + e.message.split("\n")[0]] };
        }
        res.problems.push(...errors.map(m => "page error: " + m));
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
