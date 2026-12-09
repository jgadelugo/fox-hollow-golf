/* Pass-and-play: the cards and banner, as HTML strings. No state, no map, no event handlers: each builder takes a
   plain view-model and returns markup; sim.js puts it on screen and handles the taps through data-a attributes.
   Styles: sim-group.css (scoped under #sim, like sim.css). Plan: plans/pass-and-play.md.
   View-models to build against: tests/fixtures/group-round.js (vm.*). Preview: tests/group-ui-preview.html.

   UNIT 0 STUB: the names, view-models and data-a actions below are the contract. Unit B replaces the bodies
   (and may add helpers and CSS classes), keeping every name, view-model field and action, because sim.js
   (unit C) is written against them. Escape every string that came from a player (names) or a view-model.

   Taps (data-a on a <button>, plus data-i = player index, data-v / data-c where listed):
     top bar:   exit, card
     banner:    ho-go (the big "tap when you have the phone" target), ho-mull, ho-breakfast
     players:   gp-char data-i (open/close that player's picker), gp-pick data-i data-c, gp-bag data-i (cycle),
                gp-add, gp-del data-i, gp-holes data-v, gp-game data-v, gp-caddy, gp-mulls, gp-wind, gp-speed,
                gp-same, gp-teeoff, close
                inputs (no data-a): <input data-gp="name" data-i>, <select data-gp="start"> (start hole 1..nh)
     hole card: gp-next | gp-round (whichever vm.next.a says), close
     round card: gp-same, gp-next3, gp-share, close, and td[data-hole] is NOT tappable in a group round */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimGroupUI = f(); })(this, function () {
  "use strict";
  const TODO = name => () => { throw new Error("SimGroupUI." + name + " is not built yet (unit B)"); };

  return {
    /** topBar(vm) -> the inside of #simTop for a group round. vm: { name, color, line2, standing, standingSub }.
        Keeps the solo bar's ✕ (data-a="exit", class sim-x) and Card (data-a="card", class sim-sm), drops ‹ ›.
        The bold line is a colour chip + the name (cut to 8 characters with "…"); line2 is "Hole 3 · Par 5 · shot 2". */
    topBar: TODO("topBar"),

    /** handoffBanner(vm, charSvg) -> markup that takes the swing pad's place, at the pad's height (132 px), so the
        map never resizes between turns. vm: { result: { name, color, text, tone } | null, cheer: { charName, line }
        | null, mull: { pid, label, breakfast } | null, next: { pid, name, color, char, stakes, sub } }.
        charSvg(id, color) -> svg string (SimCharacters.svg), or null to leave the character out. */
    handoffBanner: TODO("handoffBanner"),

    /** playersCard(vm, charSvg, chars) -> the inside of .sim-card for setting up a group round.
        vm: see fixture vm.players. chars: SimCharacters.list ([{ id, name, bio }]).
        Each player row: colour dot, name input, their character as one tile (gp-char opens the scrolling picker
        under that row only when vm.players[i].open), and the bag (gp-bag cycles). Then holes, start hole, game,
        caddy, mulligans, wind and green speed (gp-wind opens the existing wind card; gp-speed cycles), Same again,
        and Tee off. Text inputs and selects at 16 px or more (iPhone Safari zooms in under 16). */
    playersCard: TODO("playersCard"),

    /** holeCard(vm) -> the inside of .sim-card when a hole is done. vm: see fixture vm.holeCard. */
    holeCard: TODO("holeCard"),

    /** roundCard(vm) -> the inside of .sim-card for the group scorecard. vm: see fixture vm.roundCard.
        A row per player in their colour; up to 18 holes must fit an iPhone SE (two tables of 9, as the solo card). */
    roundCard: TODO("roundCard"),
  };
});
