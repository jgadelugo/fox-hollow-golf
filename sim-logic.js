/* Night-before practice round: the model. Pure functions, no DOM, loads in node and the browser.
   Points are [lon, lat], distances in yards unless a name says metres, bearings in degrees clockwise
   from north. Randomness comes in through `gauss` (a standard normal sampler), so tests can fix it. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimLogic = f(); })(this, function () {
  "use strict";
  const YD = 0.9144, FT = 0.3048, D2R = Math.PI / 180, R2D = 180 / Math.PI;
  const M_PER_DEG = 6371008.8 * Math.PI / 180;

  /* ---------- the bag ---------- */
  // total: yards on a full swing (carry + roll on fairway). cf: share of that which is carry.
  // side: start-line spread (degrees, one standard deviation). len: distance spread (share of the distance).
  // Starting values for a mid-handicap player. Once a club has 3 logged shots, learnedBag uses yours.
  const BAG_ORDER = ["Driver", "3W", "5W", "7W", "Hybrid", "3i", "4i", "5i", "6i", "7i", "8i", "9i", "PW", "GW", "SW", "LW"];
  const DEFAULT_BAG = {
    Driver: { total: 230, cf: 0.87, side: 5.0, len: 0.07 },
    "3W":   { total: 210, cf: 0.89, side: 4.6, len: 0.07 },
    "5W":   { total: 195, cf: 0.90, side: 4.4, len: 0.07 },
    "7W":   { total: 183, cf: 0.91, side: 4.2, len: 0.07 },
    Hybrid: { total: 180, cf: 0.92, side: 4.2, len: 0.065 },
    "3i":   { total: 178, cf: 0.92, side: 4.4, len: 0.07 },
    "4i":   { total: 171, cf: 0.93, side: 4.2, len: 0.065 },
    "5i":   { total: 164, cf: 0.93, side: 4.0, len: 0.06 },
    "6i":   { total: 155, cf: 0.94, side: 3.8, len: 0.06 },
    "7i":   { total: 145, cf: 0.94, side: 3.6, len: 0.055 },
    "8i":   { total: 135, cf: 0.95, side: 3.4, len: 0.055 },
    "9i":   { total: 125, cf: 0.95, side: 3.2, len: 0.05 },
    PW:     { total: 115, cf: 0.96, side: 3.0, len: 0.05 },
    GW:     { total: 100, cf: 0.96, side: 3.0, len: 0.05 },
    SW:     { total: 85,  cf: 0.97, side: 3.0, len: 0.05 },
    LW:     { total: 65,  cf: 0.97, side: 3.0, len: 0.05 },
  };
  const WEDGES = ["PW", "GW", "SW", "LW"];
  const MIN_LEARN = 3;

  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /** The bag to play with. shots: [{club, yds, pen}] from every course's logged rounds.
      A club with at least 3 clean shots (no penalty, not the putter) gets their median distance,
      and a distance spread from their median absolute deviation. Other clubs keep the default. */
  function learnedBag(shots, base = DEFAULT_BAG) {
    const by = {};
    (shots || []).forEach(s => {
      if (!s || !s.club || !base[s.club] || s.pen || !(s.yds > 0)) return;
      (by[s.club] = by[s.club] || []).push(s.yds);
    });
    const out = {};
    for (const c of Object.keys(base)) {
      const ys = by[c] || [];
      if (ys.length < MIN_LEARN) { out[c] = { ...base[c], n: ys.length, learned: false }; continue; }
      const m = median(ys), mad = median(ys.map(y => Math.abs(y - m)));
      const len = Math.max(0.03, Math.min(0.15, 1.4826 * mad / m || base[c].len));
      out[c] = { ...base[c], total: Math.round(m), len, n: ys.length, learned: true };
    }
    return out;
  }

  /* ---------- geometry (a local flat frame in metres) ---------- */
  function frame(ref) {
    const kx = M_PER_DEG * Math.cos(ref[1] * D2R), ky = M_PER_DEG;
    return {
      kx, ky,
      pt: p => [(p[0] - ref[0]) * kx, (p[1] - ref[1]) * ky],
      ll: q => [ref[0] + q[0] / kx, ref[1] + q[1] / ky],
    };
  }
  const yardsBetween = (a, b) => { const fr = frame(a), q = fr.pt(b); return Math.hypot(q[0], q[1]) / YD; };
  function bearingOf(a, b) { const q = frame(a).pt(b); return (Math.atan2(q[0], q[1]) * R2D + 360) % 360; }
  /** The point `m` metres from p on bearing brg. */
  function dest(p, brg, m) { const fr = frame(p); return fr.ll([m * Math.sin(brg * D2R), m * Math.cos(brg * D2R)]); }
  function segDistM(q, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L)) : 0;
    return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
  }
  /** Yards from p to the nearest point of a polyline. */
  function lineDistance(p, line) {
    const fr = frame(p), q = [0, 0], pts = line.map(fr.pt);
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) best = Math.min(best, segDistM(q, pts[i - 1], pts[i]));
    return best / YD;
  }

  /** Where to aim a club from `from`: the first point along the hole line (past the ball) that is the
      club's distance away, or the pin when the club reaches it. */
  function aimPoint(from, line, pin, yds) {
    if (yardsBetween(from, pin) <= yds) return pin;
    const fr = frame(from), pts = line.map(fr.pt), want = yds * YD;
    // Start from the part of the line nearest the ball, so a ball past a dogleg doesn't aim back at it.
    let k0 = 1, bestD = Infinity;
    for (let i = 1; i < pts.length; i++) { const d = segDistM([0, 0], pts[i - 1], pts[i]); if (d < bestD) { bestD = d; k0 = i; } }
    for (let i = k0; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 2));
      // On the ball's own segment, walk on from the ball's spot on it, never back toward the tee.
      const t0 = i === k0 && L ? Math.max(0, Math.min(1, (-a[0] * (b[0] - a[0]) - a[1] * (b[1] - a[1])) / (L * L))) : 0;
      for (let s = 0; s <= n; s++) {
        const t = t0 + (1 - t0) * s / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (Math.hypot(q[0], q[1]) >= want) return fr.ll(q);
      }
    }
    return pin;
  }

  /** The club to start with: the driver off a par 4 or 5 tee, else the longest club that doesn't fly past the
      pin (never the driver off the ground). */
  function pickClub(bag, toPin, onTee, par) {
    if (onTee && par >= 4 && bag.Driver) return "Driver";
    const ok = BAG_ORDER.filter(c => bag[c] && bag[c].total <= toPin + 5 && (onTee || c !== "Driver"));
    if (ok.length) return ok[0];
    return ["LW", "SW", "GW", "PW"].find(c => bag[c]) || BAG_ORDER.filter(c => bag[c]).slice(-1)[0];
  }

  /* ---------- lies ---------- */
  /** A hole with no fairway mapped would call every good drive "Rough". Unmapped ground within 15 yds
      of the hole line plays as fairway instead (only on holes without a fairway polygon). */
  function simLie(lie, p, hole, hasFairway) {
    if (!lie || lie.k !== "rough" || lie.label !== "Rough" || hasFairway || !hole || hole.par < 4) return lie;
    return lineDistance(p, hole.line) <= 15 ? { k: "fairway", label: "Fairway (not mapped)", own: true, unmapped: true } : lie;
  }
  // How far a ball rolls after landing, as a share of the club's normal roll on the fairway.
  const LIE_ROLL = { fairway: 1, rough: 0.3, green: 0.6, bunker: 0, water: 0, off: 0.5 };
  /** What the lie the ball sits in does to the next shot: distance and spread multipliers, and a note. */
  function nextShotFactor(lieK, club, toPin) {
    if (lieK === "rough") return { dist: 0.9, spread: 1.25, note: "From the rough: about 10% shorter" };
    if (lieK === "bunker") {
      if (WEDGES.includes(club) && toPin <= 60) return { dist: 1, spread: 1.3, note: "Greenside bunker" };
      return { dist: 0.75, spread: 1.5, note: "From the sand: about 25% shorter" };
    }
    return { dist: 1, spread: 1, note: "" };
  }

  /* ---------- the swing ---------- */
  const MAX_POWER = 1.15;
  /** Turn the swing-pad gesture into a swing. pull: px dragged down; maxPull: px for a full swing;
      dx, dy: the flick from its lowest point to release (dy < 0 is up); wander: signed px the flick's
      path bowed away from a straight line (> 0: to the right). Returns null when it isn't a swing. */
  function swingFromGesture({ pull, maxPull, dx, dy, wander = 0 }) {
    const up = -dy, power = Math.max(0, Math.min(MAX_POWER, pull / maxPull));
    if (!(up >= 40) || power < 0.05) return null;
    const ang = Math.atan2(dx, up) * R2D;                  // > 0: the flick leaned right
    const startDeg = Math.abs(ang) < 3 ? 0 : Math.max(-15, Math.min(15, Math.sign(ang) * (Math.abs(ang) - 3) * 0.6));
    const bow = wander / Math.hypot(dx, up);
    const curveDeg = Math.abs(bow) < 0.05 ? 0 : Math.max(-10, Math.min(10, bow * 30));
    return { power, startDeg, curveDeg, overswing: power > 1 };
  }
  /** Distance share and spread multiplier for a swing at this power. */
  function powerCurve(power) {
    if (power <= 1) return { dist: power, spread: 0.6 + 0.4 * power };
    return { dist: 1 + 0.4 * (power - 1), spread: 1 + 6 * (power - 1) };
  }

  /* ---------- a full or part swing ---------- */
  /** Hit a shot. lieAt(p) → {k, label}: what the ground is at p. Returns the flight and roll paths (ground
      track, [lon, lat]), where it landed and stopped, and any penalty:
      water: +1, dropped 2 yds back from where it went in, along the line it came in on;
      off the course: +1 and the ball goes back to `from` (stroke and distance). */
  function simulateShot({ from, aimBrg, club, swing, factor = { dist: 1, spread: 1 }, lieAt, gauss, pin = null }) {
    const pc = powerCurve(swing.power), spread = pc.spread * (factor.spread || 1);
    const full = club.total * pc.dist * (factor.dist || 1) * (1 + club.len * spread * gauss());
    const carryYds = Math.max(1, full * club.cf);
    const startDeg = swing.startDeg + club.side * spread * gauss();
    const curve = swing.curveDeg || 0;
    const fr = frame(from), C = carryYds * YD;
    const s0 = Math.sin((aimBrg + startDeg) * D2R), c0 = Math.cos((aimBrg + startDeg) * D2R);
    const lat = C * Math.sin(curve * D2R);                  // how far the curve moves it sideways by landing
    const at = t => { const along = C * t, side = lat * t * t; return [along * s0 + side * c0, along * c0 - side * s0]; };
    const N = Math.max(8, Math.min(60, Math.round(C / 4)));
    const flight = [];
    for (let i = 0; i <= N; i++) flight.push(fr.ll(at(i / N)));
    const land = flight[N];
    const res = { flight, roll: [land], land, rest: land, carryYds: Math.round(carryYds), penalty: 0, kind: "ok", holed: false };
    const landLie = lieAt(land);
    res.landLie = landLie;
    if (pin && yardsBetween(land, pin) * YD < 0.054) { res.holed = true; res.rest = pin; res.restLie = landLie; return finish(res, from); }
    if (landLie.k === "water") return water(res, flight, lieAt, from);
    if (landLie.k === "off") return outOfBounds(res, from);
    // Roll on in the direction the ball was travelling when it came down.
    const a = fr.pt(flight[N - 1]), b = fr.pt(land), dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const rollM = club.total * (1 - club.cf) * pc.dist * (factor.dist || 1) * (LIE_ROLL[landLie.k] ?? 0.3) * YD;
    let restLie = landLie, prev = land;
    const lr = frame(land), step = 0.5;
    // The roll is a straight line: where it passes the cup, and how close.
    const hq = pin ? lr.pt(pin) : null;
    const sHole = hq ? hq[0] * Math.sin(dir) + hq[1] * Math.cos(dir) : -1;
    const offHole = hq ? Math.abs(hq[0] * Math.cos(dir) - hq[1] * Math.sin(dir)) : Infinity;
    for (let s = step; s <= rollM + 1e-9; s += step) {
      const p = lr.ll([s * Math.sin(dir), s * Math.cos(dir)]);
      // A ball rolling over the cup with less than 2.5 m of roll left (slow enough) drops.
      if (sHole > s - step && sHole <= s && offHole < 0.06 && rollM - sHole < 2.5) {
        res.roll.push(pin); res.rest = pin; res.holed = true; res.restLie = lieAt(pin); return finish(res, from);
      }
      if (Math.round(s / step) % 2 === 0 || s + step > rollM) {
        const l = lieAt(p);
        res.roll.push(p);
        if (l.k === "water") return water(res, [...flight, ...res.roll], lieAt, from);
        if (l.k === "off") return outOfBounds(res, from);
        restLie = l; prev = p;
        if (l.k === "bunker") break;                         // sand stops it
      }
    }
    res.rest = prev; res.restLie = restLie;
    return finish(res, from);
  }
  function finish(res, from) { res.totalYds = Math.round(yardsBetween(from, res.rest)); return res; }
  function water(res, track, lieAt, from) {
    // Back along the ground track to the last dry spot, then 2 yds further back.
    let i = track.length - 1;
    while (i > 0 && lieAt(track[i]).k === "water") i--;
    // Home in on the water's edge between the last dry sample and the first wet one.
    let dry = track[i], wet = track[Math.min(i + 1, track.length - 1)];
    for (let k = 0; k < 10 && lieAt(dry).k !== "water"; k++) {
      const mid = [(dry[0] + wet[0]) / 2, (dry[1] + wet[1]) / 2];
      lieAt(mid).k === "water" ? wet = mid : dry = mid;
    }
    const edge = dry, back = i > 0 ? bearingOf(edge, track[i - 1]) : bearingOf(edge, from);
    let drop = i > 0 ? dest(edge, back, 2 * YD) : from;
    if (lieAt(drop).k === "water" || lieAt(drop).k === "off") drop = edge;
    res.kind = "water"; res.penalty = 1; res.rest = drop; res.restLie = lieAt(drop);
    return finish(res, from);
  }
  function outOfBounds(res, from) {
    res.kind = "off"; res.penalty = 1; res.rest = from; res.restLie = null;   // the caller keeps the old lie
    res.totalYds = 0; return res;
  }

  /* ---------- putting ---------- */
  const CUP_R = 0.054, CAPTURE = 1.3, G57 = 9.81 * 5 / 7, GIMME_M = 2 * FT;
  /** Deceleration on flat ground for a green speed (stimp, ft). */
  const decelFor = stimp => 1.83 ** 2 / (2 * stimp * FT);
  /** Start speed (m/s) that rolls a putt `ft` feet on flat ground. */
  const puttSpeed = (ft, decel) => Math.sqrt(2 * decel * Math.max(0, ft) * FT);
  /** Roll a putt over the green, in metres east/north of the ball. grad(x, y) → [rise per m east, north].
      The hole is at (hx, hy). It drops if it passes within the cup's radius slower than 1.3 m/s.
      Same model as the caddy read: rolling friction plus 5/7 g × slope. */
  function rollBall({ grad, hx, hy, th, v, decel }) {
    let x = 0, y = 0, vx = v * Math.cos(th), vy = v * Math.sin(th);
    const dt = 0.01, path = [[0, 0]];
    let i = 0;
    for (; i < 4000; i++) {
      const gr = grad(x, y), sp = Math.hypot(vx, vy);
      let ax = -G57 * gr[0], ay = -G57 * gr[1];
      if (sp < 0.02) { if (Math.hypot(ax, ay) <= decel) break; }
      else { ax -= decel * vx / sp; ay -= decel * vy / sp; }
      let nvx = vx + ax * dt, nvy = vy + ay * dt;
      if (sp >= 0.02 && nvx * vx + nvy * vy < 0) { nvx = 0; nvy = 0; }
      const sx = (vx + nvx) / 2 * dt, sy = (vy + nvy) / 2 * dt, sl = Math.hypot(sx, sy);
      if (sl > 0) {
        const t = Math.max(0, Math.min(1, ((hx - x) * sx + (hy - y) * sy) / (sl * sl)));
        if (Math.hypot(hx - x - sx * t, hy - y - sy * t) < CUP_R && sp < CAPTURE) {
          path.push([hx, hy]); return { path, rest: [hx, hy], holed: true, ran: false };
        }
      }
      x += sx; y += sy; vx = nvx; vy = nvy;
      if (i % 3 === 0) path.push([x, y]);
    }
    path.push([x, y]);
    return { path, rest: [x, y], holed: false, ran: i >= 4000 };
  }
  /** The putt from a swing: the drag sets the pace ("like N ft on flat ground", scale = the pad's 100%),
      the flick the line (a third as much as a full swing, putts being finer), plus a little noise. */
  function puttFromSwing(swing, scaleFt, gauss) {
    const ft = swing.power * scaleFt * (1 + 0.04 * gauss());
    const lineDeg = swing.startDeg * 0.35 + swing.curveDeg * 0.1 + 0.6 * gauss();
    return { ft, lineDeg };
  }
  /** The pad's 100% for a putt this long: about 1.5× the distance, in steps of 5 ft. */
  const puttScaleFt = distFt => Math.max(10, Math.min(90, Math.ceil(distFt * 1.5 / 5) * 5));

  /* ---------- scoring ---------- */
  /** Strokes on a sim hole: every swing, plus penalties. */
  const holeStrokes = h => h ? h.shots.length + h.shots.reduce((a, s) => a + (s.pen || 0), 0) : 0;

  /* ---------- randomness ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function gaussFrom(rng) {
    return () => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
  }

  return {
    YD, FT, BAG_ORDER, DEFAULT_BAG, WEDGES, MIN_LEARN, MAX_POWER, CUP_R, GIMME_M, LIE_ROLL,
    learnedBag, aimPoint, pickClub, simLie, nextShotFactor, swingFromGesture, powerCurve, simulateShot,
    decelFor, puttSpeed, rollBall, puttFromSwing, puttScaleFt, holeStrokes,
    yardsBetween, bearingOf, dest, lineDistance, frame, mulberry32, gaussFrom, median,
  };
});
