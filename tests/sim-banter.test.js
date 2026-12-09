// Pass-and-play banter tests: node --test tests/sim-banter.test.js
// UNIT 0 PLACEHOLDER: unit E replaces this with the tests listed in plans/pass-and-play.md.
const test = require("node:test");
const assert = require("node:assert/strict");
const SB = require("../sim-banter.js");

test("the contract loads", () => {
  assert.equal(typeof SB.stakesLine, "function");
  assert.equal(typeof SB.shotLine, "function");
  assert.equal(typeof SB.roundAwards, "function");
});
