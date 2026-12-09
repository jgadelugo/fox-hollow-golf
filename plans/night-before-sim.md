# Night before: play the course on your phone before you play it for real

Status: written 2026-12-08 and updated the same day for the any-course work (`?course=`, course packs in `courses/<id>/`, merged on origin/main in 8affbcb). **Phase 1 built 2026-12-08** with the default decisions (bold below): `sim-logic.js`, `sim.js`, `sim.css`, `tests/sim-logic.test.js`. **Phase 2 built 2026-12-08** (see "As built" under Phases). **Phase 3, the wind, built 2026-12-08 for steps 1 to 4** (see "As built" under Wind); step 5 (exposure per hole) not started.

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
   - *As built:* the plan is `{holes: {n: {club, aim, from, total, side, leaves, bag, date}}}` in `golf.<id>.plan.v1`. The play screen words it at display time with `SimLogic.planText(plan, HOLES[n].line)` (so `sim-logic.js` now loads before `play.js`): `aimSide` puts the aim left / centre (within 4 yds) / right of the nearest leg of the hole line, "at the left half" up to 18 yds and "25 yds left" past that; `planLeaves` is the yards to the pin from where the club's normal distance on that line finishes, rounded to 5 ("pin high" under 10). The button shows after the tee shot and on the hole-done card; the scorecard card has a Plan row (club per hole). Replaying a hole with a plan starts the tee with the planned club and target ("📌 your plan").
   - *As built:* **Which club?** (`teeCandidates`, `strokesToHoleOut`, `compareTeeClubs` in `sim-logic.js`): the driver, your picked club, and the clubs nearest 25 and 50 yds shorter (no wedges), 500 full straight swings each with the bag's spread and the same seed per hole, aimed down the hole line at each club's distance or at your target if you moved it. Off course is stroke and distance from the tee. The table is a hand-made bogey-golfer baseline (about 5 from 400 yds on the tee, 2 putts from 10 yds on the green; rough +0.12 to +0.35, sand +0.45). One club per timer tick, so the screen draws before it computes; about 60 ms a hole on a laptop.
3. **Extras.**
   - Behind-the-ball view: tilt the map (MapLibre pitch, turned off today with `pitchWithRotate: false`) for the swing, flat for the flight.
   - Wind: typed in or from the forecast for your tee time, applied to the flight, with plays-like distances. See **Wind** below.
   - Uphill / downhill on full shots: extend `build_greens.py --course <id>` to a coarse elevation grid of the whole course (same USGS service) and add a plays-like distance. One script change covers every pack.
   - Trees, if decision 4 says so.

## Wind (Phase 3)

Added 2026-12-08 from a side chat with the owner. **Steps 1 to 4 built 2026-12-08**; step 5 is not.

**Where the wind comes from**
- Typed in by hand first, e.g. "20 mph from E", with optional gusts. Needs no network, and lets you enter what the forecast on the news said.
- Then a forecast: the [Open-Meteo](https://open-meteo.com/) hourly forecast (free, no key, CORS), with `wind_speed_10m`, `wind_direction_10m` and `wind_gusts_10m` in mph, up to about 16 days ahead. The request carries only the course centre (from `COURSE_LIST`) and the date, nothing about the player.
- You pick the date and tee time. Each hole uses the forecast hour nearest when you'd start it, at about 13 minutes a hole (from an 8:00 tee time, hole 10 starts about 9:57, so it uses the 10:00 hour).
- The forecast is kept in localStorage (`golf.<id>.wind.v1`, with the time it was fetched), so it still works on the course without signal. `sw.js` doesn't cache it: its fetch handler only covers the site's own files, the map library and the tiles.
- Weather services give the direction the wind blows **from**. The screen always says "from the east", never just "east", so it can't be read backwards.

**Exposure.** The forecast is for 10 m up in open ground, and the course packs have no trees, so the raw number overstates what a golfer feels.
- At first: one exposure factor, 0.75 of the 10 m wind by default, and the screen says so ("forecast 24 mph, playing as 18 here").
- Later: a factor per hole, from tree cover (if trees are added to the packs, decision 4), how open the hole is to the wind direction, and elevation. Possibly also a "this hole felt calmer / windier" setting saved per hole.

**On the map**
- A wind arrow in the sim's top bar, turned to match the map (each hole is turned to play bottom to top, so "up" is toward the green), labelled like "18 mph · into, from the right · gusts 26".
- Faint streaks drifting across the map in the wind's direction.

**Physics** (`windEffect` in `sim-logic.js`, with tests)
- Split the wind into the part along the shot and the part across it, relative to the shot's own line (`bearing(ball, aim)`), not the hole's.
- Headwind: about −1% carry per mph. Tailwind: about +0.5% carry per mph, plus a little more roll.
- Crosswind: drift of about 1 yd per mph for every 100 yds of carry, more for the driver and for high shots (wedges).
- Gusts: each shot draws a wind somewhere between the steady speed and the gust speed.
- No wind on putts.
- `simulateShot` takes the result as one more input next to `factor`, so a calm day (no wind) plays exactly as Phase 1 does today.
- Tests: into and down the wind change carry by those rates; a wind from the right moves the ball left, by more with a longer carry; gusts stay between the two speeds; putts ignore wind; zero wind gives the Phase 1 result unchanged.

**Advice**
- Plays-like distances on the bag chips (`clubYds` already folds in the lie; the wind goes in the same place), and `pickClub` picks from them.
- A caddy line: "Into 15, off the right: plays 168, take 5i, aim 12 yds right".
- An optional **Wind aim** that moves the target marker to allow for the wind.
- The wind is saved with each hole's plan (Phase 2's `golf.<id>.plan.v1`).
- On the day, the play screen's **To the pin** mode shows the plays-like number from the forecast next to the real yardage.

**As built (steps 1 to 4)**
- `sim-logic.js`: `windEffect({mph, from, gust, brg, club, carry, u})` (head/cross components against the shot line; carry -1%/mph into, +0.5%/mph down; roll -1% / +1%; drift 1 yd per mph per 100 yds of carry, x1.15 driver, x1.2 wedges; `u` picks the gust between steady and gust speed; nothing for the putter). `simulateShot` takes `wind`, `clubName` and `rand`, and with no wind returns the old result exactly. Also `windTotalMul`, `playsLike`, `windWords`, `caddyWindLine`, `holeWind` (forecast hour by tee time + 13 min a hole), `parseForecast`, `windForHole` (applies the exposure; the play screen passes today's date to take the forecast only), `compareTeeClubs({wind})`.
- `sim.js`: the wind badge (tap for the card: Calm / Typed in / Forecast, date, tee time, exposure), bag chips and `pickClub` use the plays-like distances, caddy line + **Wind aim**, wind saved with the plan (`plan.wind`, shown by `planText` as "for 20 mph from the E"; `plan.total` and `leaves` use the wind). The forecast is fetched with only latitude, longitude (3 decimals, from `COURSE_LIST` centre) and the date, with no referrer or credentials. Typing the wind needs no network.
- Storage: `golf.<id>.wind.v1` = `{mode: off|manual|forecast, manual: {mph, from, gust}, expo, date, tee, forecasts: {date: {fetched, hours: [{time, mph, from, gust}]}}}`; forecasts for past days are dropped on save.
- `play.js`: To the pin shows "Plays N · into 10, off the right" plus the forecast hour, fetch time and exposure, from today's cached forecast at the hour nearest now, only when one exists.
- Not built: faint wind streaks on the map (optional in the plan), exposure per hole (step 5).

**Order**
1. Wind typed in by hand, the physics, the arrow, and plays-like distances.
2. The forecast for a date and tee time, one hour per hole.
3. Wind aim, and the wind saved with each hole's plan.
4. Plays-like distances on the play screen on the day.
5. Exposure per hole.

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
- **Wind forecasts** (Phase 3) are unreliable more than 2–3 days out. The screen should show when the forecast was fetched, and how far ahead it is.

## Decisions (defaults in bold)

1. Swing input: **swing pad at the bottom (drag down, flick up)**, drag from the ball on the map, or a classic tap-tap power meter.
2. Club distances: **default bag until a club has 3 logged shots (from any course), then yours**, or always the default.
3. Gimmes: **putts inside 2 ft count as holed in one**, or putt everything out.
4. Trees: **leave out of Phase 1**; or add woods to the pack build (`natural=wood`, `landuse=forest`, `natural=tree_row` in `fetch_osm.py`'s query, a `trees` kind in `build_course.py`), which covers every course where OSM maps them, but means rebuilding the packs; or trace them by hand per course.
5. Where it lives: **inside the shot map page, with its own saved state per course**, or a separate `sim/` page like `group/` (that would mean pulling `lieAt`, `rollPutt`, the course loader and the geometry helpers out of `index.html` first).
6. Difficulty: **one level, set by your spread**, or Easy / Normal / Hard.
