// Tests for the night-before practice round model: node --test tests/sim-logic.test.js
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const S = require("../sim-logic.js");

global.window = {};
require("../courses/index.js");
const LIST = window.COURSE_LIST;
// Every built course, so nothing here only holds at Fox Hollow.
const COURSES = LIST.map(c => {
  const f = path.join(__dirname, "..", c.files[0]);
  delete require.cache[require.resolve(f)];
  require(f);
  return { id: c.id, course: window.COURSE };
});

/* A lie lookup like the page's lieAt, from a course's polygons. */
function inRing(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const polys = g => g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
const inGeom = (p, g) => polys(g).some(rs => inRing(p, rs[0]) && !rs.slice(1).some(h => inRing(p, h)));
function lieFor(course) {
  const fs = course.features.features.filter(f => /Polygon/.test(f.geometry.type));
  const of = k => fs.filter(f => f.properties.kind === k);
  const hit = (p, k) => of(k).some(f => inGeom(p, f.geometry));
  const boundary = of("course")[0];
  return p => {
    if (hit(p, "green")) return { k: "green", label: "Green" };
    if (hit(p, "bunker")) return { k: "bunker", label: "Bunker" };
    if (hit(p, "water")) return { k: "water", label: "Water" };
    if (hit(p, "fairway")) return { k: "fairway", label: "Fairway" };
    if (boundary && !inGeom(p, boundary.geometry)) return { k: "off", label: "Off course" };
    return { k: "rough", label: "Rough" };
  };
}
const zero = () => 0;
const straight = (power = 1) => ({ power, startDeg: 0, curveDeg: 0 });
const ringCentroid = g => {
  const r = polys(g)[0][0];
  return [r.reduce((a, c) => a + c[0], 0) / r.length, r.reduce((a, c) => a + c[1], 0) / r.length];
};

test("a full, straight 7-iron flies its carry on the aim line and rolls on the fairway", () => {
  const from = [-74.70, 40.62], lie = () => ({ k: "fairway", label: "Fairway" });
  const club = S.DEFAULT_BAG["7i"];
  const r = S.simulateShot({ from, aimBrg: 30, club, swing: straight(), lieAt: lie, gauss: zero });
  assert.strictEqual(r.carryYds, Math.round(145 * club.cf));
  assert.ok(Math.abs(S.yardsBetween(from, r.land) - 145 * club.cf) < 0.5);
  assert.ok(Math.abs(S.bearingOf(from, r.land) - 30) < 0.1, "on the aim line");
  assert.ok(Math.abs(r.totalYds - 145) <= 2, `total ${r.totalYds}`);
  assert.strictEqual(r.penalty, 0);
});

test("swings land within the club's spread, and an overswing goes farther but spreads more", () => {
  const from = [-74.70, 40.62], lie = () => ({ k: "fairway", label: "Fairway" }), club = S.DEFAULT_BAG["7i"];
  const run = power => {
    const g = S.gaussFrom(S.mulberry32(7)), d = [], side = [];
    for (let i = 0; i < 600; i++) {
      const r = S.simulateShot({ from, aimBrg: 0, club, swing: straight(power), lieAt: lie, gauss: g });
      d.push(r.totalYds); side.push(Math.abs(S.bearingOf(from, r.land) > 180 ? S.bearingOf(from, r.land) - 360 : S.bearingOf(from, r.land)));
    }
    return { mean: d.reduce((a, b) => a + b) / d.length, side: side.reduce((a, b) => a + b) / side.length };
  };
  const full = run(1), over = run(1.15);
  assert.ok(Math.abs(full.mean - 145) < 3, `full mean ${full.mean}`);
  assert.ok(over.mean > full.mean + 3, `overswing mean ${over.mean} vs ${full.mean}`);
  assert.ok(over.side > full.side * 1.5, `overswing side ${over.side} vs ${full.side}`);
});

test("a curving swing moves the ball the way it curves", () => {
  const from = [-74.70, 40.62], lie = () => ({ k: "fairway", label: "Fairway" });
  const r = S.simulateShot({ from, aimBrg: 0, club: S.DEFAULT_BAG.Driver, swing: { power: 1, startDeg: 0, curveDeg: 8 }, lieAt: lie, gauss: zero });
  const b = S.bearingOf(from, r.land);
  assert.ok(b > 2 && b < 10, `bearing ${b}`);
});

test("water: +1 and a drop outside the water, back along the line it came in on", () => {
  // Synthetic: water from 140 to 160 yds north of the tee.
  const from = [-74.70, 40.62], north = p => S.yardsBetween(from, [from[0], p[1]]) * Math.sign(p[1] - from[1]);
  const lie = p => { const y = north(p); return y > 140 && y < 160 ? { k: "water", label: "Water" } : { k: "fairway", label: "Fairway" }; };
  const club = { total: 150, cf: 1, side: 0, len: 0 };
  const r = S.simulateShot({ from, aimBrg: 0, club, swing: straight(), lieAt: lie, gauss: zero });
  assert.strictEqual(r.kind, "water"); assert.strictEqual(r.penalty, 1);
  assert.notStrictEqual(r.restLie.k, "water");
  const y = north(r.rest);
  assert.ok(y > 137.5 && y <= 138.1, `drop at ${y} yds`);
});

test("water on a real course: a shot into a pond is dropped outside it", () => {
  for (const { id, course } of COURSES) {
    const lie = lieFor(course);
    const ponds = course.features.features.filter(f => f.properties.kind === "water" && /Polygon/.test(f.geometry.type));
    if (!ponds.length) continue;
    let tried = 0;
    for (const pond of ponds) {
      const c = ringCentroid(pond.geometry);
      if (lie(c).k !== "water") continue;                       // an odd-shaped pond whose middle is dry
      for (const brg of [0, 90, 180, 270]) {
        const from = S.dest(c, brg, 120 * S.YD);
        if (lie(from).k === "water" || lie(from).k === "off") continue;
        // A no-roll club that flies exactly to the pond's middle.
        const r = S.simulateShot({ from, aimBrg: S.bearingOf(from, c), club: { total: S.yardsBetween(from, c), cf: 1, side: 0, len: 0 }, swing: straight(), lieAt: lie, gauss: zero });
        assert.strictEqual(r.kind, "water", id); assert.strictEqual(r.penalty, 1, id);
        assert.notStrictEqual(lie(r.rest).k, "water", `${id}: drop is dry`);
        assert.ok(S.yardsBetween(from, r.rest) < 120, `${id}: dropped between the shot and the pond`);
        tried++;
      }
    }
    assert.ok(tried >= 1, `${id}: no pond could be tried`);
  }
});

test("off the course: +1 and the ball goes back to where it was hit", () => {
  const from = [-74.70, 40.62];
  const lie = p => (p[0] > from[0] + 0.0008 ? { k: "off", label: "Off course" } : { k: "rough", label: "Rough" });
  const r = S.simulateShot({ from, aimBrg: 90, club: S.DEFAULT_BAG.Driver, swing: straight(), lieAt: lie, gauss: zero });
  assert.strictEqual(r.kind, "off"); assert.strictEqual(r.penalty, 1);
  assert.deepStrictEqual(r.rest, from);
});

test("a roll that reaches a bunker stops in it", () => {
  const from = [-74.70, 40.62], club = S.DEFAULT_BAG.Driver, carry = club.total * club.cf;
  const lie = p => { const y = S.yardsBetween(from, p); return y > carry + 5 && y < carry + 12 ? { k: "bunker", label: "Bunker" } : { k: "fairway", label: "Fairway" }; };
  const r = S.simulateShot({ from, aimBrg: 0, club, swing: straight(), lieAt: lie, gauss: zero });
  assert.strictEqual(r.restLie.k, "bunker");
  const y = S.yardsBetween(from, r.rest);
  assert.ok(y > carry + 5 && y < carry + 7, `stopped at ${y}`);
});

test("a ball that rolls over the cup slowly drops", () => {
  const from = [-74.70, 40.62], club = S.DEFAULT_BAG.PW;     // carry 110.4, then 2.8 yds of roll on a green
  const pin = S.dest(from, 0, (club.total * club.cf + 2) * S.YD);
  const lie = () => ({ k: "green", label: "Green" });
  const r = S.simulateShot({ from, aimBrg: 0, club, swing: straight(), lieAt: lie, gauss: zero, pin });
  assert.strictEqual(r.holed, true);
});

test("unmapped fairway: on a hole with no fairway, ground near the hole line plays as fairway", () => {
  const hole = { par: 4, line: [[-74.70, 40.62], [-74.70, 40.624]] };
  const rough = { k: "rough", label: "Rough" };
  const near = [-74.7001, 40.622], far = [-74.703, 40.622];
  assert.strictEqual(S.simLie(rough, near, hole, false).k, "fairway");
  assert.strictEqual(S.simLie(rough, near, hole, false).unmapped, true);
  assert.strictEqual(S.simLie(rough, far, hole, false).k, "rough");
  assert.strictEqual(S.simLie(rough, near, hole, true).k, "rough", "a hole with a mapped fairway keeps the real lie");
  assert.strictEqual(S.simLie({ k: "rough", label: "Tee box" }, near, hole, false).label, "Tee box");
  assert.strictEqual(S.simLie(rough, near, { ...hole, par: 3 }, false).k, "rough");
});

test("learnedBag: your median from 3 clean shots, from any course; penalties and the putter don't count", () => {
  const shots = [
    { club: "7i", yds: 150, course: "fox-hollow" }, { club: "7i", yds: 160, course: "spooky-brook" }, { club: "7i", yds: 155, course: "fox-hollow" },
    { club: "7i", yds: 60, pen: 1 },
    { club: "Driver", yds: 250 }, { club: "Driver", yds: 240 },
    { club: "Putter", yds: 10 }, { club: "Putter", yds: 12 }, { club: "Putter", yds: 9 },
    { club: "", yds: 100 }, { club: "9i", yds: 0 },
  ];
  const b = S.learnedBag(shots);
  assert.strictEqual(b["7i"].total, 155); assert.strictEqual(b["7i"].learned, true); assert.strictEqual(b["7i"].n, 3);
  assert.ok(b["7i"].len >= 0.03 && b["7i"].len <= 0.15);
  assert.strictEqual(b.Driver.total, 230); assert.strictEqual(b.Driver.learned, false); assert.strictEqual(b.Driver.n, 2);
  assert.ok(!b.Putter);
  assert.deepStrictEqual(Object.keys(b), Object.keys(S.DEFAULT_BAG));
});

test("swingFromGesture: straight, leaning, too short, overswing", () => {
  const s = S.swingFromGesture({ pull: 120, maxPull: 120, dx: 2, dy: -150 });
  assert.strictEqual(s.power, 1); assert.strictEqual(s.startDeg, 0); assert.strictEqual(s.curveDeg, 0);
  const r = S.swingFromGesture({ pull: 60, maxPull: 120, dx: 40, dy: -150 });
  assert.ok(r.startDeg > 0, "leans right"); assert.strictEqual(r.power, 0.5);
  const l = S.swingFromGesture({ pull: 60, maxPull: 120, dx: -40, dy: -150 });
  assert.ok(l.startDeg < 0, "leans left");
  assert.strictEqual(S.swingFromGesture({ pull: 100, maxPull: 120, dx: 0, dy: -20 }), null, "no flick, no swing");
  assert.strictEqual(S.swingFromGesture({ pull: 2, maxPull: 120, dx: 0, dy: -150 }), null, "no backswing, no swing");
  const o = S.swingFromGesture({ pull: 200, maxPull: 120, dx: 0, dy: -150 });
  assert.strictEqual(o.power, S.MAX_POWER); assert.strictEqual(o.overswing, true);
  const c = S.swingFromGesture({ pull: 120, maxPull: 120, dx: 0, dy: -150, wander: 30 });
  assert.ok(c.curveDeg > 0, "a flick bowed right curves right");
});

test("every course: tee aim sits on the hole, the driver goes off par 4/5 tees, the par-3 club doesn't fly the green", () => {
  for (const { id, course } of COURSES) {
    for (const h of course.holes) {
      const tee = h.line[0], pin = h.line.at(-1), toPin = S.yardsBetween(tee, pin);
      const club = S.pickClub(S.DEFAULT_BAG, toPin, true, h.par);
      if (h.par >= 4) assert.strictEqual(club, "Driver", `${id} ${h.number}`);
      else assert.ok(S.DEFAULT_BAG[club].total >= toPin || club === "3W", `${id} ${h.number}: ${club} for ${toPin}`);   // reaches at a full swing (3W: nothing does)
      const yds = S.DEFAULT_BAG[club].total, aim = S.aimPoint(tee, h.line, pin, yds);
      assert.ok(S.lineDistance(aim, h.line) < 1, `${id} ${h.number}: aim on the hole line`);
      const d = S.yardsBetween(tee, aim);
      assert.ok(Math.abs(d - Math.min(yds, toPin)) < 3, `${id} ${h.number}: aim ${d} for ${yds} (pin ${toPin})`);
    }
  }
});

test("every course: from the middle of a hole, the aim goes on toward the pin, never back toward the tee", () => {
  for (const { id, course } of COURSES) {
    for (const h of course.holes) {
      if (h.par < 4) continue;
      const tee = h.line[0], pin = h.line.at(-1), toPin = S.yardsBetween(tee, pin);
      // A ball on the hole line, 60% of the way there (by the tee shot's aim), a little off to one side.
      const mid = S.aimPoint(tee, h.line, pin, toPin * 0.6), ball = S.dest(mid, 90, 8);
      const left = S.yardsBetween(ball, pin);
      for (const yds of [40, 80, left - 10]) {
        if (yds <= 0) continue;
        const aim = S.aimPoint(ball, h.line, pin, yds);
        assert.ok(S.yardsBetween(aim, pin) < left, `${id} ${h.number}: aim for ${yds} goes back (${S.yardsBetween(aim, pin)} to pin vs ${left})`);
        assert.ok(Math.abs(S.yardsBetween(ball, aim) - yds) < 3, `${id} ${h.number}: aim ${S.yardsBetween(ball, aim)} for ${yds}`);
      }
    }
  }
});

test("aimPoint: the default target is exactly the club's distance away, on every course and a dogleg", () => {
  const clubs = ["Driver", "3W", "5i", "7i", "PW", "SW"];
  for (const { id, course } of COURSES) {
    for (const h of course.holes) {
      const tee = h.line[0], pin = h.line.at(-1), toPin = S.yardsBetween(tee, pin);
      for (const c of clubs) {
        const yds = S.DEFAULT_BAG[c].total;
        if (yds >= toPin) continue;                               // the pin itself is the target then
        const d = S.yardsBetween(tee, S.aimPoint(tee, h.line, pin, yds));
        assert.ok(Math.abs(d - yds) <= 0.5, `${id} ${h.number} ${c}: target ${d.toFixed(2)} for ${yds}`);
      }
    }
  }
  // A dogleg: 150 yds north, then 150 yds east. A 200-yd shot aims at the point 200 yds away on the second leg.
  const o = [-74.70, 40.62], corner = S.dest(o, 0, 150 * S.YD), end = S.dest(corner, 90, 150 * S.YD);
  for (const yds of [100, 149, 151, 200, 210]) {
    const d = S.yardsBetween(o, S.aimPoint(o, [o, corner, end], end, yds));
    assert.ok(Math.abs(d - yds) <= 0.5, `dogleg: ${d.toFixed(2)} for ${yds}`);
  }
});

test("pickClub: the shortest club that reaches at a full swing, never needing an overswing", () => {
  const bag = { Driver: { total: 230 }, "7i": { total: 145 }, PW: { total: 115 }, GW: { total: 100 }, SW: { total: 85 }, LW: { total: 65 } };
  assert.strictEqual(S.pickClub(bag, 89, false, 4), "GW");        // not SW at 105%
  assert.strictEqual(S.pickClub(bag, 85, false, 4), "SW");        // exactly its full distance
  assert.strictEqual(S.pickClub(bag, 100, false, 4), "GW");
  assert.strictEqual(S.pickClub(bag, 116, false, 4), "7i");
  assert.strictEqual(S.pickClub(bag, 400, false, 5), "7i");       // nothing reaches: the longest, never the driver
  assert.strictEqual(S.pickClub(bag, 400, true, 5), "Driver");
  assert.strictEqual(S.pickClub(bag, 90, true, 3), "GW");
  for (let d = 5; d <= 230; d += 3) {
    const c = S.pickClub(S.DEFAULT_BAG, d, false, 4);
    assert.notStrictEqual(c, "Driver");
    assert.ok(S.DEFAULT_BAG[c].total >= d || c === "3W", `${c} for ${d}`);
  }
});

test("water: a drop is never in water or off the course, even when the water's edge is off the course", () => {
  // Water 140-160 yds north; the ground 130-160 yds north (the edge and the 2-yd drop) is off the course.
  const from = [-74.70, 40.62], north = p => S.yardsBetween(from, [from[0], p[1]]) * Math.sign(p[1] - from[1]);
  const lie = p => { const y = north(p); return y > 140 && y < 160 ? { k: "water", label: "Water" } : y > 130 && y <= 140 ? { k: "off", label: "Off course" } : { k: "fairway", label: "Fairway" }; };
  const r = S.simulateShot({ from, aimBrg: 0, club: { total: 150, cf: 1, side: 0, len: 0 }, swing: straight(), lieAt: lie, gauss: zero });
  assert.strictEqual(r.kind, "water"); assert.strictEqual(r.penalty, 1);
  assert.ok(r.restLie && r.restLie.k !== "water" && r.restLie.k !== "off", `rests ${r.restLie && r.restLie.k}`);
  assert.ok(S.yardsBetween(from, r.rest) < 0.5, "dropped where the shot was played from");
});

test("putting: a straight putt at the right pace drops, a firm one lips past, a short one stops short", () => {
  const decel = S.decelFor(10), flat = () => [0, 0], D = 3;        // 3 m (about 10 ft)
  const go = ft => S.rollBall({ grad: flat, hx: D, hy: 0, th: 0, v: S.puttSpeed(ft, decel), decel });
  assert.strictEqual(go(D / S.FT + 1.5).holed, true);
  assert.strictEqual(go(D / S.FT + 40).holed, false);
  const short = go(D / S.FT - 2);
  assert.strictEqual(short.holed, false); assert.ok(short.rest[0] < D && short.rest[0] > D - 1);
  // A putt on a side slope breaks downhill: aimed straight, it misses on the low side.
  const side = S.rollBall({ grad: () => [0, 0.02], hx: D, hy: 0, th: 0, v: S.puttSpeed(D / S.FT + 1.5, decel), decel });
  assert.strictEqual(side.holed, false); assert.ok(side.rest[1] < 0, "broke downhill (south)");
});

test("puttScaleFt and puttFromSwing", () => {
  assert.strictEqual(S.puttScaleFt(2), 10);
  assert.strictEqual(S.puttScaleFt(20), 30);
  assert.strictEqual(S.puttScaleFt(200), 90);
  // Fixed scales, with a boundary at 80% of each (headroom to hit past the cup).
  assert.deepStrictEqual(S.PUTT_SCALES, [10, 30, 60, 90]);
  assert.strictEqual(S.puttScaleFt(8), 10); assert.strictEqual(S.puttScaleFt(8.1), 30);
  assert.strictEqual(S.puttScaleFt(24), 30); assert.strictEqual(S.puttScaleFt(24.1), 60);
  assert.strictEqual(S.puttScaleFt(48), 60); assert.strictEqual(S.puttScaleFt(48.1), 90);
  // A read that plays longer than the putt picks the scale from the plays-like distance.
  assert.strictEqual(S.puttScaleFt(Math.max(13, 22)), 30); assert.strictEqual(S.puttScaleFt(Math.max(7, 9)), 30);
  // The pad never needs more than 100% for a putt it can cover, and the same distance always gets the same scale.
  for (let d = 1; d <= 90; d += 0.5) assert.ok(d <= S.puttScaleFt(d), "needs past 100% at " + d + " ft");
  for (let d = 1; d <= 70; d += 0.5) assert.ok(d / S.puttScaleFt(d) <= 0.8 + 1e-9);
  const p = S.puttFromSwing({ power: 0.5, startDeg: 6, curveDeg: 0 }, 30, zero);
  assert.strictEqual(p.ft, 15); assert.ok(Math.abs(p.lineDeg - 2.1) < 1e-9);
});

test("pickClub: the driver only off the tee; short of every club, the lob wedge", () => {   // (rule changed: shortest club that reaches)
  assert.strictEqual(S.pickClub(S.DEFAULT_BAG, 263, false, 5), "3W");
  assert.strictEqual(S.pickClub(S.DEFAULT_BAG, 263, true, 3), "Driver");
  assert.strictEqual(S.pickClub(S.DEFAULT_BAG, 140, false, 4), "7i");
  assert.strictEqual(S.pickClub(S.DEFAULT_BAG, 20, false, 4), "LW");
});

test("nextShotFactor and holeStrokes", () => {
  assert.strictEqual(S.nextShotFactor("rough", "7i", 150).dist, 0.9);
  assert.strictEqual(S.nextShotFactor("bunker", "SW", 30).dist, 1);
  assert.strictEqual(S.nextShotFactor("bunker", "7i", 150).dist, 0.75);
  assert.strictEqual(S.nextShotFactor("fairway", "7i", 150).dist, 1);
  assert.strictEqual(S.holeStrokes({ shots: [{ pen: 0 }, { pen: 1 }, {}] }), 4);
  assert.strictEqual(S.holeStrokes(null), 0);
});

/* ---------- Phase 2: your plan for tomorrow, and which club off the tee ---------- */

test("aimSide: left, centre and right of the hole line, as you look down the hole", () => {
  const line = [[-74.70, 40.62], [-74.70, 40.624]];               // a hole playing due north
  const mid = [-74.70, 40.622];
  assert.strictEqual(S.aimSide(mid, line).side, "centre");
  assert.strictEqual(S.aimSide(S.dest(mid, 270, 10 * S.YD), line).side, "left");
  assert.strictEqual(S.aimSide(S.dest(mid, 270, 10 * S.YD), line).words, "at the left half");
  assert.strictEqual(S.aimSide(S.dest(mid, 90, 10 * S.YD), line).words, "at the right half");
  assert.strictEqual(S.aimSide(S.dest(mid, 90, 31 * S.YD), line).words, "30 yds right");
  // A hole playing south: west is now on your right.
  assert.strictEqual(S.aimSide(S.dest(mid, 270, 10 * S.YD), [...line].reverse()).side, "right");
});

test("every course: a plan aimed off the hole line reads as that side, and leaves what the club doesn't cover", () => {
  for (const { id, course } of COURSES) {
    for (const h of course.holes) {
      if (h.par < 4) continue;
      const tee = h.line[0], pin = h.line.at(-1), on = S.aimPoint(tee, h.line, pin, 200), brg = S.bearingOf(tee, on);
      assert.strictEqual(S.aimSide(on, h.line).side, "centre", `${id} ${h.number}`);
      // 12 yds square to the line of play, to the left (brg - 90) and to the right (brg + 90).
      assert.strictEqual(S.aimSide(S.dest(on, brg - 90, 12 * S.YD), h.line).side, "left", `${id} ${h.number}: left`);
      assert.strictEqual(S.aimSide(S.dest(on, brg + 90, 12 * S.YD), h.line).side, "right", `${id} ${h.number}: right`);
      const left = S.planLeaves(tee, on, pin, 200);
      const real = S.yardsBetween(S.dest(tee, brg, 200 * S.YD), pin);       // where 200 yds on that line finishes
      assert.ok(left % 5 === 0 && Math.abs(left - real) <= 2.5, `${id} ${h.number}: leaves ${left} for ${real}`);
      const t = S.planText({ club: "5W", aim: S.dest(on, brg - 90, 12 * S.YD), leaves: left }, h.line);
      assert.strictEqual(t, `Plan: 5W at the left half · leaves ~${left}`, `${id} ${h.number}`);
    }
  }
  assert.strictEqual(S.planText(null, []), "");
  assert.strictEqual(S.planText({ club: "7i", side: "at the centre", leaves: 0 }), "Plan: 7i at the centre · pin high");
});

test("strokesToHoleOut: worse farther away, and worse from worse lies", () => {
  for (const k of ["green", "fairway", "rough", "bunker"]) {
    let prev = -Infinity;
    for (let y = 0; y <= 650; y += 5) {
      const v = S.strokesToHoleOut(y, k);
      assert.ok(v >= prev, `${k}: ${y} yds ${v} < ${prev}`); prev = v;
    }
  }
  assert.ok(S.strokesToHoleOut(300, "fairway") > S.strokesToHoleOut(150, "fairway"));
  for (const y of [5, 20, 60, 150, 250, 400]) {
    const g = S.strokesToHoleOut(y, "green"), f = S.strokesToHoleOut(y, "fairway"), r = S.strokesToHoleOut(y, "rough"), b = S.strokesToHoleOut(y, "bunker");
    if (y <= 30) assert.ok(g < f, `green beats fairway at ${y}`);
    assert.ok(f < r && r < b, `${y} yds: fairway ${f}, rough ${r}, bunker ${b}`);
    assert.strictEqual(S.strokesToHoleOut(y, "tee"), f, "a tee plays like the fairway");
  }
  assert.strictEqual(S.strokesToHoleOut(5, "green", false), S.strokesToHoleOut(5, "fairway"), "the wrong green plays like the fairway");
  // A rough sanity check on the baseline: a bogey golfer takes about 5 on a 400-yd par 4, and 2 putts from 30 ft.
  assert.ok(Math.abs(S.strokesToHoleOut(400, "tee") - 5) < 0.3);
  assert.ok(Math.abs(S.strokesToHoleOut(10, "green") - 2) < 0.2);
});

test("teeCandidates: the driver, your pick, and clubs about 25 and 50 yds shorter", () => {
  assert.deepStrictEqual(S.teeCandidates(S.DEFAULT_BAG, "Driver"), ["Driver", "3W", "Hybrid"]);
  assert.deepStrictEqual(S.teeCandidates(S.DEFAULT_BAG, "5W"), ["Driver", "5W", "3W"]);
  assert.deepStrictEqual(S.teeCandidates(S.DEFAULT_BAG, "PW"), ["Driver", "3W", "Hybrid"], "never a wedge");
});

test("compareTeeClubs: the same seed gives the same answer, and it lays up short of water the driver reaches", () => {
  // A 400-yd hole due north, fairway everywhere, water across it from 205 to 260 yds.
  const from = [-74.70, 40.62], pin = S.dest(from, 0, 400 * S.YD);
  const north = p => S.yardsBetween(from, [from[0], p[1]]) * Math.sign(p[1] - from[1]);
  const lie = p => { const y = north(p); return y > 205 && y < 260 ? { k: "water", label: "Water" } : { k: "fairway", label: "Fairway" }; };
  const clubs = ["Driver", "3W", "Hybrid"].map(c => ({ club: c, spec: S.DEFAULT_BAG[c], aimBrg: 0 }));
  const a = S.compareTeeClubs({ from, pin, clubs, lieAt: lie, n: 500, seed: 42 });
  const b = S.compareTeeClubs({ from, pin, clubs, lieAt: lie, n: 500, seed: 42 });
  assert.deepStrictEqual(a, b, "deterministic with a fixed seed");
  const by = Object.fromEntries(a.map(r => [r.club, r]));
  assert.deepStrictEqual(a.map(r => r.club), ["Driver", "3W", "Hybrid"]);
  assert.ok(by.Driver.water > 0.5, `driver finds the water ${by.Driver.water}`);
  assert.ok(by.Hybrid.water < 0.05, `hybrid stays short ${by.Hybrid.water}`);
  assert.ok(by.Hybrid.avg < by.Driver.avg - 0.3, `hybrid ${by.Hybrid.avg} vs driver ${by.Driver.avg}`);
  const best = a.reduce((x, y) => (y.avg < x.avg ? y : x));
  assert.strictEqual(best.club, "Hybrid");
  // With no water the driver is the better club: longer is better on open ground.
  const open = S.compareTeeClubs({ from, pin, clubs, lieAt: () => ({ k: "fairway", label: "Fairway" }), n: 300, seed: 42 });
  assert.ok(open[0].avg < open[2].avg, `open hole: driver ${open[0].avg} vs hybrid ${open[2].avg}`);
});

test("every course: comparing tee clubs on every par 4 and 5 gives sensible averages", () => {
  for (const { id, course } of COURSES) {
    const lie = lieFor(course);
    for (const h of course.holes) {
      if (h.par < 4) continue;
      const tee = h.line[0], pin = h.line.at(-1);
      const clubs = S.teeCandidates(S.DEFAULT_BAG, "Driver").map(c => ({ club: c, spec: S.DEFAULT_BAG[c], aimBrg: S.bearingOf(tee, S.aimPoint(tee, h.line, pin, S.DEFAULT_BAG[c].total)) }));
      const res = S.compareTeeClubs({ from: tee, pin, clubs, lieAt: lie, n: 40, seed: h.number });
      for (const r of res) {
        assert.ok(Number.isFinite(r.avg) && r.avg > h.par - 1 && r.avg < h.par + 3, `${id} ${h.number} ${r.club}: ${r.avg}`);
      }
    }
  }
});

/* ---------- wind ---------- */
const flat = () => ({ k: "fairway", label: "Fairway" });
const sevenI = S.DEFAULT_BAG["7i"];
const shotWith = (wind, extra = {}) => S.simulateShot({ from: [-74.70, 40.62], aimBrg: 0, club: sevenI, clubName: "7i", swing: straight(), lieAt: flat, gauss: zero, wind, ...extra });

test("wind: no wind, a zero speed and a missing wind all give exactly the calm result", () => {
  const calm = shotWith(null);
  for (const w of [{ mph: 0, from: 90 }, undefined]) {
    const r = shotWith(w);
    assert.deepStrictEqual(r.flight, calm.flight);
    assert.deepStrictEqual(r.rest, calm.rest);
    assert.strictEqual(r.carryYds, calm.carryYds);
  }
  assert.strictEqual(S.windEffect({ mph: 0, from: 10, brg: 20 }).drift, 0);
});

test("wind: a headwind takes 1% of the carry per mph, a tailwind adds 0.5% per mph", () => {
  const into = S.windEffect({ mph: 20, from: 0, brg: 0 }), down = S.windEffect({ mph: 20, from: 180, brg: 0 });
  assert.ok(Math.abs(into.carryMul - 0.8) < 1e-9, `into ${into.carryMul}`);
  assert.ok(Math.abs(down.carryMul - 1.1) < 1e-9, `down ${down.carryMul}`);
  assert.ok(down.rollMul > 1 && into.rollMul < 1, "a tailwind runs on, a headwind checks it");
  const calm = shotWith(null).carryYds, a = shotWith({ mph: 20, from: 0 }).carryYds, b = shotWith({ mph: 20, from: 180 }).carryYds;
  assert.ok(Math.abs(a - calm * 0.8) <= 1, `carry into ${a} vs ${calm}`);
  assert.ok(Math.abs(b - calm * 1.1) <= 1, `carry down ${b} vs ${calm}`);
});

test("wind: it is measured against the shot's own line, not north", () => {
  // Wind from the east: a headwind for a shot going east, a tailwind going west, a crosswind going north.
  assert.ok(S.windEffect({ mph: 10, from: 90, brg: 90 }).head > 9.99);
  assert.ok(S.windEffect({ mph: 10, from: 90, brg: 270 }).head < -9.99);
  const n = S.windEffect({ mph: 10, from: 90, brg: 0 });
  assert.ok(Math.abs(n.head) < 1e-9 && n.cross > 9.99, "from the right of a shot going north");
});

test("wind: from the right moves the ball left, and more with a longer carry", () => {
  const w = { mph: 10, from: 90 };            // from the east, shot going north
  const sc = shotWith(w), calm = shotWith(null);
  const brgDiff = (S.bearingOf(calm.land, sc.land) + 360) % 360;
  assert.ok(brgDiff > 180, `landed left of the calm landing (bearing ${brgDiff})`);
  const d7 = S.windEffect({ ...w, brg: 0, club: "7i", carry: 130 }).drift, d7long = S.windEffect({ ...w, brg: 0, club: "7i", carry: 260 }).drift;
  assert.ok(d7 < 0 && d7long < d7 && Math.abs(d7long / d7 - 2) < 0.01, `${d7} ${d7long}`);
  assert.ok(Math.abs(d7 + 1.3 * 10) < 0.5, "about 1 yd a mph for 100 yds of carry");
  // And it is a mirror image from the left.
  assert.ok(Math.abs(S.windEffect({ mph: 10, from: 270, brg: 0, club: "7i", carry: 130 }).drift + d7) < 1e-9);
  assert.ok(Math.abs(S.yardsBetween(calm.land, sc.land) - Math.abs(S.windEffect({ ...w, brg: 0, club: "7i", carry: 130 * 0.94 }).drift)) < 1.5);
  // The driver and the wedges drift more than a mid-iron.
  const dr = c => Math.abs(S.windEffect({ ...w, brg: 0, club: c, carry: 150 }).drift);
  assert.ok(dr("Driver") > dr("7i") && dr("SW") > dr("7i"));
});

test("wind: gusts stay between the steady speed and the gust speed", () => {
  for (const u of [0, 0.25, 0.5, 0.99, 1]) {
    const e = S.windEffect({ mph: 10, from: 0, gust: 25, brg: 0, u });
    assert.ok(e.mph >= 10 && e.mph <= 25, `${u}: ${e.mph}`);
  }
  assert.strictEqual(S.windEffect({ mph: 10, from: 0, gust: 25, brg: 0, u: 0 }).mph, 10);
  assert.strictEqual(S.windEffect({ mph: 10, from: 0, gust: 25, brg: 0, u: 1 }).mph, 25);
  const rand = S.mulberry32(5), cs = [];
  for (let i = 0; i < 50; i++) cs.push(shotWith({ mph: 10, from: 0, gust: 25 }, { rand }).wind.mph);
  assert.ok(cs.every(v => v >= 10 && v <= 25) && Math.max(...cs) - Math.min(...cs) > 5, "each shot draws its own gust");
});

test("wind: putts ignore it", () => {
  const e = S.windEffect({ mph: 30, from: 0, brg: 0, club: "Putter" });
  assert.deepStrictEqual(e, { mph: 0, head: 0, cross: 0, carryMul: 1, rollMul: 1, drift: 0 });
});

test("wind: plays-like distances and the caddy line", () => {
  assert.strictEqual(S.playsLike(150, null, 0), 150);
  assert.ok(S.playsLike(150, { mph: 15, from: 0 }, 0) > 170, "into 15 plays about 18% longer");
  assert.ok(S.playsLike(150, { mph: 15, from: 180 }, 0) < 145, "downwind plays shorter");
  const from = [-74.70, 40.62], aim = S.dest(from, 0, 150 * S.YD);
  const line = S.caddyWindLine({ wind: { mph: 15, from: 0 }, from, aim, yds: 150, take: "5i" });
  assert.match(line, /^Into 15: plays 1\d\d, take 5i/);
  assert.match(S.caddyWindLine({ wind: { mph: 10, from: 90 }, from, aim, yds: 150, take: "7i" }), /off the right.*aim 1\d yds right/);
  assert.strictEqual(S.caddyWindLine({ wind: null, from, aim, yds: 150 }), "");
});

test("wind: the clubs' plays-like distances change which club pickClub chooses", () => {
  const eff = (wind, brg) => { const o = {}; S.BAG_ORDER.forEach(c => { o[c] = { total: S.DEFAULT_BAG[c].total * S.windTotalMul(S.windEffect({ ...wind, brg, club: c }), S.DEFAULT_BAG[c].cf) }; }); return o; };
  const calm = S.pickClub(eff({ mph: 0, from: 0 }, 0), 150, false, 4), into = S.pickClub(eff({ mph: 20, from: 0 }, 0), 150, false, 4), down = S.pickClub(eff({ mph: 20, from: 180 }, 0), 150, false, 4);
  assert.ok(S.BAG_ORDER.indexOf(into) < S.BAG_ORDER.indexOf(calm), `into: ${into} vs ${calm}`);
  assert.ok(S.BAG_ORDER.indexOf(down) > S.BAG_ORDER.indexOf(calm), `down: ${down} vs ${calm}`);
});

test("forecast: one hour per hole, 13 minutes a hole from the tee time", () => {
  const hours = Array.from({ length: 24 }, (_, h) => ({ time: `2026-12-09T${String(h).padStart(2, "0")}:00`, mph: h, from: 90, gust: h + 5 }));
  assert.strictEqual(S.holeWind(hours, "08:00", 1).mph, 8);
  assert.strictEqual(S.holeWind(hours, "08:00", 10).mph, 10, "hole 10 starts about 9:57");
  assert.strictEqual(S.holeWind(hours, "08:00", 3).mph, 8, "8:26 is nearer 8:00");
  assert.strictEqual(S.holeWind(hours, "08:00", 5).mph, 9, "8:52 is nearer 9:00");
  assert.strictEqual(S.holeWind([], "08:00", 1), null);
  const parsed = S.parseForecast({ hourly: { time: ["2026-12-09T08:00"], wind_speed_10m: [12.34], wind_direction_10m: [270.4], wind_gusts_10m: [20] } });
  assert.deepStrictEqual(parsed, [{ time: "2026-12-09T08:00", mph: 12.3, from: 270, gust: 20 }]);
});

test("windForHole: typed wind and forecasts play at the exposure share, and calm gives null", () => {
  assert.strictEqual(S.windForHole({ mode: "manual", manual: { mph: 0, from: 90 } }, 1), null);
  assert.strictEqual(S.windForHole({ mode: "off", manual: { mph: 20, from: 90 } }, 1), null);
  const w = S.windForHole({ mode: "manual", manual: { mph: 20, from: 90, gust: 30 } }, 4);
  assert.strictEqual(w.mph, 15); assert.strictEqual(w.gust, 22.5); assert.strictEqual(w.rawMph, 20); assert.strictEqual(w.from, 90);
  assert.strictEqual(S.windForHole({ mode: "manual", expo: 1, manual: { mph: 20, from: 90 } }, 1).mph, 20);
  const ws = { mode: "manual", date: "2026-12-09", tee: "08:00", forecasts: { "2026-12-09": { hours: [{ time: "2026-12-09T08:00", mph: 8, from: 0, gust: 8 }] } } };
  assert.strictEqual(S.windForHole(ws, 1, "2026-12-09").src, "forecast", "the play screen takes the forecast for the day");
  assert.strictEqual(S.windForHole(ws, 1, "2026-12-10"), null, "no forecast for another day");
  assert.match(S.planText({ club: "5W", side: "at the centre", leaves: 150, wind: { mph: 12, from: 90 } }, null), /for 12 mph from the E$/);
});

for (const { id, course } of COURSES) {
  test(`wind: a crosswind shifts the ball sideways on ${id}`, () => {
    window.COURSE = course;
    const h = course.holes[0], from = h.line[0], brg = S.bearingOf(h.line[0], h.line[1]);
    const calm = S.simulateShot({ from, aimBrg: brg, club: sevenI, clubName: "7i", swing: straight(), lieAt: () => flat(), gauss: zero });
    const w = S.simulateShot({ from, aimBrg: brg, club: sevenI, clubName: "7i", swing: straight(), lieAt: () => flat(), gauss: zero, wind: { mph: 15, from: (brg + 90) % 360 } });
    assert.ok(S.yardsBetween(calm.land, w.land) > 10);
    assert.ok(((S.bearingOf(calm.land, w.land) - brg + 540) % 360) - 180 < 0, "pushed left of the line");
  });
}

test("swingWords: a clean flick reads straight, a crooked one says which way", () => {
  const w = (startDeg, curveDeg, power) => S.swingWords({ startDeg, curveDeg, power });
  assert.strictEqual(w(0, 0, 0.98), "Straight · 98%");
  assert.strictEqual(w(1.2, -1.4, 1), "Straight · 100%", "under 1.5 degrees is hand noise");
  assert.strictEqual(w(-4, 0, 1.02), "Started 4° left · 102%");
  assert.strictEqual(w(0, 6, 0.5), "Curved right · 50%");
  assert.strictEqual(w(-4.2, 5, 1.02), "Started 4° left, curved right · 102%");
  assert.strictEqual(w(7, -3, 1.1), "Started 7° right, curved left · 110%");
  // from a real flick: straight up is straight, 20 degrees of lean is not
  const up = S.swingFromGesture({ pull: 100, maxPull: 100, dx: 4, dy: -120, wander: 1 });
  assert.strictEqual(S.swingWords(up), "Straight · 100%");
  assert.match(S.swingWords(S.swingFromGesture({ pull: 90, maxPull: 100, dx: -45, dy: -120 })), /^Started \d+° left/);
});
test("shotLabel carries the swing line second, with the wind after it", () => {
  const full = { club: "Driver", carry: 198, total: 228, lie: "Rough", swing: "Straight · 98%" };
  assert.strictEqual(S.shotLabel(full).text, "Driver · 198 carry · 228 · Rough\nStraight · 98%");
  assert.strictEqual(S.shotLabel({ ...full, wind: "into the wind" }).text, "Driver · 198 carry · 228 · Rough\nStraight · 98% · into the wind");
  assert.ok(!/Straight/.test(S.shotLabel({ putt: true, lie: "Green", ftLeft: 6, swing: "Straight · 98%" }).text));
});
test("shotLabel: full shots, putts, penalties and the end of a hole", () => {
  const full = { club: "Driver", carry: 198, total: 228, lie: "Rough" };
  assert.deepStrictEqual(S.shotLabel(full), { text: "Driver · 198 carry · 228 · Rough", pen: false });
  assert.strictEqual(S.shotLabel({ ...full, wind: "into the wind" }).text, "Driver · 198 carry · 228 · Rough · into the wind");
  assert.strictEqual(S.shotLabel({ putt: true, lie: "Green", ftLeft: 6 }).text, "6 ft left");
  assert.strictEqual(S.shotLabel({ putt: true, lie: "Green", ftLeft: 9, ran: true }).text, "9 ft left · it kept running");
  assert.strictEqual(S.shotLabel({ putt: true, lie: "Rough" }).text, "Off the green · Rough");
  const w = S.shotLabel({ ...full, kind: "water" }); assert.ok(w.pen && /Water/.test(w.text) && /\+1 stroke/.test(w.text));
  assert.ok(S.shotLabel({ ...full, kind: "off" }).pen);
  assert.strictEqual(S.shotLabel({ holed: true, ace: true }).text, "Hole in one!");
  assert.strictEqual(S.shotLabel({ holed: true }).text, "In the hole!");
  assert.strictEqual(S.shotLabel({ pickedUp: true, pickup: 10 }).text, "Picked up at 10");
});
