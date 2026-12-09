# Play layer: a glance-and-go screen on top of the shot map

Status: plan, reviewed 2026-12-04 (design critique, build plan, market check). Not built yet.

## Why

Friends found the shot map too fiddly on the course. Every screen shows the map, every control and every hole at once. The play layer is a screen that shows only what you need for the shot in front of you, with one big number and one big button. Every existing feature stays one tap away under **Details**.

Market check: no app found that swaps the phone screen by shot type. Garmin and Arccos come closest on watches. The lessons we took from them:
- Detection is never trusted alone. Every product has "add a missed shot here" and a way to edit afterward.
- Jumping to the wrong hole is a known complaint (Golfshot's auto advance).
- Reviewers ask for fewer taps, not more features.

## Modes

Modes are set by where the ball lies and how far it is from the pin, not by guessing what the player intends. So the split is one the player can see.

| Mode | When | Shows |
|---|---|---|
| Tee | No shots yet on this hole | Hole, par, yardage. On a par 3, Front / Pin / Back. On a par 4 or 5, how far to reach and to carry the 2–3 hazards in play |
| To the pin | Off the green, more than about 40 yds out | Big Front / Pin / Back, plus one hazard warning at most |
| Short game | Within about 40 yds of the green, or in a bunker near it | Distance to pin and to the front edge (carry), and the lie |
| Green | GPS on the green (3–5 m margin, two samples agree), or the last shot finished on the green | The caddy read cut down to aim and pace ("1½ cups L · like 20 ft"), plus big 1 / 2 / 3 putt buttons |

- The 4-chip mode strip is always visible. The app highlights the mode it picked and gives a small reason ("from GPS, just now" or "from your last shot"). One tap overrides it.
- The override lasts until the next shot or hole.
- Phase 1 has no two-button "close call" dialogs. Phone GPS (5–10 m error) can't tell those cases apart reliably, so the chip strip is the fallback.

## Input

- **I'm at my ball** (big button in every mode except Green) records where the previous shot finished: `addShot(gps)`, as today.
  - The toast that follows offers optional "Club?" chips for the shot just hit, plus Undo. Clubs are never required.
- **Penalty** chip in every mode except Green. It adds +1 to the last shot, which is the same field the existing +0 button cycles.
- **Putts 1 / 2 / 3**: these finish the hole and go to the next one, with Undo.
  - The move to the next hole comes from entering putts, never from GPS. Next tees are only 35–126 yds from the previous green, so a GPS rule would fire while people are still putting.
  - If the last logged shot isn't on the green, the putt button first records a shot at the GPS spot. Without GPS, it asks you to mark your ball.
- **No GPS** (desktop, permission denied): the mode comes from the shot count and the last shot's lie, and distances are measured from the last shot. "I'm at my ball" opens Details with a hint to tap your ball.
- **Score-only players** (decision 1 below): a "Just score" toggle that turns each hole into a big strokes picker (− / par / +), like the group scorecard, with no shot logging at all.

## Phases

1. **Play screen.** The four modes, distances and hazard numbers, and the inputs above. No club advice.
2. **Advice without personal data.** Rule-based aims:
   - Approach: aim 5% of the distance in from the green edge.
   - Tee: keep a buffer from hazards that grows with the club.
   - Show learned club distances only as ranges labelled "your average", once there are at least 3 shots with that club.
3. **Extras.** An optional "you've moved 200 yds, log a shot?" chip, and plays-like distance where elevation data exists.

## Build (Phase 1)

New files keep `index.html` changes to about 10 lines. That matters because `claude/any-course-pilot-90e506` (`?course=`) also changes `index.html`.

| Unit | Files | Who |
|---|---|---|
| A. Logic and tests | `play-logic.js` (pure functions, loads in both node and the browser), `tests/play-logic.test.js` (`node --test`) | subagent |
| B. UI | `play.js`, `play.css` | subagent, in parallel with A, coding against the interface below |
| C. Hooks | `index.html`: pull `setPutts(v)` out of the panel click handler (~1385); add `offIn`, `side`, `cups` to `caddyRead`'s result (~1029); add a `Play.onRender()` hook in `render()`; add script and link tags | main session |
| D. Offline and docs | `sw.js` `APP_FILES`, README section | main session |

Then, in order: integrate, test in the browser with simulated GPS (walk hole 1 with GPS, then again with GPS denied), and merge with the course branch.

Interface (points are `[lon, lat]`, distances are in yards):
- `greenDistances(from, pin, greenGeom)` → `{front, pin, back}`. It intersects the line from the ball through the pin with the green polygon, and falls back to the nearest and farthest green points.
- `edgeDistance(p, geom)` → yards to the edge, negative when inside.
- `hazardsInPlay(from, holeLine, hazards, opts)` → `[{kind, side, reach, carry}]`. Bunkers and water have no `holes` tag, so they are matched by a corridor around the hole line.
- `decideMode({shots, finished, fix, lastLie, toGreenEdge, toPin, prevMode, override})` → `{mode, why}`

Rules for every unit:
- Never hard-code the course. Use `COURSE.holes.length` and `COURSE.name`, and build a local metre frame around each point rather than using the global `KX`.
- Put toasts above the play overlay.
- Draw the screen first and fill in the putt read afterwards, because `caddyRead` can be slow on phones.
- Only fetch GPS on page wake when location permission is already granted, so the page never prompts on load.

## Decisions (defaults in bold)

1. Score-only mode in Phase 1: **yes**, or later.
2. Modes: **Tee / To the pin / Short game / Green**, or the original Tee / Fairway / Approach / Green.
3. Course branch: **build on main now and merge later**, or wait for `?course=` to land first.
4. When the play screen is the default: **when the round is dated today and has unfinished holes**. Your choice to leave it is remembered for the session.
