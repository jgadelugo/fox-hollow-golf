/* Play layer logic: pure functions, no DOM. Points are [lon, lat]; distances are yards. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.PlayLogic = f(); })(this, function () {
  "use strict";
  const YD = 0.9144;
  const R = 6371008.8;
  const M_PER_DEG = R * Math.PI / 180;
  const MODES = ["tee", "pin", "short", "green"];
  const LABELS = { tee: "Tee", pin: "To the pin", short: "Short game", green: "Green", done: "Done" };

  const isPt = p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]);
  const round = v => Math.round(v);

  // Local equirectangular frame in metres around a reference point.
  function frame(ref) {
    const kx = M_PER_DEG * Math.cos(ref[1] * Math.PI / 180);
    return {
      pt: p => [(p[0] - ref[0]) * kx, (p[1] - ref[1]) * M_PER_DEG],
    };
  }

  function polysOf(g) {
    if (!g) return [];
    return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  }
  function inRing(p, r) {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  // Polygons as arrays of rings in metre coordinates.
  function projPolys(geom, fr) {
    return polysOf(geom).map(rings => rings.map(r => r.map(fr.pt)));
  }
  function inPolys(p, polys) {
    return polys.some(rings => rings.length && inRing(p, rings[0]) && !rings.slice(1).some(h => inRing(p, h)));
  }
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /** Front / pin / back yardage to a green. */
  function greenDistances(from, pin, greenGeom) {
    if (!isPt(from) || !isPt(pin)) return { front: null, pin: null, back: null };
    const fr = frame(pin);
    const f = fr.pt(from), pn = fr.pt(pin);
    const pinM = dist(f, pn);
    const out = { front: null, pin: round(pinM / YD), back: null };
    const polys = projPolys(greenGeom, fr);
    if (!polys.length) return out;
    const inside = inPolys(f, polys);
    const dx = pn[0] - f[0], dy = pn[1] - f[1];
    const len = Math.hypot(dx, dy);
    let ts = [];
    const verts = [];
    for (const rings of polys) for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) verts.push(ring[i]);
      if (len > 0) {
        const ux = dx / len, uy = dy / len;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i], b = ring[(i + 1) % ring.length];
          const ex = b[0] - a[0], ey = b[1] - a[1];
          const den = ux * ey - uy * ex;
          if (Math.abs(den) < 1e-12) continue;
          const wx = a[0] - f[0], wy = a[1] - f[1];
          const t = (wx * ey - wy * ex) / den;
          const s = (wx * uy - wy * ux) / den;
          if (s >= 0 && s <= 1 && t >= 0) ts.push(t);
        }
      }
    }
    let front, back;
    if (ts.length) {
      front = Math.min(...ts); back = Math.max(...ts);
    } else if (len > 0) {
      const ux = dx / len, uy = dy / len;
      const proj = verts.map(v => (v[0] - f[0]) * ux + (v[1] - f[1]) * uy);
      front = Math.max(0, Math.min(...proj)); back = Math.max(0, Math.max(...proj));
    } else {
      const ds = verts.map(v => dist(v, f));
      front = Math.min(...ds); back = Math.max(...ds);
    }
    if (inside) front = 0;
    out.front = round(front / YD);
    out.back = round(back / YD);
    return out;
  }

  /** Yards from p to the nearest polygon edge; negative when inside. */
  function edgeDistance(p, geom) {
    if (!isPt(p) || !geom) return null;
    const fr = frame(p);
    const polys = projPolys(geom, fr);
    if (!polys.length) return null;
    const o = [0, 0];
    let best = Infinity;
    for (const rings of polys) for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        best = Math.min(best, segDist(o, ring[i], ring[(i + 1) % ring.length]));
      }
    }
    if (!isFinite(best)) return null;
    const d = round(best / YD);
    return inPolys(o, polys) ? -d : d;
  }

  // Points along polygon edges, at most `step` metres apart.
  function boundaryPoints(polys, step) {
    const pts = [];
    for (const rings of polys) for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const n = Math.max(1, Math.ceil(dist(a, b) / step));
        for (let k = 0; k < n; k++) pts.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
      }
    }
    return pts;
  }

  // Place p relative to the polyline: perpendicular distance to the line, signed offset
  // (left of play is positive), and arc-length position (extended past both ends).
  function onLine(p, line, cum) {
    let best = Infinity, bi = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const d = segDist(p, line[i], line[i + 1]);
      if (d < best) { best = d; bi = i; }
    }
    const a = line[bi], b = line[bi + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l; // metres along the segment
    if (bi > 0) t = Math.max(0, t);
    if (bi < line.length - 2) t = Math.min(l, t);
    const signed = (dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / l;
    return { d: best, s: cum[bi] + t, off: signed };
  }

  /** Bunkers and water close to the hole line and ahead of `from`. */
  function hazardsInPlay(from, holeLine, hazards, opts) {
    opts = opts || {};
    const max = opts.max == null ? 3 : opts.max;
    const corridor = (opts.corridor == null ? 30 : opts.corridor) * YD;
    const beyond = (opts.beyond == null ? 15 : opts.beyond) * YD;
    if (!isPt(from) || !Array.isArray(holeLine) || holeLine.length < 2 || !Array.isArray(hazards)) return [];
    if (!holeLine.every(isPt)) return [];
    const fr = frame(from);
    const f = [0, 0];
    const line = holeLine.map(fr.pt);
    const cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + dist(line[i - 1], line[i]));
    const total = cum[cum.length - 1];
    if (!(total > 0)) return [];
    const s0 = onLine(f, line, cum).s;
    const res = [];
    for (const h of hazards) {
      if (!h || !h.geom) continue;
      const polys = projPolys(h.geom, fr);
      if (!polys.length) continue;
      if (inPolys(f, polys)) continue;
      const pts = boundaryPoints(polys, 2);
      // the line itself may run through the hazard
      line.forEach(v => { if (inPolys(v, polys)) pts.push(v); });
      const cor = [];
      for (const p of pts) {
        const q = onLine(p, line, cum);
        if (q.d <= corridor) cor.push({ p, s: q.s, off: q.off });
      }
      if (!cor.length) continue;
      const maxS = Math.max(...cor.map(c => c.s)), minS = Math.min(...cor.map(c => c.s));
      if (!(maxS > s0) || !(minS < total + beyond)) continue;
      const ahead = cor.filter(c => c.s >= s0);
      const near = Math.min(...ahead.map(c => dist(c.p, f)));
      const far = Math.max(...cor.map(c => dist(c.p, f)));
      const reach = round(near / YD);
      if (reach < 5) continue;
      const offs = cor.map(c => c.off);
      const mean = offs.reduce((a, b) => a + b, 0) / offs.length;
      const straddle = Math.min(...offs) < -2 && Math.max(...offs) > 2;
      const side = straddle || Math.abs(mean) <= 8 * YD ? "C" : mean > 0 ? "L" : "R";
      res.push({ kind: h.kind, side, reach, carry: Math.max(reach, round(far / YD)) });
    }
    res.sort((a, b) => a.reach - b.reach || a.carry - b.carry);
    return res.slice(0, max);
  }

  /** Pick the play-screen mode from where the ball is. */
  function decideMode(s) {
    s = s || {};
    const picked = MODES.indexOf(s.override) >= 0;
    if (picked) return { mode: s.override, why: "you picked it" };
    if (s.finished) return { mode: "done", why: "hole finished" };
    const toPin = s.toPin == null ? null : s.toPin;
    const edge = s.toGreenEdge != null ? s.toGreenEdge : (toPin != null ? toPin - 10 : null);
    const lie = s.lie || null;
    const shots = s.shots || 0;
    if (edge != null && edge <= 0) return { mode: "green", why: "on the green" };
    if (s.prevMode === "green" && edge != null && edge <= 5) return { mode: "green", why: "on the green" };
    if (s.source === "shot" && lie && lie.k === "green" && lie.own) return { mode: "green", why: "your last shot is on the green" };
    if (shots === 0 && (s.source !== "gps" || (s.fromStart != null ? s.fromStart <= 40 : true))) {
      return { mode: "tee", why: "no shots yet" };
    }
    const lim = s.prevMode === "short" ? 45 : 40;
    if (edge != null && edge <= lim) return { mode: "short", why: "within 40 yds of the green" };
    if (lie && lie.k === "bunker" && toPin != null && toPin <= 60) return { mode: "short", why: "in a bunker near the green" };
    return { mode: "pin", why: "more than 40 yds from the green" };
  }

  return { MODES, LABELS, greenDistances, edgeDistance, hazardsInPlay, decideMode };
});
