// Pass-and-play model tests: node --test tests/sim-group.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const SG = require("../sim-group.js");
const SL = require("../sim-logic.js");
const FX = require("./fixtures/group-round.js");

const clone = o => JSON.parse(JSON.stringify(o));
const ctx = { pars: FX.pars, pins: FX.pins, dist: FX.dist };
const NAMES = { p1: "Me", p2: "Dana", p3: "Joe" };

/* ---------- helpers for small made-up rounds ---------- */
function mk(game, n, route) {
  return SG.newGroupRound({
    id: "t", date: "2026-01-01", route: route || [1, 2, 3], game,
    players: ["Ann", "Bo", "Cy", "Di"].slice(0, n).map((name, i) => ({ name, me: i === 0 })),
  });
}
// Gives each player `strokes[pid]` plain shots on hole n (in player order) and marks the hole done.
function playHole(rnd, n, strokes) {
  rnd.players.forEach(p => {
    const h = SG.holeOf(rnd, p.id, n, true);
    for (let i = 0; i < strokes[p.id]; i++) h.shots.push({ seq: SG.nextSeq(rnd, n), club: "7i", from: [0, 0], to: [0, 0], k: "fairway", pen: 0 });
    h.done = true;
  });
}
const rctx = (pars, pins) => ({ pars, pins: pins || {}, dist: FX.dist });
const par4s = { 1: 4, 2: 4, 3: 4, 4: 4, 5: 4, 6: 4 };
// The fixture round cut back to the shots before `seq` on hole n, with done set from what is left.
function cutAt(n, seq) {
  const r = clone(FX.rnd);
  r.players.forEach(p => {
    const h = SG.holeOf(r, p.id, n);
    if (!h) return;
    h.shots = h.shots.filter(s => s.seq < seq);
    const l = h.shots[h.shots.length - 1];
    h.done = !!(l && (l.holed || l.gimme));
  });
  return r;
}

/* ---------- the fixture ---------- */
test("the fixture: strokes, hole done, tee order, next player", () => {
  const r = FX.rnd, e = FX.expected;
  for (const n of [1, 2]) for (const pid of ["p1", "p2", "p3"]) assert.equal(SG.strokesOf(r, pid, n), e.strokes[n][pid], pid + " hole " + n);
  assert.equal(SG.strokesOf(r, "p3", 3), 0);
  for (const at of [0, 1, 2]) assert.deepEqual(SG.teeOrder(r, at), e.teeOrder[at]);
  for (const n of [1, 2, 3]) assert.equal(SG.holeDone(r, n), e.holeDone[n]);
  assert.equal(SG.nextToPlay(r, 3, FX.pins[3], FX.dist), e.nextToPlay3);
});

test("the fixture: round results", () => {
  const rr = SG.roundResults(FX.rnd, ctx), e = FX.expected;
  assert.equal(rr.thru, e.thru);
  assert.equal(rr.over, false);
  assert.deepEqual(rr.totals, e.totals);
  assert.deepEqual(rr.skins.won, e.skins.won);
  assert.equal(rr.skins.carry, e.skins.carry);
  assert.equal(rr.skins.leftover, 0);
  assert.deepEqual(rr.ctp, e.ctp);
  assert.deepEqual(rr.standing, e.standing);
  assert.equal(rr.winner, null);
  assert.equal(rr.match, null);
  assert.deepEqual(rr.holes.map(h => h.n), [1, 2, 3]);
});

test("the fixture: hole results", () => {
  const hs = SG.holeResults(FX.rnd, ctx);
  assert.deepEqual(hs[0].strokes, { p1: 3, p2: 5, p3: 5 });
  assert.deepEqual(hs[0].low, ["p1"]);
  assert.deepEqual(hs[0].skin, { pid: "p1", worth: 1, carriedIn: 0 });
  assert.equal(hs[0].ctp, null);                       // a par 4
  assert.deepEqual(hs[1].ctp, { pid: "p2", ft: 16 });  // Joe's re-tee and Dana's later putts don't count
  assert.equal(hs[2].done, false);
  assert.deepEqual(hs[2].low, []);
  assert.equal(hs[2].skin.pid, null);
  assert.equal(hs[2].ctp, null);
});

/* ---------- reading a round ---------- */
test("holeOf, ballOf, nextSeq, lastShot", () => {
  const r = clone(FX.rnd);
  assert.equal(SG.holeOf(r, "p3", 3), null);
  const h = SG.holeOf(r, "p3", 3, true);
  assert.deepEqual(h, { shots: [], done: false });
  assert.equal(SG.holeOf(r, "p3", 3), h);
  assert.equal(SG.ballOf(r, "p3", 3), null);
  assert.deepEqual(SG.ballOf(r, "p2", 3), [10, 240]);
  assert.equal(SG.nextSeq(r, 3), 3);
  assert.equal(SG.nextSeq(r, 1), 13);
  assert.equal(SG.nextSeq(mk("stroke", 2), 5), 1);
  assert.equal(SG.lastShot(r, 1).pid, "p3");
  assert.equal(SG.lastShot(r, 1).shot.seq, 12);
  assert.equal(SG.lastShot(mk("stroke", 2), 1), null);
});

test("strokesOf counts penalties and gimmes", () => {
  assert.equal(SG.strokesOf(FX.rnd, "p3", 1), 5);   // 4 shots + 1 water penalty
  assert.equal(SG.strokesOf(FX.rnd, "p2", 1), 5);   // the gimme is a shot
  assert.equal(SG.strokesOf(FX.rnd, "p1", 1), SL.holeStrokes(SG.holeOf(FX.rnd, "p1", 1)));
});

/* ---------- newGroupRound, makeRoute ---------- */
test("newGroupRound sets ids, colours, opts and empty state", () => {
  const r = SG.newGroupRound({
    id: "x", date: "d", route: [7, 8, 9], game: "skins", opts: { mulls: 2, stimp: 10 },
    players: [{ name: "Me", me: true, char: "hen" }, { name: "Dana", bag: "long" }],
  });
  assert.deepEqual(r.players.map(p => p.id), ["p1", "p2"]);
  assert.deepEqual(r.players.map(p => p.color), ["#e8402f", "#2f7de8"]);
  assert.equal(r.players[0].me, true);
  assert.equal(r.players[0].bag, "learned");
  assert.equal(r.players[1].bag, "long");
  assert.equal(r.players[1].char, "classic");
  assert.equal("me" in r.players[1], false);
  assert.equal(r.at, 0);
  assert.deepEqual(r.opts, { mulls: 2, caddy: true, gimmeFt: 3, puttOutFt: 6, wind: null, stimp: 10 });
  assert.deepEqual(r.used.p2, { mulls: 0, breakfast: false });
  assert.deepEqual(r.by.p1, { holes: {} });
  assert.equal(SG.strokesOf(r, "p1", 7), 0);
  assert.notEqual(r.route, undefined);
  assert.deepEqual(SG.DEFAULT_OPTS.mulls, 1);   // the shared defaults weren't touched
});

test("newGroupRound refuses bad setups", () => {
  const p = n => Array.from({ length: n }, (_, i) => ({ name: "P" + i }));
  assert.throws(() => SG.newGroupRound({ players: p(1), route: [1], game: "stroke" }));
  assert.throws(() => SG.newGroupRound({ players: p(5), route: [1], game: "stroke" }));
  assert.throws(() => SG.newGroupRound({ players: p(2), route: [], game: "stroke" }));
  assert.throws(() => SG.newGroupRound({ players: p(3), route: [1], game: "match" }));
  assert.doesNotThrow(() => SG.newGroupRound({ players: p(2), route: [1], game: "match" }));
  assert.doesNotThrow(() => SG.newGroupRound({ players: p(4), route: [1], game: "skins" }));
});

test("makeRoute: counted holes, wrapping, capped at the course", () => {
  assert.deepEqual(SG.makeRoute("3", 1, 18), [1, 2, 3]);
  assert.deepEqual(SG.makeRoute("3", 17, 18), [17, 18, 1]);
  assert.deepEqual(SG.makeRoute("6", 8, 9), [8, 9, 1, 2, 3, 4]);
  assert.deepEqual(SG.makeRoute("9", 1, 18), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(SG.makeRoute("9", 14, 18), [14, 15, 16, 17, 18, 1, 2, 3, 4]);
  assert.deepEqual(SG.makeRoute("18", 1, 18).length, 18);
  assert.deepEqual(SG.makeRoute("18", 5, 18).slice(0, 3), [5, 6, 7]);
  assert.deepEqual(SG.makeRoute("18", 5, 18).slice(-2), [3, 4]);
  // A 9-hole course never gives more than 9, and every hole once.
  assert.deepEqual(SG.makeRoute("18", 4, 9), [4, 5, 6, 7, 8, 9, 1, 2, 3]);
  assert.deepEqual(SG.makeRoute("9", 1, 9), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(SG.makeRoute("3", 8, 9), [8, 9, 1]);
});

test("makeRoute: par 3s from the start hole, wrapping", () => {
  const pars = { 1: 4, 2: 3, 3: 5, 4: 3, 5: 4, 6: 4, 7: 3, 8: 5, 9: 4 };
  assert.deepEqual(SG.makeRoute("par3", 1, 9, pars), [2, 4, 7]);
  assert.deepEqual(SG.makeRoute("par3", 3, 9, pars), [4, 7, 2]);
  assert.deepEqual(SG.makeRoute("par3", 8, 9, pars), [2, 4, 7]);
  assert.deepEqual(SG.makeRoute("par3", 1, 4, { 1: 4, 2: 4, 3: 5, 4: 4 }), []);
});

/* ---------- honours and turn order ---------- */
test("honours: lowest first, ties keep the order, first hole is the typed order", () => {
  const r = mk("stroke", 4, [1, 2, 3, 4]);
  assert.deepEqual(SG.teeOrder(r, 0), ["p1", "p2", "p3", "p4"]);
  playHole(r, 1, { p1: 5, p2: 3, p3: 4, p4: 3 });
  assert.deepEqual(SG.teeOrder(r, 1), ["p2", "p4", "p3", "p1"]);
  playHole(r, 2, { p1: 4, p2: 4, p3: 4, p4: 4 });
  assert.deepEqual(SG.teeOrder(r, 2), ["p2", "p4", "p3", "p1"]);   // a full tie keeps the order before
  playHole(r, 3, { p1: 3, p2: 4, p3: 4, p4: 5 });
  assert.deepEqual(SG.teeOrder(r, 3), ["p1", "p2", "p3", "p4"]);
  assert.deepEqual(SG.teeOrder(r, 0), ["p1", "p2", "p3", "p4"]);
});

const shot = (seq, to, extra) => Object.assign({ seq, club: "7i", from: [0, 0], to, k: "fairway", own: true, pen: 0 }, extra || {});
const PIN = [0, 100];
const next = (r, n) => SG.nextToPlay(r, n || 1, PIN, FX.dist);
function put(r, pid, n, s, done) { const h = SG.holeOf(r, pid, n, true); h.shots.push(s); if (done) h.done = true; }

test("turn order: nobody has hit, so the tee order", () => {
  const r = mk("stroke", 3);
  assert.equal(next(r), "p1");
  put(r, "p1", 1, shot(1, [0, 30]));
  assert.equal(next(r), "p2");
  put(r, "p2", 1, shot(2, [0, 40]));
  assert.equal(next(r), "p3");
});

test("turn order: players who haven't hit go before a farther ball, then farthest first", () => {
  const r = mk("stroke", 3);
  put(r, "p1", 1, shot(1, [0, 10]));   // far from the pin
  put(r, "p2", 1, shot(2, [0, 70]));
  assert.equal(next(r), "p3");
  put(r, "p3", 1, shot(3, [0, 50]));
  assert.equal(next(r), "p1");          // 90 yds out
  put(r, "p1", 1, shot(4, [0, 95]));
  assert.equal(next(r), "p3");          // p3 is 50 out, p2 30 out, p1 5 out
});

test("turn order: a tee order other than p1 first is used for players who haven't hit", () => {
  const r = mk("stroke", 3, [1, 2]);
  playHole(r, 1, { p1: 5, p2: 3, p3: 4 });
  assert.equal(next(r, 2), "p2");
  put(r, "p2", 2, shot(1, [0, 60]));
  assert.equal(next(r, 2), "p3");
  put(r, "p3", 2, shot(2, [0, 60]));
  assert.equal(next(r, 2), "p1");
});

test("turn order: balls within 0.5 yd are equal, and the lower last seq goes first", () => {
  const r = mk("stroke", 3);
  put(r, "p1", 1, shot(1, [0, 50]));      // 50 out
  put(r, "p2", 1, shot(2, [0, 50.4]));    // 49.6 out: equal to p1 within 0.5
  put(r, "p3", 1, shot(3, [0, 80]));      // 20 out
  assert.equal(next(r), "p1");            // p1 waited longer (seq 1 < 2)
  const r2 = mk("stroke", 3);
  put(r2, "p1", 1, shot(2, [0, 50.4]));
  put(r2, "p2", 1, shot(1, [0, 50]));
  put(r2, "p3", 1, shot(3, [0, 80]));
  assert.equal(next(r2), "p2");
  const r3 = mk("stroke", 3);             // 0.6 yd apart: the farther one goes, whatever the seq
  put(r3, "p1", 1, shot(1, [0, 50.6]));
  put(r3, "p2", 1, shot(2, [0, 50]));
  put(r3, "p3", 1, shot(3, [0, 80]));
  assert.equal(next(r3), "p2");
});

test("turn order: an off-course tee shot re-tees after the others have teed", () => {
  const r = mk("stroke", 3);
  put(r, "p1", 1, shot(1, [0, 0], { kind: "off", pen: 1, k: "tee" }));
  assert.equal(next(r), "p2");
  put(r, "p2", 1, shot(2, [0, 60]));
  assert.equal(next(r), "p3");
  put(r, "p3", 1, shot(3, [0, 70]));
  assert.equal(next(r), "p1");            // back on the tee, the farthest ball
  put(r, "p1", 1, shot(4, [0, 55]));
  assert.equal(next(r), "p1");            // 45 out vs p2 40 out vs p3 30 out
});

test("turn order: holed and picked-up players are skipped, null once everyone is done", () => {
  const r = mk("stroke", 3);
  put(r, "p1", 1, shot(1, [0, 10]), false);
  put(r, "p2", 1, shot(2, [0, 70]));
  put(r, "p3", 1, shot(3, [0, 50]));
  assert.equal(next(r), "p1");
  SG.holeOf(r, "p1", 1).pickedUp = true;
  assert.equal(next(r), "p3");
  SG.holeOf(r, "p3", 1).done = true;
  assert.equal(next(r), "p2");
  SG.holeOf(r, "p2", 1).done = true;
  assert.equal(next(r), null);
  assert.equal(SG.holeDone(r, 1), true);
});

test("putt-out: a putt that stops within 6 ft keeps the same player, farther does not", () => {
  const setup = to => {
    const r = mk("stroke", 2);
    put(r, "p1", 1, shot(1, [0, 70]));
    put(r, "p2", 1, shot(2, [0, 80]));
    put(r, "p1", 1, shot(3, [0, 92], { k: "green" }));   // 8 yds out
    put(r, "p2", 1, shot(4, [0, 96], { k: "green" }));   // 4 yds out
    put(r, "p1", 1, shot(5, to, { club: "Putter", k: "green", ft: 20 }));
    return r;
  };
  assert.equal(next(setup([0, 98.7])), "p1");   // 3.9 ft left: p1 putts out, though p2 is farther
  assert.equal(next(setup([0, 98])), "p1");     // 6 ft on the nose
  assert.equal(next(setup([0, 97.9])), "p2");   // 6.3 ft: back to the farthest ball
  assert.equal(next(setup([0, 97])), "p2");     // 9 ft
  const g = setup([0, 99.9]);                   // a gimme record doesn't start a putt-out
  put(g, "p1", 1, shot(6, [0, 100], { club: "Putter", k: "green", gimme: true }), true);
  assert.equal(next(g), "p2");
  const h = setup([0, 100]);                    // a holed putt: the player is done
  SG.holeOf(h, "p1", 1).shots[2].holed = true;
  SG.holeOf(h, "p1", 1).done = true;
  assert.equal(next(h), "p2");
});

test("putt-out: a short chip is not a putt, so the farthest ball goes", () => {
  const r = mk("stroke", 2);
  put(r, "p1", 1, shot(1, [0, 70]));
  put(r, "p2", 1, shot(2, [0, 96], { k: "green" }));
  put(r, "p1", 1, shot(3, [0, 99], { club: "LW", k: "green" }));   // 3 ft, but with a wedge
  assert.equal(next(r), "p2");
});

test("resume: the same round gives the same next player every time", () => {
  for (const n of [1, 2, 3]) for (let s = 1; s <= 12; s++) {
    const a = cutAt(n, s), b = clone(a);
    assert.equal(SG.nextToPlay(a, n, FX.pins[n], FX.dist), SG.nextToPlay(b, n, FX.pins[n], FX.dist));
    assert.equal(SG.nextToPlay(a, n, FX.pins[n], FX.dist), SG.nextToPlay(a, n, FX.pins[n], FX.dist));
  }
});

for (const n of [1, 2]) {
  test("replaying fixture hole " + n + " shot by shot: nextToPlay names the player who hit it", () => {
    const all = [];
    FX.rnd.players.forEach(p => SG.holeOf(FX.rnd, p.id, n).shots.forEach(s => all.push({ pid: p.id, s })));
    all.sort((a, b) => a.s.seq - b.s.seq);
    assert.ok(all.length >= 8);
    all.forEach(({ pid, s }) => {
      const r = cutAt(n, s.seq);
      assert.equal(SG.nextToPlay(r, n, FX.pins[n], FX.dist), pid, "before seq " + s.seq);
    });
    assert.equal(SG.nextToPlay(cutAt(n, 99), n, FX.pins[n], FX.dist), null);
  });
}

/* ---------- undo, mulligans, breakfast ball ---------- */
test("undoLast takes the highest seq whoever hit it", () => {
  const r = clone(FX.rnd);
  const u = SG.undoLast(r, 3);
  assert.equal(u.pid, "p2");
  assert.deepEqual(u.removed.map(s => s.seq), [2]);
  assert.equal(SG.holeOf(r, "p2", 3).shots.length, 0);
  assert.equal(SG.holeOf(r, "p1", 3).shots.length, 1);
  assert.equal(SG.nextToPlay(r, 3, FX.pins[3], FX.dist), "p2");
  const u2 = SG.undoLast(r, 3);
  assert.equal(u2.pid, "p1");
  assert.equal(SG.undoLast(r, 3), null);
});

test("undoLast takes the putt under a gimme too, and clears done and pickedUp", () => {
  const r = clone(FX.rnd);
  SG.holeOf(r, "p3", 1).shots.pop();                 // Joe's last putt, so Dana's gimme (seq 11) is the highest
  SG.holeOf(r, "p3", 1).done = false;
  SG.holeOf(r, "p2", 1).pickedUp = true;
  const u = SG.undoLast(r, 1);
  assert.equal(u.pid, "p2");
  assert.deepEqual(u.removed.map(s => s.seq), [10, 11]);
  assert.equal(u.removed[1].gimme, true);
  const h = SG.holeOf(r, "p2", 1);
  assert.equal(h.done, false);
  assert.equal("pickedUp" in h, false);
  assert.equal(h.shots.length, 3);
  assert.equal(SG.nextToPlay(r, 1, FX.pins[1], FX.dist) !== null, true);
});

test("undoLast on a holed putt reopens the hole for that player only", () => {
  const r = clone(FX.rnd);
  const u = SG.undoLast(r, 1);
  assert.equal(u.pid, "p3");
  assert.equal(u.removed.length, 1);
  assert.equal(SG.holeOf(r, "p3", 1).done, false);
  assert.equal(SG.holeOf(r, "p1", 1).done, true);
  assert.deepEqual(r.used, FX.rnd.used);   // undoLast doesn't spend anything
});

test("retakes: mulligans per 9 holes, rounded up, less used", () => {
  const r = mk("stroke", 2, [1, 2, 3]);
  put(r, "p1", 2, shot(1, [0, 50]));
  assert.equal(SG.retakes(r, "p1", 2).mull, 1);
  assert.equal(SG.retakes(r, "p1", 2).breakfast, false);
  SG.spend(r, "p1", "mull");
  assert.equal(SG.retakes(r, "p1", 2).mull, 0);
  assert.equal(SG.retakes(r, "p2", 2).mull, 1);
  const r18 = mk("stroke", 2, SG.makeRoute("18", 1, 18));
  assert.equal(SG.retakes(r18, "p1", 1).mull, 2);
  const r10 = mk("stroke", 2, Array.from({ length: 10 }, (_, i) => i + 1));
  assert.equal(SG.retakes(r10, "p1", 1).mull, 2);   // 10 holes: rounded up to 2 nines
  r18.opts.mulls = 2;
  assert.equal(SG.retakes(r18, "p1", 1).mull, 4);
  r18.opts.mulls = 0;
  assert.equal(SG.retakes(r18, "p1", 1).mull, 0);
  r18.opts.mulls = null;
  assert.equal(SG.retakes(r18, "p1", 1).mull, Infinity);
});

test("retakes: breakfast ball is for the first shot of the first hole, once", () => {
  const r = mk("stroke", 2, [4, 5, 6]);
  put(r, "p1", 4, shot(1, [0, 50]));
  assert.equal(SG.retakes(r, "p1", 4).breakfast, true);
  put(r, "p1", 4, shot(3, [0, 80]));
  assert.equal(SG.retakes(r, "p1", 4).breakfast, false);   // not the first shot any more
  put(r, "p2", 5, shot(1, [0, 50]));
  assert.equal(SG.retakes(r, "p2", 5).breakfast, false);   // not the first hole
  put(r, "p2", 4, shot(2, [0, 50]));
  assert.equal(SG.retakes(r, "p2", 4).breakfast, true);
  SG.spend(r, "p2", "breakfast");
  assert.equal(SG.retakes(r, "p2", 4).breakfast, false);   // once
  assert.equal(SG.retakes(r, "p1", 4).breakfast, false);
  // The fixture: Joe has used his.
  const f = clone(FX.rnd);
  SG.holeOf(f, "p3", 1).shots.length = 1;
  assert.equal(SG.retakes(f, "p3", 1).breakfast, false);
  assert.equal(SG.retakes(f, "p3", 1).mull, 0);
  assert.equal(SG.retakes(f, "p2", 1).mull, 1);
});

test("spend counts one and returns the player's record", () => {
  const r = mk("stroke", 2);
  assert.deepEqual(SG.spend(r, "p1", "mull"), { mulls: 1, breakfast: false });
  assert.deepEqual(SG.spend(r, "p1", "mull"), { mulls: 2, breakfast: false });
  assert.deepEqual(SG.spend(r, "p1", "breakfast"), { mulls: 2, breakfast: true });
  assert.deepEqual(r.used.p2, { mulls: 0, breakfast: false });
});

test("pickupAt is par + 4", () => {
  assert.equal(SG.pickupAt(3), 7);
  assert.equal(SG.pickupAt(5), 9);
});

/* ---------- skins ---------- */
test("skins: a tie carries, three ties then a win takes four", () => {
  const r = mk("skins", 3, [1, 2, 3, 4, 5]);
  const c = rctx(par4s);
  playHole(r, 1, { p1: 4, p2: 4, p3: 5 });
  let rr = SG.roundResults(r, c);
  assert.deepEqual(rr.holes[0].low, ["p1", "p2"]);
  assert.deepEqual(rr.holes[0].skin, { pid: null, worth: 1, carriedIn: 0 });
  assert.equal(rr.skins.carry, 1);
  playHole(r, 2, { p1: 4, p2: 4, p3: 4 });
  playHole(r, 3, { p1: 5, p2: 5, p3: 5 });
  rr = SG.roundResults(r, c);
  assert.equal(rr.skins.carry, 3);
  assert.deepEqual(rr.skins.won, { p1: 0, p2: 0, p3: 0 });
  playHole(r, 4, { p1: 5, p2: 3, p3: 4 });
  rr = SG.roundResults(r, c);
  assert.deepEqual(rr.holes[3].skin, { pid: "p2", worth: 4, carriedIn: 3 });
  assert.deepEqual(rr.skins.won, { p1: 0, p2: 4, p3: 0 });
  assert.equal(rr.skins.carry, 0);
  assert.deepEqual(rr.standing, { p1: "0 skins", p2: "4 skins", p3: "0 skins" });
  assert.equal(rr.over, false);
  assert.equal(rr.winner, null);
});

test("skins: leftover is reported at the end, and a win is by most skins", () => {
  const r = mk("skins", 2, [1, 2, 3]);
  const c = rctx(par4s);
  playHole(r, 1, { p1: 3, p2: 4 });
  playHole(r, 2, { p1: 4, p2: 4 });
  assert.equal(SG.roundResults(r, c).skins.leftover, 0);
  playHole(r, 3, { p1: 5, p2: 5 });
  const rr = SG.roundResults(r, c);
  assert.equal(rr.over, true);
  assert.equal(rr.skins.leftover, 2);
  assert.equal(rr.skins.carry, 0);
  assert.deepEqual(rr.skins.won, { p1: 1, p2: 0 });
  assert.equal(rr.winner, "p1");
  assert.equal(rr.standing.p1, "1 skin");
});

test("skins: results stop at the first unfinished hole", () => {
  const r = mk("skins", 2, [1, 2, 3]);
  const c = rctx(par4s);
  playHole(r, 1, { p1: 4, p2: 4 });
  playHole(r, 3, { p1: 3, p2: 5 });        // hole 3 is done but hole 2 hasn't been played
  const rr = SG.roundResults(r, c);
  assert.equal(rr.thru, 1);
  assert.deepEqual(rr.holes.map(h => h.n), [1, 2]);
  assert.equal(rr.holes[1].done, false);
  assert.deepEqual(rr.skins.won, { p1: 0, p2: 0 });
  assert.equal(rr.skins.carry, 1);
  assert.deepEqual(rr.holes[1].skin, { pid: null, worth: 2, carriedIn: 1 });
});

test("skins: a tie for the whole round is a tie", () => {
  const r = mk("skins", 2, [1, 2]);
  playHole(r, 1, { p1: 4, p2: 4 });
  playHole(r, 2, { p1: 4, p2: 4 });
  const rr = SG.roundResults(r, rctx(par4s));
  assert.equal(rr.winner, "tie");
  assert.equal(rr.skins.leftover, 2);
});

/* ---------- stroke play ---------- */
test("stroke play: totals, standing in fmtDiff style, winner or tie", () => {
  const r = mk("stroke", 3, [1, 2]);
  const c = rctx({ 1: 4, 2: 3 });
  playHole(r, 1, { p1: 3, p2: 4, p3: 6 });
  playHole(r, 2, { p1: 3, p2: 3, p3: 3 });
  const rr = SG.roundResults(r, c);
  assert.deepEqual(rr.standing, { p1: "-1", p2: "E", p3: "+2" });
  assert.deepEqual(rr.totals.p3, { strokes: 9, par: 7, toPar: 2 });
  assert.equal(rr.over, true);
  assert.equal(rr.winner, "p1");
  const t = mk("stroke", 2, [1]);
  playHole(t, 1, { p1: 4, p2: 4 });
  assert.equal(SG.roundResults(t, rctx(par4s)).winner, "tie");
});

test("picked-up players keep their strokes, and the hole counts as done", () => {
  const r = mk("stroke", 2, [1]);
  playHole(r, 1, { p1: 4, p2: 8 });
  SG.holeOf(r, "p2", 1).pickedUp = true;
  const h = SG.holeResults(r, rctx(par4s))[0];
  assert.deepEqual(h.pickedUp, { p1: false, p2: true });
  assert.equal(h.strokes.p2, 8);
  assert.equal(h.done, true);
});

/* ---------- match play ---------- */
test("match play: up, down and all square", () => {
  const r = mk("match", 2, [1, 2, 3, 4, 5, 6]);
  const c = rctx(par4s);
  assert.equal(SG.roundResults(r, c).match.text, "All square");
  playHole(r, 1, { p1: 3, p2: 4 });
  let rr = SG.roundResults(r, c);
  assert.equal(rr.match.text, "Ann 1 up");
  assert.deepEqual(rr.standing, { p1: "1 up", p2: "1 dn" });
  assert.deepEqual(rr.holes[0].match, { winner: "p1" });
  playHole(r, 2, { p1: 5, p2: 4 });
  rr = SG.roundResults(r, c);
  assert.equal(rr.match.text, "All square");
  assert.equal(rr.match.leader, null);
  assert.deepEqual(rr.standing, { p1: "AS", p2: "AS" });
  playHole(r, 3, { p1: 4, p2: 4 });
  assert.deepEqual(SG.holeResults(r, c)[2].match, { winner: null });
  playHole(r, 4, { p1: 5, p2: 4 });
  rr = SG.roundResults(r, c);
  assert.equal(rr.match.text, "Bo 1 up");
  assert.deepEqual(rr.match, { leader: "p2", up: 1, left: 2, over: false, text: "Bo 1 up" });
  assert.deepEqual(rr.standing, { p1: "1 dn", p2: "1 up" });
});

test("match play: the match ends once the lead is bigger than the holes left, and play can go on", () => {
  const r = mk("match", 2, [1, 2, 3, 4, 5]);
  const c = rctx(par4s);
  playHole(r, 1, { p1: 3, p2: 4 });
  playHole(r, 2, { p1: 3, p2: 4 });
  let rr = SG.roundResults(r, c);
  assert.deepEqual(rr.match, { leader: "p1", up: 2, left: 3, over: false, text: "Ann 2 up" });
  playHole(r, 3, { p1: 3, p2: 4 });
  rr = SG.roundResults(r, c);
  assert.deepEqual(rr.match, { leader: "p1", up: 3, left: 2, over: true, text: "Ann wins 3 & 2" });
  playHole(r, 4, { p1: 5, p2: 4 });
  rr = SG.roundResults(r, c);
  assert.deepEqual(rr.match, { leader: "p1", up: 2, left: 1, over: true, text: "Ann wins 2 & 1" });
  playHole(r, 5, { p1: 5, p2: 4 });
  rr = SG.roundResults(r, c);
  assert.deepEqual(rr.match, { leader: "p1", up: 1, left: 0, over: true, text: "Ann wins 1 up" });
  assert.equal(rr.winner, "p1");
});

test("match play: wins 3 & 2 on six holes", () => {
  const r = mk("match", 2, [1, 2, 3, 4, 5, 6]);
  playHole(r, 1, { p1: 3, p2: 4 });
  playHole(r, 2, { p1: 3, p2: 4 });
  playHole(r, 3, { p1: 3, p2: 4 });
  playHole(r, 4, { p1: 4, p2: 4 });
  const rr = SG.roundResults(r, rctx(par4s));
  assert.equal(rr.thru, 4);
  assert.equal(rr.match.text, "Ann wins 3 & 2");
  assert.equal(rr.match.over, true);
  assert.equal(rr.over, false);
  assert.equal(rr.winner, null);   // the route isn't played out yet
});

test("match play: Halved and wins 1 up at the end", () => {
  const a = mk("match", 2, [1, 2]);
  playHole(a, 1, { p1: 3, p2: 4 });
  playHole(a, 2, { p1: 5, p2: 4 });
  let rr = SG.roundResults(a, rctx(par4s));
  assert.equal(rr.match.text, "Halved");
  assert.equal(rr.winner, "tie");
  const b = mk("match", 2, [1, 2]);
  playHole(b, 1, { p1: 4, p2: 4 });
  playHole(b, 2, { p1: 5, p2: 4 });
  rr = SG.roundResults(b, rctx(par4s));
  assert.equal(rr.match.text, "Bo wins 1 up");
  assert.equal(rr.winner, "p2");
  assert.equal(SG.roundResults(mk("skins", 2), rctx(par4s)).match, null);
});

/* ---------- closest to the pin ---------- */
test("closest to the pin: only par 3s, only the first shot, only on the green", () => {
  const r = mk("stroke", 3, [1, 2]);
  const pars = { 1: 4, 2: 3 }, pins = { 1: [0, 400], 2: [0, 160] };
  const c = { pars, pins, dist: FX.dist };
  // Hole 1 is a par 4: nobody can be closest.
  put(r, "p1", 1, shot(1, [0, 399], { k: "green" }), true);
  put(r, "p2", 1, shot(2, [0, 399], { k: "green" }), true);
  put(r, "p3", 1, shot(3, [0, 399], { k: "green" }), true);
  assert.equal(SG.holeResults(r, c)[0].ctp, null);
  put(r, "p1", 2, shot(1, [0, 150], { k: "rough" }), false);                  // off the green
  put(r, "p2", 2, shot(2, [0, 158], { k: "green" }), false);                  // 6 ft
  put(r, "p3", 2, shot(3, [0, 159], { k: "green", own: false }), false);      // not on our course
  put(r, "p1", 2, shot(4, [0, 159.9], { k: "green" }), true);                 // a later shot doesn't count
  put(r, "p2", 2, shot(5, [0, 160], { club: "Putter", holed: true }), true);
  put(r, "p3", 2, shot(6, [0, 160], { club: "Putter", holed: true }), true);
  const h = SG.holeResults(r, c)[1];
  assert.deepEqual(h.ctp, { pid: "p2", ft: 6 });
  assert.deepEqual(SG.roundResults(r, c).ctp, [{ n: 2, pid: "p2", ft: 6 }]);
});

test("closest to the pin: nobody on the green means no result; ties go to player order", () => {
  const r = mk("stroke", 2, [1]);
  const c = { pars: { 1: 3 }, pins: { 1: [0, 150] }, dist: FX.dist };
  put(r, "p1", 1, shot(1, [0, 100], { k: "fairway" }), true);
  put(r, "p2", 1, shot(2, [0, 100], { k: "rough" }), true);
  assert.equal(SG.holeResults(r, c)[0].ctp, null);
  const t = mk("stroke", 2, [1]);
  put(t, "p1", 1, shot(1, [3, 148], { k: "green" }), true);
  put(t, "p2", 1, shot(2, [-3, 148], { k: "green" }), true);
  assert.equal(SG.holeResults(t, c)[0].ctp.pid, "p1");
});

/* ---------- bags ---------- */
test("bagFor: learned, default, long and short, without changing the inputs", () => {
  const learned = SL.learnedBag([{ club: "7i", yds: 150 }, { club: "7i", yds: 152 }, { club: "7i", yds: 148 }]);
  const def = SL.DEFAULT_BAG;
  const before = JSON.stringify([learned, def]);
  const l = SG.bagFor("learned", learned, def), d = SG.bagFor("default", learned, def);
  const lg = SG.bagFor("long", learned, def), sh = SG.bagFor("short", learned, def);
  assert.deepEqual(l, learned);
  assert.notEqual(l, learned);
  assert.notEqual(l["7i"], learned["7i"]);
  assert.equal(l["7i"].total, 150);
  assert.deepEqual(d, def);
  assert.notEqual(d, def);
  assert.notEqual(d.Driver, def.Driver);
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " vs " + b);
  close(lg.Driver.total, 253); close(lg.Driver.side, 5.5); close(lg.Driver.len, 0.077);
  close(sh.Driver.total, 202.4); close(sh.Driver.side, 4.5); close(sh.Driver.len, 0.063);
  assert.equal(lg.Driver.cf, def.Driver.cf);
  assert.deepEqual(Object.keys(lg), Object.keys(def));
  assert.equal(JSON.stringify([learned, def]), before);
  d.Driver.total = 1;
  assert.equal(def.Driver.total, 230);
});
