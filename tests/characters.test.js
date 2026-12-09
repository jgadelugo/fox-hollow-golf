const test = require("node:test");
const assert = require("node:assert");
const SC = require("../characters.js");

test("roster has a default and 8 to 12 characters with unique ids", () => {
  const ids = SC.list.map(c => c.id);
  assert.ok(ids.length >= 8 && ids.length <= 12);
  assert.strictEqual(new Set(ids).size, ids.length);
  assert.ok(ids.includes(SC.DEFAULT));
  assert.strictEqual(SC.DEFAULT, "classic");
  SC.list.forEach(c => { assert.ok(c.name && c.bio, c.id); });
});

test("every svg is drop-in for the old GOLFER and carries the player colour", () => {
  for (const c of SC.list) {
    for (const col of Object.values(SC.COLORS)) {
      const s = SC.svg(c.id, col);
      assert.strictEqual(typeof s, "string");
      assert.ok(s.startsWith('<svg viewBox="0 0 34 46" width="34" height="46"'), c.id);
      assert.ok(s.endsWith("</svg>"), c.id);
      assert.strictEqual((s.match(/class="sg-club"/g) || []).length, 1, c.id);
      assert.ok(s.includes(col), c.id + " " + col);
      assert.ok((s.match(/<(path|rect|circle|ellipse|g)\b/g) || []).length <= 60, c.id + " too heavy");
      assert.ok(!/id="/.test(s), c.id + " must not use ids (several are on the page)");
    }
  }
});

test("unknown ids fall back to the default and bad colours are not injected", () => {
  assert.strictEqual(SC.svg("nope", "#123456"), SC.svg("classic", "#123456"));
  const bad = SC.svg("classic", '"><script>x</script>');
  assert.ok(!bad.includes("script"));
});

test("choiceFor reads the saved map by lower-case trimmed name", () => {
  assert.strictEqual(SC.choiceFor({ dana: "wizard" }, " Dana "), "wizard");
  assert.strictEqual(SC.choiceFor({ dana: "gone" }, "Dana"), "classic");
  assert.strictEqual(SC.choiceFor(null, "Dana"), "classic");
});

test("public-domain characters name a source", () => {
  SC.list.filter(c => c.kind === "pd").forEach(c => assert.ok(c.pd && /^https:/.test(c.pd.source), c.id));
});

test("COLORS stay in step with the real player colours in sim-group.js, in order", () => {
  const real = require("../sim-group.js").COLORS;
  assert.deepStrictEqual(Object.values(SC.COLORS), real.map(c => c.hex));
  assert.deepStrictEqual(Object.keys(SC.COLORS), real.map(c => c.id));
});
