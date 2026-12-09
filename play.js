/* Play layer UI: a glance-and-go screen over the shot map.
   Reads the inline script's globals (round, holeNo, store, HOLES, ...) fresh each time and
   uses window.PlayLogic for the numbers. Exposes only window.Play = { onRender, show, hide }. */
(function () {
  "use strict";

  const SCORE_KEY = "foxhollow.play.scoreOnly";
  const DETAILS_KEY = "foxhollow.play.details";   // sessionStorage: the player chose Details this session
  const FRESH_MS = 3 * 60 * 1000;                 // a GPS fix older than this isn't trusted for position
  const FAR_M = 3000;                             // farther than this from the pin means "not on this course"
  const TEE_REACH = 320;                          // yds: hazards past this aren't in play off the tee
  const TEE_LAND = 150;                           // yds: a bunker ending short of this is only flown over
  const PL = () => window.PlayLogic || null;
  const MODES = () => (PL() && PL().MODES) || ["tee", "pin", "short", "green"];
  const LABELS = () => (PL() && PL().LABELS) || { tee: "Tee", pin: "To the pin", short: "Short game", green: "Green", done: "Done" };

  let root, fix = null;                  // fix: {p, at}
  let scoreOnly = !!lsGet(SCORE_KEY, false);
  let override = null;                   // {key, mode}
  const lastMode = {};                   // round id|hole -> last mode, for hysteresis
  let clubFor = null;                    // {r, n, i}: the shot the "What did you hit?" strip is for
  let strokeVal = null;                  // {key, v}: score-only picker
  let busy = false, token = 0;

  const lastHole = () => COURSE.holes.length;
  const playing = () => document.body.classList.contains("playing");
  const sget = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
  const sset = (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} };
  const rnd = v => Math.round(v);

  /* ---------- helpers ---------- */
  let HAZ = null;
  const hazards = () => HAZ || (HAZ = POLYS.filter(x => x.k === "bunker" || x.k === "water").map(x => ({ kind: x.k, geom: x.f.geometry })));
  const greenGeom = n => { const g = greenPoly(n); return g ? g.f.geometry : null; };

  function edgeD(p, geom) {
    if (!geom) return null;
    if (PL() && PL().edgeDistance) return PL().edgeDistance(p, geom);
    if (inGeom(p, geom)) return -1;
    return Math.min(...coordsOf(geom).map(c => yards(p, c)));
  }
  function greenD(p, n) {
    const geom = greenGeom(n), pin = pinOf(n);
    if (PL() && PL().greenDistances) { try { return PL().greenDistances(p, pin, geom); } catch (e) {} }
    return { front: null, pin: yards(p, pin), back: null };
  }
  function hazardsFor(p, n) {
    if (!PL() || !PL().hazardsInPlay) return [];
    try { return (PL().hazardsInPlay(p, HOLES[n].line, hazards(), {}) || []).slice().sort((a, b) => a.reach - b.reach); } catch (e) { return []; }
  }
  // The plan you saved in the night-before practice round (sim.js), shown in Tee mode.
  const PLAN_KEY = "golf." + COURSE_ID + ".plan.v1";
  function planHTML(n) {
    const all = lsGet(PLAN_KEY, null), pl = all && all.holes && all.holes[n];
    if (!pl || !pl.club) return "";
    let t;
    if (window.SimLogic) t = window.SimLogic.planText(pl, HOLES[n].line);
    else t = `Plan: ${pl.club}${pl.side ? " " + pl.side : ""}${pl.leaves ? " · leaves ~" + pl.leaves : ""}`;
    return t ? `<p class="pl-plan">📌 ${esc(t)}</p>` : "";
  }
  // The forecast you fetched in the practice round (sim.js) for today, if there is one: what the shot plays like in the wind
  // at this hour. Only a forecast counts here; typed-in wind belongs to the practice round.
  const WIND_KEY = "golf." + COURSE_ID + ".wind.v1";
  function windHTML(n, p) {
    const SL = window.SimLogic, ws = lsGet(WIND_KEY, null);
    if (!SL || !SL.windForHole || !ws || !ws.forecasts) return "";
    const d = new Date(), hhmm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    let w;
    try { w = SL.windForHole({ ...ws, tee: hhmm }, 1, today()); } catch (e) { return ""; }       // the hour nearest now
    if (!w) return `<p class="pl-wind pl-sub">Wind: calm in the forecast</p>`;
    const pin = pinOf(n), yds = yards(p, pin), brg = bearing(p, pin), steady = { ...w, gust: null };
    const plays = Math.round(SL.playsLike(yds, steady, brg)), words = SL.windWords(SL.windEffect({ ...steady, brg, club: "7i", carry: yds }));
    const fc = ws.forecasts[today()], fetched = fc && fc.fetched ? new Date(fc.fetched).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    return `<p class="pl-wind"><b>Plays ${plays}</b> · ${esc(words.toLowerCase())}</p><p class="pl-windsub">${Math.round(w.rawMph)} mph ${esc("from the " + SL.compassShort(w.from))} forecast for ${esc((w.time || "").slice(11))}${fetched ? ", fetched " + esc(fetched) : ""}; played at ${Math.round(w.expo * 100)}%</p>`;
  }
  const hazText = h => `${h.kind === "water" ? "Water" : "Bunker"} ${h.side} · ${rnd(h.reach)} reach · ${rnd(h.carry)} carry`;

  function position(n) {
    const pin = pinOf(n);
    // A fix belongs to the hole it was taken on: after the last putt moves you on, the spot on the
    // old green says nothing about the new hole until the next fix.
    if (fix && fix.hole === n && Date.now() - fix.at < FRESH_MS && meters(fix.p, pin) <= FAR_M) return { p: fix.p, source: "gps", at: fix.at };
    const pts = pointsOf(n);
    if (pts.length > 1) return { p: pts[pts.length - 1], source: "shot" };
    return { p: startOf(n), source: "none" };
  }
  function ageText(at) {
    const s = (Date.now() - at) / 1000;
    return s < 20 ? "just now" : s < 90 ? "1 min ago" : Math.round(s / 60) + " min ago";
  }
  function isFinished(n) { const st = holeStats(n); return !!(st && st.finished); }

  function decide(n, pos) {
    const d = hd(n), shots = d.shots.length, finished = isFinished(n);
    const geom = greenGeom(n);
    const key = round.id + "|" + n;
    if (finished) { lastMode[key] = "done"; return { mode: "done", why: "" }; }
    const ov = override && override.key === key + "|" + shots ? override.mode : null;
    let res;
    if (PL() && PL().decideMode) {
      try {
        res = PL().decideMode({
          shots, finished, source: pos.source, toGreenEdge: edgeD(pos.p, geom), toPin: yards(pos.p, pinOf(n)),
          fromStart: yards(pos.p, startOf(n)), lie: lieAt(pos.p, n), prevMode: lastMode[key] || null, override: ov
        });
      } catch (e) { res = null; }
    }
    if (!res || !res.mode) {
      let mode = "pin";
      if (!shots) mode = "tee";
      else { const l = lieAt(d.shots[shots - 1].to, n); if (l.k === "green" && l.own) mode = "green"; }
      if (ov) mode = ov;
      res = { mode, why: ov ? "" : mode === "tee" ? "no shots yet" : mode === "green" ? "your last shot is on the green" : "off the green" };
    }
    lastMode[key] = res.mode;
    res.override = !!ov;
    return res;
  }

  /* ---------- GPS ---------- */
  function getFix(maxAge) {
    return new Promise(res => {
      if (!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition(pos => {
        const p = [pos.coords.longitude, pos.coords.latitude];
        fix = { p, at: Date.now(), hole: holeNo };
        res(p);
      }, () => res(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: maxAge });
    });
  }
  // On wake: only when location is already allowed, so the page never prompts by itself.
  function wake() {
    if (!navigator.permissions || !navigator.permissions.query || !navigator.geolocation) return;
    navigator.permissions.query({ name: "geolocation" }).then(s => {
      if (s.state !== "granted") return;
      navigator.geolocation.getCurrentPosition(pos => {
        fix = { p: [pos.coords.longitude, pos.coords.latitude], at: Date.now(), hole: holeNo };
        if (playing()) paint();
      }, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 });
    }).catch(() => {});
  }

  /* ---------- render ---------- */
  function trio(d, big) {
    const f = v => v == null ? "—" : rnd(v);
    return `<div class="pl-trio${big ? " pl-trio-pin" : ""}">
      <div><span>Front</span><b>${f(d.front)}</b></div>
      <div class="mid"><span>Pin</span><b>${f(d.pin)}</b></div>
      <div><span>Back</span><b>${f(d.back)}</b></div></div>`;
  }
  const yardsBlock = (v, label) => `<div class="pl-yds"><b>${rnd(v)}</b><span>${esc(label)}</span></div>`;

  function bodyFor(n, mode, pos) {
    const h = HOLES[n], pin = pinOf(n), st = holeStats(n);
    if (mode === "done") {
      return `<div class="pl-done"><b>Hole ${n}: ${st ? st.score : "—"}</b><span>${st ? esc(scoreName(st.score, h.par)) : ""}</span></div>`;
    }
    if (mode === "tee") {
      if (h.par === 3) {
        const w = hazardsFor(pos.p, n).find(x => x.kind === "water");
        return trio(greenD(pos.p, n), false) + planHTML(n) + (w ? `<p class="pl-warn">${esc(hazText(w))}</p>` : "");
      }
      // Only what a tee shot can reach: on a par 5 the greenside bunkers are a second-shot worry.
      // A bunker matters off the tee only where drives land; water anywhere in reach does.
      const hz = hazardsFor(pos.p, n).filter(x => x.reach <= TEE_REACH && (x.kind === "water" || x.carry >= TEE_LAND)).slice(0, 3);
      return yardsBlock(yards(pos.p, pin), "yds to the pin") + planHTML(n)
        + (hz.length ? `<ul class="pl-haz">${hz.map(x => `<li>${esc(hazText(x))}</li>`).join("")}</ul>` : "");
    }
    if (mode === "pin") {
      // One warning: water on the way, or a bunker near where this shot comes down (around the green).
      const toPin = yards(pos.p, pin);
      const hz = hazardsFor(pos.p, n).find(x => x.kind === "water" || x.carry >= toPin - 40);
      return trio(greenD(pos.p, n), true) + windHTML(n, pos.p) + (hz ? `<p class="pl-warn">${esc(hazText(hz))}</p>` : "");
    }
    if (mode === "short") {
      const gd = greenD(pos.p, n);
      let front = gd.front != null ? gd.front : edgeD(pos.p, greenGeom(n));
      const lie = lieAt(pos.p, n);
      return yardsBlock(gd.pin != null ? gd.pin : yards(pos.p, pin), "yds to the pin")
        + `<p class="pl-sub">${front != null ? "Front edge " + rnd(front) + " · " : ""}<span class="lie lie-${esc(lie.k)}">${esc(lie.label)}</span></p>`;
    }
    // green
    const speed = (STIMPS.find(x => x[0] === stimp) || [stimp, ""])[1];
    const spd = `<p class="pl-speed">Greens: ${esc(speed || "")} (${stimp})</p>`;
    if (!greenInfo(n)) return `<div class="pl-aim"><span class="pl-aim-t">On the green</span></div><p class="pl-sub">No slope data for this hole. Tap your putts.</p>`;
    if (!ballOnGreen(n, pos)) return `<div class="pl-aim"><span class="pl-aim-t">Mark your ball for a read</span></div><p class="pl-sub">Tap <b>I'm at my ball</b> on the green, or use Details.</p>${spd}`;
    return `<div class="pl-aim" id="plRead"><span class="pl-aim-t">Reading the green…</span></div>${spd}`;
  }

  function ballOnGreen(n, pos) {
    return ballForRead(n, pos) !== null;
  }
  function ballForRead(n, pos) {
    if (pos.source === "gps") { const l = lieAt(pos.p, n); if (l.k === "green" && l.own) return pos.p; }
    const d = hd(n);
    if (d.shots.length) { const last = d.shots[d.shots.length - 1].to, l = lieAt(last, n); if (l.k === "green" && l.own) return last; }
    return null;
  }
  function fillRead(n, pos, myToken) {
    if (myToken !== token) return;
    const el = document.getElementById("plRead"); if (!el) return;
    const p = ballForRead(n, pos); if (!p) return;
    if (meters(p, pinOf(n)) < 0.9) { el.innerHTML = `<span class="pl-aim-t">Tap-in</span>`; return; }   // under 3 ft: no read needed
    let r;
    try { r = caddyRead(n, p); } catch (e) { r = { why: "Couldn't read this one. Trust your own read." }; }
    if (myToken !== token) return;
    if (!r || r.why) { el.innerHTML = `<span class="pl-aim-t pl-aim-small">${esc((r && r.why) || "No read for this putt.")}</span>`; return; }
    const ft = r.playsFt != null ? r.playsFt : r.ft;
    const brk = r.breaks === "straight" ? "straight" : "breaks " + r.breaks;
    el.innerHTML = `<span class="pl-aim-t">${esc(r.aimShort || r.aim)}</span>
      <span class="pl-aim-s">Hit it like ${esc(ft)} ft · ${esc(brk)}</span>`;
  }

  function topHTML(n) {
    const h = HOLES[n];
    return `<div class="pl-top">
      <button data-a="prev" aria-label="Previous hole">‹</button>
      <div class="pl-hole"><b>Hole ${n}</b><span>Par ${h.par}</span></div>
      <button data-a="next" aria-label="Next hole">›</button>
      <span class="pl-grow"></span>
      <button class="pl-sm${scoreOnly ? " on" : ""}" data-a="score" aria-pressed="${scoreOnly}">Just score</button>
      <button class="pl-sm" data-a="details">Details</button></div>`;
  }

  function clubStripHTML() {
    if (!clubFor || clubFor.r !== round) return "";
    const d = hd(clubFor.n);
    if (clubFor.n !== holeNo || !d.shots[clubFor.i]) return "";
    return `<div class="pl-clubs"><div class="pl-clubs-h"><span>What did you hit?</span><button data-a="clubx" aria-label="Skip">✕</button></div>
      <div class="pl-clubs-row">${CLUBS.filter(c => c).map(c => `<button data-c="${esc(c)}">${esc(c)}</button>`).join("")}</div></div>`;
  }

  function paint() {
    if (!root) return;
    const myToken = ++token;
    const n = holeNo;
    if (scoreOnly) { renderScoreOnly(n); return; }
    const pos = position(n), res = decide(n, pos), mode = res.mode;
    const st = holeStats(n);
    const labels = LABELS();
    const src = pos.source === "gps" ? "GPS " + ageText(pos.at) : pos.source === "shot" ? "from your last shot" : "from the tee";
    const reason = mode === "done" ? "Hole finished" : [labels[mode] || mode, res.override ? "your pick" : res.why, src].filter(Boolean).join(" · ");
    const chips = MODES().map(m => `<button class="pl-chip${m === mode ? " on" : ""}" data-m="${m}" aria-pressed="${m === mode}">${esc(labels[m] || m)}</button>`).join("");
    let actions;
    if (mode === "done") {
      actions = n < lastHole()
        ? `<button class="pl-main" data-a="nexthole">Next: Hole ${n + 1} ›</button>`
        : `<button class="pl-main" data-a="summary">Round summary ›</button>`;
    } else if (mode === "green") {
      const cur = hd(n).putts;
      actions = `<div class="pl-label">Putts</div><div class="pl-putts">${[1, 2, 3, 4].map(v =>
        `<button data-putt="${v}">${v === 4 ? "4+" : v}</button>`).join("")}</div>`;
    } else {
      actions = `<button class="pl-main" data-a="ball">I'm at my ball</button>
        <button class="pl-second" data-a="pen">Penalty +1</button>`;
    }
    root.innerHTML = `<div class="pl-col">${topHTML(n)}
      <div class="pl-modes">${chips}</div>
      <div class="pl-reasonrow"><span class="pl-reason">${esc(reason)}</span><button class="pl-sm" data-a="update">📍 Update</button></div>
      <div class="pl-body">${bodyFor(n, mode, pos)}</div>
      ${clubStripHTML()}
      <div class="pl-actions">${actions}</div></div>`;
    if (mode === "green") setTimeout(() => fillRead(n, pos, myToken), 30);
  }

  function renderScoreOnly(n) {
    const h = HOLES[n], st = holeStats(n), key = round.id + "|" + n;
    if (!strokeVal || strokeVal.key !== key) strokeVal = { key, v: st && st.finished ? st.score : h.par };
    const pos = position(n);
    const useGps = pos.source === "gps";
    const from = useGps ? pos.p : startOf(n);
    root.innerHTML = `<div class="pl-col">${topHTML(n)}
      <div class="pl-body">
        ${yardsBlock(yards(from, pinOf(n)), useGps ? "yds to the pin from you" : "yds to the pin from the tee")}
        <div class="pl-pick"><button data-a="minus" aria-label="One fewer stroke">−</button>
          <div><b>${strokeVal.v}</b><span>${esc(scoreName(strokeVal.v, h.par))}</span></div>
          <button data-a="plus" aria-label="One more stroke">+</button></div>
      </div>
      <div class="pl-actions"><button class="pl-main" data-a="save">${n < lastHole() ? "Save · next hole" : "Save · round summary"}</button></div></div>`;
  }

  /* ---------- actions ---------- */
  function show() {
    sset(DETAILS_KEY, null);
    document.body.classList.add("playing");
    paint(); wake();
  }
  function hide(remember) {
    document.body.classList.remove("playing");
    if (remember) sset(DETAILS_KEY, "1");
  }
  function onRender() { if (playing()) paint(); }

  async function atBall() {
    if (busy) return;
    const n = holeNo, r = round;
    if (hd(n).putts !== null) { toast(`Hole ${n} is finished.`); return; }
    busy = true; toast("Getting your location…");
    const p = await getFix(0);
    busy = false;
    if (!p) { hide(false); toast("Tap where your ball is on the map"); return; }
    if (round !== r || holeNo !== n) return;
    if (meters(p, pinOf(n)) > FAR_M) { toast("You don't seem to be on this course"); return; }
    const before = hd(n).shots.length;
    addShot(p);
    const d = hd(n);
    if (d.shots.length <= before) return;
    const i = d.shots.length - 1;
    clubFor = { r, n, i };
    const dist = rnd(yards(pointsOf(n).slice(-2)[0], p));
    toast(`Shot ${i + 1}: ${dist} yds · ${lieAt(p, n).label}`, {
      label: "Undo", fn: () => {
        if (round !== r) return;
        const dd = hd(n);
        if (dd.shots.length === i + 1) { dd.shots.pop(); if (!dd.shots.length) dd.putts = null; save(); clubFor = null; render(); }
      }
    });
    paint();
  }

  function penalty() {
    const n = holeNo, r = round, d = hd(n), last = d.shots[d.shots.length - 1];
    if (!last) { toast("Log a shot first"); return; }
    if (d.putts !== null) { toast(`Hole ${n} is finished.`); return; }
    const prev = last.pen || 0;
    if (prev >= 2) { toast("Penalty is already +2 on that shot"); return; }
    last.pen = prev + 1; save(); render();
    toast(`Penalty +1 on shot ${d.shots.length}`, { label: "Undo", fn: () => { if (round === r) { last.pen = prev; save(); render(); } } });
  }

  async function putt(v) {
    if (busy) return;
    const n = holeNo, r = round, d = hd(n, true), geom = greenGeom(n), before = JSON.stringify(d);
    const last = d.shots[d.shots.length - 1];
    const l = last ? lieAt(last.to, n) : null;
    if (!(l && l.k === "green" && l.own)) {
      // Nothing plotted on a par 4 or 5: the tee shot didn't reach the green, so the shots in between were
      // skipped and putts would give a false score (2 on a par 5). Offer the stroke count instead.
      if (!d.shots.length && HOLES[n].par >= 4) {
        toast("No shots plotted on this hole", { label: "Just score", fn: () => { scoreOnly = true; lsSet(SCORE_KEY, true); paint(); } });
        return;
      }
      let p = fix && Date.now() - fix.at < 20000 ? fix.p : null;
      if (!p) { busy = true; toast("Getting your location…"); p = await getFix(0); busy = false; }
      const e = p ? edgeD(p, geom) : null;
      if (round !== r || holeNo !== n) return;
      if (!p || e == null || e > 5 || meters(p, pinOf(n)) > FAR_M) { toast("Mark your ball first: tap I'm at my ball or use Details"); return; }
      addShot(p);
    }
    if (!setPutts(v)) return;
    const next = n < lastHole();
    toast(`Hole ${n}: ${hd(n).shots.length + hd(n).shots.reduce((a, s) => a + (s.pen || 0), 0) + (typeof v === "number" ? v : 5)}`, {
      // Back to exactly how the hole was, including a shot the putt tap added at your GPS spot.
      label: "Undo", fn: () => { if (round !== r) return; r.holes[n] = JSON.parse(before); save(); goHole(n); }
    });
    if (next) goHole(n + 1);
  }

  function saveStrokes() {
    const n = holeNo, r = round, st = holeStats(n), prev = st && st.finished ? st.score : null, v = strokeVal.v;
    setStrokes(n, v);
    toast(`Hole ${n}: ${v} · ${scoreName(v, HOLES[n].par)}`, { label: "Undo", fn: () => { if (round === r) { setStrokes(n, prev); goHole(n); } } });
    if (n < lastHole()) goHole(n + 1); else { hide(true); setView("overview"); }
  }

  function onClick(e) {
    const t = e.target.closest("button"); if (!t) return;
    const a = t.dataset.a;
    if (t.dataset.m) {
      const n = holeNo;
      override = { key: round.id + "|" + n + "|" + hd(n).shots.length, mode: t.dataset.m };
      paint(); return;
    }
    if (t.dataset.putt) { putt(+t.dataset.putt); return; }
    if (t.dataset.c != null) {
      if (clubFor && clubFor.r === round) { const s = hd(clubFor.n).shots[clubFor.i]; if (s) { s.club = t.dataset.c; save(); } }
      clubFor = null; render(); return;
    }
    switch (a) {
      case "prev": goHole(holeNo - 1); break;
      case "next": goHole(holeNo + 1); break;
      case "details": hide(true); break;
      case "score": scoreOnly = !scoreOnly; lsSet(SCORE_KEY, scoreOnly); paint(); break;
      case "update":
        toast("Getting your location…");
        getFix(0).then(p => { if (!p) toast("Couldn't get your location"); else if (meters(p, pinOf(holeNo)) > FAR_M) toast("You don't seem to be on this course"); paint(); });
        break;
      case "ball": atBall(); break;
      case "pen": penalty(); break;
      case "clubx": clubFor = null; paint(); break;
      case "nexthole": goHole(holeNo + 1); break;
      case "summary": hide(true); setView("overview"); break;
      case "minus": strokeVal.v = Math.max(1, strokeVal.v - 1); paint(); break;
      case "plus": strokeVal.v = Math.min(20, strokeVal.v + 1); paint(); break;
      case "save": saveStrokes(); break;
    }
  }

  /* ---------- init ---------- */
  function init() {
    root = document.createElement("div");
    root.id = "play";
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", "Play");
    document.body.appendChild(root);
    root.addEventListener("click", onClick);

    const ctl = document.querySelector(".mapctl");
    if (ctl) {
      const b = document.createElement("button");
      b.id = "playBtn"; b.textContent = "▶ Play"; b.title = "Back to the play screen";
      b.onclick = show;
      ctl.insertBefore(b, ctl.firstChild);
    }
    document.addEventListener("visibilitychange", () => { if (!document.hidden && playing()) { paint(); wake(); } });

    const open = round.date === today() && COURSE.holes.some(h => !isFinished(h.number));
    if (open && sget(DETAILS_KEY) !== "1") show();
  }

  window.Play = { onRender, show, hide };
  init();
})();
