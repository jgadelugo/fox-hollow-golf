/* Pass-and-play: the lines that make it fun. What's at stake on the next shot, the shout after a shot, and the
   end-of-round awards. Pure functions, no DOM, loads in node and the browser. Plan: plans/pass-and-play.md.
   Test data: tests/fixtures/group-round.js (banter.stakes, banter.shots, rnd + expected.awards).

   UNIT 0 STUB: the signatures and shapes below are the contract. Unit E replaces the bodies (and may add
   helpers), keeping every name, argument and return shape, because sim.js (unit C) is written against them.
   Every line must fit the hand-off banner on an iPhone SE (320 px): keep them under about 48 characters,
   except shotLine's text, which may wrap to two lines. Same input, same words: no randomness. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimBanter = f(); })(this, function () {
  "use strict";
  const TODO = name => () => { throw new Error("SimBanter." + name + " is not built yet (unit E)"); };

  return {
    /** stakesLine(ctx) -> string. What's riding on the next shot, for the player about to hit.
        ctx: { game: "stroke"|"skins"|"match", par, strokes (taken so far on this hole), onGreen, toPinYds, toPinFt,
               bestOther (lowest finished score of the others on this hole, or null), othersLeft (others not done),
               skinsWorth (skins: this hole's worth, carry included), match: { up (this player's view: + ahead,
               - behind), left (holes left, this one included) } (match only), ctpBest: { name, ft } | null (par 3
               tee shots) }
        On the green: "<ft> ft for <birdie|par|bogey|eagle|...>", then what holing it does when it decides
        something: "to win 3 skins", "to win the skin", "to halve the skin", "to win the hole", "to halve the
        hole", "to win the match". Off the green: "<yds> to the pin", or "Par 5 · 500 to the pin" on the tee;
        "to beat Dana's 14 ft" on a par-3 tee with ctpBest. See the fixture for exact expected strings. */
    stakesLine: TODO("stakesLine"),

    /** shotLine(ctx) -> { text, tone: "plain"|"good"|"bad"|"big", pose: "cheer"|"sulk"|null }.
        ctx: { name, charName, club, yds, lie, kind: "ok"|"water"|"off", holed, chipIn, gimme, isTee, strokes
               (after this shot), par, toPinYds, toPinFt, onGreen, rankClosest (1-based among balls on this hole,
               or null), ofBalls, rankLongest (tee shots on par 4/5, or null), longestDriveSoFar (of the round) }
        Loud when it deserves it: water "Captain Bogey is wet! +1, dropped where it went in" (bad, sulk), off
        course (bad), hole in one / albatross / eagle / birdie holed (big, cheer), a chip-in "CHIP-IN!" (big,
        cheer), longest drive so far of the round (good). Otherwise plain, like today's toast:
        "Dana · Driver · 240 yds · Fairway · 2nd longest". charName replaces name only where it reads funnier
        (water, a chip-in), and never when charName is "Classic". */
    shotLine: TODO("shotLine"),

    /** roundAwards(rnd, ctx) -> [{ id, title, pid, detail, value }] in this order, leaving out any with no winner:
          longestDrive "Longest drive"       tee shots on par 4/5 with kind "ok", most yds      detail "260 yds, hole 3"
          closest      "Closest to the pin"  par-3 first shots on the green, fewest ft          detail "16 ft, hole 2"
          longestPutt  "Longest putt holed"  holed putts (not gimmes), dist(from, pin) in ft    detail "26 ft, hole 1"
          mostWater    "Most water balls"    shots with kind "water", at least 1                detail "1" (or "2")
          mostPutts    "Most putts"          putter shots that aren't gimmes                    detail "3"
          worstHole    "Worst hole"          most over par on a finished hole                   detail "5 on the par-4 1st"
        ctx: { pars, pins, dist }. Uses every shot in rnd, the unfinished hole included, except worstHole (finished
        holes only). Ties: the earliest hole, then player order. value: the number behind it (yds, ft, count,
        over par). See expected.awards in the fixture. */
    roundAwards: TODO("roundAwards"),
  };
});
