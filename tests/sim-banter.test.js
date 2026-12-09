// Pass-and-play banter tests: node --test tests/sim-banter.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const SB = require("../sim-banter.js");
const F = require("./fixtures/group-round.js");

const stakes = ctx => SB.stakesLine(Object.assign({ game: "stroke", par: 4, strokes: 0, onGreen: false, toPinYds: 100, toPinFt: 300, bestOther: null, othersLeft: 1, skinsWorth: 0 }, ctx));
const shot = ctx => SB.shotLine(Object.assign({ name: "Dana", charName: "Birdie the Hen", club: "7i", yds: 150, lie: "Fairway", kind: "ok", holed: false, isTee: false, strokes: 2, par: 4 }, ctx));
const awardCtx = { pars: F.pars, pins: F.pins, dist: F.dist };
const awards = rnd => SB.roundAwards(rnd, awardCtx);
const clone = o => JSON.parse(JSON.stringify(o));
const SHOT = (seq, club, from, to, k, extra) => Object.assign({ seq, club, from, to, k, lie: k === "green" ? "Green" : "Fairway", own: true, pen: 0 }, extra || {});

/* ---------- the fixture ---------- */

test("stakesLine says exactly what the fixture expects", () => {
  F.banter.stakes.forEach(c => assert.equal(SB.stakesLine(c.ctx), c.says, JSON.stringify(c.ctx)));
});

test("shotLine matches the fixture's tone and pose", () => {
  F.banter.shots.forEach(c => {
    const r = SB.shotLine(c.ctx);
    assert.equal(r.tone, c.tone, r.text);
    assert.equal(r.pose, c.pose, r.text);
    assert.equal(typeof r.text, "string");
  });
});

test("shotLine words match the hand-off banner view-models", () => {
  const [wet, chip, plain] = F.banter.shots.map(c => SB.shotLine(c.ctx).text);
  assert.equal(wet, F.vm.handoffWet.result.text);
  assert.equal(chip, F.vm.handoffBig.result.text);
  assert.equal(plain, F.vm.handoff.result.text);
});

test("roundAwards reproduces expected.awards", () => {
  const a = awards(F.rnd);
  const e = F.expected.awards;
  assert.deepEqual(a.map(x => x.id), ["longestDrive", "closest", "longestPutt", "mostWater", "mostPutts", "worstHole"]);
  const by = id => a.find(x => x.id === id);
  assert.equal(by("longestDrive").pid, e.longestDrive.pid);
  assert.equal(by("longestDrive").value, e.longestDrive.yds);
  assert.equal(by("longestDrive").detail, "260 yds, hole 3");
  assert.equal(by("closest").pid, e.closest.pid);
  assert.equal(by("closest").value, e.closest.ft);
  assert.equal(by("closest").detail, "16 ft, hole 2");
  assert.equal(by("longestPutt").pid, e.longestPutt.pid);
  assert.equal(by("longestPutt").value, e.longestPutt.ft);
  assert.equal(by("longestPutt").detail, "26 ft, hole 1");
  assert.equal(by("mostWater").pid, e.mostWater.pid);
  assert.equal(by("mostWater").value, e.mostWater.count);
  assert.equal(by("mostWater").detail, "1");
  assert.equal(by("mostPutts").pid, e.mostPutts.pid);
  assert.equal(by("mostPutts").value, e.mostPutts.count);
  assert.equal(by("mostPutts").detail, "3");
  assert.equal(by("worstHole").pid, e.worstHole.pid);
  assert.equal(by("worstHole").value, e.worstHole.over);
  assert.equal(by("worstHole").detail, "5 on the par-4 1st");
  assert.equal(by("worstHole").title, "Worst hole");
  assert.equal(by("mostWater").title, "Most water balls");
});

test("the fixture's roundCard awards agree with the model's", () => {
  const cards = F.vm.roundCard.awards;
  const a = awards(F.rnd);
  cards.forEach((c, i) => {
    assert.equal(c.title, a[i].title);
    assert.equal(c.detail, a[i].detail);
  });
});

test("same input, same words", () => {
  F.banter.stakes.forEach(c => assert.equal(SB.stakesLine(c.ctx), SB.stakesLine(c.ctx)));
  assert.deepEqual(awards(F.rnd), awards(F.rnd));
  assert.deepEqual(SB.shotLine(F.banter.shots[0].ctx), SB.shotLine(F.banter.shots[0].ctx));
});

/* ---------- awards: ties and gaps ---------- */

test("awards: no shots, no winners", () => {
  const empty = clone(F.rnd);
  empty.by = { p1: { holes: {} }, p2: { holes: {} }, p3: { holes: {} } };
  assert.deepEqual(awards(empty), []);
  const none = clone(F.rnd);
  delete none.by.p3;
  assert.ok(awards(none).every(a => a.pid !== "p3"));
});

test("awards: with no water ball, no putts and no bad hole, those awards are left out", () => {
  const rnd = clone(F.rnd);
  rnd.players = rnd.players.slice(0, 1);
  rnd.by = { p1: { holes: { 1: { done: true, shots: [
    SHOT(1, "Driver", [0, 0], [0, 250], "fairway", { kind: "ok", yds: 250 }),
    SHOT(2, "8i", [0, 250], [0, 400], "green", { kind: "ok", yds: 150, holed: true }),
  ] } } } };
  const ids = awards(rnd).map(a => a.id);
  assert.deepEqual(ids, ["longestDrive"]);
});

test("awards: a gimme is not a putt, a water ball counts only as kind water", () => {
  const rnd = clone(F.rnd);
  rnd.players = rnd.players.slice(0, 1);
  rnd.by = { p1: { holes: { 1: { done: true, shots: [
    SHOT(1, "Putter", [0, 390], [0, 399], "green", { ft: 30 }),
    SHOT(2, "Putter", [0, 399], [0, 400], "green", { gimme: true }),
  ] } } } };
  const a = awards(rnd);
  assert.equal(a.find(x => x.id === "mostPutts").value, 1);
  assert.equal(a.find(x => x.id === "longestPutt"), undefined);
});

test("awards: longest drive ties go to the earliest hole, then player order", () => {
  const rnd = clone(F.rnd);
  rnd.route = [1, 3];
  rnd.players = rnd.players.slice(0, 2);
  const drive = y => SHOT(1, "Driver", [0, 0], [0, y], "fairway", { kind: "ok", yds: y });
  rnd.by = {
    p1: { holes: { 1: { done: false, shots: [drive(240)] }, 3: { done: false, shots: [drive(250)] } } },
    p2: { holes: { 1: { done: false, shots: [drive(250)] }, 3: { done: false, shots: [drive(250)] } } },
  };
  const a = awards(rnd).find(x => x.id === "longestDrive");
  assert.equal(a.pid, "p2");
  assert.equal(a.detail, "250 yds, hole 1");
  rnd.by.p1.holes[1].shots = [drive(250)];   // same hole, same yards: player order
  assert.equal(awards(rnd).find(x => x.id === "longestDrive").pid, "p1");
});

test("awards: a water ball or an off-course tee shot is not a drive; a re-tee is", () => {
  const rnd = clone(F.rnd);
  rnd.route = [1];
  rnd.players = rnd.players.slice(0, 1);
  rnd.by = { p1: { holes: { 1: { done: false, shots: [
    SHOT(1, "Driver", [0, 0], [0, 0], "tee", { kind: "off", pen: 1, yds: 300 }),
    SHOT(2, "Driver", [0, 0], [0, 210], "fairway", { kind: "ok", yds: 210 }),
    SHOT(3, "Driver", [0, 210], [0, 215], "fairway", { kind: "water", pen: 1, yds: 400 }),
  ] } } } };
  assert.equal(awards(rnd).find(x => x.id === "longestDrive").value, 210);
});

test("awards: most water ties go to whoever got there first, then player order", () => {
  const rnd = clone(F.rnd);
  rnd.route = [1, 2];
  rnd.players = rnd.players.slice(0, 2);
  const wet = () => SHOT(1, "Driver", [0, 0], [0, 100], "fairway", { kind: "water", pen: 1, yds: 100 });
  rnd.by = {
    p1: { holes: { 1: { done: true, shots: [] }, 2: { done: true, shots: [wet()] } } },
    p2: { holes: { 1: { done: true, shots: [wet()] }, 2: { done: true, shots: [] } } },
  };
  const a = awards(rnd).find(x => x.id === "mostWater");
  assert.equal(a.pid, "p2");   // p2 got their ball wet on hole 1, p1 on hole 2
  assert.equal(a.detail, "1");
  rnd.by.p1.holes[1].shots = [wet()];
  assert.equal(awards(rnd).find(x => x.id === "mostWater").pid, "p1");   // now both on hole 1: player order
  rnd.by.p2.holes[2].shots = [wet()];
  const two = awards(rnd).find(x => x.id === "mostWater");
  assert.equal(two.pid, "p1");   // p1 reached 1 on hole 1 but p2 reached 2 later? p1 has 2 too: p1 at hole 2, p2 at hole 2
  assert.equal(two.detail, "2");
});

test("awards: worst hole ties go to the earliest hole, and an unfinished hole is not counted", () => {
  const rnd = clone(F.rnd);
  rnd.route = [1, 2, 3];
  rnd.players = rnd.players.slice(0, 2);
  const pile = n => Array.from({ length: n }, (_, i) => SHOT(i + 1, "7i", [0, 0], [0, 50], "fairway", { kind: "ok", yds: 50 }));
  rnd.by = {
    p1: { holes: { 1: { done: true, shots: pile(4) }, 3: { done: false, shots: pile(12) } } },
    p2: { holes: { 1: { done: true, shots: pile(4) }, 2: { done: true, shots: pile(4) } } },
  };
  const w = awards(rnd).find(x => x.id === "worstHole");
  assert.equal(w.pid, "p2");   // hole 2 is par 3 and p2 took 4: +1, the others are par or still playing
  assert.equal(w.detail, "4 on the par-3 2nd");
  rnd.by.p2.holes[2].shots = pile(3);
  assert.equal(awards(rnd).find(x => x.id === "worstHole"), undefined);   // nobody is over par on a finished hole
});

test("awards: closest ignores a tee shot off the green, a re-tee and par 4s", () => {
  const rnd = clone(F.rnd);
  const p1 = rnd.by.p1.holes;
  p1[2].shots = [SHOT(1, "7i", [0, 0], [30, 150], "rough", { kind: "ok", yds: 153 })];
  rnd.by.p2.holes[2].shots = [SHOT(2, "8i", [0, 0], [0, 150], "green", { kind: "ok", yds: 150 })];
  assert.equal(awards(rnd).find(x => x.id === "closest").pid, "p2");   // Joe's re-tee still does not count
  rnd.by.p2.holes[2].shots = [];
  rnd.by.p3.holes[2].shots = rnd.by.p3.holes[2].shots.slice(0, 1);
  assert.equal(awards(rnd).find(x => x.id === "closest"), undefined);
});

/* ---------- stakes ---------- */

test("stakes: stroke play says the score and nothing more", () => {
  assert.equal(stakes({ onGreen: true, strokes: 2, toPinFt: 8, toPinYds: 3 }), "8 ft for birdie");
  assert.equal(stakes({ onGreen: true, strokes: 3, toPinFt: 2.4, toPinYds: 1 }), "2 ft for par");
  assert.equal(stakes({ onGreen: true, strokes: 4, toPinFt: 20, toPinYds: 7 }), "20 ft for bogey");
  assert.equal(stakes({ onGreen: true, strokes: 2, par: 5, toPinFt: 20, toPinYds: 7 }), "20 ft for eagle");
  assert.equal(stakes({ onGreen: true, strokes: 8, toPinFt: 6, toPinYds: 2 }), "6 ft for a 9");
  assert.equal(stakes({ strokes: 1, toPinYds: 147.6 }), "148 to the pin");
  assert.equal(stakes({ strokes: 0, par: 4, toPinYds: 391 }), "Par 4 · 391 to the pin");
});

test("stakes: stroke play, others finished or not, says no more", () => {
  assert.equal(stakes({ onGreen: true, strokes: 2, toPinFt: 8, bestOther: 4, othersLeft: 0 }), "8 ft for birdie");
});

test("stakes: skins, carried and halved", () => {
  const g = { game: "skins", onGreen: true, strokes: 2, toPinFt: 9, toPinYds: 3, skinsWorth: 3, bestOther: 4, othersLeft: 0 };
  assert.equal(stakes(g), "9 ft for birdie · to win 3 skins");
  assert.equal(stakes(Object.assign({}, g, { bestOther: 3 })), "9 ft for birdie · to keep 3 skins alive");
  assert.equal(stakes(Object.assign({}, g, { bestOther: 2 })), "9 ft for birdie");   // can't win or halve: just the putt
  assert.equal(stakes(Object.assign({}, g, { othersLeft: 1, bestOther: null, skinsWorth: 1 })), "9 ft for birdie · for a skin");
  assert.equal(stakes(Object.assign({}, g, { othersLeft: 2, bestOther: 4 })), "9 ft for birdie · for 3 skins");
});

test("stakes: skins off the green and on a par-3 tee", () => {
  assert.equal(stakes({ game: "skins", strokes: 1, toPinYds: 150, skinsWorth: 1, othersLeft: 1 }), "150 to the pin · for a skin");
  assert.equal(stakes({ game: "skins", strokes: 0, par: 5, toPinYds: 500, skinsWorth: 2 }), "Par 5 · 500 to the pin · for 2 skins");
  assert.equal(stakes({ strokes: 0, par: 3, toPinYds: 160, ctpBest: { name: "Dana", ft: 14.2 } }), "Par 3 · 160 to the pin · to beat Dana's 14 ft");
  // ctpBest only matters on a tee shot
  assert.equal(stakes({ strokes: 1, par: 3, toPinYds: 30, ctpBest: { name: "Dana", ft: 14 } }), "30 to the pin");
});

test("stakes: match play, win, halve, square and clinch", () => {
  const m = (up, left, over) => stakes(Object.assign({ game: "match", onGreen: true, strokes: 2, toPinFt: 6, toPinYds: 2, bestOther: 4, othersLeft: 0, match: { up, left } }, over));
  assert.equal(m(0, 5), "6 ft for birdie · to win the hole");
  assert.equal(m(-1, 5), "6 ft for birdie · to square the match");
  assert.equal(m(2, 2), "6 ft for birdie · to win the match");
  assert.equal(m(0, 5, { bestOther: 3 }), "6 ft for birdie · to halve the hole");
  assert.equal(m(2, 2, { bestOther: 3 }), "6 ft for birdie · to win the match");   // halving still closes it out
  assert.equal(m(0, 5, { bestOther: 2 }), "6 ft for birdie");
  assert.equal(m(0, 5, { othersLeft: 1 }), "6 ft for birdie");
  assert.equal(stakes({ game: "match", strokes: 0, par: 4, toPinYds: 380, match: { up: 2, left: 2 } }), "Par 4 · 380 to the pin · for the match");
});

test("stakes: every line fits the banner, even with long names and big numbers", () => {
  const cases = [
    { game: "skins", onGreen: true, strokes: 2, toPinFt: 120, toPinYds: 40, bestOther: 6, othersLeft: 0, skinsWorth: 12, par: 4 },
    { game: "skins", onGreen: true, strokes: 9, par: 5, toPinFt: 120, toPinYds: 40, bestOther: 11, othersLeft: 0, skinsWorth: 12 },
    { game: "skins", strokes: 0, par: 5, toPinYds: 640, skinsWorth: 12, othersLeft: 3 },
    { game: "stroke", strokes: 0, par: 3, toPinYds: 230, ctpBest: { name: "Bartholomew-James", ft: 123.4 } },
    { game: "skins", strokes: 0, par: 3, toPinYds: 230, skinsWorth: 12, ctpBest: { name: "Bartholomew-James", ft: 123.4 } },
    { game: "match", onGreen: true, strokes: 12, par: 3, toPinFt: 100, toPinYds: 33, bestOther: 14, othersLeft: 0, match: { up: -1, left: 18 } },
  ];
  cases.concat(F.banter.stakes.map(c => c.ctx)).forEach(c => {
    const s = SB.stakesLine(c);
    assert.ok(s.length <= 48, s.length + ": " + s);
    assert.ok(s.length > 0);
  });
  assert.match(SB.stakesLine(cases[3]), /Bartholom\S* ?'s 124 ft|to beat/);
});

/* ---------- shot lines ---------- */

test("shotLine: water uses the character's name, but never for Classic", () => {
  const w = shot({ kind: "water", name: "Joe", charName: "Captain Bogey", isTee: true });
  assert.equal(w.text, "Captain Bogey is wet! +1, dropped where it went in");
  assert.deepEqual([w.tone, w.pose], ["bad", "sulk"]);
  const c = shot({ kind: "water", name: "Joe", charName: "Classic" });
  assert.equal(c.text, "Joe is wet! +1, dropped where it went in");
  assert.equal(shot({ kind: "water", name: "Joe", charName: "classic" }).text, c.text);
  assert.equal(shot({ kind: "water", name: "Joe", charName: undefined }).text, c.text);
  assert.equal(shot({ kind: "water", name: "Me", charName: "Classic" }).text, "I'm wet! +1, dropped where it went in");
});

test("shotLine: chip-in is big, with the score; Classic keeps the plain shout", () => {
  const c = shot({ holed: true, chipIn: true, name: "Me", charName: "Classic", strokes: 2, par: 3, club: "LW" });
  assert.deepEqual(c, { text: "CHIP-IN! Birdie 2", tone: "big", pose: "cheer" });
  const h = shot({ holed: true, chipIn: true, name: "Dana", charName: "Birdie the Hen", strokes: 3, par: 4 });
  assert.equal(h.text, "CHIP-IN! Birdie the Hen, Birdie 3");
  assert.equal(h.tone, "big");
  assert.ok(!/Classic/.test(shot({ holed: true, chipIn: true, name: "Joe", charName: "Classic", strokes: 3, par: 3 }).text));
});

test("shotLine: off the course", () => {
  const o = shot({ kind: "off", isTee: true });
  assert.equal(o.text, "Dana is off the course! +1, hit again from the tee");
  assert.equal(o.tone, "bad");
  assert.equal(shot({ kind: "off" }).text, "Dana is off the course! +1, hit it again");
});

test("shotLine: hole in one, albatross, eagle and birdie are big and cheer", () => {
  const hio = shot({ holed: true, strokes: 1, par: 3, isTee: true, club: "7i" });
  assert.match(hio.text, /^HOLE IN ONE! Dana/);
  assert.deepEqual([hio.tone, hio.pose], ["big", "cheer"]);
  assert.match(shot({ holed: true, strokes: 2, par: 5 }).text, /^ALBATROSS!/);
  assert.match(shot({ holed: true, strokes: 3, par: 5 }).text, /^EAGLE!/);
  const b = shot({ holed: true, club: "Putter", ft: 26, strokes: 3, par: 4 });
  assert.equal(b.text, "BIRDIE! Dana holes a 26 ft putt");
  assert.deepEqual([b.tone, b.pose], ["big", "cheer"]);
  assert.equal(shot({ holed: true, club: "Putter", ft: 3, strokes: 3, par: 4, name: "Me" }).text, "BIRDIE! I hole out");
});

test("shotLine: par and worse holed are plain; a three-putt is bad", () => {
  assert.deepEqual(shot({ holed: true, club: "Putter", ft: 4, strokes: 4, par: 4 }), { text: "Dana holes out · Par", tone: "plain", pose: null });
  assert.equal(shot({ holed: true, club: "Putter", ft: 4, strokes: 5, par: 4 }).text, "Dana holes out · Bogey");
  const t = shot({ holed: true, club: "Putter", ft: 4, strokes: 5, par: 4, putts: 3 });
  assert.equal(t.text, "Dana holes out · Bogey · 3 putts");
  assert.equal(t.tone, "bad");
  assert.equal(shot({ holed: true, club: "Putter", ft: 4, strokes: 3, par: 4, putts: 3 }).tone, "big");   // a birdie after a long way in still gets its cheer
});

test("shotLine: a putt within a foot is a near miss", () => {
  const m = shot({ club: "Putter", ft: 15, toPinFt: 0.7, onGreen: true });
  assert.equal(m.text, "So close! Dana's 15 ft putt stops 8 in away");
  assert.equal(m.tone, "bad");
  assert.equal(shot({ club: "Putter", ft: 15, toPinFt: 2.6, onGreen: true }).text, "Dana · Putter · 15 ft · 3 ft to go");
  assert.equal(shot({ club: "Putter", ft: 15, toPinFt: 2.6 }).tone, "plain");
});

test("shotLine: a putt for the win", () => {
  const win = shot({ holed: true, club: "Putter", ft: 12, strokes: 3, par: 4, forWin: "skin" });
  assert.equal(win.text, "BIRDIE! Dana holes a 12 ft putt · wins the skin");
  assert.deepEqual([win.tone, win.pose], ["big", "cheer"]);
  const par = shot({ holed: true, club: "Putter", ft: 5, strokes: 4, par: 4, forWin: "match" });
  assert.equal(par.text, "Dana holes out · Par · wins the match");
  assert.equal(par.tone, "big");
  const miss = shot({ club: "Putter", ft: 12, toPinFt: 3, forWin: "hole" });
  assert.equal(miss.text, "Missed it! Dana · Putter · 12 ft · 3 ft to go · for the hole");
  assert.equal(miss.tone, "bad");
});

test("shotLine: longest drive so far, and rankings", () => {
  const l = shot({ isTee: true, club: "Driver", yds: 262, par: 4, strokes: 1, longestDriveSoFar: 260, rankLongest: 1, ofBalls: 3 });
  assert.equal(l.text, "Dana · Driver · 262 yds · Fairway · longest drive so far");
  assert.equal(l.tone, "good");
  // a shorter drive is just a ranking
  const s = shot({ isTee: true, club: "Driver", yds: 240, par: 5, strokes: 1, longestDriveSoFar: 260, rankLongest: 2, ofBalls: 2 });
  assert.equal(s.text, "Dana · Driver · 240 yds · Fairway · 2nd longest");
  assert.equal(s.tone, "plain");
  // the longest on this hole, but not of the round
  assert.equal(shot({ isTee: true, club: "Driver", yds: 240, par: 4, strokes: 1, longestDriveSoFar: 260, rankLongest: 1, ofBalls: 3 }).text, "Dana · Driver · 240 yds · Fairway · longest");
  // the first drive of the round has nothing to beat, and a par 3 tee shot is not a drive
  assert.equal(shot({ isTee: true, club: "Driver", yds: 240, par: 4, strokes: 1 }).tone, "plain");
  assert.equal(shot({ isTee: true, club: "7i", yds: 170, par: 3, strokes: 1, longestDriveSoFar: 100 }).tone, "plain");
  // a water ball off the tee is never a long drive
  assert.equal(shot({ isTee: true, yds: 300, par: 4, kind: "water", longestDriveSoFar: 100 }).tone, "bad");
  assert.equal(shot({ rankClosest: 2, ofBalls: 3, yds: 148, club: "7i" }).text, "Dana · 7i · 148 yds · Fairway · 2nd closest");
  assert.equal(shot({ rankClosest: 1, ofBalls: 3 }).text.split(" · ").pop(), "closest");
  assert.equal(shot({ rankClosest: 1, ofBalls: 1 }).text, "Dana · 7i · 150 yds · Fairway");
  assert.equal(shot({ rankClosest: 3, ofBalls: 4 }).text.split(" · ").pop(), "3rd closest");
  assert.equal(shot({ rankClosest: 12, ofBalls: 13 }).text.split(" · ").pop(), "12th closest");
});

test("shotLine: a gimme and a green with feet to go", () => {
  assert.equal(shot({ gimme: true, club: "Putter", strokes: 4, par: 4 }).text, "Gimme! Dana · Par");
  assert.equal(shot({ lie: "Green", onGreen: true, toPinFt: 12 }).text, "Dana · 7i · 150 yds · Green · 12 ft out");
});

test("shotLine: always returns a text, a known tone and a known pose", () => {
  const tones = ["plain", "good", "bad", "big"], poses = ["cheer", "sulk", null];
  [{}, { name: "Dana" }, { name: "Dana", kind: "water" }, { name: "Me", holed: true }, { name: "Me", club: "Putter" }].forEach(c => {
    const r = SB.shotLine(c);
    assert.equal(typeof r.text, "string");
    assert.ok(r.text.length > 0);
    assert.ok(tones.includes(r.tone));
    assert.ok(poses.includes(r.pose));
  });
});

/* ---------- a stroke-play and a match-play round, start to finish ---------- */

test("a stroke-play hole, line by line", () => {
  const hole = [
    stakes({ game: "stroke", strokes: 0, par: 4, toPinYds: 410, othersLeft: 1 }),
    shot({ isTee: true, club: "Driver", yds: 250, strokes: 1, par: 4, lie: "Fairway", rankLongest: 1, ofBalls: 2, longestDriveSoFar: 240 }).text,
    stakes({ game: "stroke", strokes: 2, par: 4, onGreen: true, toPinFt: 24, toPinYds: 8, othersLeft: 0, bestOther: 4 }),
    shot({ holed: true, club: "Putter", ft: 24, strokes: 3, par: 4 }).text,
  ];
  assert.deepEqual(hole, [
    "Par 4 · 410 to the pin",
    "Dana · Driver · 250 yds · Fairway · longest drive so far",
    "24 ft for birdie",
    "BIRDIE! Dana holes a 24 ft putt",
  ]);
});

test("a match-play hole, line by line", () => {
  const hole = [
    stakes({ game: "match", strokes: 0, par: 3, toPinYds: 170, match: { up: 0, left: 3 }, ctpBest: { name: "Joe", ft: 9 } }),
    stakes({ game: "match", strokes: 2, par: 3, onGreen: true, toPinFt: 7, toPinYds: 2, bestOther: 3, othersLeft: 0, match: { up: -1, left: 1 } }),
    shot({ club: "Putter", ft: 7, toPinFt: 0.4, forWin: "hole" }).text,
    shot({ holed: true, club: "Putter", ft: 7, strokes: 3, par: 3, forWin: "hole" }).text,
  ];
  assert.deepEqual(hole, [
    "Par 3 · 170 to the pin · to beat Joe's 9 ft",
    "7 ft for par · to halve the hole",
    "So close! Dana's 7 ft putt stops 5 in away · for the hole",
    "Dana holes out · Par · wins the hole",
  ]);
});

test("scoreName uses the page's words", () => {
  assert.equal(SB.scoreName(1, 3), "Hole in one");
  assert.equal(SB.scoreName(2, 5), "Albatross");
  assert.equal(SB.scoreName(3, 5), "Eagle");
  assert.equal(SB.scoreName(3, 4), "Birdie");
  assert.equal(SB.scoreName(4, 4), "Par");
  assert.equal(SB.scoreName(5, 4), "Bogey");
  assert.equal(SB.scoreName(9, 4), "+5");
});
