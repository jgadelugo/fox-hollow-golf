/* Pass-and-play: the model for a practice round with friends on one phone. Pure functions, no DOM, loads in
   node and the browser, like sim-logic.js. Plan: plans/pass-and-play.md. Test data: tests/fixtures/group-round.js.

   UNIT 0 STUB: the signatures and shapes below are the contract. Unit A replaces the bodies (and may add
   helpers), keeping every name, argument and return shape, because sim.js (unit C) is written against them.

   A round (rnd):
     { id, date, route: [n, ...], at: index into route,
       players: [{ id: "p1".., name, color: "#hex", char, bag: "learned"|"default"|"long"|"short", me?: true }],
       game: "stroke" | "skins" | "match",
       opts: { mulls, caddy, gimmeFt, puttOutFt, wind, stimp },
       by: { pid: { holes: { n: { shots: [...], done, pickedUp? } } } },
       used: { pid: { mulls, breakfast } } }
   Shots have the solo practice round's shape (sim.js hit / hitPutt) plus `seq`, the order of play on that hole
   across all players. Distances: every function that needs one takes dist(a, b) -> yards from the caller. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimGroup = f(); })(this, function () {
  "use strict";
  const TODO = name => () => { throw new Error("SimGroup." + name + " is not built yet (unit A)"); };

  /** The four player colours, in the order players get them. The same hexes as SimCharacters.COLORS. */
  const COLORS = [
    { id: "red", hex: "#e8402f" }, { id: "blue", hex: "#2f7de8" },
    { id: "yellow", hex: "#f5c518" }, { id: "white", hex: "#ffffff" },
  ];
  const MAX_PLAYERS = 4;
  const DEFAULT_OPTS = { mulls: 1, caddy: true, gimmeFt: 3, puttOutFt: 6, wind: null, stimp: 8 };

  return {
    COLORS, MAX_PLAYERS, DEFAULT_OPTS,

    /** newGroupRound({ id, date, players: [{ name, char, bag, me? }], route, game, opts }) -> rnd.
        Gives players ids p1..pN and colours from COLORS in order, fills opts from DEFAULT_OPTS, empty by/used, at: 0.
        Throws on fewer than 2 or more than MAX_PLAYERS players, an empty route, or match play without exactly 2. */
    newGroupRound: TODO("newGroupRound"),

    /** makeRoute(kind, start, nh, pars) -> [n, ...]. kind: "3" | "6" | "9" | "18" | "par3".
        Counted holes from `start`, wrapping past nh back to 1, never longer than nh. "par3": every par-3 hole in
        order from `start` (wrapping). pars: { n: par }. */
    makeRoute: TODO("makeRoute"),

    /** holeOf(rnd, pid, n, create) -> { shots, done, pickedUp? } or null. With create, makes and attaches an
        empty one, which is what sim.js's H() needs. */
    holeOf: TODO("holeOf"),

    /** strokesOf(rnd, pid, n) -> shots + penalties (gimmes are shots), 0 for an unstarted hole. */
    strokesOf: TODO("strokesOf"),

    /** ballOf(rnd, pid, n) -> the last shot's `to`, or null before the player has hit on n. */
    ballOf: TODO("ballOf"),

    /** nextSeq(rnd, n) -> 1 + the highest seq on hole n across every player (1 on a fresh hole). */
    nextSeq: TODO("nextSeq"),

    /** lastShot(rnd, n) -> { pid, shot } with the highest seq on n, or null. */
    lastShot: TODO("lastShot"),

    /** teeOrder(rnd, at) -> [pid, ...] for route[at]. at 0: the players' order. After that, honours: lowest
        strokes on route[at - 1] first; ties keep the order of the hole before (a stable sort). */
    teeOrder: TODO("teeOrder"),

    /** nextToPlay(rnd, n, pin, dist) -> pid, or null when every player is done on n. In order:
        1. players who haven't hit on n yet, in tee order;
        2. putt-out: if the highest-seq shot on n was a putt (club "Putter", not a gimme) by a player who isn't
           done, and their ball is on the green within opts.puttOutFt of the pin, that player again;
        3. else the farthest ball from the pin; within 0.5 yd counts as equal, and then the lower last seq
           (who has waited longer) goes first.
        A player whose hole is done (holed or picked up) is skipped. An off-course shot leaves the ball where it
        was hit from, so an off-course tee shot re-tees once the others have teed off. */
    nextToPlay: TODO("nextToPlay"),

    /** holeDone(rnd, n) -> every player's hole n is done. */
    holeDone: TODO("holeDone"),

    /** pickupAt(par) -> the stroke count at which a group player picks up: par + 4. */
    pickupAt: TODO("pickupAt"),

    /** undoLast(rnd, n) -> { pid, removed: [shot, ...] } or null. Removes the highest-seq shot on n and, when that
        is a gimme, the putt before it too. Clears that player's done and pickedUp. Doesn't touch rnd.used. */
    undoLast: TODO("undoLast"),

    /** retakes(rnd, pid, n) -> { mull: left (number, Infinity when opts.mulls is null), breakfast: bool }.
        What the player who just hit may take back. Mulligans: opts.mulls per 9 holes of the route, rounded up
        (a 3-hole route gets opts.mulls), less used. Breakfast ball: free, only for the player's first shot of
        the first hole of the route, and once. */
    retakes: TODO("retakes"),

    /** spend(rnd, pid, kind) -> rnd.used[pid] after counting one "mull" or "breakfast". */
    spend: TODO("spend"),

    /** holeResults(rnd, ctx) -> [{ n, par, done, strokes: {pid: k}, pickedUp: {pid: bool}, low: [pid...],
          skin: { pid | null, worth, carriedIn }, match: { winner: pid | null } | null, ctp: { pid, ft } | null }]
        ctx: { pars: {n: par}, pins: {n: pt}, dist }. One entry per route hole in order, up to and including the
        first hole that isn't done (that one has done: false, and its low / skin / match / ctp are empty or null).
        skin: worth = 1 + carriedIn; a single lowest score wins it, a tie carries it (pid null).
        match: only with 2 players. ctp: par 3s only; the player's FIRST shot on the hole, if it finished on the
        green (k "green", own !== false); nearest the pin, in whole feet (Math.round(yds * 3)). */
    holeResults: TODO("holeResults"),

    /** roundResults(rnd, ctx) -> {
          holes: holeResults(rnd, ctx), thru: holes done in order, over: thru === route.length,
          totals: { pid: { strokes, par, toPar } },          // finished holes only
          skins: { won: { pid: k }, carry: skins riding on the next hole, leftover: carried at the end (0 until over) },
          match: { leader: pid | null, up: k >= 0, left: holes left, over: bool, text } | null,
             // text: "Dana 2 up", "All square", "Dana wins 3 & 2", "Dana wins 1 up", "Halved"
          ctp: [{ n, pid, ft }],
          standing: { pid: short text for the top bar },
             // stroke: "-2" / "E" / "+1" (as fmtDiff); skins: "2 skins" / "1 skin" / "0 skins"; match: "2 up" / "2 dn" / "AS"
          winner: pid | "tie" | null }                       // null until over */
    roundResults: TODO("roundResults"),

    /** bagFor(kind, learned, def) -> a bag in SimLogic.learnedBag's shape. "learned" -> learned, "default" -> def,
        "long": def with total, side and len all x1.10; "short": total x0.88, side and len x0.90. New objects:
        never changes learned or def. */
    bagFor: TODO("bagFor"),
  };
});
