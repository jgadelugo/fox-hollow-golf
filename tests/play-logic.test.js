const test = require("node:test");
const assert = require("node:assert");
global.window = {};
require("../course-data.js");
const COURSE = window.COURSE;
const P = require("../play-logic.js");

const feats = COURSE.features.features;
const greenOf = n => feats.find(f => f.properties.kind === "green" && (f.properties.holes || []).includes(n)).geometry;
const hazards = feats.filter(f => ["bunker", "water"].includes(f.properties.kind)).map(f => ({ kind: f.properties.kind, geom: f.geometry }));
const hole = n => COURSE.holes.find(h => h.number === n);
const ringCentroid = g => {
  const r = (g.type === "Polygon" ? g.coordinates : g.coordinates[0])[0];
  return [r.reduce((a, c) => a + c[0], 0) / r.length, r.reduce((a, c) => a + c[1], 0) / r.length];
};

test("exports", () => {
  assert.deepStrictEqual(P.MODES, ["tee", "pin", "short", "green"]);
  assert.strictEqual(P.LABELS.pin, "To the pin");
  assert.strictEqual(P.LABELS.done, "Done");
});

test("greenDistances on every hole: front < pin < back, sensible depth", () => {
  for (const h of COURSE.holes) {
    const d = P.greenDistances(h.line[0], h.line.at(-1), greenOf(h.number));
    assert.ok(d.front < d.pin && d.pin < d.back, `hole ${h.number}: ${JSON.stringify(d)}`);
    const depth = d.back - d.front;
    assert.ok(depth >= 10 && depth <= 60, `hole ${h.number} depth ${depth}`);
  }
});

test("greenDistances: null green, pin off the green fallback, from == pin", () => {
  const h = hole(1);
  const a = P.greenDistances(h.line[0], h.line.at(-1), null);
  assert.strictEqual(a.front, null); assert.strictEqual(a.back, null); assert.ok(a.pin > 0);
  const g = greenOf(1);
  const off = [h.line.at(-1)[0] + 0.0004, h.line.at(-1)[1]];
  const b = P.greenDistances(h.line[0], off, g);
  assert.ok(Number.isFinite(b.front) && Number.isFinite(b.back) && b.front <= b.back);
  const c = P.greenDistances(h.line.at(-1), h.line.at(-1), g);
  assert.ok(Number.isFinite(c.front) && Number.isFinite(c.back));
});

test("inside a green: front 0, edge negative", () => {
  for (const h of COURSE.holes) {
    const g = greenOf(h.number);
    const p = h.line.at(-1);
    const d = P.greenDistances(p, p, g);
    assert.strictEqual(d.front, 0, `hole ${h.number}`);
    assert.ok(P.edgeDistance(p, g) < 0, `hole ${h.number}`);
  }
});

test("edgeDistance outside is positive and null geom gives null", () => {
  const h = hole(1);
  assert.ok(P.edgeDistance(h.line[0], greenOf(1)) > 100);
  assert.strictEqual(P.edgeDistance(h.line[0], null), null);
});

test("hazardsInPlay from every tee: kinds, sort, max, reach <= carry", () => {
  for (const h of COURSE.holes) {
    const r = P.hazardsInPlay(h.line[0], h.line, hazards);
    assert.ok(r.length <= 3);
    for (let i = 0; i < r.length; i++) {
      assert.ok(["bunker", "water"].includes(r[i].kind));
      assert.ok(["L", "R", "C"].includes(r[i].side));
      assert.ok(r[i].reach <= r[i].carry);
      if (i) assert.ok(r[i - 1].reach <= r[i].reach);
    }
  }
  assert.strictEqual(P.hazardsInPlay(hole(1).line[0], hole(1).line, hazards, { max: 1 }).length, 1);
});

test("hazard sides: hole 13 bunkers on the right, hole 5 first bunkers on the left", () => {
  const h13 = hole(13);
  const r13 = P.hazardsInPlay(h13.line[0], h13.line, hazards);
  assert.strictEqual(r13[0].kind, "bunker");
  assert.strictEqual(r13[0].side, "R");
  const h5 = hole(5);
  assert.strictEqual(P.hazardsInPlay(h5.line[0], h5.line, hazards)[0].side, "L");
});

test("hazards behind the player are dropped", () => {
  for (const h of COURSE.holes) {
    const end = h.line.at(-1), prev = h.line.at(-2);
    // 40 yds past the green, continuing along the last leg
    const k = 40 * 0.9144 / 111320;
    const dx = end[0] - prev[0], dy = end[1] - prev[1], l = Math.hypot(dx, dy);
    const past = [end[0] + dx / l * k, end[1] + dy / l * k];
    assert.deepStrictEqual(P.hazardsInPlay(past, h.line, hazards), [], `hole ${h.number}`);
  }
});

test("hazardsInPlay excludes a hazard you stand in", () => {
  const h = hole(1);
  const b = hazards.find(x => x.kind === "bunker");
  const inside = ringCentroid(b.geom);
  const r = P.hazardsInPlay(inside, [inside, [inside[0] + 0.001, inside[1]]], [b]);
  assert.strictEqual(r.length, 0);
});

test("decideMode table", () => {
  const base = { shots: 1, finished: false, source: "shot", toGreenEdge: 150, toPin: 160, fromStart: 200, lie: { k: "fairway", own: true }, prevMode: null, override: null };
  const d = o => P.decideMode(Object.assign({}, base, o));
  assert.deepStrictEqual(d({ override: "short", finished: true }), { mode: "short", why: "you picked it" });
  assert.strictEqual(d({ override: "done" }).mode, "pin"); // not one of the 4 modes: ignored
  assert.deepStrictEqual(d({ finished: true }), { mode: "done", why: "hole finished" });
  assert.strictEqual(d({ finished: true, toGreenEdge: -3 }).mode, "done");
  assert.strictEqual(d({ toGreenEdge: -2, source: "gps" }).mode, "green");
  assert.strictEqual(d({ toGreenEdge: 0, source: "gps" }).mode, "green");
  assert.strictEqual(d({ source: "shot", lie: { k: "green", own: true }, toGreenEdge: 6 }).mode, "green");
  assert.notStrictEqual(d({ source: "shot", lie: { k: "green", own: false }, toGreenEdge: 60 }).mode, "green");
  assert.notStrictEqual(d({ source: "gps", lie: { k: "green", own: true }, toGreenEdge: 60 }).mode, "green");
  // tee
  assert.deepStrictEqual(d({ shots: 0, source: "none", toGreenEdge: 300, toPin: 310, fromStart: 0 }), { mode: "tee", why: "no shots yet" });
  assert.strictEqual(d({ shots: 0, source: "gps", fromStart: 40, toGreenEdge: 300 }).mode, "tee");
  assert.strictEqual(d({ shots: 0, source: "gps", fromStart: 41, toGreenEdge: 300 }).mode, "pin");
  assert.strictEqual(d({ shots: 0, source: "gps", fromStart: 150, toGreenEdge: 20 }).mode, "short");
  // short
  assert.deepStrictEqual(d({ toGreenEdge: 40 }), { mode: "short", why: "within 40 yds of the green" });
  assert.strictEqual(d({ toGreenEdge: 41 }).mode, "pin");
  assert.deepStrictEqual(d({ lie: { k: "bunker" }, toPin: 60, toGreenEdge: 55 }), { mode: "short", why: "in a bunker near the green" });
  assert.strictEqual(d({ lie: { k: "bunker" }, toPin: 61, toGreenEdge: 55 }).mode, "pin");
  // hysteresis
  assert.strictEqual(d({ prevMode: "short", toGreenEdge: 45 }).mode, "short");
  assert.strictEqual(d({ prevMode: "short", toGreenEdge: 46 }).mode, "pin");
  assert.strictEqual(d({ prevMode: "pin", toGreenEdge: 43 }).mode, "pin");
  assert.strictEqual(d({ prevMode: "green", toGreenEdge: 5, source: "gps" }).mode, "green");
  assert.strictEqual(d({ prevMode: "green", toGreenEdge: 6, source: "gps" }).mode, "short");
  assert.strictEqual(d({ prevMode: "pin", toGreenEdge: 3, source: "gps" }).mode, "short");
  // no green data: toPin - 10 stands in
  assert.strictEqual(d({ toGreenEdge: null, toPin: 45 }).mode, "short");
  assert.strictEqual(d({ toGreenEdge: null, toPin: 51 }).mode, "pin");
  assert.strictEqual(d({ toGreenEdge: null, toPin: 8, source: "gps" }).mode, "green");
});

test("degenerate input does not throw", () => {
  const g = greenOf(1), a = [-74.7, 40.6];
  assert.doesNotThrow(() => {
    P.greenDistances(null, a, g); P.greenDistances(a, null, g); P.greenDistances(a, a, null);
    P.greenDistances(a, a, { type: "Point", coordinates: a });
    P.edgeDistance(null, g); P.edgeDistance(a, { type: "Polygon", coordinates: [] });
    P.hazardsInPlay(a, [], hazards); P.hazardsInPlay(a, [a], hazards); P.hazardsInPlay(a, [a, a], hazards);
    P.hazardsInPlay(null, [a, a], hazards); P.hazardsInPlay(a, [a, [a[0] + 0.001, a[1]]], null);
    P.hazardsInPlay(a, [a, [a[0] + 0.001, a[1]]], [null, { kind: "water", geom: null }]);
    P.decideMode(); P.decideMode({});
  });
  assert.deepStrictEqual(P.greenDistances(a, a, null), { front: null, pin: 0, back: null });
  const two = hole(1).line.slice(0, 2);
  assert.ok(Array.isArray(P.hazardsInPlay(two[0], two, hazards)));
  assert.strictEqual(P.decideMode({}).mode, "tee");
});
