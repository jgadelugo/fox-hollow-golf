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
      else assert.ok(S.DEFAULT_BAG[club].total <= toPin + 5 || club === "LW", `${id} ${h.number}: ${club} for ${toPin}`);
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
  const p = S.puttFromSwing({ power: 0.5, startDeg: 6, curveDeg: 0 }, 30, zero);
  assert.strictEqual(p.ft, 15); assert.ok(Math.abs(p.lineDeg - 2.1) < 1e-9);
});

test("pickClub: the driver only off the tee; short of every club, the lob wedge", () => {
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
