# Night before: play the course on your phone before you play it for real

Status: written 2026-12-08 and updated the same day for the any-course work (`?course=`, course packs in `courses/<id>/`, merged on origin/main in 8affbcb). **Phase 1 built 2026-12-08** with the default decisions (bold below): `sim-logic.js`, `sim.js`, `sim.css`, `tests/sim-logic.test.js`. Phases 2 and 3 not started.

## Why

The shot map helps during the round and after it. Nothing helps the night before. The idea is a practice round on the real course: the same rotated satellite view as the play screen, a small golfer at the ball, a swipe to swing, a club to pick, and a distance for every shot. The point isn't to be a golf game. The point is to walk away with a plan for each hole ("5-wood at the left half, leaves 150 in") and see that plan on the play screen the next day.

With more courses, this gets more useful, not less: the night before a round at a course you've never played is exactly when you want to see it first.

What makes it worth building, compared with a generic phone golf game:
- **The real course.** Fairways, rough, bunkers, water and greens come from the same course pack the shot map uses, and `lieAt()` already tells them apart.
- **The real greens.** `rollPutt()` rolls a ball over the USGS lidar slopes. A sim putt breaks the way the real green does.
- **Your real clubs.** Once you've logged enough shots with a club, at any course, the sim hits your distance, not a made-up one.

## How a hole plays

1. The hole opens with `holeCamera(n)`, bottom → top, with the golfer at the tee (`HOLES[n].line[0]`). The pin is the end of the hole line, as in `pinOf()`.
2. **Pick a club.** A bag strip shows each club with its distance ("7i 145"). The app picks one to start: the longest club that doesn't fly past the pin, and on a par 4 or 5 tee shot, the driver.
3. **Aim.** An aim marker starts on the hole line, at the club's distance. Tap the map to move it. The golfer turns to face it.
4. **Swing** (same for finger and mouse) on a swing pad at the bottom of the screen, where your thumb is:
   - Drag down: the backswing. How far you drag sets the power (a meter fills beside the pad). Past 100% is an overswing: a little more distance, a lot more spread.
   - Flick up: the swing. A flick straight up starts the ball on the aim line. A flick that leans left or right starts it left or right, and a slow, wandering flick adds curve.
   - Let go without flicking: no swing, no stroke.
   The map stays pannable outside the pad, so you can look ahead before you swing.
5. **Flight.** The ball flies along the aim line for its carry, with the spread for that club and swing, and a tracer line stays on the map. Then it rolls, by the lie it lands in, and stops early if the roll reaches sand or water. The panel says what happened: "7i · 148 yds · Fairway · 132 to the pin".
6. **Trouble.**
   - Water: +1 stroke, drop where the ball's flight entered the hazard, 2 yds back on the line it came in on.
   - Off course (outside the course boundary, `COURSE_POLY`): +1 stroke and replay from where you hit.
   - Bunker: the next shot loses distance (fairway bunker) unless it's a wedge near the green.
   - Rough: the next shot loses a little distance and gains a little spread.
7. **Green.** Once the ball rests on this hole's green, the bag is just the putter. The swing pad works the same way at a smaller scale: the drag sets the pace, shown as "like a 20 ft putt on flat ground" (the same words the caddy read uses), and the flick sets the line. `rollPutt()` draws the roll. The ball drops if it passes over the cup slowly enough. Putts inside 2 ft are given (decision 3). On a green with no lidar grid, the putt rolls on a flat green and the panel says so.
8. **Hole done.** The hole shows strokes, putts and score name, and offers **Next hole**. After the last hole (`NH`, which can be 9), a sim scorecard.

Short shots near the green use the same swing with a wedge at part power. The bag strip shows a "half" and "¾" distance for wedges, so you can pick a pitch the same way you'd pick a club.

## Courses

The sim runs on whichever course the page has loaded (`?course=<id>`, or Fox Hollow with no parameter), with no course-specific code. What that means in practice:
- **Holes and size.** Loop over `NH`, never 18. Use `COURSE.name`, never "Fox Hollow".
- **Distances on the ground.** Use the page's `KX` / `KY` (now set from `COURSE.lat0`) or a local metre frame around each point. Never a fixed latitude.
- **Saved state per course.** `golf.<id>.sim.v1` for sim rounds and `golf.<id>.plan.v1` for the plan, for every course including Fox Hollow (there's no old key to keep, so no `foxhollow.` special case).
- **One bag across courses.** Your 7-iron goes the same distance everywhere, so `learnedBag` reads logged shots from every course's rounds: `foxhollow.rounds.v1` plus `golf.<id>.rounds.v1` for each id in `COURSE_LIST`. Adding courses gives it more shots to learn from.
- **Gaps in the mapping** (from the survey in `plans/any-course.md`):
  - *Fairway not mapped* (Green Knoll has 7 of about 14): `lieAt` calls it rough, and the sim would punish every good drive. The sim treats unmapped ground within 15 yds of the hole line, on a hole with no fairway polygon, as fairway for roll and the next shot, and the panel says "Fairway (not mapped)".
  - *Green not mapped*: use a 12 m circle around the pin, as the any-course plan does for lie detection.
  - *No lidar on a green*: flat putting (step 7).
  - *Hand-fixed holes* (any-course Phase 2, `golf.<id>.fixes.v1`): the sim reads holes through `HOLES` and `pinOf()`, so fixes apply on their own once they exist.
- **Opening it.** The ⋯ menu gets **Practice round (night before)** under the course list. `?course=<id>&sim=1` opens a course straight into the sim, so a link to "tomorrow's course" can be shared.
- **Offline.** Planning is done at home on Wi-Fi, so offline matters less here than on the course. When any-course Phase 1 adds "Save for offline", the sim benefits with no extra work.

## The model (sim-logic.js)

Pure functions, no page needed, tested with `node --test`. Points are `[lon, lat]` and distances are yards, as in `play-logic.js`. Randomness comes from a seeded generator passed in, so tests are repeatable.

- `DEFAULT_BAG`: a total distance and a spread (side in degrees, length in %) for every club in `CLUBS`. Starting values for a mid-handicap player: Driver 230, 3W 210, 5W 195, Hybrid 180, 5i 165, 6i 155, 7i 145, 8i 135, 9i 125, PW 115, GW 100, SW 85, LW 65.
- `learnedBag(shotLists, base)` → the bag to use. `shotLists` is every logged shot from every course (the page gathers them, see Courses). For each club with at least 3 shots (no penalty, not the putter), it uses the median shot length and the spread of those shots. Other clubs keep the default. Logged shot lengths are total distance (carry + roll), so the learned number replaces the total, and the sim splits it into carry and roll with the default roll share for the club.
- `swingFromGesture({pull, maxPull, flickAngle, flickSpeed, wander})` → `{power, startDeg, curveDeg, overswing}`. Small flick angles (under about 3°) count as straight, so a careful flick isn't punished.
- `simulateShot({from, aimBearing, club, bag, swing, lie, rng, lieAt, kx, ky})` → `{carryPt, restPt, path, landLie, restLie, penalty, dropPt}`. It walks the roll in small steps and checks `lieAt` at each one, so a ball can run into a bunker.
- `simLie(lie, p, hole)`: wraps `lieAt` with the unmapped-fairway rule from Courses.
- `rollShare(lie)`: share of carry the ball rolls after landing. Fairway 12%, rough 4%, green 6%, bunker and water 0.
- `nextShotFactor(lie, club, toPin)`: the distance and spread change for the next shot (rough, bunker, wedge near the green).
- `puttSpeed(ft, decel)` and `rollBall(...)`: turn the drag into a start speed using the same flat-ground model as the caddy read, then roll it; the ball drops when it passes within the cup's radius (54 mm) slower than 1.3 m/s.

What lives in the page instead of the model: `lieAt`, `gradAt` and `greenInfo` already exist in `index.html`, and `sim.js` passes them in. As built, `sim-logic.js` has its own putt roller (`rollBall`, the same physics as `rollPutt`) that stops the ball in the cup when it passes over it slowly enough, so `rollPutt` is unchanged. The caddy read (`caddyRead`) is reused as is for the **Caddy read** button.

## Golfer and screen (sim.js, sim.css)

- The golfer is a small SVG marker at the ball (`addMarker`-style, its own list so it never mixes with the round's markers), turned to face the aim, with three CSS frames: address, top, finish.
- The ball flight is a dot that moves along the path over about 1.5 s, with a shadow that shrinks toward the top of the arc, then rolls. The camera eases to fit the ball and the pin after each shot.
- Sim state is its own key (see Courses): `{rounds: [{id, date, bag: "learned" | "default", holes: {n: {shots: [{club, from, to, lie, pen}], putts, strokes}}}], cur}`. Sim rounds never go into the real rounds store, so they never count in stats, never show in the round list, and never post to a group round.
- The play screen (`play.js`) hides while the sim is open. **Exit** goes back to the round you had open.

## Hooks in index.html

About 10 lines. Build on origin/main (8affbcb or later), which already has the course loader, `NH` and the course list in ⋯.
- `<link>` for `sim.css` and `<script>` tags for `sim-logic.js` and `sim.js` after `play.js`.
- A **Practice round (night before)** item in the ⋯ menu below `#courseList`, plus `sim=1` in the URL to open straight into it.
- First line of `mapTap(p)`: `if (window.Sim && window.Sim.onMapTap(p)) return;` so a tap moves the aim instead of adding a shot.
- In `render()`: `if (window.Sim && window.Sim.active()) { window.Sim.onRender(); return; }` so the real round's markers and panel don't draw over the sim.
- `sw.js`: add the new files to `APP_FILES`.

## Phases

1. **Play a hole, on any built course.** Everything above: bag (default or learned across courses), aim, swing pad, flight and roll by lie, water / off course / bunker / rough rules, the unmapped-fairway and no-lidar fallbacks, putting on the lidar slopes, sim scorecard.
2. **Your plan for tomorrow.**
   - After a tee shot, **Save as my plan** stores the club and aim point for that hole in `golf.<id>.plan.v1`. Replaying the hole can overwrite it.
   - The play screen's Tee mode shows the plan under the yardage: "Plan: 5W at the left half · leaves ~150".
   - **Which club off the tee?** plays the tee shot 500 times with each of 2–3 clubs and your spread, scores where they finish with a simple strokes-to-hole-out table by distance and lie, and shows the average ("Driver 4.6 · 5W 4.3"). The table is a rough amateur baseline, labelled as an estimate.
3. **Extras.**
   - Behind-the-ball view: tilt the map (MapLibre pitch, turned off today with `pitchWithRotate: false`) for the swing, flat for the flight.
   - Tomorrow's wind from a public forecast, for the course centre in `COURSE_LIST` (no personal data), shown as a number and applied to the flight.
   - Uphill / downhill on full shots: extend `build_greens.py --course <id>` to a coarse elevation grid of the whole course (same USGS service) and add a plays-like distance. One script change covers every pack.
   - Trees, if decision 4 says so.

## Build (Phase 1)

| Unit | Files | Who |
|---|---|---|
| A. Model and tests | `sim-logic.js`, `tests/sim-logic.test.js` (`node --test`) | subagent |
| B. Screen | `sim.js`, `sim.css` | subagent, in parallel with A, against the interface above |
| C. Hooks | `index.html` (the lines above), `rollPutt` speed | main session |
| D. Offline and docs | `sw.js`, README section | main session |

Tests for A, with a seeded generator:
- A full, straight swing with a 7i lands within its spread of 145 and on the aim line.
- An overswing goes a little farther and spreads more over many swings.
- A ball landing in water gets +1 and a drop point outside the water, back along its line.
- A ball past the course boundary gets +1 and replays from where it was hit.
- A roll that crosses a bunker stops in it.
- On a hole with no fairway polygon, a ball near the hole line rolls like fairway.
- `learnedBag` uses a club's median only from 3 shots, counts shots from more than one course, and skips penalty shots and the putter.
- `holed` drops a slow ball over the cup and not a fast one.
- The geometry tests run on every pack in `courses/index.js` (Fox Hollow, Spooky Brook, and any added since), with nothing that only holds on one course. (The play-logic tests have one Fox Hollow-only check that fails on Spooky Brook. Don't repeat that.)

Then: serve locally (not on 8765, which another project uses), play hole 1 at Fox Hollow with the mouse and a hole at Spooky Brook on the mobile preset (touch), check a water hole and a putt, and check that the real round's stats and group posting are untouched at both.

Rules for every unit (from the play layer, still true):
- Never hard-code the course (see Courses).
- Toasts go above the sim screen.
- Draw first, then compute anything slow (putting rolls on a phone).

## Limits

- **No trees.** The course packs have fairways, rough, sand and water, but no trees: `fetch_osm.py` only asks Overpass for `golf=*` and water. Without them, a drive into the woods sits in rough.
- **Mapping varies by course.** Missing fairways, greens or hole lines are handled by the fallbacks above, but a course with poor mapping plays less like itself.
- **Greens only for elevation.** Full shots ignore uphill and downhill until Phase 3.
- **A model, not a launch monitor.** Good for learning the holes and choosing clubs and targets, not for exact yardages.
- **Imagery offline.** Holes you haven't opened with signal show outlines without the satellite photo, the same as the shot map.

## Decisions (defaults in bold)

1. Swing input: **swing pad at the bottom (drag down, flick up)**, drag from the ball on the map, or a classic tap-tap power meter.
2. Club distances: **default bag until a club has 3 logged shots (from any course), then yours**, or always the default.
3. Gimmes: **putts inside 2 ft count as holed in one**, or putt everything out.
4. Trees: **leave out of Phase 1**; or add woods to the pack build (`natural=wood`, `landuse=forest`, `natural=tree_row` in `fetch_osm.py`'s query, a `trees` kind in `build_course.py`), which covers every course where OSM maps them, but means rebuilding the packs; or trace them by hand per course.
5. Where it lives: **inside the shot map page, with its own saved state per course**, or a separate `sim/` page like `group/` (that would mean pulling `lieAt`, `rollPutt`, the course loader and the geometry helpers out of `index.html` first).
6. Difficulty: **one level, set by your spread**, or Easy / Normal / Hard.
