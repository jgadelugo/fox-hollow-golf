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
      const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      // On the ball's own segment, walk on from the ball's spot on it, never back toward the tee.
      const t0 = i === k0 && L ? Math.max(0, Math.min(1, (-a[0] * dx - a[1] * dy) / (L * L))) : 0;
      const at = t => [a[0] + dx * t, a[1] + dy * t];
      if (Math.hypot(...at(t0)) >= want) return fr.ll(at(t0));
      if (Math.hypot(...at(1)) < want) continue;
      // The ball-to-point distance crosses `want` on this segment: solve |a + t(b-a)| = want exactly
      // (the later root: the segment enters the circle from inside at t0).
      const A = L * L, B = a[0] * dx + a[1] * dy, C = a[0] * a[0] + a[1] * a[1] - want * want;
      const t = L ? (-B + Math.sqrt(Math.max(0, B * B - A * C))) / A : 1;
      return fr.ll(at(Math.max(t0, Math.min(1, t))));
    }
    return pin;
  }

  /** The club to start with: the driver off a par 4 or 5 tee; otherwise the shortest club whose full swing
      reaches `toPin` (club up and swing easier, so the shot never needs an overswing). Never the driver off
      the ground. If no club reaches, the longest one allowed. `toPin` is the plays-like distance, with
      lie and wind already applied to each club's total. */
  function pickClub(bag, toPin, onTee, par) {
    if (onTee && par >= 4 && bag.Driver) return "Driver";
    const ok = BAG_ORDER.filter(c => bag[c] && (onTee || c !== "Driver"));       // longest first
    const reach = ok.filter(c => bag[c].total >= toPin);
    return reach.length ? reach[reach.length - 1] : ok[0];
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
  /** One short line on what the swing did: "Straight · 98%", "Started 4° left, curved right · 102%".
      Under 1.5° of start angle or curve is noise from the hand and reads as straight. */
  function swingWords(sw) {
    const side = d => d < 0 ? "left" : "right", st = Math.abs(sw.startDeg) >= 1.5 ? Math.round(Math.abs(sw.startDeg)) : 0, cu = Math.abs(sw.curveDeg) >= 1.5;
    const pct = Math.round(sw.power * 100) + "%";
    const parts = [];
    if (st) parts.push("Started " + st + "° " + side(sw.startDeg));
    if (cu) parts.push((parts.length ? "curved " : "Curved ") + side(sw.curveDeg));
    return (parts.length ? parts.join(", ") : "Straight") + " · " + pct;
  }
  /** Distance share and spread multiplier for a swing at this power. */
  function powerCurve(power) {
    if (power <= 1) return { dist: power, spread: 0.6 + 0.4 * power };
    return { dist: 1 + 0.4 * (power - 1), spread: 1 + 6 * (power - 1) };
  }

  /* ---------- a full or part swing ---------- */
  /** Hit a shot. lieAt(p) → {k, label}: what the ground is at p. Returns the flight and roll paths (ground
      track, [lon, lat]), where it landed and stopped, and any penalty:
      water: +1, dropped 2 yds back from where it went in, along the line it came in on (at the water's
      edge if that spot is wet or off the course, and where the shot was played from if the edge is too);
      off the course: +1 and the ball goes back to `from` (stroke and distance). */
  function simulateShot({ from, aimBrg, club, swing, factor = { dist: 1, spread: 1 }, lieAt, gauss, pin = null, wind = null, clubName = "", rand = Math.random }) {
    const pc = powerCurve(swing.power), spread = pc.spread * (factor.spread || 1);
    const full = club.total * pc.dist * (factor.dist || 1) * (1 + club.len * spread * gauss());
    // Wind (none: the multipliers are exactly 1 and the drift 0, so a calm day is the old result).
    const dry = full * club.cf;
    const we = wind && wind.mph > 0 ? windEffect({ ...wind, brg: aimBrg, club: clubName, carry: dry, u: wind.gust > wind.mph ? rand() : 0 }) : null;
    const carryYds = Math.max(1, dry * (we ? we.carryMul : 1));
    const driftM = we ? we.drift * YD : 0, rollMul = we ? we.rollMul : 1;
    const startDeg = swing.startDeg + club.side * spread * gauss();
    const curve = swing.curveDeg || 0;
    const fr = frame(from), C = carryYds * YD;
    const s0 = Math.sin((aimBrg + startDeg) * D2R), c0 = Math.cos((aimBrg + startDeg) * D2R);
    const lat = C * Math.sin(curve * D2R);                  // how far the curve moves it sideways by landing
    const rb = aimBrg * D2R;                                // wind drift is sideways to the aim line, building up late in the flight
    const at = t => { const along = C * t, side = lat * t * t, dr = driftM * t * t; return [along * s0 + side * c0 + dr * Math.cos(rb), along * c0 - side * s0 - dr * Math.sin(rb)]; };
    const N = Math.max(8, Math.min(60, Math.round(C / 4)));
    const flight = [];
    for (let i = 0; i <= N; i++) flight.push(fr.ll(at(i / N)));
    const land = flight[N];
    const res = { flight, roll: [land], land, rest: land, carryYds: Math.round(carryYds), penalty: 0, kind: "ok", holed: false, wind: we };
    const landLie = lieAt(land);
    res.landLie = landLie;
    if (pin && yardsBetween(land, pin) * YD < 0.054) { res.holed = true; res.rest = pin; res.restLie = landLie; return finish(res, from); }
    if (landLie.k === "water") return water(res, flight, lieAt, from);
    if (landLie.k === "off") return outOfBounds(res, from);
    // Roll on in the direction the ball was travelling when it came down.
    const a = fr.pt(flight[N - 1]), b = fr.pt(land), dir = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const rollM = club.total * (1 - club.cf) * pc.dist * (factor.dist || 1) * (LIE_ROLL[landLie.k] ?? 0.3) * rollMul * YD;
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
    // The edge can itself be water or off the course: then replay from where the shot was hit.
    if (lieAt(drop).k === "water" || lieAt(drop).k === "off") drop = from;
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
  /** The pad's 100% for a putt this long: one of a few fixed scales, so the same thumb pull is the same pace on every putt
      of that scale. The smallest scale the putt fits within 80% of (headroom to hit past the cup); the longest takes the rest. */
  const PUTT_SCALES = [10, 30, 60, 90];
  const puttScaleFt = distFt => PUTT_SCALES.find(s => distFt <= s * 0.8) || PUTT_SCALES[PUTT_SCALES.length - 1];

  /* ---------- scoring ---------- */
  /** Strokes on a sim hole: every swing, plus penalties. */
  const holeStrokes = h => h ? h.shots.length + h.shots.reduce((a, s) => a + (s.pen || 0), 0) : 0;

  /* ---------- your plan for tomorrow ---------- */
  /** Signed yards from the hole line to p, as you look down the hole from its tee: > 0 left, < 0 right.
      Measured against the nearest segment of the line, so a dogleg's corner is judged on its own leg. */
  function sideOfLine(p, line) {
    const fr = frame(p), pts = line.map(fr.pt);
    let best = Infinity, sign = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = segDistM([0, 0], a, b);
      if (d < best) { best = d; sign = Math.sign((b[0] - a[0]) * (0 - a[1]) - (b[1] - a[1]) * (0 - a[0])) || 0; }
    }
    return sign * best / YD;
  }
  /** Where the aim sits across the hole: within 4 yds of the line is the centre, up to 18 yds a half,
      farther than that "N yds left/right". Returns {side: "left" | "centre" | "right", yds, words}. */
  function aimSide(aim, line) {
    const s = sideOfLine(aim, line), a = Math.abs(s), side = a <= 4 ? "centre" : s > 0 ? "left" : "right";
    const words = side === "centre" ? "at the centre" : a <= 18 ? `at the ${side} half` : `${Math.round(a / 5) * 5} yds ${side}`;
    return { side, yds: Math.round(a), words };
  }
  /** What a tee shot plan leaves: yards to the pin from where the club's normal distance on the aim line
      finishes, rounded to 5 ("~150"). Under 10 yds reads as "pin high". */
  function planLeaves(from, aim, pin, totalYds) {
    const rest = dest(from, bearingOf(from, aim), totalYds * YD), left = yardsBetween(rest, pin);
    return left < 10 ? 0 : Math.round(left / 5) * 5;
  }
  /** The play screen's line for a saved plan: "Plan: 5W at the left half · leaves ~150". */
  function planText(plan, line) {
    if (!plan || !plan.club) return "";
    const side = plan.aim && line && line.length > 1 ? aimSide(plan.aim, line).words : plan.side || "";
    const leaves = plan.leaves == null ? "" : plan.leaves > 0 ? ` · leaves ~${plan.leaves}` : " · pin high";
    const w = plan.wind && plan.wind.mph > 0 ? ` · for ${Math.round(plan.wind.mph)} mph from the ${compassShort(plan.wind.from)}` : "";
    return `Plan: ${plan.club}${side ? " " + side : ""}${leaves}${w}`;
  }

  /* ---------- which club off the tee? ---------- */
  // Strokes to hole out, a rough amateur (about bogey golf) baseline: an estimate, not tour data.
  // Ground shots by yards from the pin on a good lie; putts by yards on the green.
  const FW_TABLE = [[0, 2.3], [10, 2.5], [20, 2.65], [40, 2.85], [60, 3.0], [80, 3.1], [100, 3.2], [120, 3.35], [140, 3.5], [160, 3.65],
    [180, 3.8], [200, 3.95], [220, 4.1], [250, 4.3], [300, 4.55], [350, 4.8], [400, 5.05], [450, 5.35], [500, 5.65], [550, 5.95], [600, 6.25]];
  const GREEN_TABLE = [[0, 1.0], [1, 1.1], [2, 1.4], [3, 1.6], [5, 1.8], [7, 1.9], [10, 2.0], [17, 2.2], [30, 2.4], [50, 2.6]];
  function interp(table, x) {
    if (x <= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      const [x1, y1] = table[i];
      if (x <= x1) { const [x0, y0] = table[i - 1]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
    }
    const [xa, ya] = table[table.length - 2], [xb, yb] = table[table.length - 1];
    return yb + (yb - ya) * (x - xb) / (xb - xa);                 // past the end: on at the last slope
  }
  /** Expected strokes to hole out from `yds` yards in lie `lieK` (green, fairway, tee, rough, bunker).
      Rough costs 0.12 to 0.35 of a stroke over the fairway, sand 0.45. A ball on another green plays
      like the fairway. Water and off course are penalties, scored by the caller. */
  function strokesToHoleOut(yds, lieK, own = true) {
    const d = Math.max(0, yds);
    if (lieK === "green" && own !== false) return interp(GREEN_TABLE, d);
    const fw = interp(FW_TABLE, d);
    if (lieK === "rough" || lieK === "off") return fw + Math.min(0.35, 0.12 + 0.0008 * d);
    if (lieK === "bunker") return fw + 0.45;
    return fw;
  }
  /** Two or three clubs worth comparing off a tee: the driver, the club you have picked, and the clubs
      closest to 25 and 50 yds shorter than the driver (never a wedge). */
  function teeCandidates(bag, picked) {
    const long = BAG_ORDER.filter(c => bag[c] && !WEDGES.includes(c));
    if (!bag.Driver) return long.slice(0, 3);
    const out = ["Driver"];
    if (picked && picked !== "Driver" && long.includes(picked)) out.push(picked);
    const near = yds => long.filter(c => !out.includes(c)).sort((a, b) => Math.abs(bag[a].total - yds) - Math.abs(bag[b].total - yds))[0];
    for (const off of [25, 50]) { if (out.length >= 3) break; const c = near(bag.Driver.total - off); if (c) out.push(c); }
    return out;
  }
  /** Play the tee shot n times with each club (full, straight swings with the club's own spread) and score
      where it finishes: 1 for the shot, any penalty, plus strokesToHoleOut from where it stopped (off the
      course: stroke and distance, so the tee again). clubs: [{club, spec, aimBrg}]. The same seed for every
      club, so they face the same swings. Returns [{club, avg, water, off, sand, rough, left}] in the given order. */
  function compareTeeClubs({ from, pin, clubs, lieAt, n = 500, seed = 1, wind = null }) {
    const swing = { power: 1, startDeg: 0, curveDeg: 0 }, fromTee = strokesToHoleOut(yardsBetween(from, pin), "tee");
    return clubs.map(({ club, spec, aimBrg }) => {
      const gauss = gaussFrom(mulberry32(seed)), rand = mulberry32(seed + 7);
      let sum = 0, water = 0, off = 0, sand = 0, rough = 0, left = 0;
      for (let i = 0; i < n; i++) {
        const r = simulateShot({ from, aimBrg, club: spec, swing, lieAt, gauss, pin, wind, clubName: club, rand });
        let s = 1 + r.penalty;
        if (r.kind === "off") { s += fromTee; off++; }
        else if (!r.holed) {
          const l = r.restLie || { k: "rough" }, y = yardsBetween(r.rest, pin);
          s += strokesToHoleOut(y, l.k, l.own); left += y;
          if (r.kind === "water") water++; else if (l.k === "bunker") sand++; else if (l.k === "rough") rough++;
        }
        sum += s;
      }
      const ok = n - off;
      return { club, avg: sum / n, water: water / n, off: off / n, sand: sand / n, rough: rough / n, left: ok ? left / ok : null };
    });
  }


  /* ---------- wind ---------- */
  // Weather services give the direction the wind blows FROM, and so does everything here (degrees clockwise from north).
  const COMPASS = ["north", "north-north-east", "north-east", "east-north-east", "east", "east-south-east", "south-east", "south-south-east",
    "south", "south-south-west", "south-west", "west-south-west", "west", "west-north-west", "north-west", "north-north-west"];
  const COMPASS_SHORT = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const compassIdx = deg => Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  const compassName = deg => COMPASS[compassIdx(deg)];
  const compassShort = deg => COMPASS_SHORT[compassIdx(deg)];
  const EXPOSURE = 0.75;               // the forecast is 10 m up in the open; a golfer feels about this much of it
  const MIN_PER_HOLE = 13;
  const HEAD_CARRY = 0.01, TAIL_CARRY = 0.005, TAIL_ROLL = 0.01, DRIFT_PER_MPH = 1;   // per mph; drift: yds per 100 yds of carry
  const DRIFT_CLUB = { Driver: 1.15, PW: 1.2, GW: 1.2, SW: 1.2, LW: 1.2 };            // the driver, and high wedge shots, drift more

  /** What a wind does to one shot. wind: {mph, from, gust}; brg: the shot's own line (ball → aim), not the hole's;
      carry: yards the club would carry in calm air; u (0..1): how far from the steady speed to the gust speed this
      shot's wind is. Returns {mph (used), head (mph, > 0 into the face), cross (mph, > 0 from the right), carryMul,
      rollMul, drift (yds, > 0 to the right)}. No wind on putts. */
  function windEffect({ mph = 0, from = 0, gust = null, brg = 0, club = "", carry = 150, u = 0 } = {}) {
    const calm = { mph: 0, head: 0, cross: 0, carryMul: 1, rollMul: 1, drift: 0 };
    if (club === "Putter" || !(mph > 0)) return calm;
    const speed = gust > mph ? mph + (gust - mph) * Math.max(0, Math.min(1, u)) : mph;
    const rel = (from - brg) * D2R, head = speed * Math.cos(rel), cross = speed * Math.sin(rel);
    const carryMul = head >= 0 ? Math.max(0.5, 1 - HEAD_CARRY * head) : 1 + TAIL_CARRY * -head;
    const rollMul = head >= 0 ? Math.max(0.5, 1 - HEAD_CARRY * head) : 1 + TAIL_ROLL * -head;
    const drift = -cross * DRIFT_PER_MPH * (carry * carryMul / 100) * (DRIFT_CLUB[club] || 1) + 0;
    return { mph: speed, head, cross, carryMul, rollMul, drift };
  }
  /** The share of a club's calm-air distance it goes in this wind (carry and roll together). */
  const windTotalMul = (we, cf = 0.94) => cf * we.carryMul + (1 - cf) * we.rollMul;
  /** A distance as it plays in the wind: yards of calm air that feel like `yds` (a 7-iron's carry/roll split). */
  function playsLike(yds, wind, brg) {
    if (!wind || !(wind.mph > 0)) return yds;
    return yds / windTotalMul(windEffect({ ...wind, brg, club: "7i", carry: yds }));
  }
  /** The wind in words relative to a shot line: "Into 15, off the right". Empty when it hardly matters (< 2 mph either way). */
  function windWords(we) {
    if (!we || !(we.mph > 0)) return "";
    const h = Math.round(Math.abs(we.head)), c = Math.round(Math.abs(we.cross)), out = [];
    if (h >= 2) out.push(we.head > 0 ? "Into " + h : "Down " + h);
    if (c >= 2) out.push(out.length ? `off the ${we.cross > 0 ? "right" : "left"}` : `Across ${c}, off the ${we.cross > 0 ? "right" : "left"}`);
    return out.join(", ") || "Light wind";
  }
  /** "Into 15, off the right: plays 168, take 5i, aim 12 yds right". wind: one hole's wind; from, aim, toPin: points and yards;
      take: the club chosen; drift: yards to aim into the wind (+ right) if the caller has worked it out. */
  function caddyWindLine({ wind, from, aim, yds, take, drift }) {
    if (!wind || !(wind.mph > 0)) return "";
    const brg = bearingOf(from, aim), we = windEffect({ ...wind, brg, club: take || "7i", carry: yds });
    const w = windWords(we);
    if (!w || w === "Light wind") return w ? `Wind ${Math.round(wind.mph)} mph: hardly matters` : "";
    const plays = Math.round(playsLike(yds, wind, brg)), parts = [];
    if (Math.abs(plays - yds) >= 2) parts.push(`plays ${plays}`);
    if (take) parts.push(`take ${take}`);
    const dr = drift == null ? we.drift : drift;
    if (Math.abs(dr) >= 3) parts.push(`aim ${Math.round(Math.abs(dr))} yds ${dr < 0 ? "right" : "left"}`);
    return w + (parts.length ? ": " + parts.join(", ") : "");
  }
  /** The forecast hour a hole is played in. hours: [{time: "YYYY-MM-DDTHH:MM" (local), mph, from, gust}]; tee: "HH:MM". Hole n starts
      13 minutes a hole after the tee time; the nearest hour of the forecast is used. */
  function holeWind(hours, tee, n, perHole = MIN_PER_HOLE) {
    if (!hours || !hours.length) return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(tee || "") || [0, "8", "00"];
    const day = hours[0].time.slice(0, 10), want = (+m[1]) * 60 + (+m[2]) + (n - 1) * perHole;
    let best = null, bd = Infinity;
    hours.forEach(h => {
      if (h.time.slice(0, 10) !== day) return;
      const d = Math.abs((+h.time.slice(11, 13)) * 60 + (+h.time.slice(14, 16)) - want);
      if (d < bd) { bd = d; best = h; }
    });
    return best;
  }
  /** Open-Meteo's hourly answer → [{time, mph, from, gust}] (mph, local time). */
  function parseForecast(json) {
    const h = json && json.hourly;
    if (!h || !Array.isArray(h.time)) return [];
    return h.time.map((t, i) => ({ time: t, mph: Math.round(h.wind_speed_10m[i] * 10) / 10, from: Math.round(h.wind_direction_10m[i]), gust: Math.round(h.wind_gusts_10m[i] * 10) / 10 }))
      .filter(x => Number.isFinite(x.mph) && Number.isFinite(x.from));
  }
  /** The wind for hole n from the saved wind state (see sim.js): {mph, gust, from, rawMph, rawGust, expo, src, time} playing at
      the exposure share of the forecast, or null on a calm day. forecastDay: only a forecast for that day counts (the play screen). */
  function windForHole(ws, n, forecastDay = null) {
    if (!ws) return null;
    const expo = ws.expo > 0 && ws.expo <= 1.5 ? ws.expo : EXPOSURE;
    let raw = null, src = "";
    const fc = ws.forecasts && ws.forecasts[forecastDay || ws.date];
    if (forecastDay || ws.mode === "forecast") { if (fc && fc.hours) { raw = holeWind(fc.hours, ws.tee, n); src = "forecast"; } }
    else if (ws.mode === "manual" && ws.manual) { raw = ws.manual; src = "typed"; }
    if (!raw || !(raw.mph * expo >= 0.5)) return null;      // under half a mph is calm
    const rg = raw.gust > raw.mph ? raw.gust : null;
    return { mph: raw.mph * expo, gust: rg ? rg * expo : null, from: raw.from, rawMph: raw.mph, rawGust: rg, expo, src, time: raw.time || null };
  }

  /* ---------- randomness ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  /** The words by the ball where a shot stopped. o: {putt, kind ("ok"|"water"|"off"), holed, ace, gimme, pickedUp, pickup,
      club, carry, total, lie, ftLeft, ran, wind, swing (a line from swingWords)}. Returns {text, pen}: pen is true when the result cost a stroke. */
  function shotLabel(o) {
    if (o.pickedUp) return { text: "Picked up at " + o.pickup, pen: false };
    if (o.holed) return { text: o.ace ? "Hole in one!" : "In the hole!", pen: false };
    if (o.gimme) return { text: "Inside 2 ft: that's good", pen: false };
    if (o.kind === "water") return { text: "Water! +1 stroke, dropped where it went in", pen: true };
    if (o.kind === "off") return { text: "Off the course! +1 stroke, play again from the same spot", pen: true };
    if (o.putt) return { text: o.lie === "Green" ? o.ftLeft + " ft left" + (o.ran ? " · it kept running" : "") : "Off the green · " + o.lie, pen: false };
    let t = o.club + " · " + o.carry + " carry · " + o.total + " · " + o.lie;
    if (o.swing) return { text: t + "\n" + o.swing + (o.wind ? " · " + o.wind : ""), pen: false };   // the swing line second: two lines in all
    if (o.wind) t += " · " + o.wind;
    return { text: t, pen: false };
  }

  function gaussFrom(rng) {
    return () => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
  }

  return {
    YD, FT, BAG_ORDER, DEFAULT_BAG, WEDGES, MIN_LEARN, MAX_POWER, CUP_R, GIMME_M, LIE_ROLL,
    learnedBag, aimPoint, pickClub, simLie, nextShotFactor, swingFromGesture, swingWords, powerCurve, simulateShot,
    decelFor, puttSpeed, rollBall, puttFromSwing, puttScaleFt, PUTT_SCALES, holeStrokes,
    windEffect, windTotalMul, playsLike, windWords, caddyWindLine, holeWind, parseForecast, windForHole,
    compassName, compassShort, EXPOSURE, MIN_PER_HOLE,
    sideOfLine, aimSide, planLeaves, planText, strokesToHoleOut, teeCandidates, compareTeeClubs,
    shotLabel, yardsBetween, bearingOf, dest, lineDistance, frame, mulberry32, gaussFrom, median,
  };
});
