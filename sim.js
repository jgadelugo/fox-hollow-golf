/* Night-before practice round: play the course hole by hole before you play it for real.
   A golfer at the ball, a bag of clubs, a swing pad (drag down, flick up), and the ball flying and rolling
   on the course map; putts roll over the green's lidar slopes. Sim rounds are saved per course under
   golf.<id>.sim.v1 and never touch the real rounds, stats or group scorecard.
   Reads the inline script's globals (map, HOLES, lieAt, ...) and uses window.SimLogic for the numbers.
   Exposes window.Sim = { active, onRender, onMapTap, open, close }. Plan: plans/night-before-sim.md

   Pass-and-play (plans/pass-and-play.md): a group round is a sim round with `players`, saved under its own key
   (golf.<id>.simgroup.v1), so solo rounds never change shape. The helpers below (H, peek, bag, holeWind...) read
   the current player's hole in a group round. Whose turn it is is never saved: SimGroup.nextToPlay works it out
   from the shots. A group round plays in its own wind and green speed (rnd.opts): while one is open, `ws` and the
   page's `stimp` are swapped for them, and swapped back on the way out, so the solo settings are never written. */
(function () {
  "use strict";
  const SL = window.SimLogic;
  if (!SL) return;
  const G = window.SimGroup, GU = window.SimGroupUI, SB = window.SimBanter, CH = window.SimCharacters;
  const KEY = "golf." + COURSE_ID + ".sim.v1";
  const GKEY = "golf." + COURSE_ID + ".simgroup.v1";   // {rounds, cur, last}: group rounds, the one in play, the last line-up
  const WIND_KEY = "golf." + COURSE_ID + ".wind.v1";   // {mode, manual, expo, date, tee, forecasts}: also read by the play screen
  const PLAN_KEY = "golf." + COURSE_ID + ".plan.v1";   // {holes: {n: plan}}: read by the play screen's Tee mode
  const CMP_N = 500;                         // tee shots per club for "Which club?"
  const BAG_KEY = "golf.sim.bag";            // "learned" or "default", the same on every course
  const MAXPULL = 110;                       // px of backswing for a full swing
  const PICKUP = 12;                         // strokes: a hole stops here ("picked up")
  const ROUND_KEYS = () => {                 // every course's real rounds, for the learned bag
    const ids = (window.COURSE_LIST || []).map(c => c.id);
    if (!ids.includes(COURSE_ID)) ids.push(COURSE_ID);
    return ids.map(id => ({ id, key: id === "fox-hollow" ? "foxhollow.rounds.v1" : "golf." + id + ".rounds.v1" }));
  };
  const gauss = SL.gaussFrom(Math.random);
  const SHORT = { Driver: "Dr", Hybrid: "Hy" };   // club names that fit a scorecard cell
  const an = v => (v === 8 || v === 11 || v === 18 || (v >= 80 && v < 90) ? "an" : "a");   // "an 18 ft putt"
  const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");

  let on = false, st = null, rnd = null, n = 1;
  let club = null, aim = null, aimSet = false, busy = false;
  let bagMode = lsGet(BAG_KEY, "learned"), bagCache = null;
  let trace = null;                          // {flight, roll, upto}: the shot being drawn
  let read = null;                           // {n, from, c}: the caddy read on show
  let card = null;                           // "hole" or "round": the card over the map
  let ws = null;                             // the wind: see loadWind()
  let cmp = null;                            // {key, res, todo}: the "Which club?" comparison on show
  let fromPlan = false;                      // the tee club and target came from your saved plan
  let root, topEl, windEl, infoEl, chipsEl, cmpEl, tipEl, bagEl, padEl, meterEl, padTxt, scaleEl, cardEl, bannerEl;
  let simMarkers = [], golferM = null, ballM = null, aimM = null, aimLbl = null;
  let resLbl = null, resM = null, cardTimer = 0;   // resLbl: {text, pen, at}, the result by the ball until the next swing
  let g = null;                              // the swing in progress
  let mood = null;                           // "cheer" | "sulk" | null: the golfer after a big moment (pose() is the swing)

  /* ---------- group round state ---------- */
  let gst = null;                            // the group store: {rounds, cur, last}
  let group = false;                         // rnd is a group round
  let turn = null;                           // the pid holding the phone (during the hand-off: who just hit)
  let handoff = null;                        // {from, next, line, pose}: the banner in place of the swing pad
  let draft = null;                          // the players card while you set a round up
  let cardBack = null;                       // the card to go back to from the wind card
  let soloWs = null, soloStimp = null;       // the solo wind and green speed, kept while a group round is open
  let doneTimer = null;

  /* ---------- state ---------- */
  function load() {
    const s = lsGet(KEY, null);
    return s && Array.isArray(s.rounds) ? s : { rounds: [], cur: null };
  }
  function loadG() {
    const s = lsGet(GKEY, null);
    return s && Array.isArray(s.rounds) ? s : { rounds: [], cur: null, last: null };
  }
  function save() { if (group) lsSet(GKEY, gst); else lsSet(KEY, st); }
  function newRound() {
    const r = { id: uid(), date: today(), holes: {}, hole: 1 };
    st.rounds.unshift(r); st.rounds = st.rounds.slice(0, 20); st.cur = r.id; lsSet(KEY, st);
    return r;
  }
  const P = pid => rnd.players.find(p => p.id === pid) || rnd.players[0];
  const who = () => turn || rnd.players[0].id;
  const H = (k = n) => group ? G.holeOf(rnd, who(), k, true) : rnd.holes[k] || (rnd.holes[k] = { shots: [], done: false });
  const peek = k => group ? G.holeOf(rnd, who(), k, false) : rnd.holes[k] || null;
  const pin = () => pinOf(n);
  const tee = () => HOLES[n].line[0];
  const ballPos = () => { const s = H().shots; return s.length ? s[s.length - 1].to : tee(); };
  const hasFairway = k => POLYS.some(x => x.k === "fairway" && x.holes.includes(k));
  const simLieAt = p => SL.simLie(lieAt(p, n), p, HOLES[n], hasFairway(n));
  function curLie() {
    const s = H().shots, last = s[s.length - 1];
    return last ? { k: last.k, label: last.lie, own: last.own } : { k: "tee", label: "Tee" };
  }
  const onGreen = () => { const l = curLie(); return l.k === "green" && l.own !== false && !H().done; };
  /** The header's hole length: today's pin from the tee (the scorecard length is on the score card). */
  const todayYds = () => Math.round(yards(tee(), pin()));
  const toPinYds = () => Math.round(yards(ballPos(), pin()));

  /* ---------- the wind ---------- */
  // mode: "off" | "manual" | "forecast". manual: {mph, from, gust}: what you typed (the 10 m wind, as a forecast says it).
  // expo: the share of that you play in (trees and hills: 0.75). forecasts: {date: {fetched, hours}}, kept for offline use.
  function loadWind() {
    const s = lsGet(WIND_KEY, null) || {};
    return { mode: ["off", "manual", "forecast"].includes(s.mode) ? s.mode : "off", manual: s.manual || { mph: 10, from: 270, gust: null },
      expo: s.expo > 0 ? s.expo : SL.EXPOSURE, date: s.date && s.date >= today() ? s.date : today(), tee: s.tee || "08:00", forecasts: s.forecasts || {}, fetchedAt: s.fetchedAt || null };
  }
  function saveWind() {
    if (group) return;                       // a group round's wind lives in the round, never in the solo key
    // Forecasts for days gone by are no use: keep today and later.
    Object.keys(ws.forecasts).forEach(d => { if (d < today()) delete ws.forecasts[d]; });
    lsSet(WIND_KEY, ws);
  }
  const holeWind = (k = n) => SL.windForHole(ws, k);
  const sayFrom = deg => "from the " + SL.compassShort(deg);
  /** The line the ball is hit along: toward your target, or the pin before you have one. */
  const shotBrg = () => bearing(ballPos(), aim || pin());
  /** The calm-air carry-and-roll share of a club that this wind leaves it (1 with no wind, and always 1 for the putter). */
  function windMul(c) {
    const w = holeWind(); if (!w || c === "Putter") return 1;
    const sp = bag()[c]; if (!sp) return 1;
    return SL.windTotalMul(SL.windEffect({ ...w, gust: null, brg: shotBrg(), club: c, carry: sp.total * sp.cf }), sp.cf);
  }
  /** The wind against the line you are about to hit, e.g. {head, cross, ...}, or null. */
  const windNow = (c = club) => { const w = holeWind(); return w ? SL.windEffect({ ...w, gust: null, brg: shotBrg(), club: c || "7i", carry: toPinYds() }) : null; };

  /** The caddy's line for this shot: "Into 15, off the right: plays 168, take 5i, aim 12 yds right". */
  function windLine() {
    const w = holeWind(); if (!w || !club || club === "Putter" || H().done || onGreen()) return "";
    const eff = {}; SL.BAG_ORDER.forEach(c => { eff[c] = { total: clubYds(c) }; });
    const toP = toPinYds(), take = SL.pickClub(eff, toP, curLie().k === "tee", HOLES[n].par), sp = bag()[take];
    const steady = { ...w, gust: null };
    const we = SL.windEffect({ ...steady, brg: shotBrg(), club: take, carry: clubYds(take) * sp.cf });
    return SL.caddyWindLine({ wind: steady, from: ballPos(), aim: aim || pin(), yds: toP, take, drift: windAimed() ? 0 : we.drift });
  }
  /** Wind aim: move the target upwind so the drift brings the ball back onto it (twice over, as the line moves a little). */
  let windAimAt = null;
  function windAim() {
    const w = holeWind(); if (!w || !club || club === "Putter" || !aim) return;
    const b = ballPos(), base = aim, sp = bag()[club], steady = { ...w, gust: null };
    let a = base;
    for (let i = 0; i < 2; i++) {
      const brg = bearing(b, a), we = SL.windEffect({ ...steady, brg, club, carry: clubYds(club) * sp.cf });
      a = SL.dest(base, bearing(b, base) + 90, -we.drift * SL.YD);
    }
    const moved = Math.round(SL.yardsBetween(base, a));
    aim = a; aimSet = true; read = null; windAimAt = a; paint(); camera(true);
    toast(moved >= 1 ? `Target moved ${moved} yds into the wind, to allow for it` : "The wind doesn't move this shot");
  }
  const windAimed = () => !!(windAimAt && aim && aim[0] === windAimAt[0] && aim[1] === windAimAt[1]);

  /* ---------- your plan for tomorrow ---------- */
  function plans() { const s = lsGet(PLAN_KEY, null); return s && s.holes && typeof s.holes === "object" ? s : { holes: {} }; }
  const planFor = k => plans().holes[k] || null;
  // The tee shot of this hole, if it was hit from the tee with a target (shots from before Phase 2 have none).
  const teeShot = () => { const s = H().shots[0]; return s && s.aim && s.club !== "Putter" ? s : null; };
  const samePlan = (p, s) => !!(p && s && p.club === s.club && p.aim && p.aim[0] === s.aim[0] && p.aim[1] === s.aim[1]);
  function savePlan() {
    const s = teeShot(); if (!s) return;
    const all = plans(), from = s.from, total = s.total || bag()[s.club].total;
    const side = SL.aimSide(s.aim, HOLES[n].line);
    all.holes[n] = { club: s.club, aim: s.aim, from, total, side: side.words, leaves: SL.planLeaves(from, s.aim, pin(), total),
      bag: bagMode, date: today(), wind: s.wind || null };
    lsSet(PLAN_KEY, all);
    toast(`Hole ${n} plan saved: ${SL.planText(all.holes[n], HOLES[n].line).replace(/^Plan: /, "")}. It shows on the play screen's Tee mode.`);
    paint();
  }

  /* ---------- which club off the tee? ---------- */
  const cmpKey = () => [n, bagMode, JSON.stringify(holeWind()), aimSet && aim ? aim.map(v => v.toFixed(6)).join(",") : "line"].join("|");
  const canCompare = () => !group && !H().done && !H().shots.length && HOLES[n].par >= 4 && !busy;
  function compare() {
    const b = ballPos(), p = pin(), bg = bag(), key = cmpKey();
    const clubs = SL.teeCandidates(bg, club).map(c => ({
      club: c, spec: bg[c],
      aimBrg: aimSet && aim ? bearing(b, aim) : bearing(b, SL.aimPoint(b, HOLES[n].line, p, clubYds(c))),
    }));
    cmp = { key, res: [], todo: clubs.map(c => c.club) };
    paint(); camera(true);                     // draw first (the clubs, waiting), then compute
    const next = i => {
      if (!cmp || cmp.key !== key || !on) return;
      if (i >= clubs.length) { cmp.todo = []; paint(); camera(true); return; }   // the panel grew: keep the hole in view
      const r = SL.compareTeeClubs({ from: b, pin: p, clubs: [clubs[i]], lieAt: simLieAt, n: CMP_N, seed: 1000 + n, wind: holeWind() })[0];
      cmp.res.push(r); cmp.todo = cmp.todo.slice(1);
      paint();
      setTimeout(() => next(i + 1), 20);
    };
    setTimeout(() => next(0), 40);
  }
  function cmpHTML() {
    if (!cmp || cmp.key !== cmpKey() || !canCompare()) return "";
    const res = cmp.res, dp = res.some((a, i) => res.some((b, j) => i !== j && a.avg.toFixed(1) === b.avg.toFixed(1))) ? 2 : 1;
    const best = cmp.todo.length ? null : res.reduce((a, b) => (b.avg < a.avg ? b : a), res[0]);
    const nm = c => (c === "Driver" ? "Driver" : c);
    const items = res.map(r => `<button data-c="${r.club}" class="sim-cmpc${r === best ? " best" : ""}">${nm(r.club)} <b>${r.avg.toFixed(dp)}</b></button>`)
      .concat(cmp.todo.map(c => `<span class="sim-cmpc wait">${nm(c)} …</span>`)).join("");
    // The trouble that explains the numbers: water or off course 1 time in 10, sand 1 in 7.
    const pct = v => Math.round(v * 100) + "%";
    const trouble = r => [r.water >= 0.1 ? pct(r.water) + " water" : "", r.off >= 0.1 ? pct(r.off) + " off course" : "", r.sand >= 0.15 ? pct(r.sand) + " sand" : ""].filter(Boolean).join(", ");
    const why = best ? res.filter(r => trouble(r)).map(r => `${nm(r.club)}: ${trouble(r)}. `).join("") : "";
    return `<div class="sim-cmphead"><button data-a="cmpx" class="sim-chip" aria-label="Close the comparison">✕</button><div class="sim-cmprow">${items}</div></div>
      <small>${why}Average strokes for the hole over ${CMP_N} tee shots each with your bag's spread, aimed ${aimSet ? "at your target" : "down the hole line"}. An estimate from a rough bogey-golfer table.</small>`;
  }

  /* ---------- the bag ---------- */
  function shotsLogged() {
    const out = [];
    ROUND_KEYS().forEach(({ id, key }) => {
      const s = lsGet(key, null); if (!s || !Array.isArray(s.rounds)) return;
      s.rounds.forEach(r => Object.keys(r.holes || {}).forEach(hn => {
        const d = r.holes[hn], shots = (d && d.shots) || [];
        shots.forEach((sh, i) => {
          // The first shot starts at the tee you set, or this course's hole line (other courses' lines aren't loaded).
          const from = i ? shots[i - 1].to : d.start || (id === COURSE_ID && HOLES[hn] ? HOLES[hn].line[0] : null);
          if (from && sh.to) out.push({ club: sh.club, yds: yards(from, sh.to), pen: sh.pen });
        });
      }));
    });
    return out;
  }
  function bag() {
    if (!bagCache) bagCache = { learned: SL.learnedBag(shotsLogged()), def: SL.learnedBag([]) };
    if (group) {                              // each player's own bag: My bag, Default, Long or Short hitter
      const k = "k-" + P(who()).bag;
      return bagCache[k] || (bagCache[k] = G.bagFor(P(who()).bag, bagCache.learned, bagCache.def));
    }
    return bagMode === "learned" ? bagCache.learned : bagCache.def;
  }
  const learnedCount = () => { bag(); return SL.BAG_ORDER.filter(c => bagCache.learned[c].learned).length; };
  const factor = () => SL.nextShotFactor(curLie().k, club, toPinYds());
  // What a club goes from here: the lie and the wind are both in it.
  const clubYds = c => Math.round(bag()[c].total * SL.nextShotFactor(curLie().k, c, toPinYds()).dist * windMul(c));

  /* ---------- a new position: pick a club and an aim ---------- */
  function setup() {
    clearTimeout(cardTimer); clearResult();
    read = null; aimSet = false; aim = null;
    if (H().done) { club = null; aim = null; return; }
    if (onGreen()) { club = "Putter"; aim = pin(); return; }
    const onTee = curLie().k === "tee", pl = onTee && !group ? planFor(n) : null;   // your plan is yours: not a guest's
    fromPlan = false;
    if (pl && bag()[pl.club] && pl.aim) { club = pl.club; aim = pl.aim; aimSet = true; fromPlan = true; return; }   // rehearse your plan
    // Pick on what the club goes from this lie, so the rough or sand doesn't leave you short.
    const eff = {}; SL.BAG_ORDER.forEach(c => { eff[c] = { total: clubYds(c) }; });
    club = SL.pickClub(eff, toPinYds(), onTee, HOLES[n].par);
    aimFor(club);
  }
  function aimFor(c) {
    // The wind depends on the line, and the line on the distance: aim once with the calm distance, then again with the wind on it.
    const b = ballPos(), calm = bag()[c].total * SL.nextShotFactor(curLie().k, c, toPinYds()).dist;
    aim = SL.aimPoint(b, HOLES[n].line, pin(), calm);
    if (holeWind()) aim = SL.aimPoint(b, HOLES[n].line, pin(), clubYds(c));
  }

  /* ---------- map: layers, markers, camera ---------- */
  function ensureLayers() {
    if (map.getSource("sim")) return;
    map.addSource("sim", { type: "geojson", data: emptyFC() });
    map.addLayer({ id: "sim-past", type: "line", source: "sim", filter: ["==", ["get", "k"], "past"], layout: { "line-cap": "round" },
      // A group round colours each player's lines (c) and fades the others' (o); a solo round has neither.
      paint: { "line-color": ["coalesce", ["get", "c"], "#ffffff"], "line-width": 2, "line-opacity": ["coalesce", ["get", "o"], 0.55] } });
    map.addLayer({ id: "sim-read", type: "line", source: "sim", filter: ["==", ["get", "k"], "read"], layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#ffffff", "line-width": 2, "line-opacity": 0.8, "line-dasharray": [1, 1.5] } });
    map.addLayer({ id: "sim-aim", type: "line", source: "sim", filter: ["==", ["get", "k"], "aim"],
      paint: { "line-color": "#ffffff", "line-width": 1.5, "line-dasharray": [2, 2], "line-opacity": 0.9 } });
    map.addLayer({ id: "sim-trace-casing", type: "line", source: "sim", filter: ["in", ["get", "k"], ["literal", ["flight", "roll"]]],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#111", "line-width": 5, "line-opacity": 0.4 } });
    map.addLayer({ id: "sim-flight", type: "line", source: "sim", filter: ["==", ["get", "k"], "flight"],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffd23f", "line-width": 3 } });
    map.addLayer({ id: "sim-roll", type: "line", source: "sim", filter: ["==", ["get", "k"], "roll"],
      layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 2.5 } });
  }
  const line = (k, coordinates, props) => ({ type: "Feature", properties: { k, ...props }, geometry: { type: "LineString", coordinates } });
  function drawLines() {
    const src = map.getSource("sim"); if (!src) return;
    const fc = emptyFC();
    if (on) {
      if (group) {
        // Yours in full and bright; each other player's last shot only, faint. Four players' full lines would tangle.
        rnd.players.forEach(p => {
          const h = G.holeOf(rnd, p.id, n, false), shots = h ? h.shots.filter(s => s.from && s.to && !s.gimme) : [];
          const mine = p.id === who(), list = mine ? shots : shots.slice(-1);
          list.forEach(s => fc.features.push(line("past", [s.from, s.to], { c: p.color, o: mine ? 0.9 : 0.45 })));
        });
      } else H().shots.forEach(s => { if (s.from && s.to && !s.gimme) fc.features.push(line("past", [s.from, s.to])); });
      if (read && read.c && read.c.path) fc.features.push(line("read", read.c.path));
      if (aim && !busy && !H().done && !handoff) fc.features.push(line("aim", [ballPos(), aim]));
      if (trace) {
        const f = trace.flight.slice(0, Math.max(2, trace.upto + 1));
        fc.features.push(line("flight", f));
        if (trace.upto >= trace.flight.length - 1 && trace.roll.length > 1) fc.features.push(line("roll", trace.roll.slice(0, Math.max(2, trace.rollUpto + 1))));
      }
    }
    src.setData(fc);
  }
  function clearSimMarkers() { simMarkers.forEach(m => m.remove()); simMarkers = []; golferM = ballM = aimM = aimLbl = resM = null; }
  function mk(elem, ll, opts = {}) {
    const m = new maplibregl.Marker({ element: elem, anchor: opts.anchor || "center", offset: opts.offset || [0, 0], draggable: !!opts.drag }).setLngLat(ll).addTo(map);
    simMarkers.push(m); return m;
  }
  const GOLFER = `<svg viewBox="0 0 34 46" width="34" height="46" aria-hidden="true">
    <ellipse cx="15" cy="43.5" rx="10" ry="2.5" fill="rgba(0,0,0,.35)"/>
    <path d="M11.5 28 L10 42 M18.5 28 L20 42" stroke="#26313d" stroke-width="4" stroke-linecap="round"/>
    <rect x="8.5" y="14" width="13" height="16" rx="5" fill="#e8402f"/>
    <circle cx="15" cy="9" r="4.6" fill="#e9b98a"/>
    <path d="M10.2 8.6 a4.8 4.8 0 0 1 9.6 0 z" fill="#fff"/><path d="M19 8.2 h3.4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>
    <g class="sg-club"><path d="M15 17 L21 27" stroke="#e9b98a" stroke-width="3.2" stroke-linecap="round"/>
      <path d="M21 27 L27.5 40" stroke="#e8e8e8" stroke-width="1.6" stroke-linecap="round"/><path d="M27 40.4 h4" stroke="#9aa" stroke-width="3" stroke-linecap="round"/></g>
  </svg>`;
  /* ---------- characters (characters.js) ---------- */
  const SOLO_COLOR = "#e8402f";               // today's red shirt
  const charMap = () => (CH ? lsGet(CH.STORE_KEY, {}) || {} : {});
  const soloChar = () => (rnd && rnd.char) || (CH ? CH.choiceFor(charMap(), "me") : "classic");
  function golferSvg(id, color) { return CH ? CH.svg(id, color) : GOLFER; }
  function curGolfer() { return group ? golferSvg(P(who()).char, P(who()).color) : golferSvg(soloChar(), SOLO_COLOR); }
  /** Remember a pick by name ("dana" -> "hen"), so Same again and next week bring it back. */
  function hideToast() { const t = document.getElementById("toast"); if (t) t.classList.remove("show", "act"); }
  function rememberChar(name, id) {
    if (!CH) return;
    const m = charMap(), k = String(name || "").trim().toLowerCase();
    if (!k) return;
    m[k] = id; lsSet(CH.STORE_KEY, m);
  }
  function drawMarkers() {
    clearSimMarkers();
    if (!on) return;
    mk(hitArea(el("mk-pin"), " pin"), pin(), { anchor: "bottom" });
    if (group) drawGroupMarkers();
    const b = ballPos(), done = H().done;
    if (!done || !H().shots.some(s => s.holed || s.gimme)) {
      ballM = mk(el("sim-ball"), b);
    }
    const gEl = el("sim-golfer sg-" + (mood || "addr")); gEl.innerHTML = curGolfer();
    golferM = mk(gEl, b, { anchor: "bottom", offset: [-16, 6] });
    faceAim();
    if (aim && !done && !handoff) {
      const a = el("sim-aim"); a.title = "Your target: drag it, or tap the map";
      aimM = mk(a, aim, { drag: true });
      aimM.on("drag", () => { aim = aimM.getLngLat().toArray(); aimSet = true; read = null; drawLines(); placeAimLabel(); faceAim(); });
      aimM.on("dragend", () => paint());
      // Above the target, or below it on the green, where the target sits by the flag.
      aimLbl = new maplibregl.Marker({ element: el("mk-label sim-aimlbl"), anchor: onGreen() ? "top" : "bottom", offset: [0, onGreen() ? 16 : -16] }).setLngLat(aim).addTo(map);
      simMarkers.push(aimLbl);
      placeAimLabel();
    }
    if (resLbl) {
      const e = el("sim-result" + (resLbl.pen ? " pen" : "")); e.textContent = resLbl.text;
      resM = new maplibregl.Marker({ element: e, anchor: "top" }).setLngLat(resLbl.at).addTo(map);
      simMarkers.push(resM); placeResult();
    }
  }
  /** Drop the result label: the next swing starts, or the hole changes. */
  function clearResult() { resLbl = null; if (resM) { resM.remove(); simMarkers = simMarkers.filter(m => m !== resM); resM = null; } }
  /** Put the result label beside the ball, on the side away from the flag (below it, or above when the flag is below),
      and keep it inside the map: it never sits on the green, and a ball near an edge doesn't push it off screen. */
  function placeResult() {
    if (!resM || !resLbl) return;
    const e = resM.getElement(), w = e.offsetWidth, h = e.offsetHeight, W = map.getContainer().clientWidth, Hh = map.getContainer().clientHeight;
    const b = map.project(resLbl.at), p = map.project(pin()), gap = 14, m = 6;
    const below = gap, above = -(gap + h);
    // The first choice is the side away from the flag; the other side if that would sit on the flag or the target
    // (the pin's flag stands above it, the target and its distance sit around it), or run off the map.
    const hits = dy => b.y + dy < p.y + 32 && b.y + dy + h > p.y - 36 && Math.abs(b.x - p.x) < w / 2 + 16;
    const fits = dy => b.y + dy >= m && b.y + dy + h <= Hh - m;
    const order = p.y > b.y + 8 ? [above, below] : [below, above];
    let dy = order.find(d => fits(d) && !hits(d));
    if (dy === undefined) dy = order.find(fits);
    if (dy === undefined) dy = order[0];
    let dx = 0;
    if (b.x - w / 2 < m) dx = m - (b.x - w / 2); else if (b.x + w / 2 > W - m) dx = W - m - (b.x + w / 2);
    resM.setOffset([dx, dy]);
  }
  /** The golfer's pose: addr, top (of the backswing) or finish. Only the pose class changes: the element also carries
      MapLibre's marker classes, which position it, and a pose named plain "top" was hidden by the rule that hides
      the app header (.top) during the practice round. Overwriting className lost both, and the golfer left the screen. */
  /** Turn the golfer to face the target: the figure looks right, so it is mirrored when the target is left of the ball
      on the screen (and that follows the map as it rotates). Only a class on the marker's element: the
      marker's own transform positions it, so the mirror is applied to the drawing inside (see sim.css). */
  function faceAim() {
    const e = golferM && golferM.getElement(); if (!e || !map) return;
    const to = aim || pin(), a = map.project(ballPos()), t = map.project(to);
    if (Math.abs(t.x - a.x) > 10) e.classList.toggle("sg-left", t.x < a.x);   // a target nearly straight ahead keeps the last facing
  }
  function pose(p) {
    const e = golferM && golferM.getElement(); if (!e) return;
    e.classList.remove("sg-addr", "sg-top", "sg-finish", "sg-cheer", "sg-sulk"); e.classList.add("sg-" + p);
  }
  /** The other players' balls (a dot in their colour with an initial), and on a par 3 the tee shot to beat. */
  function drawGroupMarkers() {
    rnd.players.forEach(p => {
      if (p.id === who()) return;
      const h = G.holeOf(rnd, p.id, n, false);
      if (!h || !h.shots.length || h.done) return;     // still on the tee, or in the hole
      const d = el("sim-pball"); d.style.setProperty("--c", p.color);
      d.textContent = Array.from(p.name.trim() || "?")[0].toUpperCase();
      d.title = p.name;
      mk(d, G.ballOf(rnd, p.id, n));
    });
    const best = ctpLeader(n);
    if (best) {
      const f = el("mk-label sim-ctp"); f.textContent = `${best.name} ${best.ft} ft`; f.style.setProperty("--c", best.color);
      simMarkers.push(new maplibregl.Marker({ element: f, anchor: "top", offset: [0, 8] }).setLngLat(best.at).addTo(map));
    }
  }
  /** On a par 3: the first shot on the green nearest the pin so far, {pid, name, color, ft, at}, or null. */
  function ctpLeader(k) {
    if (!group || HOLES[k].par !== 3) return null;
    let best = null;
    rnd.players.forEach(p => {
      const h = G.holeOf(rnd, p.id, k, false), s = h && h.shots[0];
      if (!s || s.k !== "green" || s.own === false) return;
      const ft = Math.round(yards(s.to, pinOf(k)) * 3);
      if (!best || ft < best.ft) best = { pid: p.id, name: p.name, color: p.color, ft, at: s.to };
    });
    return best;
  }
  function placeAimLabel() {
    if (!aimLbl || !aim) return;
    aimLbl.setLngLat(aim);
    const b = ballPos(), d = yards(b, aim);
    aimLbl.getElement().textContent = onGreen() ? Math.round(meters(b, aim) / SL.FT) + " ft" : Math.round(d) + " yds";
  }

  /** Fit pts in the map, turned to bearing brg, with px kept clear above `b` for the flag. */
  function fit(pts, b, brg, maxZoom, animate) {
    const lat0 = b[1], kx = 111320 * Math.cos(lat0 * D2R), ky = 111132;
    const th = brg * D2R, c = Math.cos(th), s = Math.sin(th);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    pts.forEach(p => {
      const dx = (p[0] - b[0]) * kx, dy = (p[1] - b[1]) * ky, u = dx * c - dy * s, v = dx * s + dy * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    });
    const box = map.getContainer(), w = Math.max(box.clientWidth - 56, 80), hgt = Math.max(box.clientHeight - 30, 80);
    const M0 = 78271.517 * Math.cos(lat0 * D2R), mppMin = M0 / 2 ** maxZoom, padM = 12;
    let mpp = mppMin, top = v1;
    for (let k = 0; k < 5; k++) { top = Math.max(v1, 44 * mpp); mpp = Math.max((u1 - u0 + padM) / w, (top - v0 + padM) / hgt, mppMin); }
    const uc = (u0 + u1) / 2, vc = (v0 + top) / 2;
    const opts = { center: [b[0] + (uc * c + vc * s) / kx, b[1] + (-uc * s + vc * c) / ky], zoom: Math.log2(M0 / mpp), bearing: brg };
    animate ? map.easeTo({ ...opts, duration: 800 }) : map.jumpTo(opts);
  }
  function camera(animate = true) {
    const h = HOLES[n], b = ballPos(), p = pin(), gp = greenPoly(n);
    const holeBrg = bearing(h.line[0], h.line[h.line.length - 1]);
    if (group && handoff && handoff.from) { cameraAll(animate, holeBrg); return; }
    if (onGreen() || H().done && meters(b, p) < 40) {
      const pts = gp ? coordsOf(gp.f.geometry) : [p];
      // A group round keeps one bearing on the green: turning to each putter's line would spin the map between them.
      fit([...pts, b, p], p, !group && meters(b, p) > 3 ? bearing(b, p) : holeBrg, 21, animate);
      return;
    }
    const isTee = curLie().k === "tee";
    const brg = isTee || meters(b, p) < 5 ? holeBrg : bearing(b, p);
    const pts = [b, p];
    if (aim) pts.push(aim);
    if (gp) pts.push(...coordsOf(gp.f.geometry));
    if (isTee) pts.push(...h.line);
    fit(pts, p, brg, 19, animate);
  }
  /** After a shot in a group round: every ball still in play and the pin, so everyone sees where they all are. */
  function cameraAll(animate, holeBrg) {
    const p = pin(), pts = [p, ballPos()];
    rnd.players.forEach(pl => { const h = G.holeOf(rnd, pl.id, n, false); if (h && h.shots.length && !h.done) pts.push(G.ballOf(rnd, pl.id, n)); });
    const far = pts.reduce((a, q) => Math.max(a, meters(q, p)), 0);
    if (far < 40) { const gp = greenPoly(n); if (gp) pts.push(...coordsOf(gp.f.geometry)); }
    fit(pts, p, holeBrg, far < 40 ? 21 : 19, animate);
  }
  function greenLines() {
    const src = map.getSource("green-lines"); if (!src) return;
    const info = on && onGreen() ? greenInfo(n) : null;
    src.setData(info ? info.lines : emptyFC());
    calmGreen();
  }
  /* A calmer green, for the practice round only. The play screen shares these layers, so every property
     touched here is remembered and put back by uncalm() when the sim closes. */
  const calmWas = {};
  function calmSet(kind, layer, prop, v) {
    const key = kind + layer + prop;
    if (!(key in calmWas)) calmWas[key] = kind === "paint" ? map.getPaintProperty(layer, prop) : map.getLayoutProperty(layer, prop);
    if (kind === "paint") map.setPaintProperty(layer, prop, v); else map.setLayoutProperty(layer, prop, v);
  }
  function calmGreen() {
    if (!map.getLayer("green-arrows") || !map.getLayer("sim-past")) return;
    const g = on && onGreen(), reading = g && !!(read && read.c && read.c.path);
    // Earlier shots fade once the ball is on the green; the current putt's own line (flight, roll, read) stays clear.
    map.setPaintProperty("sim-past", "line-opacity", g ? 0.18 : 0.55);
    // The read's dotted line and the arrows say it all: drop the contours while it shows.
    calmSet("layout", "green-contours", "visibility", reading ? "none" : (calmWas["layoutgreen-contoursvisibility"] || "visible"));
    // The 3.5 m grid carpets the green: keep every other arrow (a checkerboard, about 5 m apart), and every second one
    // each way (7 m) once zoomed right in. Arrows keep their own length, so longer still means steeper.
    const f = !g ? null : map.getZoom() >= ARROW_THIN_ZOOM
      ? ["all", ["==", ["get", "k"], "arrow"], ["==", ["%", ["get", "gi"], 2], 0], ["==", ["%", ["get", "gj"], 2], 0]]
      : ["all", ["==", ["get", "k"], "arrow"], ["==", ["%", ["+", ["get", "gi"], ["get", "gj"]], 2], 0]];
    ["green-arrows-casing", "green-arrows"].forEach(id => {
      if (!(("filter" + id) in calmWas)) calmWas["filter" + id] = map.getFilter(id);
      map.setFilter(id, f || calmWas["filter" + id]);
    });
  }
  const ARROW_THIN_ZOOM = 19.5;
  function uncalm() {
    map.off("zoomend", calmGreen);
    if (map.getLayer("green-contours")) map.setLayoutProperty("green-contours", "visibility", calmWas["layoutgreen-contoursvisibility"] || "visible");
    ["green-arrows-casing", "green-arrows"].forEach(id => { if (("filter" + id) in calmWas && map.getLayer(id)) map.setFilter(id, calmWas["filter" + id]); });
    if (map.getLayer("sim-past")) map.setPaintProperty("sim-past", "line-opacity", 0.55);
  }

  /* ---------- the screen ---------- */
  function build() {
    root = document.createElement("div");
    root.id = "sim";
    root.innerHTML = `
      <div class="sim-top" id="simTop"></div>
      <button class="sim-wind" id="simWind" data-a="wind" aria-label="Wind"></button>
      <div class="sim-bot" id="simBot">
        <div class="sim-tip" id="simTip" hidden></div>
        <div class="sim-row1"><div class="sim-info" id="simInfo"></div><div class="sim-chips" id="simChips" role="group" aria-label="Actions"></div></div>
        <div class="sim-cmp" id="simCmp" hidden></div>
        <div class="sim-bag" id="simBag" role="group" aria-label="Clubs"></div>
        <div class="sim-pad" id="simPad" role="button" aria-label="Swing pad: drag down, then flick up">
          <div class="sim-meter"><i></i><b style="left:${50 / SL.MAX_POWER}%"></b><b style="left:${75 / SL.MAX_POWER}%"></b><b class="full" style="left:${100 / SL.MAX_POWER}%"></b><span class="sim-padtxt"></span></div>
          <span class="sim-padscale"></span>
        </div>
        <div class="sim-banner" id="simBanner" hidden></div>
      </div>
      <div class="sim-card" id="simCard" hidden></div>
      <div class="sim-live" id="simLive" role="status" aria-live="polite"></div>`;
    document.querySelector(".mapwrap").appendChild(root);
    topEl = root.querySelector("#simTop"); windEl = root.querySelector("#simWind"); infoEl = root.querySelector("#simInfo"); chipsEl = root.querySelector("#simChips"); cmpEl = root.querySelector("#simCmp"); tipEl = root.querySelector("#simTip"); bagEl = root.querySelector("#simBag");
    padEl = root.querySelector("#simPad"); meterEl = padEl.querySelector(".sim-meter i"); padTxt = padEl.querySelector(".sim-padtxt"); scaleEl = padEl.querySelector(".sim-padscale");
    cardEl = root.querySelector("#simCard"); bannerEl = root.querySelector("#simBanner");
    root.addEventListener("click", onClick);
    tipEl.addEventListener("click", toggleTip);
    cardEl.addEventListener("input", onGpInput); cardEl.addEventListener("change", onGpInput);
    padEl.addEventListener("pointerdown", padDown);
    padEl.addEventListener("pointermove", padMove);
    padEl.addEventListener("pointerup", padUp);
    padEl.addEventListener("pointercancel", () => { g = null; padIdle(); });
    cardEl.addEventListener("input", onWindInput); cardEl.addEventListener("change", onWindInput);
    map.on("rotate", () => { if (on) { turnArrow(); faceAim(); } });
    map.on("move", () => { if (on) placeResult(); });
  }

  function scoreSoFar() {
    let s = 0, p = 0, k = 0;
    for (let i = 1; i <= NH; i++) { const d = peek(i); if (d && d.done) { s += SL.holeStrokes(d); p += HOLES[i].par; k++; } }
    return { s, p, k };
  }
  function paint() {
    if (!on) return;
    const h = HOLES[n], d = H(), sc = group ? null : scoreSoFar();
    if (group) {
      const res = results(), pl = P(who());
      topEl.innerHTML = GU.topBar({ name: pl.name, color: pl.color, line2: `Hole ${n} · Par ${h.par} · ${d.done ? "finished" : "shot " + (SL.holeStrokes(d) + 1)}`,
        standing: res.standing[pl.id] || "", standingSub: res.thru ? `thru ${res.thru} of ${rnd.route.length}` : `${rnd.route.length} holes` });
    } else topEl.innerHTML = `
      <button data-a="exit" class="sim-x" aria-label="Leave the practice round">✕</button>
      <button data-a="prev" aria-label="Previous hole">‹</button>
      <div class="sim-hole"><b>Hole ${n} · Par ${h.par}</b><span>${todayYds()} yds today<i class="sim-shotn"> · ${d.done ? "finished" : "shot " + (SL.holeStrokes(d) + 1)}</i></span></div>
      <button data-a="next" aria-label="Next hole">›</button>
      <div class="sim-score"><b>${sc.k ? fmtDiff(sc.s - sc.p) : "E"}</b><span>${sc.k ? "thru " + sc.k : "practice"}</span></div>
      <button data-a="card" class="sim-sm">Card</button>`;
    // The sheet never changes height: one info line (lie, distance, a short note; the rest on tap), one row of
    // action chips that scrolls sideways, the bag, the pad. Long text goes to the tip that floats over the map.
    const lie = curLie(), f = club && club !== "Putter" ? factor() : null;
    const chips = [], tip = [];
    let info;
    if (d.done) {
      const s = SL.holeStrokes(d);
      info = `<span class="sim-msg">${d.pickedUp ? "Picked up at " + s : s + " · " + esc(scoreName(s, h.par))}</span>`;
      if (!group) chips.push(`<button data-a="replay" class="sim-sm sim-chip">Replay hole</button>`);
    } else if (onGreen()) {
      const ft = Math.round(meters(ballPos(), pin()) / SL.FT), gr = GREEN_GRID(n);
      info = `<span class="lie lie-green">Green</span><span class="sim-msg"><b>${ft} ft</b> putt${gr ? "" : " · no slope data, plays flat"}</span>`;
      tip.push(`Green: ${ft} ft putt${gr ? "" : ", no slope data, plays flat"}.`);
      if (read && read.c) {
        const rt = read.c.why ? read.c.why : (read.c.aimShort || read.c.aim) + " · plays like " + readPlaysFt() + " ft";
        chips.push(`<button data-a="tip" class="sim-chip sim-readchip">${esc(rt)}</button>`); tip.push("Caddy read: " + rt);
      }
    } else {
      const k = lie.k === "tee" ? "fairway" : lie.k;
      const pl = fromPlan && samePlan(planFor(n), { club, aim }) ? " · 📌 your plan" : "";
      info = `<span class="lie lie-${esc(k)}">${esc(lie.label)}</span><span class="sim-msg"><b>${toPinYds()}</b> to pin${f && f.note ? " · " + esc(f.note) : ""}${pl}</span>`;
      tip.push(`${lie.label}: ${toPinYds()} to the pin${f && f.note ? ". " + f.note : ""}${pl}`);
      if (canCompare()) chips.push(`<button data-a="which" class="sim-sm sim-chip" title="Play the tee shot ${CMP_N} times with 2–3 clubs">Which club?</button>`);
    }
    const wl = handoff ? "" : windLine();      // nobody is aiming during the hand-off
    if (wl) {
      const dr = SL.windEffect({ ...holeWind(), gust: null, brg: shotBrg(), club, carry: clubYds(club) * bag()[club].cf }).drift;
      tip.push(wl);
      chips.push(Math.abs(dr) >= 3 && !d.done ? (windAimed() ? `<button class="sim-sm sim-chip sim-saved" disabled>✓ wind aim</button>` : `<button data-a="windaim" class="sim-sm sim-chip" title="Move the target to allow for the wind">Wind aim</button>`) : "");
      chips.push(`<button data-a="tip" class="sim-chip sim-windchip">${esc(wl)}</button>`);
    }
    // A group round's Mulligan is on the hand-off banner, for the player who just hit; plans stay out of it.
    if (!group && d.shots.length === 1 && !d.done && !busy && teeShot()) chips.push(planBtn());
    if (!group && d.shots.length && !busy) chips.push(`<button data-a="mull" class="sim-sm sim-chip" title="Take the last shot back">↶ Mulligan</button>`);
    if (group && G.holeDone(rnd, n)) {          // everyone is in: the way on, if the hole card was closed
      const at = rnd.route.indexOf(n), last = at >= rnd.route.length - 1;
      chips.unshift(`<button data-a="${last ? "gp-round" : "gp-next"}" class="sim-sm sim-chip primary">${last ? "Final card ›" : `Next: Hole ${rnd.route[at + 1]} ›`}</button>`);
    }
    const cmpH = cmpHTML();
    infoEl.innerHTML = `<button data-a="tip" class="sim-line" aria-label="Show the full note">${info}</button>`;
    chipsEl.innerHTML = chips.join("");
    cmpEl.innerHTML = cmpH; cmpEl.hidden = !cmpH;
    root.querySelector("#simBot").classList.toggle("cmpon", !!cmpH);   // the averages take the chips' and the bag's place
    tipText = tip.map(t => `<p>${esc(t)}</p>`).join("");
    if (tipEl.hidden === false) { if (tipText) tipEl.innerHTML = tipText; else tipEl.hidden = true; }
    // The bag, or the putter and green speed on the green.
    if (d.done) bagEl.innerHTML = "";
    else if (onGreen()) {
      const sp = (STIMPS.find(s => s[0] === stimp) || STIMPS[1]);
      const canRead = !group || rnd.opts.caddy;
      // In a group round the green speed is the round's, set on the players card: shown, not changed here.
      bagEl.innerHTML = `<button class="sim-club on" disabled><b>Putter</b></button>
        <button data-a="speed" class="sim-club"${group ? " disabled" : ""}><b>${sp[1]}</b><span>green ${sp[0]}</span></button>
        ${canRead && GREEN_GRID(n) && meters(ballPos(), pin()) / SL.FT <= 60 ? `<button data-a="read" class="sim-club"><b>Caddy read</b><span>aim &amp; pace</span></button>` : ""}`;
    } else {
      const b = bag(), nl = learnedCount(), kind = group ? P(who()).bag : bagMode;
      const BAGS = { learned: "My bag", default: "Default", long: "Long", short: "Short" };
      bagEl.innerHTML = (group
        ? `<button class="sim-club sim-bagmode" disabled title="${esc(P(who()).name)}'s bag, set on the players card"><b>${BAGS[kind]}</b><span>${kind === "learned" ? nl + " learned" : "bag"}</span></button>`
        : `<button data-a="bag" class="sim-club sim-bagmode" title="Club distances: from your logged rounds, or a default bag">
          <b>${bagMode === "learned" ? "My bag" : "Default"}</b><span>${bagMode === "learned" ? nl + " learned" : "bag"}</span></button>`) +
        SL.BAG_ORDER.map(c => `<button data-c="${c}" class="sim-club${c === club ? " on" : ""}${kind === "learned" && b[c].learned ? " learned" : ""}">
          <b>${c === "Driver" ? "Dr" : c}</b><span>${clubYds(c)}</span></button>`).join("");
      const sel = bagEl.querySelector(".on");
      if (sel) sel.scrollIntoView({ block: "nearest", inline: "center" });
    }
    paintWind();
    // The hand-off banner takes the swing pad's place at the same height, so the map doesn't move between turns.
    padEl.hidden = !!handoff; bannerEl.hidden = !handoff;
    bagEl.hidden = !!handoff;                  // the banner takes the bag row's space too (sim-group.css)
    if (handoff) bannerEl.innerHTML = GU.handoffBanner(bannerVM(), CH ? CH.svg : null);
    padEl.classList.toggle("off", !!d.done || busy);
    if (!g) padIdle();
    layout();
    drawLines(); drawMarkers(); greenLines();
    map.setPaintProperty("holeline", "line-opacity", ["case", ["==", ["get", "ref"], n], 0.85, 0.2]);
    renderCard();
  }
  function planBtn() {
    return samePlan(planFor(n), teeShot())
      ? `<button class="sim-sm sim-saved" disabled>📌 Plan saved</button>`
      : `<button data-a="plan" class="sim-sm" title="Save this club and target as hole ${n}'s plan for the real round">📌 Save as my plan</button>`;
  }
  function padIdle() {
    meterEl.style.width = "0";
    padEl.classList.remove("over");
    padTxt.textContent = H().done ? "Hole finished" : busy ? "…" :
      onGreen() ? "Drag down for pace, flick up to putt" : "Drag down to swing back, then flick up";
    scaleEl.textContent = onGreen() && !H().done && !busy ? puttScaleNow() + " ft pad" : "";
  }
  let tipText = "", tipTimer = 0;
  function toggleTip() {
    clearTimeout(tipTimer);
    if (!tipEl.hidden || !tipText) { tipEl.hidden = true; return; }
    tipEl.innerHTML = tipText; tipEl.hidden = false;
    tipTimer = setTimeout(() => { tipEl.hidden = true; }, 8000);
  }
  let lastTop = -1, lastBot = -1;
  // A phone on its side docks the sheet to the right (sim.css), so the map keeps the height under the top bar.
  const SIDE = matchMedia("(orientation: landscape) and (max-height: 500px)");
  let lastSide = -1;
  function layout() {
    const bot = root.querySelector("#simBot"), side = SIDE.matches;
    const t = topEl.offsetHeight, b = side ? 0 : bot.offsetHeight, w = side ? bot.offsetWidth : 0;
    if (t === lastTop && b === lastBot && w === lastSide) return;
    lastTop = t; lastBot = b; lastSide = w;
    document.body.style.setProperty("--sim-top", t + "px");
    document.body.style.setProperty("--sim-bot", b + "px");
    document.body.style.setProperty("--sim-side", w + "px");
    map.resize();
  }

  function renderCard(force) {
    const wasHole = cardEl.classList.contains("holecard");
    cardEl.classList.toggle("holecard", card === "hole");
    if (!card) { cardEl.hidden = true; return; }
    const slide = card === "hole" && !wasHole && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    cardEl.hidden = false;
    if (slide) { cardEl.classList.add("rising"); void cardEl.offsetHeight; cardEl.classList.remove("rising"); }
    if (card === "wind") { if (force || !cardEl.querySelector("[data-windform]")) cardEl.innerHTML = windCard(); return; }   // keep what you are typing
    if (card === "players") {
      if (force || !cardEl.querySelector(".sg-players")) {
        cardEl.innerHTML = GU.playersCard(playersVM(), CH ? CH.svg : null, CH ? CH.list : []);
        const pk = cardEl.querySelector('.sg-picker .pk[aria-pressed="true"]');   // the open picker shows the pick
        if (pk) pk.parentElement.scrollLeft = pk.offsetLeft - 90;
      }
      return;
    }
    if (card === "ghole" || card === "ground") {
      hideToast();                             // the last shot's toast would sit over the card's title
      if (card === "ghole") cardEl.innerHTML = GU.holeCard(holeVM());
      // The way back to solo practice goes inside the round card, at its foot.
      else cardEl.innerHTML = GU.roundCard(roundVM()).replace(/<\/div>\s*$/, `<div class="sim-row"><button data-a="gp-end">Back to solo practice</button></div></div>`);
      return;
    }
    if (card === "hole") {
      const d = H(), s = SL.holeStrokes(d), putts = d.shots.filter(x => x.club === "Putter").length, pen = d.shots.reduce((a, x) => a + (x.pen || 0), 0);
      cardEl.innerHTML = `<div class="sim-cardin">
        <p class="sim-k">Hole ${n} · Par ${HOLES[n].par}</p>
        <p class="sim-big">${d.pickedUp ? "Picked up" : s}</p>
        <p class="sim-name ${d.pickedUp ? "over" : s < HOLES[n].par ? "under" : s === HOLES[n].par ? "par" : s - HOLES[n].par >= 2 ? "dbl" : "over"}">${d.pickedUp ? s + " strokes" : esc(scoreName(s, HOLES[n].par))}</p>
        <p class="sim-k">${putts} putt${putts === 1 ? "" : "s"}${pen ? " · " + pen + " penalt" + (pen === 1 ? "y" : "ies") : ""}</p>
        <button data-a="${n < NH ? "nexthole" : "round"}" class="primary">${n < NH ? "Next: Hole " + (n + 1) + " ›" : "Round summary"}</button>
        ${teeShot() ? `<div class="sim-plan">${planBtn()}<span>${esc(teeShot().club)} off the tee${planFor(n) && !samePlan(planFor(n), teeShot()) ? " · replaces " + esc(SL.planText(planFor(n), HOLES[n].line).replace(/^Plan: /, "")) : ""}</span></div>` : ""}
        <div class="sim-row"><button data-a="replay">Replay hole</button><button data-a="close">Look at the hole</button></div></div>`;
    } else {
      const sc = scoreSoFar(), all = plans().holes, np = Object.keys(all).filter(k => HOLES[k]).length;
      const half = (from, label) => {
        let hn = "", par = "", yd = "", s = "", pr = "", pt = 0, tt = 0, pk = 0;
        for (let i = from; i < from + 9 && i <= NH; i++) {
          const d = peek(i), v = d && d.done ? SL.holeStrokes(d) : null, pl = all[i];
          hn += `<td class="hn${i === n ? " cur" : ""}" data-hole="${i}">${i}</td>`; par += `<td>${HOLES[i].par}</td>`; yd += `<td class="sim-pl">${HOLES[i].yards}</td>`; s += `<td>${v ?? ""}</td>`;
          pr += `<td class="sim-pl"${pl ? ` title="${esc(SL.planText(pl, HOLES[i].line))}"` : ""}>${pl ? esc(SHORT[pl.club] || pl.club) : ""}</td>`;
          pt += HOLES[i].par; if (v != null) tt += v; if (pl) pk++;
        }
        return `<table class="sc"><tr><th>Hole</th>${hn}<td class="tot">${label}</td></tr><tr><th>Par</th>${par}<td class="tot">${pt}</td></tr><tr><th>Yds</th>${yd}<td class="tot"></td></tr><tr><th>Sim</th>${s}<td class="tot">${tt || ""}</td></tr>` +
          `<tr><th>Plan</th>${pr}<td class="tot">${pk || ""}</td></tr></table>`;
      };
      cardEl.innerHTML = `<div class="sim-cardin sim-wide">
        <p class="sim-k">Practice round · ${esc(COURSE.name)}</p>
        <p class="sim-big">${sc.k ? sc.s : "—"}</p>
        <p class="sim-name">${sc.k ? fmtDiff(sc.s - sc.p) + " thru " + sc.k : "No holes finished yet"}</p>
        ${half(1, NH > 9 ? "Out" : "Tot")}${NH > 9 ? half(10, "In") : ""}
        <p class="sim-k">Plan: the tee club you saved for each hole (${np} of ${NH}), shown on the play screen's Tee mode. Tap a hole to play it. Practice rounds stay out of your real rounds and stats.</p>
        ${G && GU ? `<button data-a="gp-setup" class="sim-friends">👥 Play with friends</button>` : ""}
        <div class="sim-row"><button data-a="newround">New practice round</button><button data-a="close" class="primary">Back to hole ${n}</button></div></div>`;
    }
  }

  /* ---------- the wind on screen ---------- */
  const MPH_MAX = 60;
  /** The wind against the way the map is turned (up is toward the green): "into, from the right". */
  function relWords(w) {
    const e = SL.windEffect({ ...w, gust: null, brg: map.getBearing(), club: "7i" }), out = [];
    const h = Math.round(Math.abs(e.head)), c = Math.round(Math.abs(e.cross));
    if (h >= 2) out.push(e.head > 0 ? "into" : "down");
    if (c >= 2) out.push(`from the ${e.cross > 0 ? "right" : "left"}`);
    return out.join(", ") || "light";
  }
  // The arrow points where the wind blows to, on the screen: its compass direction less the way the map is turned.
  function turnArrow() {
    const a = windEl && windEl.querySelector(".sw-arrow"), w = on && holeWind();
    if (a && w) a.style.transform = `rotate(${Math.round(w.from + 180 - map.getBearing())}deg)`;
  }
  function paintWind() {
    const w = holeWind();
    windEl.classList.toggle("calm", !w);
    if (!w) {
      windEl.innerHTML = `<span class="sw-t"><b>Wind</b></span><span class="sw-s">${ws.mode === "forecast" ? "no forecast yet" : ws.mode === "manual" ? "calm" : "off · tap to set"}</span>`;
      return;
    }
    windEl.innerHTML = `<svg class="sw-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 L19 17 L12 13.5 L5 17 Z" fill="currentColor"/></svg>
      <span class="sw-t"><b>${Math.round(w.mph)} mph</b>${w.gust ? " · gusts " + Math.round(w.gust) : ""}</span><span class="sw-s">${sayFrom(w.from)} · ${relWords(w)}</span>`;
    turnArrow();
  }
  const POINTS = Array.from({ length: 16 }, (_, i) => i * 22.5);
  function windCard() {
    const m = ws.manual, pct = Math.round(ws.expo * 100), nearest = (Math.round(m.from / 22.5) % 16) * 22.5;
    const mode = (v, t) => `<button data-a="windmode" data-v="${v}" class="${ws.mode === v ? "on" : ""}" aria-pressed="${ws.mode === v}">${t}</button>`;
    return `<div class="sim-cardin" data-windform="1">
      <p class="sim-k">Wind · ${esc(COURSE.name)}</p>
      <div class="sim-seg">${mode("off", "Calm")}${mode("manual", "Typed in")}${mode("forecast", "Forecast")}</div>
      <div class="sim-wf" ${ws.mode === "manual" ? "" : "hidden"} data-sec="manual">
        <label>Speed <input type="number" inputmode="decimal" min="0" max="${MPH_MAX}" step="1" data-w="mph" value="${m.mph}"> mph</label>
        <label>Blowing from <select data-w="from">${POINTS.map(d => `<option value="${d}"${d === nearest ? " selected" : ""}>${SL.compassShort(d)} · ${SL.compassName(d)}</option>`).join("")}</select></label>
        <label>Gusts <input type="number" inputmode="decimal" min="0" max="${MPH_MAX}" step="1" data-w="gust" value="${m.gust || ""}" placeholder="none"> mph</label>
      </div>
      <div class="sim-wf" ${ws.mode === "forecast" ? "" : "hidden"} data-sec="forecast">${forecastForm()}</div>
      <div class="sim-wf" ${ws.mode === "off" ? "hidden" : ""} data-sec="expo">
        <label>You play in <select data-w="expo">${[100, 90, 75, 60, 50].map(v => `<option value="${v}"${v === pct ? " selected" : ""}>${v}%</option>`).join("")}${[100, 90, 75, 60, 50].includes(pct) ? "" : `<option value="${pct}" selected>${pct}%</option>`}</select> of the wind</label>
      </div>
      <p class="sim-k sim-wsum" id="simWsum">${windSummary()}</p>
      <div class="sim-row"><button data-a="close" class="primary">Done</button></div></div>`;
  }
  const addDays = (d, k) => { const t = new Date(d + "T12:00:00"); t.setDate(t.getDate() + k); return t.toISOString().slice(0, 10); };
  const daysAhead = d => Math.round((new Date(d + "T12:00:00") - new Date(today() + "T12:00:00")) / 864e5);
  const atTime = ms => new Date(ms).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  function forecastForm() {
    return `<label>Date <input type="date" data-w="date" min="${today()}" max="${addDays(today(), 15)}" value="${esc(ws.date)}"></label>
      <label>Tee time <input type="time" data-w="tee" value="${esc(ws.tee)}"></label>
      <button data-a="getfc" class="sim-sm" ${fcBusy ? "disabled" : ""}>${fcBusy ? "Getting…" : ws.forecasts[ws.date] ? "Refresh forecast" : "Get forecast"}</button>
      <p class="sim-wnote" id="simFcNote">${fcNote()}</p>`;
  }
  /** What the forecast on show is: when it was fetched, how far out the day is, and the warnings. */
  function fcNote() {
    const fc = ws.forecasts[ws.date], ahead = daysAhead(ws.date);
    const when = ahead <= 0 ? "today" : ahead === 1 ? "tomorrow" : `${ahead} days out`;
    let t = fcMsg ? fcMsg + " " : "";
    if (fc) {
      t += `Forecast for ${ws.date} (${when}), fetched ${atTime(fc.fetched)}. Each hole uses the forecast hour nearest when you'd start it, about ${SL.MIN_PER_HOLE} minutes a hole from ${ws.tee}.`;
      if (Date.now() - fc.fetched > 6 * 36e5) t += " This is an old copy: refresh it with signal.";
    } else t += "Needs a connection once: it asks Open-Meteo for the weather at the course's location on that date, and nothing about you. It is then kept on this phone for the round.";
    return t + (ahead > 3 ? ` <b class="sim-wnote warn">Forecasts more than 2–3 days out are unreliable.</b>` : "");
  }
  let fcBusy = false, fcMsg = "";
  /** Open-Meteo hourly wind for the course on ws.date. Sends the course centre and the date, nothing else. */
  async function getForecast() {
    if (fcBusy) return;
    const date = ws.date, ahead = daysAhead(date);
    if (ahead < 0 || ahead > 15) { fcMsg = "Pick a date from today to 15 days ahead."; renderCard(true); return; }
    const c = (window.COURSE_LIST || []).find(x => x.id === COURSE_ID), ctr = (c && c.center) || HOLES[1].line[0];
    const url = "https://api.open-meteo.com/v1/forecast?latitude=" + ctr[1].toFixed(3) + "&longitude=" + ctr[0].toFixed(3)
      + "&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=mph&timezone=auto&start_date=" + date + "&end_date=" + date;
    fcBusy = true; fcMsg = "Getting the forecast…"; renderCard(true);
    try {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(url, { signal: ctl.signal, referrerPolicy: "no-referrer", credentials: "omit" });
      clearTimeout(to);
      if (!r.ok) throw new Error("HTTP " + r.status);
      const hours = SL.parseForecast(await r.json());
      if (hours.length < 12) throw new Error("no hourly data");
      ws.forecasts[date] = { fetched: Date.now(), hours };
      fcMsg = "";
      saveWind(); windChanged();
    } catch (e) {
      fcMsg = ws.forecasts[date] ? "Couldn't reach the forecast (are you offline?). Keeping the copy you have." : "Couldn't get the forecast (are you offline?). You can still type the wind in.";
    }
    fcBusy = false; if (card === "wind") renderCard(true);
  }
  function windSummary() {
    const w = holeWind();
    if (ws.mode === "off") return "No wind: the ball flies as it does on a calm day.";
    if (!w) return ws.mode === "forecast" ? "No forecast yet for this date." : "Calm: no wind at this speed.";
    const g = w.rawGust ? `, gusts ${Math.round(w.rawGust)}` : "";
    return `${ws.mode === "forecast" ? "Forecast, hole " + n + " (" + (w.time || "").slice(11) + " hour)" : "Typed in"}: ${Math.round(w.rawMph)} mph${g} ${sayFrom(w.from)} at 10 m up in the open. You play in ${Math.round(w.expo * 100)}% of it (trees and hills): playing as ${Math.round(w.mph)} mph here. Winds are always given as the direction they blow from.`;
  }
  function onWindInput(e) {
    const t = e.target.closest("[data-w]"); if (!t || card !== "wind") return;
    const k = t.dataset.w, v = t.value === "" ? null : +t.value;
    if (k === "mph") ws.manual.mph = Math.max(0, Math.min(MPH_MAX, v || 0));
    else if (k === "gust") ws.manual.gust = v > 0 ? Math.min(MPH_MAX, v) : null;
    else if (k === "from") ws.manual.from = v || 0;
    else if (k === "expo") ws.expo = (v || 75) / 100;
    else { windExtra(k, t); return; }
    windChanged();
  }
  function windExtra(k, t) {
    if (k === "date") { if (!t.value) return; ws.date = t.value; fcMsg = ""; }
    else if (k === "tee") { if (!t.value) return; ws.tee = t.value; }
    else return;
    windChanged();
    const note = document.getElementById("simFcNote"); if (note) note.innerHTML = fcNote();
    const b = cardEl.querySelector('[data-a="getfc"]'); if (b && !fcBusy) b.textContent = ws.forecasts[ws.date] ? "Refresh forecast" : "Get forecast";
  }
  function windChanged() {
    saveWind();
    const sum = document.getElementById("simWsum"); if (sum) sum.textContent = windSummary();
    if (!H().done && !g && !busy && !aimSet) setup();      // pick the club and target again for this wind
    cmp = null;
    paint();
  }

  /* ---------- the swing pad ---------- */
  function padDown(e) {
    if (busy || H().done || card || handoff) return;
    mood = null;
    clearResult();
    try { padEl.setPointerCapture(e.pointerId); } catch (err) { /* capture is a nicety: the drag still works inside the pad */ }
    g = { x0: e.clientX, y0: e.clientY, low: { x: e.clientX, y: e.clientY }, phase: "back", pts: [], scaleFt: onGreen() ? puttScaleNow() : 0, playsFt: onGreen() ? myReadFt() : 0 };
    pose("addr");
    e.preventDefault();
  }
  function padMove(e) {
    if (!g) return;
    const x = e.clientX, y = e.clientY;
    if (g.phase === "back") {
      if (y >= g.low.y) g.low = { x, y };
      else if (g.low.y - y > 14) { g.phase = "flick"; g.pts = [g.low]; }
    } else {
      if (y > g.low.y + 10) { g.phase = "back"; g.low = { x, y }; g.pts = []; }
      else g.pts.push({ x, y });
    }
    const pull = Math.max(0, g.low.y - g.y0), power = Math.min(SL.MAX_POWER, pull / MAXPULL);
    meterEl.style.width = (power / SL.MAX_POWER * 100) + "%";
    // Call it an overswing only when the readout shows more than 100%: a thumb lands on fractions of a pixel, and
    // "100% · overswing" contradicts itself. (Past 100% by a hair, the extra spread is negligible anyway.)
    const pct = Math.round(power * 100), over = pct > 100;
    padEl.classList.toggle("over", over);
    pose(power > 0.25 ? "top" : "addr");
    if (onGreen()) {
      // The pace is a flat-ground distance. With the caddy's read on, the number to dial is what the putt plays like;
      // without one, say plainly that slope isn't counted (when the green has any).
      const ft = Math.round(power * g.scaleFt);
      const note = g.playsFt ? ` · plays like ${g.playsFt} ft` : GREEN_GRID(n) ? " · flat, no read" : "";
      padTxt.textContent = `Pace ${ft} ft${note}${over ? " · past the scale" : ""}`;
    }
    else {
      const yds = Math.round(bag()[club].total * SL.powerCurve(power).dist * factor().dist * windMul(club));
      padTxt.textContent = `${pct}% · about ${yds} yds${over ? " · overswing: more spread" : ""}`;
    }
  }
  function padUp(e) {
    if (!g) return;
    const s = g; g = null;
    if (s.phase !== "flick") { padIdle(); pose("addr"); if (s.low.y - s.y0 > 10) toast("Now flick up to swing"); return; }
    const up = { x: e.clientX, y: e.clientY }, dx = up.x - s.low.x, dy = up.y - s.low.y, L = Math.hypot(dx, dy) || 1;
    let wander = 0;
    s.pts.forEach(p => { const cr = (dx * (p.y - s.low.y) - dy * (p.x - s.low.x)) / L; if (Math.abs(cr) > Math.abs(wander)) wander = cr; });
    const sw = SL.swingFromGesture({ pull: Math.max(0, s.low.y - s.y0), maxPull: MAXPULL, dx, dy, wander });
    if (!sw) { padIdle(); pose("addr"); toast("Drag down further, then flick up quickly"); return; }
    onGreen() ? hitPutt(sw, s.scaleFt) : hit(sw);
  }

  /* ---------- hitting ---------- */
  function hit(sw) {
    const b = ballPos(), lie0 = curLie(), spec = bag()[club], f = factor(), w = holeWind();
    const r = SL.simulateShot({ from: b, aimBrg: bearing(b, aim), club: spec, clubName: club, swing: sw, factor: f, lieAt: simLieAt, gauss, pin: pin(), wind: w });
    const rl = r.restLie || lie0;
    const shot = { club, from: b, to: r.rest, k: rl.k, lie: rl.label, own: rl.own, pen: r.penalty, kind: r.kind, yds: r.totalYds, carry: r.carryYds };
    // For "Save as my plan": the target, and how far the club goes in this wind.
    if (lie0.k === "tee") { shot.aim = aim; shot.total = Math.round(spec.total * windMul(club)); if (w) shot.wind = { mph: Math.round(w.mph), from: w.from, gust: w.gust ? Math.round(w.gust) : null, src: w.src }; }
    if (r.holed) shot.holed = true;
    play({ flight: r.flight, roll: r.roll, land: r.land }, () => {
      const d = H(); pushShot(d, shot);
      after(SL.shotLabel({ club, carry: r.carryYds, total: r.totalYds, lie: rl.label, kind: r.kind, holed: r.holed, ace: r.holed && SL.holeStrokes(d) === 1,
        wind: r.wind && r.wind.mph > 0 && !r.holed && r.kind === "ok" ? SL.windWords(r.wind).toLowerCase() : "", swing: SL.swingWords(sw) }), r.holed, null, { shot, lie0 });
    });
  }
  /** Save a shot; in a group round it gets its place in the order of play on this hole. */
  function pushShot(d, shot) { if (group) shot.seq = G.nextSeq(rnd, n); d.shots.push(shot); }
  /** Putts this close are given: 2 ft solo, the round's setting (3 ft) with friends. */
  const gimmeM = () => group ? (rnd.opts.gimmeFt || 2) * SL.FT : SL.GIMME_M;
  function hitPutt(sw, scaleFt) {
    const b = ballPos(), p = pin(), gr = GREEN_GRID(n), decel = SL.decelFor(stimp);
    const pt = SL.puttFromSwing(sw, scaleFt, gauss);
    const th0 = Math.atan2((aim[1] - b[1]) * KY, (aim[0] - b[0]) * KX), th = th0 - pt.lineDeg * D2R;
    const grad = gr ? (x, y) => gradAt(gr, offset(b, x, y)) : () => [0, 0];
    const r = SL.rollBall({ grad, hx: (p[0] - b[0]) * KX, hy: (p[1] - b[1]) * KY, th, v: SL.puttSpeed(pt.ft, decel), decel });
    const path = r.path.map(([x, y]) => offset(b, x, y)), rest = r.holed ? p : offset(b, r.rest[0], r.rest[1]);
    const rl = r.holed ? { k: "green", label: "Green", own: true } : lieAt(rest, n);
    const shot = { club: "Putter", from: b, to: rest, k: rl.k, lie: rl.label, own: rl.own, pen: 0, ft: Math.round(pt.ft) };
    if (r.holed) shot.holed = true;
    play({ flight: path, roll: [], land: rest, putt: true }, () => {
      const d = H(); pushShot(d, shot);
      const left = meters(rest, p), info = { shot, lie0: { k: "green" }, left };
      if (r.holed) { after(SL.shotLabel({ holed: true }), true, null, info); return; }
      if (left <= gimmeM()) {
        pushShot(d, { club: "Putter", from: rest, to: p, k: "green", lie: "Green", own: true, pen: 0, gimme: true });
        const gl = SL.shotLabel({ gimme: true });       // "Inside 2 ft": a group round gives 3
        after({ ...gl, text: gl.text.replace(/\d+ ft/, Math.round(gimmeM() / SL.FT) + " ft") }, true, rest, { ...info, gimme: true }); return;
      }
      after(SL.shotLabel({ putt: true, lie: rl.k === "green" ? "Green" : rl.label, ftLeft: Math.round(left / SL.FT), ran: r.ran }), false, null, info);
    });
  }
  /** lbl: {text, pen} from SL.shotLabel. The words go by the ball (not a toast over the green), and to screen readers.
      info: {shot, lie0, gimme} for the group round's banter and the golfer's mood. */
  function after(lbl, holed, at, info) {
    const d = H(), hn = n, pickup = group ? G.pickupAt(HOLES[n].par) : PICKUP;
    if (holed) d.done = true;
    else if (SL.holeStrokes(d) >= pickup) { d.done = true; d.pickedUp = true; lbl = SL.shotLabel({ pickedUp: true, pickup }); }
    save();
    trace = null; busy = false;
    document.getElementById("simLive").textContent = lbl.text;
    // setup() clears the last result, so the new one goes in after it.
    const label = text => { resLbl = { text: text || lbl.text, pen: lbl.pen, at: at || ballPos() }; };
    if (group) { groupAfter(lbl.text, info || {}, label); return; }
    // The character celebrates a birdie or better holed, and sulks in the water.
    const sh = info && info.shot;
    mood = d.done && !d.pickedUp && SL.holeStrokes(d) < HOLES[n].par ? "cheer" : sh && sh.kind === "water" ? "sulk" : null;
    setup(); label();
    // The hole is finished: let the last putt drop and the green stay in view, then slide the card up from the bottom.
    if (d.done) cardTimer = setTimeout(() => { if (on && n === hn && H().done && !card) { card = "hole"; renderCard(); } }, 1000);
    paint(); camera(true);
  }

  /** Fly (or roll) the ball along its path, then call done. */
  function play(path, done) {
    busy = true; paint();
    pose("finish");
    const flight = path.flight, N = flight.length - 1;
    const lenM = flight.reduce((a, p, i) => i ? a + meters(flight[i - 1], p) : 0, 0);
    const T = path.putt ? Math.min(2600, 500 + lenM * 130) : Math.min(2300, 700 + lenM * 4.5);
    const apex = path.putt ? 0 : Math.min(70, 12 + lenM / 3);
    trace = { flight, roll: path.roll || [], upto: 0, rollUpto: 0 };
    if (aimM) aimM.getElement().style.opacity = "0.35";
    let shadow = null;
    if (!path.putt) { const se = el("sim-shadow"); shadow = new maplibregl.Marker({ element: se }).setLngLat(flight[0]).addTo(map); simMarkers.push(shadow); }
    const t0 = performance.now();
    const at = t => { const x = t * N, i = Math.min(N - 1, Math.floor(x)), f = x - i; return [flight[i][0] + (flight[i + 1][0] - flight[i][0]) * f, flight[i][1] + (flight[i + 1][1] - flight[i][1]) * f]; };
    const step = now => {
      const t = Math.min(1, (now - t0) / T);
      const tt = path.putt ? 1 - (1 - t) * (1 - t) : t;            // a putt slows as it rolls
      const p = N > 0 ? at(tt) : flight[0];
      trace.upto = Math.floor(tt * N);
      if (ballM) { ballM.setLngLat(p); ballM.setOffset([0, -apex * 4 * tt * (1 - tt)]); }
      if (shadow) shadow.setLngLat(p);
      drawLines();
      if (t < 1) { requestAnimationFrame(step); return; }
      if (ballM) ballM.setOffset([0, 0]);
      const roll = trace.roll;
      if (roll.length < 2) { setTimeout(done, 250); return; }
      trace.upto = N;
      const r0 = performance.now(), RT = Math.min(900, 250 + roll.length * 25);
      const rstep = now2 => {
        const u = Math.min(1, (now2 - r0) / RT), uu = 1 - (1 - u) * (1 - u), k = uu * (roll.length - 1), i = Math.min(roll.length - 2, Math.floor(k)), f = k - i;
        const q = [roll[i][0] + (roll[i + 1][0] - roll[i][0]) * f, roll[i][1] + (roll[i + 1][1] - roll[i][1]) * f];
        trace.rollUpto = i + 1;
        if (ballM) ballM.setLngLat(q);
        if (shadow) shadow.setLngLat(q);
        drawLines();
        if (u < 1) requestAnimationFrame(rstep); else setTimeout(done, 300);
      };
      requestAnimationFrame(rstep);
    };
    // The swing first, then the ball.
    setTimeout(() => requestAnimationFrame(step), 160);
  }

  /* ---------- pass-and-play ---------- */
  const GAME = { stroke: "Stroke play", skins: "Skins", match: "Match play" };
  const BAGS = { learned: "My bag", default: "Default", long: "Long hitter", short: "Short hitter" };
  const safe = (f, dflt) => { try { return f(); } catch (e) { console.error(e); return dflt; } };
  function PARS() { const o = {}; for (let k = 1; k <= NH; k++) o[k] = HOLES[k].par; return o; }
  function gctx() { const pins = {}; rnd.route.forEach(k => { pins[k] = pinOf(k); }); return { pars: PARS(), pins, dist: yards }; }
  const results = () => G.roundResults(rnd, gctx());
  const charOf = id => (CH ? CH.get(id) : { id: "classic", name: "Classic", cheer: "", sulk: "" });
  const ballOrTee = (pid, k = n) => G.ballOf(rnd, pid, k) || HOLES[k].line[0];
  function onGreenOf(pid, k = n) { const h = G.holeOf(rnd, pid, k, false), s = h && h.shots[h.shots.length - 1]; return !!s && s.k === "green" && s.own !== false; }
  const isTeePt = p => { const t = tee(); return !!p && p[0] === t[0] && p[1] === t[1]; };

  /** The solo wind, frozen for a group round: everyone plays the same conditions, and the solo settings stay put. */
  function windSnapshot() {
    const w = JSON.parse(JSON.stringify(ws)), fc = w.forecasts[w.date];
    w.forecasts = fc ? { [w.date]: fc } : {};
    return w;
  }
  function groupWind(r) {
    return r.opts.wind ? JSON.parse(JSON.stringify(r.opts.wind))
      : { mode: "off", manual: { mph: 0, from: 270, gust: null }, expo: SL.EXPOSURE, date: today(), tee: "08:00", forecasts: {}, fetchedAt: null };
  }
  /** Put a round on screen, solo or group. A group round swaps its own wind and green speed in, and back out. */
  function enterRound(r) {
    const was = group;
    rnd = r; group = !!(r && r.players);
    if (group && !was) { soloWs = ws; soloStimp = stimp; }
    if (!group && was) { ws = soloWs; stimp = soloStimp; }
    handoff = null; mood = null; bagCache = null; cmp = null; read = null;
    clearTimeout(doneTimer);
    if (!group) { turn = null; return; }
    ws = groupWind(r); stimp = r.opts.stimp || 8;
    n = r.route[r.at];
    const nx = G.nextToPlay(rnd, n, pin(), yards), last = G.lastShot(rnd, n);
    turn = nx || (last && last.pid) || r.players[0].id;
    if (nx) handoff = { from: null, next: nx };   // coming back to a round: hand the phone to whoever is up
  }
  function soloRound() {
    const r = st.rounds.find(x => x.id === st.cur);
    const finished = x => COURSE.holes.every(h => x.holes[h.number] && x.holes[h.number].done);
    return r && !finished(r) ? r : newRound();
  }
  const groupOver = r => r.route.every(k => G.holeDone(r, k));

  /** After a shot in a group round: the shout, then the next player (or the hole card when everyone is in). */
  // The shout goes on the hand-off banner. When nobody else is up (a putt-out, a re-tee, the hole done), it goes by
  // the hitter's ball instead, like a solo result: label(text), which stays until the next swing.
  function groupAfter(msg, info, label) {
    const hitter = who(), line = shotLineFor(hitter, info, msg);
    mood = line.pose || null;
    const next = G.nextToPlay(rnd, n, pin(), yards);
    clearTimeout(doneTimer);
    if (!next || next === hitter) {
      handoff = null; setup(); label(line.text); paint(); camera(true);
      // Everyone is in: a moment to see the last ball drop, then the hole card.
      if (!next) doneTimer = setTimeout(() => { if (on && group && !card && G.holeDone(rnd, n)) { card = "ghole"; renderCard(); } }, 1400);
      return;
    }
    handoff = { from: hitter, next, line, pose: mood };
    setup(); paint(); camera(true);
  }
  /** The banter line for the shot just hit (sim-banter.js), with what it needs to know about the others' balls. */
  function shotLineFor(pid, info, msg) {
    const pl = P(pid), sh = info.shot || {}, h = G.holeOf(rnd, pid, n, false), par = HOLES[n].par;
    const strokes = SL.holeStrokes(h), isTee = !!(info.lie0 && info.lie0.k === "tee");
    const live = rnd.players.filter(p => { const q = G.holeOf(rnd, p.id, n, false); return q && q.shots.length && !q.done; });
    const dpin = p => yards(G.ballOf(rnd, p.id, n), pin());
    let rankClosest = null;
    if (!h.done && live.some(p => p.id === pid)) { const mine = dpin(pl); rankClosest = 1 + live.filter(p => p.id !== pid && dpin(p) < mine).length; }
    // Drives: shots from the tee that stayed on the course and dry, on par 4s and 5s.
    const drives = k => rnd.players.flatMap(p => { const q = G.holeOf(rnd, p.id, k, false); return q ? q.shots.filter(s => s.kind === "ok" && s.club !== "Putter" && s.from && HOLES[k].line[0][0] === s.from[0] && HOLES[k].line[0][1] === s.from[1]) : []; });
    let rankLongest = null, ofDrives = null, longestDriveSoFar = null;
    if (isTee && par >= 4 && sh.kind === "ok") {
      const here = drives(n);
      rankLongest = 1 + here.filter(s => s !== sh && s.yds > sh.yds).length; ofDrives = here.length;
      // The yards to beat: the longest drive of the round before this one (sim-banter shouts when it's matched or beaten).
      const all = rnd.route.filter(k => HOLES[k].par >= 4).flatMap(drives).filter(s => s !== sh);
      longestDriveSoFar = all.length ? Math.max(...all.map(s => s.yds || 0)) : null;
    }
    const toPin = yards(sh.to || ballOrTee(pid), pin()), putter = sh.club === "Putter";
    const ctx = { name: pl.name, charName: charOf(pl.char).name, club: sh.club, yds: sh.yds, lie: sh.lie, kind: sh.kind || "ok",
      holed: !!sh.holed, chipIn: !!sh.holed && !putter && !isTee, gimme: !!info.gimme, isTee, strokes, par,
      toPinYds: Math.round(toPin), toPinFt: Math.round(toPin * 3 * 10) / 10, onGreen: sh.k === "green" && sh.own !== false,
      rankClosest, ofBalls: live.length, rankLongest, ofDrives, longestDriveSoFar, pickedUp: !!h.pickedUp,
      ft: putter && sh.from ? Math.round(yards(sh.from, pin()) * 3) : undefined,          // how long the putt was
      putts: putter ? h.shots.filter(s => s.club === "Putter" && !s.gimme).length : undefined };
    const out = safe(() => SB.shotLine(ctx), null) || { text: `${pl.name} · ${msg}`, tone: "plain", pose: null };
    if (h.pickedUp) return { text: `${pl.name} picks up at ${strokes}`, tone: "bad", pose: null };
    return out;
  }
  /** What's riding on the next shot, for the player about to hit. */
  function stakesFor(pid) {
    const par = HOLES[n].par, h = G.holeOf(rnd, pid, n, false), strokes = h ? SL.holeStrokes(h) : 0;
    const yd = yards(ballOrTee(pid), pin()), others = rnd.players.filter(p => p.id !== pid);
    const fin = others.map(p => G.holeOf(rnd, p.id, n, false)).filter(q => q && q.done);
    const res = results();
    const ctx = { game: rnd.game, par, strokes, onGreen: onGreenOf(pid), toPinYds: Math.round(yd), toPinFt: Math.round(yd * 3),
      bestOther: fin.length ? Math.min(...fin.map(q => SL.holeStrokes(q))) : null, othersLeft: others.length - fin.length,
      skinsWorth: rnd.game === "skins" ? 1 + (res.skins.carry || 0) : 0 };
    if (rnd.game === "match" && res.match) { const m = res.match; ctx.match = { up: m.leader === pid ? m.up : m.leader ? -m.up : 0, left: m.left }; }
    const best = ctpLeader(n);
    if (best && par === 3 && strokes === 0) ctx.ctpBest = { name: best.name, ft: best.ft };
    return safe(() => SB.stakesLine(ctx), `${Math.round(yd)} to the pin`);
  }
  function bannerVM() {
    const h = handoff, nx = P(h.next), from = h.from ? P(h.from) : null;
    let mull = null;
    const lastShot = from && G.lastShot(rnd, n);
    if (from && lastShot && lastShot.pid === from.id && !lastShot.shot.holed) {
      const rt = G.retakes(rnd, from.id, n);
      if (rt.breakfast) mull = { pid: from.id, label: `${from.name}: take it again · free (breakfast ball)`, breakfast: true };
      else if (rt.mull > 0) mull = { pid: from.id, label: `${from.name}: take it again · ${rt.mull === Infinity ? "mulligan" : rt.mull + " left"}`, breakfast: false };
    }
    const ch = from && h.pose ? charOf(from.char) : null;
    return {
      result: from && h.line ? { name: from.name, color: from.color, text: h.line.text, tone: h.line.tone } : null,
      cheer: ch && (h.pose === "cheer" ? ch.cheer : ch.sulk) ? { charName: ch.name, line: h.pose === "cheer" ? ch.cheer : ch.sulk } : null,
      mull,
      next: { pid: nx.id, name: nx.name, color: nx.color, char: nx.char, stakes: stakesFor(nx.id), sub: "tap when you have the phone" },
    };
  }
  function holeVM() {
    const res = results(), e = res.holes.find(x => x.n === n) || { low: [], skin: null, match: null, ctp: null };
    const par = HOLES[n].par, at = rnd.route.indexOf(n), last = at >= rnd.route.length - 1;
    const rows = rnd.players.map(p => {
      const q = G.holeOf(rnd, p.id, n, false), s = q ? SL.holeStrokes(q) : 0;
      return { name: p.name, color: p.color, strokes: s, label: q && q.pickedUp ? "Picked up" : scoreName(s, par), best: (e.low || []).includes(p.id) };
    });
    let result = "";
    if (rnd.game === "skins" && e.skin) {
      const w = e.skin.worth, sk = w + " skin" + (w > 1 ? "s" : "");
      const s = w > 1 ? "" : "s";              // "1 skin carries", "2 skins carry"
      result = e.skin.pid ? `Skin to ${P(e.skin.pid).name}${w > 1 ? ` (worth ${w})` : ""}` : last ? `Tied: ${sk} go${s} to no one` : `Tied: ${sk} carr${w > 1 ? "y" : "ies"} to hole ${rnd.route[at + 1]}`;
    } else if (rnd.game === "match" && res.match) {
      result = `${e.match && e.match.winner ? P(e.match.winner).name + " wins the hole" : "Hole halved"} · ${res.match.text}`;
    } else if (e.low && e.low.length) result = `Low: ${e.low.map(pid => P(pid).name).join(" & ")}`;
    return { n, par, rows, result, ctp: e.ctp ? `Closest to the pin: ${P(e.ctp.pid).name}, ${e.ctp.ft} ft` : null,
      next: last ? { a: "gp-round", label: "Final card ›" } : { a: "gp-next", label: `Next: Hole ${rnd.route[at + 1]} ›` } };
  }
  function roundVM() {
    const res = results(), awards = safe(() => SB.roundAwards(rnd, gctx()), []), names = pid => P(pid).name;
    let gameLine = "";
    if (rnd.game === "skins") gameLine = "Skins: " + rnd.players.map(p => `${p.name} ${res.skins.won[p.id] || 0}`).join(" · ")
      + (res.skins.carry ? ` · ${res.skins.carry} riding` : "") + (res.skins.leftover ? ` · ${res.skins.leftover} to no one` : "");
    else if (rnd.game === "match" && res.match) gameLine = res.match.text;
    const r0 = rnd.route[0], r1 = rnd.route[rnd.route.length - 1];
    const sub = res.over ? (res.winner === "tie" ? "All square at the end" : res.winner ? `${names(res.winner)} wins` : "")
      : `Thru ${res.thru} of ${rnd.route.length} · holes ${r0}–${r1}`;
    return {
      title: `${GAME[rnd.game]} · ${COURSE.name}`, sub,
      holes: rnd.route.map(k => ({ n: k, par: HOLES[k].par })),
      rows: rnd.players.map(p => ({ name: p.name, color: p.color,
        cells: rnd.route.map(k => { const q = G.holeOf(rnd, p.id, k, false); return q && q.done ? SL.holeStrokes(q) : ""; }),
        total: res.totals[p.id] && res.thru ? res.totals[p.id].strokes : "", standing: res.standing[p.id] || "" })),
      gameLine,
      awards: awards.map(a => ({ title: a.title, name: names(a.pid), color: P(a.pid).color, detail: a.detail })),
      done: res.over, cur: n,
    };
  }

  /* the players card */
  function newDraft() {
    const me = { name: "Me", char: CH ? CH.choiceFor(charMap(), "me") : "classic", bag: "learned", me: true, open: false };
    const d = { players: [me], holes: "3", start: n || 1, game: "stroke", caddy: true, mulls: 1, stimp };
    addDraftPlayer(d);
    return d;
  }
  function addDraftPlayer(d) {
    const used = d.players.map(p => p.char), ids = CH ? CH.list.map(c => c.id) : ["classic"];
    d.players.push({ name: "", char: ids.find(id => !used.includes(id)) || ids[0], bag: "default", open: false });
  }
  function draftFromLast() {
    const l = gst.last;
    return { players: l.players.map(p => ({ name: p.name, char: p.char, bag: p.bag, me: !!p.me, open: false })),
      holes: l.holes || "3", start: l.start || 1, game: l.game || "stroke", caddy: l.caddy !== false, mulls: l.mulls == null ? 1 : l.mulls, stimp: l.stimp || stimp };
  }
  function windText() {
    if (ws.mode === "off") return "Calm";
    if (ws.mode === "manual") return ws.manual.mph > 0 ? `${Math.round(ws.manual.mph)} mph ${sayFrom(ws.manual.from)}` : "Calm";
    return ws.forecasts[ws.date] ? `Forecast ${ws.date.slice(5)} ${ws.tee}` : "Forecast (not fetched)";
  }
  function playersVM() {
    const d = draft, pars = PARS();
    const kinds = ["3", "6", "9", "18"].filter(k => +k <= NH).concat("par3");
    const options = kinds.map(k => {
      const r = safe(() => G.makeRoute(k, d.start, NH, pars), []);
      return { v: k, label: k === "3" ? "3 holes" : k === "par3" ? "Par 3s" : k, sub: k === "par3" ? `${r.length} holes` : r.length ? `${r[0]}–${r[r.length - 1]}` : "" };
    });
    const sp = STIMPS.find(s => s[0] === d.stimp) || STIMPS[0];
    return {
      players: d.players.map((p, i) => ({ ...p, color: G.COLORS[i].hex })),
      bags: BAGS,
      holes: { kind: d.holes, start: d.start, nh: NH, options },
      game: d.game, canMatch: d.players.length === 2,
      opts: { caddy: d.caddy, mulls: d.mulls },
      windText: windText(), speedText: `${sp[1]} · ${sp[0]}`,
      same: gst.last ? { text: "Same again: " + gst.last.players.map(p => p.name).join(", ") } : null,
      canAdd: d.players.length < G.MAX_PLAYERS, canStart: d.players.length >= 2,
    };
  }
  /** Start a group round from the players card (or a rematch). d.route and d.wind are given for a rematch. */
  function teeOff(d) {
    const players = d.players.map((p, i) => ({ name: (p.name || "").trim() || (p.me ? "Me" : "Player " + (i + 1)), char: p.char, bag: p.bag, me: !!p.me }));
    const route = d.route || G.makeRoute(d.holes, d.start, NH, PARS());
    if (!route.length) { toast("This course has no par 3s: pick a number of holes"); return; }
    const game = d.game === "match" && players.length !== 2 ? "stroke" : d.game;
    const r = G.newGroupRound({ id: uid(), date: today(), players, route, game,
      opts: { mulls: d.mulls, caddy: d.caddy, stimp: d.stimp, wind: d.wind !== undefined ? d.wind : windSnapshot() } });
    players.forEach(p => rememberChar(p.me ? "me" : p.name, p.char));
    gst.rounds.unshift(r); gst.rounds = gst.rounds.slice(0, 20); gst.cur = r.id;
    gst.last = { players: players.map(p => ({ ...p })), holes: d.holes, start: d.start, game, caddy: d.caddy, mulls: d.mulls, stimp: d.stimp };
    lsSet(GKEY, gst);
    card = null; draft = null;
    enterRound(r);
    // The phone is with whoever set it up: no hand-off when that's who tees off first.
    if (handoff && P(handoff.next).me) { turn = handoff.next; handoff = null; }
    setup(); paint(); camera(true);
    toast(`${GAME[game]} · ${route.length} hole${route.length === 1 ? "" : "s"} · ${players.map(p => p.name).join(", ")}`);
  }
  function rematch(next3) {
    const last = rnd.route[rnd.route.length - 1];
    teeOff({ players: rnd.players.map(p => ({ name: p.name, char: p.char, bag: p.bag, me: !!p.me })),
      holes: next3 ? "3" : (gst.last && gst.last.holes) || "3", start: next3 ? last % NH + 1 : rnd.route[0],
      route: next3 ? G.makeRoute("3", last % NH + 1, NH, PARS()) : rnd.route.slice(),
      game: rnd.game, caddy: rnd.opts.caddy, mulls: rnd.opts.mulls, stimp: rnd.opts.stimp, wind: rnd.opts.wind });
  }
  function shareText() {
    const res = results(), r0 = rnd.route[0], r1 = rnd.route[rnd.route.length - 1];
    const awards = safe(() => SB.roundAwards(rnd, gctx()), []).slice(0, 2);
    return `⛳ ${GAME[rnd.game]} at ${COURSE.name}, holes ${r0}–${r1}${res.over ? "" : ` (thru ${res.thru})`}\n`
      + rnd.players.map(p => `${p.name}: ${res.totals[p.id] ? res.totals[p.id].strokes : "-"} (${res.standing[p.id] || ""})`).join("\n")
      + (awards.length ? "\n" + awards.map(a => `${a.title}: ${P(a.pid).name}, ${a.detail}`).join("\n") : "");
  }
  function share() {
    const text = shareText();
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("Result copied: paste it in the group chat"), () => toast(text));
    else toast(text);
  }
  function endGroup() {
    gst.cur = null; lsSet(GKEY, gst);
    enterRound(soloRound());
    n = HOLES[rnd.hole] ? rnd.hole : 1;
    card = null; setup(); paint(); camera(true);
    toast(`Solo practice · hole ${n}`);
  }
  function nextGroupHole() {
    if (rnd.at >= rnd.route.length - 1) { card = "ground"; renderCard(); return; }
    rnd.at++; save();
    n = rnd.route[rnd.at]; card = null; mood = null;
    const nx = G.nextToPlay(rnd, n, pin(), yards);
    if (nx && nx !== turn) handoff = { from: null, next: nx };   // honours: hand the phone over
    else { turn = nx || turn; handoff = null; }
    setup(); paint(); camera(true);
  }
  function onGpInput(e) {
    const t = e.target.closest("[data-gp]"); if (!t || card !== "players" || !draft) return;
    if (t.dataset.gp === "name") {
      const p = draft.players[+t.dataset.i]; if (!p) return;
      p.name = t.value;
      // A name we know brings its character back (only on change, so typing never redraws the card).
      if (e.type === "change" && CH && t.value.trim()) {
        const k = t.value.trim().toLowerCase(), id = charMap()[k];
        if (id && id !== p.char && CH.list.some(c => c.id === id)) { p.char = id; renderCard(true); }
      }
    } else if (t.dataset.gp === "start" && e.type === "change") { draft.start = +t.value || 1; renderCard(true); }
  }
  /** The taps on the players card, the hand-off banner and the group cards. Returns true when it handled one. */
  function onGroupClick(t) {
    const a = t.dataset.a, i = +t.dataset.i, d = draft;
    switch (a) {
      case "gp-setup": draft = newDraft(); card = "players"; hideToast(); renderCard(true); return true;
      case "gp-char": if (d) { const p = d.players[i]; d.players.forEach(q => { if (q !== p) q.open = false; }); p.open = !p.open; renderCard(true); } return true;
      case "gp-pick": if (d) { const p = d.players[i]; p.char = t.dataset.c; p.open = false; if (p.me || p.name.trim()) rememberChar(p.me ? "me" : p.name, p.char); renderCard(true); } return true;
      case "gp-bag": if (d) {
        const p = d.players[i], cyc = p.me ? ["learned", "default", "long", "short"] : ["default", "long", "short"];
        p.bag = cyc[(cyc.indexOf(p.bag) + 1) % cyc.length]; renderCard(true);
      } return true;
      case "gp-add": if (d && d.players.length < G.MAX_PLAYERS) { addDraftPlayer(d); if (d.game === "match") d.game = "stroke"; renderCard(true); } return true;
      case "gp-del": if (d && d.players.length > 2 && !d.players[i].me) { d.players.splice(i, 1); renderCard(true); } return true;
      case "gp-holes": if (d) { d.holes = t.dataset.v; renderCard(true); } return true;
      case "gp-game": if (d && (t.dataset.v !== "match" || d.players.length === 2)) { d.game = t.dataset.v; renderCard(true); } return true;
      case "gp-caddy": if (d) { d.caddy = !d.caddy; renderCard(true); } return true;
      case "gp-mulls": if (d) { d.mulls = d.mulls ? 0 : 1; renderCard(true); } return true;
      case "gp-wind": cardBack = "players"; card = "wind"; renderCard(true); return true;
      case "gp-speed": if (d) { const k = STIMPS.findIndex(s => s[0] === d.stimp); d.stimp = STIMPS[(k + 1) % STIMPS.length][0]; renderCard(true); } return true;
      case "gp-same":
        if (card === "players") { if (gst.last) { draft = draftFromLast(); renderCard(true); } }
        else if (group) rematch(false);
        return true;
      case "gp-teeoff": if (d && d.players.length >= 2) teeOff(d); return true;
      case "gp-next": nextGroupHole(); return true;
      case "gp-round": card = "ground"; renderCard(); return true;
      case "gp-next3": if (group) rematch(true); return true;
      case "gp-share": if (group) share(); return true;
      case "gp-end": if (group) endGroup(); return true;
      case "ho-go":
        if (handoff) { turn = handoff.next; handoff = null; mood = null; setup(); paint(); camera(true); }
        return true;
      case "ho-mull": case "ho-breakfast": {
        const pid = handoff && handoff.from; if (!pid) return true;
        const un = G.undoLast(rnd, n); if (!un) return true;
        G.spend(rnd, un.pid, a === "ho-breakfast" ? "breakfast" : "mull");
        turn = un.pid; handoff = null; mood = null; card = null; clearTimeout(doneTimer); save();
        setup(); paint(); camera(true);
        toast(a === "ho-breakfast" ? `Breakfast ball: ${P(un.pid).name} hits again, free` : `Mulligan: ${P(un.pid).name} takes it again`);
        return true;
      }
    }
    return false;
  }

  /* ---------- buttons and taps ---------- */
  function goHole(k) {
    if (group) return;                       // a group round goes hole by hole, in order: skins carry, honours
    n = ((k - 1 + NH) % NH) + 1; rnd.hole = n; save();
    mood = null; card = null; setup(); paint(); camera(true);
  }
  function onClick(e) {
    const t = e.target.closest("button, td[data-hole]"); if (!t) return;
    if (t.dataset.hole) { goHole(+t.dataset.hole); return; }
    if (busy && t.dataset.a !== "exit") return;
    if (t.dataset.c && !t.dataset.a) { club = t.dataset.c; cmp = null; if (!aimSet) aimFor(club); paint(); return; }
    if (G && GU && onGroupClick(t)) return;
    // In a group round: no jumping holes, no replays, no solo mulligan, bag or green speed, no plans.
    if (group && ["prev", "next", "nexthole", "replay", "mull", "bag", "speed", "which", "plan", "newround"].includes(t.dataset.a)) return;
    switch (t.dataset.a) {
      case "exit": close(); break;
      case "prev": goHole(n - 1); break;
      case "next": goHole(n + 1); break;
      case "nexthole": goHole(n + 1); break;
      case "card":
        if (group) card = card === "ground" ? null : "ground";
        else card = card === "round" ? null : "round";
        renderCard(); break;
      case "wind":
        if (group) { toast(`This round plays in ${windText().toLowerCase()}, the same for everyone`); break; }
        card = card === "wind" ? null : "wind"; renderCard(true); break;
      case "windmode": ws.mode = t.dataset.v; windChanged(); renderCard(true); if (ws.mode === "forecast" && !ws.forecasts[ws.date]) getForecast(); break;
      case "getfc": getForecast(); break;
      case "windaim": windAim(); break;
      case "round": card = "round"; renderCard(); break;
      case "close": {
        // Back out of the wind card to the players card, and out of the players card to the solo card.
        const back = card === "wind" ? cardBack : card === "players" ? "round" : null;
        cardBack = null; card = back; if (back !== "players") draft = back === null ? null : draft;
        renderCard(true); break;
      }
      case "replay": rnd.holes[n] = { shots: [], done: false }; save(); mood = null; card = null; setup(); paint(); camera(true); toast(`Hole ${n} again, from the tee`); break;
      case "newround": rnd = newRound(); n = 1; mood = null; card = null; setup(); paint(); camera(true); toast("New practice round, hole 1"); break;
      case "bag": bagMode = bagMode === "learned" ? "default" : "learned"; lsSet(BAG_KEY, bagMode);
        if (!aimSet) aimFor(club);
        toast(bagMode === "learned" ? `My bag: ${learnedCount()} club${learnedCount() === 1 ? "" : "s"} from your rounds (3+ shots each), the rest default` : "Default bag for every club");
        paint(); break;
      case "mull": {
        const d = H();
        if (d.shots.length && d.shots[d.shots.length - 1].gimme) d.shots.pop();
        d.shots.pop(); d.done = false; delete d.pickedUp; save(); mood = null; card = null; setup(); paint(); camera(true); toast("Mulligan: take it again");
        break;
      }
      case "speed": {
        const i = STIMPS.findIndex(s => s[0] === stimp);
        stimp = STIMPS[(i + 1) % STIMPS.length][0]; lsSet("foxhollow.stimp", stimp); read = null; paint();
        break;
      }
      case "read": showRead(); break;
      case "plan": savePlan(); break;
      case "which": compare(); break;
      case "cmpx": cmp = null; paint(); break;
      case "tip": toggleTip(); break;
    }
  }
  // What the caddy's read plays like, in whole feet and never under 1 (a steep downhill can round to 0).
  function readPlaysFt() {
    const p = read && read.c && read.c.playsFt;
    return Number.isFinite(p) ? Math.max(1, Math.round(p)) : 0;
  }
  // The pad's putt scale: from the real distance, or from what the read says it plays like if that is longer.
  function myReadFt() {
    const b = ballPos();
    const mine = read && read.c && !read.c.why && read.from && read.from[0] === b[0] && read.from[1] === b[1];
    return mine ? readPlaysFt() : 0;
  }
  function puttScaleNow() {
    return SL.puttScaleFt(Math.max(meters(ballPos(), pin()) / SL.FT, myReadFt()));
  }
  function showRead() {
    const b = ballPos();
    infoEl.querySelector(".sim-msg").insertAdjacentHTML("beforeend", " · reading…");
    setTimeout(() => {
      const c = caddyRead(n, b);
      read = { c, from: b };
      if (c && c.aimPt) { aim = c.aimPt; aimSet = true; }
      paint();
    }, 30);
  }

  /* ---------- open and close ---------- */
  function open() {
    if (on) return;
    if (!map.getSource("course")) { map.once("idle", open); return; }
    on = true; bagCache = null;
    if (window.Play) window.Play.hide(false);
    // Clear the real round off the map. While the sim is open, render() hands over to it.
    leaveGreen(); clearMarkers(); labelMarkers.forEach(m => m.remove()); labelMarkers = [];
    ["shots", "dots", "putt", "green-lines"].forEach(id => { const s = map.getSource(id); if (s) s.setData(emptyFC()); });
    drawGreen();
    document.body.classList.add("simming");
    map.on("zoomend", calmGreen);
    document.getElementById("menu").open = false;
    ensureLayers();
    if (!root) build();
    root.hidden = false;
    st = load(); ws = loadWind(); gst = loadG(); group = false;
    // A group round still in play comes back first; else the solo round, as before.
    const gr = G && GU && gst.cur ? gst.rounds.find(r => r.id === gst.cur) : null;
    if (gr && !safe(() => groupOver(gr), true)) enterRound(gr);
    else {
      enterRound(soloRound());
      n = HOLES[rnd.hole] ? rnd.hole : 1;
    }
    card = null; lastTop = lastBot = -1;
    setup(); paint(); camera(false);
    toast(`Practice round · hole ${n}`);
  }
  function close() {
    if (!on) return;
    on = false; busy = false; trace = null; g = null;
    // Put the solo wind and green speed back; the group round stays saved, and open() comes back to it.
    if (group) { ws = soloWs; stimp = soloStimp; group = false; }
    handoff = null; mood = null; clearTimeout(doneTimer);
    clearSimMarkers(); drawLines(); uncalm();
    const gl = map.getSource("green-lines"); if (gl) gl.setData(emptyFC());
    root.hidden = true;
    document.body.classList.remove("simming");
    document.body.style.removeProperty("--sim-top"); document.body.style.removeProperty("--sim-bot"); document.body.style.removeProperty("--sim-side");
    map.resize();
    render(true);
  }

  /* ---------- hooks for the page ---------- */
  /** A tap past what the selected club reaches at 100% (a little slack for rounding) says so. Never blocks the tap. */
  function farNote(p) {
    if (!club || club === "Putter" || onGreen()) return "";
    const reach = clubYds(club), d = Math.round(yards(ballPos(), p));
    return d > reach * 1.02 + 1 ? `Past your ${club.toLowerCase()}: ${d} yds (it reaches ${reach})` : "";
  }
  function onMapTap(p) {
    if (!on) return false;
    if (busy || H().done || card || handoff) return true;
    aim = p; aimSet = true; read = null;
    const far = farNote(p); if (far) toast(far);
    faceAim(); paint();
    return true;
  }
  function onRender() { if (on && !busy) paint(); }

  window.Sim = { active: () => on, onRender, onMapTap, open, close };

  // The arrow keys move between real holes: keep them on the sim's holes while it is open.
  window.addEventListener("keydown", e => {
    if (!on || e.target.matches("input, select, textarea")) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.stopPropagation(); if (!busy && !group) goHole(n + (e.key === "ArrowRight" ? 1 : -1)); }
    if (e.key === "Escape" && card) { card = null; renderCard(); }
  }, true);
  window.addEventListener("resize", () => { if (!on) return; clearTimeout(window.__simrz); window.__simrz = setTimeout(() => { lastTop = -1; layout(); camera(false); }, 320); });
  const btn = document.querySelector('[data-menu="sim"]');
  if (btn) btn.addEventListener("click", open);
  if (new URLSearchParams(location.search).get("sim") === "1") {
    // Take the screen now, so the play screen doesn't flash up while the map loads.
    if (window.Play) window.Play.hide(false);
    document.body.classList.add("simming");
    open();
  }
})();
