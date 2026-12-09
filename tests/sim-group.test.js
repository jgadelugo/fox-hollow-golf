// Pass-and-play model tests: node --test tests/sim-group.test.js
// UNIT 0 PLACEHOLDER: unit A replaces this with the tests listed in plans/pass-and-play.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const SG = require("../sim-group.js");
const FX = require("./fixtures/group-round.js");

test("the contract loads", () => {
  assert.equal(SG.COLORS.length, SG.MAX_PLAYERS);
  assert.equal(FX.rnd.players.length, 3);
});
