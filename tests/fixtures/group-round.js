/* A pass-and-play round to build and test against (plans/pass-and-play.md, unit 0).
   Three players, three holes: hole 1 (par 4) has a water ball and a gimme, hole 2 (par 3) has an off-course
   tee shot and a chip-in, hole 3 (par 5) is in progress (two of three have teed off).

   Points here are plain [x, y] in YARDS on a flat field, not [lon, lat]: every model function takes a
   `dist(a, b)` (yards) from its caller, so the tests use `dist` below and the page passes its own yards().
   Every hole's tee is [0, 0] and its pin is straight up the y axis.

   Loads in node (module.exports) and in a browser page (window.GroupFixture). Don't change the numbers
   without changing `expected`: the model tests (sim-group) and the banter tests (sim-banter) both read it. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.GroupFixture = f(); })(this, function () {
  "use strict";
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const pars = { 1: 4, 2: 3, 3: 5 };
  const pins = { 1: [0, 400], 2: [0, 160], 3: [0, 500] };
  const tees = { 1: [0, 0], 2: [0, 0], 3: [0, 0] };

  // Shot records have the solo practice round's shape (sim.js hit / hitPutt), plus `seq`: the order of play on
  // that hole across all players. kind: "ok" | "water" | "off" (putts and gimmes have none). A gimme is its own
  // record with gimme: true and counts as a stroke, as in a solo round.
  const S = (seq, club, from, to, k, extra) => Object.assign({ seq, club, from, to, k, lie: LIE[k], own: true, pen: 0 }, extra || {});
  const LIE = { fairway: "Fairway", rough: "Rough", green: "Green", tee: "Tee", bunker: "Bunker" };

  const rnd = {
    id: "fixture1", date: "2026-12-09",
    route: [1, 2, 3], at: 2,
    players: [
      { id: "p1", name: "Me", color: "#e8402f", char: "classic", bag: "learned", me: true },
      { id: "p2", name: "Dana", color: "#2f7de8", char: "hen", bag: "default" },
      { id: "p3", name: "Joe", color: "#f5c518", char: "pirate", bag: "long" },
    ],
    game: "skins",
    opts: { mulls: 1, caddy: true, gimmeFt: 3, puttOutFt: 6, wind: null, stimp: 8 },
    by: {
      p1: { holes: {
        1: { done: true, shots: [
          S(1, "Driver", [0, 0], [5, 250], "fairway", { kind: "ok", yds: 250, carry: 225 }),
          S(6, "8i", [5, 250], [3, 392], "green", { kind: "ok", yds: 142, carry: 135 }),
          S(9, "Putter", [3, 392], [0, 400], "green", { holed: true, ft: 26 }),
        ] },
        2: { done: true, shots: [
          S(1, "7i", [0, 0], [8, 150], "rough", { kind: "ok", yds: 150, carry: 146 }),
          S(5, "LW", [8, 150], [0, 160], "green", { kind: "ok", yds: 13, carry: 10, holed: true }),   // a chip-in
        ] },
        3: { done: false, shots: [
          S(1, "Driver", [0, 0], [0, 260], "fairway", { kind: "ok", yds: 260, carry: 232 }),
        ] },
      } },
      p2: { holes: {
        1: { done: true, shots: [
          S(2, "Driver", [0, 0], [-20, 220], "rough", { kind: "ok", yds: 221, carry: 210 }),
          S(5, "6i", [-20, 220], [-5, 385], "green", { kind: "ok", yds: 166, carry: 158 }),
          S(8, "Putter", [-5, 385], [-1, 397], "green", { ft: 30 }),
          S(10, "Putter", [-1, 397], [0, 399.3], "green", { ft: 10 }),
          S(11, "Putter", [0, 399.3], [0, 400], "green", { gimme: true }),
        ] },
        2: { done: true, shots: [
          S(2, "8i", [0, 0], [2, 155], "green", { kind: "ok", yds: 155, carry: 150 }),
          S(6, "Putter", [2, 155], [0.5, 159.6], "green", { ft: 15 }),
          S(7, "Putter", [0.5, 159.6], [0, 160], "green", { gimme: true }),
        ] },
        3: { done: false, shots: [
          S(2, "Driver", [0, 0], [10, 240], "fairway", { kind: "ok", yds: 240, carry: 220 }),
        ] },
      } },
      p3: { holes: {
        1: { done: true, shots: [
          S(3, "Driver", [0, 0], [28, 178], "rough", { kind: "water", pen: 1, yds: 182, carry: 182 }),   // dropped where it went in
          S(4, "5i", [28, 178], [10, 370], "fairway", { kind: "ok", yds: 193, carry: 180 }),
          S(7, "SW", [10, 370], [0, 398], "green", { kind: "ok", yds: 30, carry: 26 }),
          S(12, "Putter", [0, 398], [0, 400], "green", { holed: true, ft: 6 }),
        ] },
        2: { done: true, shots: [
          S(3, "7i", [0, 0], [0, 0], "tee", { kind: "off", pen: 1, yds: 0, carry: 0 }),   // off course: replay from the tee
          S(4, "7i", [0, 0], [-3, 158], "green", { kind: "ok", yds: 158, carry: 152 }),
          S(8, "Putter", [-3, 158], [0, 160], "green", { holed: true, ft: 11 }),
        ] },
      } },
    },
    used: { p1: { mulls: 0, breakfast: false }, p2: { mulls: 0, breakfast: false }, p3: { mulls: 1, breakfast: true } },
  };

  // What the model (sim-group.js) must say about rnd. Strokes = shots + penalties (gimmes are shots).
  const expected = {
    strokes: { 1: { p1: 3, p2: 5, p3: 5 }, 2: { p1: 2, p2: 3, p3: 4 } },
    teeOrder: { 0: ["p1", "p2", "p3"], 1: ["p1", "p2", "p3"], 2: ["p1", "p2", "p3"] },   // ties on hole 1 keep the order
    nextToPlay3: "p3",                 // hole 3: Joe hasn't teed off yet
    holeDone: { 1: true, 2: true, 3: false },
    thru: 2,                            // holes finished, in route order
    totals: { p1: { strokes: 5, par: 7, toPar: -2 }, p2: { strokes: 8, par: 7, toPar: 1 }, p3: { strokes: 9, par: 7, toPar: 2 } },
    skins: { won: { p1: 2, p2: 0, p3: 0 }, carry: 0 },
    ctp: [{ n: 2, pid: "p2", ft: 16 }], // Dana's tee shot, 16.2 ft; Joe's re-tee after going off course doesn't count
    standing: { p1: "2 skins", p2: "0 skins", p3: "0 skins" },
    awards: {                           // roundAwards: every shot in the round, the unfinished hole included
      longestDrive: { pid: "p1", yds: 260 },
      closest: { pid: "p2", ft: 16 },
      longestPutt: { pid: "p1", ft: 26 },
      mostWater: { pid: "p3", count: 1 },
      mostPutts: { pid: "p2", count: 3 },   // gimmes aren't counted as putts here
      worstHole: { pid: "p2", n: 1, over: 1 },   // ties: earliest hole, then player order
    },
  };

  /* ---------- view-models for the cards (sim-group-ui.js) ----------
     The builders take these plain objects and return HTML strings. sim.js builds them from rnd. */
  const charSvg = null;   // the preview page passes SimCharacters.svg; null here keeps the fixture node-friendly
  const vm = {
    topBar: { name: "Dana", color: "#2f7de8", line2: "Hole 3 · Par 5 · shot 2", standing: "0 skins", standingSub: "thru 2" },
    topBarLong: { name: "Bartholomew-James", color: "#f5c518", line2: "Hole 18 · Par 5 · shot 11", standing: "+12", standingSub: "thru 17" },
    handoff: {
      result: { name: "Dana", color: "#2f7de8", text: "Dana · Driver · 240 yds · Fairway · 2nd longest", tone: "plain" },
      cheer: null,
      mull: { pid: "p2", label: "Dana: take it again · 1 left", breakfast: false },
      next: { pid: "p3", name: "Joe", color: "#f5c518", char: "pirate", stakes: "Par 5 · 500 to the pin", sub: "tap when you have the phone" },
    },
    handoffBig: {
      result: { name: "Me", color: "#e8402f", text: "CHIP-IN! Birdie 2", tone: "big" },
      cheer: { charName: "Classic", line: "Tips cap. Acts like he meant it." },
      mull: null,
      next: { pid: "p2", name: "Dana", color: "#2f7de8", char: "hen", stakes: "16 ft for birdie · to halve the skin", sub: "tap when you have the phone" },
    },
    handoffWet: {
      result: { name: "Joe", color: "#f5c518", text: "Captain Bogey is wet! +1, dropped where it went in", tone: "bad" },
      cheer: null,
      mull: { pid: "p3", label: "Joe: take it again · free (breakfast ball)", breakfast: true },
      next: { pid: "p1", name: "Me", color: "#e8402f", char: "classic", stakes: "150 to the pin · for a skin", sub: "tap when you have the phone" },
    },
    players: {
      players: [
        { name: "Me", color: "#e8402f", char: "classic", bag: "learned", me: true, open: false },
        { name: "Dana", color: "#2f7de8", char: "hen", bag: "default", open: true },
        { name: "Joe", color: "#f5c518", char: "pirate", bag: "long", open: false },
        { name: "", color: "#ffffff", char: "yeti", bag: "short", open: false },
      ],
      bags: { learned: "My bag", default: "Default", long: "Long hitter", short: "Short hitter" },
      holes: { kind: "3", start: 1, nh: 18, options: [
        { v: "3", label: "3 holes", sub: "1–3" }, { v: "6", label: "6", sub: "1–6" }, { v: "9", label: "9", sub: "1–9" },
        { v: "18", label: "18", sub: "1–18" }, { v: "par3", label: "Par 3s", sub: "4 holes" }] },
      game: "skins", canMatch: false,
      opts: { caddy: true, mulls: 1 },
      windText: "10 mph from the W", speedText: "Slow · 8",
      same: { text: "Same again: Me, Dana, Joe" },
      canAdd: false, canStart: true,
    },
    holeCard: {
      n: 2, par: 3,
      rows: [
        { name: "Me", color: "#e8402f", strokes: 2, label: "Birdie", best: true },
        { name: "Dana", color: "#2f7de8", strokes: 3, label: "Par" },
        { name: "Joe", color: "#f5c518", strokes: 4, label: "Bogey" },
      ],
      result: "Skin to Me (worth 1)", ctp: "Closest to the pin: Dana, 16 ft",
      next: { a: "gp-next", label: "Next: Hole 3 ›" },
    },
    roundCard: {
      title: "Skins · Fox Hollow Golf Club", sub: "Me leads with 2 skins, thru 2 of 3",
      holes: [{ n: 1, par: 4 }, { n: 2, par: 3 }, { n: 3, par: 5 }],
      rows: [
        { name: "Me", color: "#e8402f", cells: [3, 2, ""], total: 5, standing: "2 skins" },
        { name: "Dana", color: "#2f7de8", cells: [5, 3, ""], total: 8, standing: "0 skins" },
        { name: "Joe", color: "#f5c518", cells: [5, 4, ""], total: 9, standing: "0 skins" },
      ],
      gameLine: "Skins: Me 2 · Dana 0 · Joe 0",
      awards: [
        { title: "Longest drive", name: "Me", color: "#e8402f", detail: "260 yds, hole 3" },
        { title: "Closest to the pin", name: "Dana", color: "#2f7de8", detail: "16 ft, hole 2" },
        { title: "Longest putt holed", name: "Me", color: "#e8402f", detail: "26 ft, hole 1" },
        { title: "Most water balls", name: "Joe", color: "#f5c518", detail: "1" },
      ],
      done: false, cur: 3,
    },
  };

  /* ---------- inputs for the banter (sim-banter.js) ---------- */
  const banter = {
    // stakesLine: what's riding on the next shot, said on the hand-off banner. Short: it must fit an iPhone SE.
    // strokes = strokes taken so far on the hole, so holing the next one makes strokes + 1.
    // bestOther = the lowest finished score of the others on this hole (null if none has finished).
    stakes: [
      { ctx: { game: "skins", par: 4, strokes: 2, onGreen: true, toPinYds: 4, toPinFt: 12, bestOther: 4, othersLeft: 0, skinsWorth: 3 }, says: "12 ft for birdie · to win 3 skins" },
      { ctx: { game: "skins", par: 3, strokes: 1, onGreen: true, toPinYds: 2, toPinFt: 5, bestOther: 3, othersLeft: 0, skinsWorth: 1 }, says: "5 ft for birdie · to win the skin" },
      { ctx: { game: "skins", par: 3, strokes: 1, onGreen: true, toPinYds: 2, toPinFt: 5, bestOther: 2, othersLeft: 0, skinsWorth: 1 }, says: "5 ft for birdie · to halve the skin" },
      { ctx: { game: "stroke", par: 5, strokes: 0, onGreen: false, toPinYds: 500, toPinFt: 1500, bestOther: null, othersLeft: 2, skinsWorth: 0 }, says: "Par 5 · 500 to the pin" },
      { ctx: { game: "match", par: 4, strokes: 3, onGreen: true, toPinYds: 1.3, toPinFt: 4, bestOther: 4, othersLeft: 0, match: { up: -1, left: 1 } }, says: "4 ft for par · to halve the hole" },
    ],
    // shotLine: the result of the shot that was just hit.
    shots: [
      { ctx: { name: "Joe", charName: "Captain Bogey", club: "Driver", yds: 182, lie: "Rough", kind: "water", holed: false, isTee: true, strokes: 2, par: 4 }, tone: "bad", pose: "sulk" },
      { ctx: { name: "Me", charName: "Classic", club: "LW", yds: 13, lie: "Green", kind: "ok", holed: true, chipIn: true, isTee: false, strokes: 2, par: 3 }, tone: "big", pose: "cheer" },
      { ctx: { name: "Dana", charName: "Birdie the Hen", club: "Driver", yds: 240, lie: "Fairway", kind: "ok", holed: false, isTee: true, strokes: 1, par: 5, rankLongest: 2, ofBalls: 2 }, tone: "plain", pose: null },
    ],
  };

  return { dist, pars, pins, tees, rnd, expected, vm, banter, charSvg };
});
