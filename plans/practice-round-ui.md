# Practice round: bugs found playing it, and a UI plan

Status (2026-12-09): Phase 1 is done on local main, not pushed: bugs 1 to 8, with bug 3 (club up instead of overswing) approved by the owner. Also fixed: the pad said "100% · overswing" when a drag landed a fraction of a pixel past full. Replaying four holes in dark mode afterwards: tee shots reach the default target at 100%, the club choice never needs an overswing, putts with the caddy read took 1 or 2, and the golfer stayed by the ball. Phase 2 is done on local main too, not pushed. The bottom sheet is 199 px in every state, with the info line and action chips on one row, a 100 px pad and Which club? in a fixed slot, so the map is 61% of an iPhone 15 (it was 29 to 54%). The shot result is a label by the ball until the next swing, with an aria-live line, and the other sim toasts sit above the sheet. The hole-finished card slides up from the bottom a second after the last putt. A sideways phone docks the sheet to the right, so the map there is 83% (it was a 110 px strip). The layout check now holds the sheet height and map share, plays a shot, and finishes a hole. Not done: the plan's short result line at the bottom of the map (the label covers it). Phase 3 is done on local main, not pushed. Putting uses fixed 10, 30, 60 and 90 ft pads, chosen by the putt or by its plays-like distance when the caddy read is on, and the pad says which one you're on. The readout says "Pace 19 ft · plays like 19 ft", or "flat, no read" on a sloped green without a read. Each full shot's label adds what the swing did ("Straight · 98%", "Started 8° left · 84%"). The header shows today's length ("312 yds today"), and the score card has a Yds row for the scorecard length. The golfer faces the target, and a tap past the club's reach says so. On the green, earlier shot lines fade, about half the slope arrows show, and contours hide while a read is up; leaving restores the play screen's layers. Playing holes 1 to 4 in dark mode with the read: 1 or 2 putts on each, no page errors. Phase 4 waits for the owner.

How this was found: I played the practice round in WebKit (Safari's engine) set up as an iPhone 15, in light and dark mode. A script dragged the swing pad like a thumb: down until the pad's readout matched the target, then a flick up. It played holes 1 to 4 at Fox Hollow four times, once with the caddy read on every putt, and tried Which club?, the wind card, the score card and tapping the map. Each claim below comes from that play, with the numbers it logged.

## How it feels

The core is good. Drag down, flick up, and the ball arcs over the course with a shadow and a trail. The camera follows it, and the green shows its slopes. The live readout while you drag ("91% · about 209 yds") is the best thing on the screen: you feel in control of distance. The game also knows golf: the rough costs distance, water costs a stroke, you can save a tee shot as tomorrow's plan, and a caddy reads putts. Rehearsing tomorrow's course the night before is a lovely idea, and it mostly works.

What spoils it, in the order I felt it:

1. **The app's own advice gets me punished.** On every tee shot the target it sets is a yard or two past my driver's full distance, so hitting the target takes a 102% swing, and the pad itself says "overswing: more spread". From 89 yds it hands me a sand wedge that only reaches with an overswing, when the gap wedge was right there. The caddy read once told me a 2 ft putt "plays like 0 ft", which can't be hit, so the pad rejected the stroke every time. A caddy you can't trust is worse than none. This hurt the most.
2. **Putting feels random.** I matched the pace readout exactly and four-putted twice: 13 ft left 10 ft, and 21 ft left 6. The readout says "on flat ground" on a green covered in slope arrows, so the number I'm told to trust ignores what matters. The pad's scale also changes every putt (62px is a 6 ft putt on one green; 66px is 21 ft on the next), so I can't build a feel for it.
3. **The map, which is the game, gets half the screen, and it jumps.** On an iPhone 15 the map is about 350 of 660 px. The info row grows when "Save as my plan" or a two-line "From the rough: about 10% shorter" appears, so the map shrinks and grows between shots. Which club? takes it down to about 250 px. The swing pad is a large empty box most of the time.
4. **The result hides what I want to watch.** The shot result is a toast across the top of the map, on top of the green and the flag, just as the ball lands, and then it disappears. The hole-finished card pops up in the middle of the map over the final putt.
5. **The green is busy.** Slope arrows, contour lines, the aim line and every earlier shot's line all sit on the green at once.
6. **Dark mode details.** The lie chip ("Tee", "Rough", "Green") is dark green text on a dark chip, almost unreadable (it shows in the owner's screenshot). "Double bogey" shows in the same celebratory green as a birdie.
7. **Two "hole lengths".** The header says "321 yds" (the scorecard) while the line below says "312 to pin" (today's pin from this tee). Both are right, but side by side they read like a mistake.

## Bugs, with where they live

| # | Bug | Seen | Cause | Fix |
|---|---|---|---|---|
| 1 | **Golfer leaves the screen when you swing** (reported by the owner) | Every swing: at the top of the backswing the golfer measured 0×0 at the map's corner; in flight it was off at the edge | sim.js set `className` on the marker, wiping MapLibre's positioning classes; and the pose `top` matched `body.simming .top { display: none }`, the rule that hides the header | **Fixed**: `pose()` changes only `sg-addr`/`sg-top`/`sg-finish`. The layout check's new `practice-swing` state fails if the golfer is hidden, loses its marker classes, or strays from the ball |
| 2 | Default target is past the club's full distance | Driver 230, target 232; 3W 210, target 212 | `SL.aimPoint` walks the hole line in 2 m steps and returns the first step past the distance (sim-logic.js:85) | Interpolate to the exact spot on the segment. Unit test: target distance = club distance ± 0.5 yd |
| 3 | Club choice needs an overswing | 89 yds from the fairway gets SW (85) not GW (100); hit at 105% | `SL.pickClub` takes the longest club that doesn't fly past the pin (sim-logic.js:105) | Take the shortest club that reaches at 100% or less (club up, swing easier); off the tee unchanged. **Owner's call**: this changes how the game advises |
| 4 | Caddy read says "like 0 ft" | 2 ft putt; the pad then rejects every stroke | `playsFt` rounds to 0 on short downhill putts; sim.js:382 shows it raw | Show at least 1 ft (index.html:1108 already does this in its own text) |
| 5 | Caddy read can ask for more than the pad allows | Read "like 22 ft" on a 13 ft putt: "past the scale" | The pad's scale is set from the real distance (`SL.puttScaleFt`), not the plays-like one | With a read on, scale the pad from the larger of the two |
| 6 | A water drop lands "Off course" | Hole 2 tee shot: "Water! … dropped where it went in", then the lie reads Off course | When the drop spot is bad, the fallback is the water's edge, which can itself be off course (sim-logic.js:221) | Fall back to where the shot was played from if the edge is water or off course |
| 7 | Lie chip unreadable in dark mode | Practice round (the play screen's chip uses the same rule; not checked) | `#sim .lie` and `#play .lie` replace the chip's background with `--chip` but keep `.lie-green` etc.'s dark text colour | Dark-mode colours for the lie chips, or keep their light backgrounds; add a contrast rule to layout-debug.js |
| 8 | Score name in celebratory green whatever the score | "Double bogey" in accent green | The hole card colours every result the same | Colour by result: under par good, par neutral, over par muted |

## The plan

### Phase 1: trust (bugs 2 to 8): about a day
The advice has to be right before anything else matters. Fix bugs 2, 4, 5, 6, 7 and 8 as above, each with a unit test or a check. Bug 3 changes the game's advice, so it waits for the owner's yes. Done when: a full-swing driver hits the default target at 100%, no read ever shows under 1 ft, and a drop never lands off course.

### Phase 2: let the map breathe
- **A bottom sheet that doesn't change height between shots.** One line of info (lie, distance; long notes cut with an ellipsis, full text on tap), then one row of small action chips (Mulligan, Save plan, Which club?, Wind aim) that scrolls sideways, then the bag, then the pad.
- **A shorter swing pad**, about 100 px instead of 132, with the readout inside the meter. The gesture already works with less height (a full swing is 110 px of drag, and the drag can leave the pad).
- **The result where the ball is.** Replace the top toast with a label by the ball where it lands ("Driver · 198 carry · 228 · Rough") that stays until the next swing, with a short line at the bottom of the map. Nothing covers the green.
- **Hole finished:** let the last putt drop, wait a second, then slide a smaller card up from the bottom instead of a box over the map.
- Target: the map gets at least 60% of an iPhone 15's height on every shot, measured by the check.

### Phase 3: feel
- **Putting you can learn.** With a read on, the readout says "plays like 22 ft" and the pad is scaled to it. Use a few fixed pad scales (for example 10, 30 and 60 ft) rather than a new scale every putt, so the same thumb distance means the same putt.
- **Tell me what my swing did.** After each shot, add one line: "Straight · 98%" or "Started 4° left, curved right". The game already measures start angle and curve from the flick (`SL.swingFromGesture`); showing them is how a player learns the gesture.
- **A calmer green.** Fade earlier shots' lines once on the green, space the slope arrows wider when zoomed in, and hide the contours while a read is shown.
- **One hole length.** In the header show today's distance ("312 yds today"), and keep the scorecard length on the card.
- Small touches: the golfer turns to face the target; a tap on the map past the club's range says so ("past your driver: 283 yds").

### Phase 4: keep it honest
- Commit the scripted player as `tests/play.check.js`. It plays three holes in WebKit, light and dark, and fails when:
  - the golfer leaves the ball;
  - the default target needs more than 100%;
  - a read is under 1 ft;
  - lie text contrast is under 4.5:1;
  - the map changes height between shots.
- Run the layout check in dark mode too.
- The owner checks each phase on the phone with `?debug=1`.

## What I would do first
Phase 1, without bug 3 until the owner says yes, then the result label and the fixed-height sheet from Phase 2. Those three changes are most of what made it feel wrong.
