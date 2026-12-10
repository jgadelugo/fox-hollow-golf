# Pass-and-play: a practice round with your friends on one phone

Status: written 2026-12-09, then revised the same day after a review against the code (Fable 5.2) and a character design pass. Builds on the practice round (`plans/night-before-sim.md`, Phases 1 to 3, merged on main at 608462d).

**Built 2026-12-09**, on branch `claude/mini-game-multiplayer-turns-af88b4`.

**How it was built.**
- Unit 0 came first.
- Units A, B, D and E ran as four agents at the same time. They shared the one worktree, because each owned different files, and none of them committed. The lead reviewed and committed each unit as it finished.
- While they ran, the lead wired all of `sim.js` (C1 to C3) against the contract.

**Checks.**
- `npm test`: 127 tests.
- `npm run test:layout`: 96 of 96 WebKit runs. That includes the players card and a 4-player hand-off in the app.
- `npm run test:group` plays whole rounds through the screen. It passed with these set-ups:
  - 2 players, skins, 3 holes;
  - 3 players, stroke play, 3 holes;
  - 2 players, match play, the par 3s.
  Each run reloads mid-hole and checks the round comes back on the same player, and that the solo round, wind, green speed and bag are untouched.

**As built, where it differs from the text below.**
- Every hole starts with the hand-off banner, unless the player with the honour is the one already holding the phone.
- The owner's turn reads "My turn", not "Me's turn".
- The hand-off hides the caddy's wind line, because nobody is aiming then.
- `sim-banter` takes the longest drive so far as yards (`longestDriveSoFar`), not true or false. It also takes the putt's length (`ft`) and the putts so far (`putts`).
- Not built: wind and green speed are set from the solo wind card and the players card's speed button. There is no separate lock control, because the round copies them when it starts.

**Merged into main on 2026-12-09, not pushed.** The merge took in main's Phase 2 and 3 practice round (the fixed bottom sheet, results by the ball, the 100 px pad). Since then, the banner covers the bag row and the pad together (143 px). A water drop that could read "Off course" was already fixed on main.

## Why

The practice round is a game for one, but golf is played in groups, and half the fun is watching where your friends' balls go. Pass-and-play lets 2 to 4 people play the same holes on one phone: you hit, hand the phone over, and the balls stay on the map. Everyone sees who is in the fairway, who found the water and who is closest. Each player picks a character to play as.

It needs no servers, accounts or network. It uses the same course, greens, wind and swing pad as today. It also lays the groundwork for playing across phones later (see Later), because every shot becomes a record that belongs to a player.

**Pace matters more than features.** One hole has about 22 shots for four players. Each shot is about 3 s of flight, roll and pauses (`sim.js` 700, 721, 734), plus camera moves and the hand-off. Left as it is, that is about 6 minutes a hole, or 2 hours for 18. So the plan defaults to short rounds, cuts taps and camera moves on each turn, and ends holes sooner (putt-outs, bigger gimmes, an earlier pick-up).

## How a group round plays

1. **Start.** On the round card (**Card**), **Play with friends** opens the players card. It sets up:
   - **Players.** 2 to 4. The first is you (the phone's owner), filled in as "Me". Each player gets a colour (red, blue, yellow, white) and picks a character (see Characters). The last group is remembered, so **Same again** fills the card in one tap.
   - **Bags.** **My bag** for you, as today. Each guest picks Default, Long hitter or Short hitter. Bags are set here only and can't change mid-round.
   - **Holes.** **3 holes**, 6, 9, 18, or **Par 3s only**, from a start hole you pick (default: the hole the solo round was on, else 1). Stored as a route, e.g. `[7, 8, 9]`.
   - **Game.** **Stroke play**, Skins, or Match play (2 players only). Closest to the pin on par 3s is always on as a side game.
   - **Settings.** Wind and green speed are set here and locked once the first ball is hit. Caddy read is on or off (default **on**). Mulligans are **1 each per 9 holes**, or off.
   - **Tee off.**
2. **Order on the tee.** The first hole goes in the order you typed the names. After that the lowest score on the previous hole goes first ("honours"); ties keep the previous order.
3. **After the tee.** First, anyone who hasn't hit yet on this hole, in tee order. Then whoever is farthest from the pin. If two balls are the same distance away, the player who has waited longer goes first. A player who goes off course on the tee re-tees after the others have hit.
4. **Ending the hole faster.** A player who putts to within 6 ft keeps putting until they hole out. In group rounds a putt inside 3 ft is given, and you pick up at par + 4. A player in the hole or picked up sits out the rest of the hole.
5. **Your turn.** The top bar shows a colour chip and the player's name on the bold line, and "Hole 3 · Par 4 · shot 3" under it. Club pick, target, caddy line and wind aim all work for that player and their bag. Their character stands at their ball.
6. **The shot.** The ball flies as today. Then one camera move shows every ball in play and the pin.
7. **The hand-off.** A banner takes the swing pad's place, at the same height, so the map doesn't resize. It shows:
   - **The result**, loud when it deserves it: "Dana · 7i · 148 yds · Fairway · 2nd closest", "Joe is wet! +1", "CHIP-IN!".
   - **Mulligan** for the player who just hit, if they have one left ("Dana: take it again · 1 left"), plus **Breakfast ball**, a free retake of each player's first tee shot of the round.
   - **Who is next, and what's at stake**: "Joe's turn · 12 ft for birdie · to win 3 skins · tap when you have the phone". The swing pad wakes only on that tap. The tap is also the moment the camera goes to Joe's ball.
   - **Skip the banner** when the same player plays again (a putt-out, an off-course retee after everyone else). The result goes in a toast instead.
8. **The hole is done** when everyone has holed out or picked up. The hole card shows each score in its player's colour, and the game result: "Skin to Dana", "Carried over: 2 skins on hole 5", or "Dana 1 up". Closest to the pin shows on par 3s. Then **Next hole**.
9. **End of the route.** The round card shows:
   - a row per player, in their colour, with totals and the game standings;
   - **Awards**: longest drive, closest to the pin, longest putt holed, most water balls, most putts, worst hole;
   - **Same again**, **Next 3 holes** and **Share** (`navigator.share` with a short text result, on a tap).

## On the map

- **Balls.** Every ball in play is a small dot in its player's colour, with their initial beside it. There is no dot for players still on the tee.
- **Shot lines.** The current player's lines are bright. Each other player shows only their last shot, faint, in their colour. Four players' full lines would tangle.
- **Ball in flight.** It keeps today's yellow tracer, so it's easy to follow.
- **Characters.** The current player's character stands at their ball with the target. Others show only as their ball dot (decision 6).
- **Par 3s.** A small flag marks the best tee shot so far ("Dana 14 ft").
- **On the green.** One fixed bearing for everyone, the hole's line. Today the view turns to each ball's line (`sim.js` 312), and that would spin the map between putters.

## The games

All scored from the shots, so nobody types anything.
- **Stroke play.** Total strokes, lowest wins. The score slot shows that player's total ("−1").
- **Skins.** The lowest score on a hole wins a skin; a tie carries it to the next hole. Skins still carried after the last hole go to no one, and the card says so. The score slot shows skins won ("3 skins").
- **Match play** (2 players). The lower score wins the hole. The slot shows "2 up" or "AS". When one player is up by more than the holes left, the match is won ("Dana wins 3 & 2"). Play can go on to the end of the route.
- **Closest to the pin** (side game, par 3s). The tee shot that finishes on the green nearest the pin, in feet. A tee shot that misses the green doesn't count.

Results only count holes in order, up to the first unfinished hole, so a skin can't be carried past a hole nobody has played.

## Characters

Designed and drawn already: `characters.js`, `plans/characters.md` (roster, public-domain check with sources, integration steps) and `plans/characters-preview.html`. `tests/characters.test.js` passes (5 of 5). The characters are cosmetic only and never change a shot.

**The roster (11):**
- Classic (today's golfer, and the default)
- Robin Hood
- Sir Putt-a-Lot (knight)
- Captain Bogey (pirate)
- Yeti
- Wilfred the Wise (wizard)
- Sherlock Holmes
- Astro Ace
- Big Timber (lumberjack)
- The Silent Swing (ninja)
- Birdie the Hen

Each wears the player's colour somewhere big (a shirt, cape, scarf or visor), so you can still tell whose turn it is from the character alone. Each has a one-line bio, plus a `cheer` and a `sulk` line.

**Public domain.**
- Sherlock Holmes is public domain in the US (all the stories since 2023; *Klinger v. Conan Doyle Estate*, 2014). He is drawn from Paget's 1890s illustrations, not any film.
- Robin Hood and the yeti are folklore.
- Everything else is original.
- Left out: Disney-tied characters, Popeye, and Pooh's later artwork. Paul Bunyan isn't named either, until his origin is checked.

**How it fits the game:**
- **Picking.**
  - On the players card, each player row shows their character as one tile next to the name. Tapping it opens the scrolling picker under that row, and it closes after a pick. The preview's always-open row is about 250 px a player: four of those plus the settings would be a long scroll on an iPhone SE.
  - A new player starts on a character nobody else in the round has.
  - In a solo round, pick from a **Golfer** row on the round card.
- **Remembered by name** in `golf.sim.chars` (`{"dana": "hen"}`), so Same again and next week's round bring everyone's character back. It is stored on the player as `players[i].char`; a solo round stores it as `rnd.char`. Missing means Classic.
- **Cheer and sulk poses** (stars, a rain cloud), with the CSS proposed in `plans/characters.md`:
  - `cheer` on a hole-in-one, a birdie or better, or a chip-in;
  - `sulk` on a water ball.
  - The character's line goes on the hand-off banner: "Birdie the Hen: Flaps. Lays a golden egg."
- **Banter names the character** when it reads better: "Captain Bogey is wet!" (`shotLine` gets the player's character name in `ctx`).
- **Left for unit D before wiring:**
  - Give the yeti, hen and astronaut a trim in the player's colour, because white on a white character is weak for the white player.
  - Set `COLORS` to the real player colours.
  - Check Sherlock, Robin Hood and Big Timber apart on a real phone: they are the closest silhouettes.

## State

Group rounds have **their own key**, `golf.<id>.simgroup.v1` = `{ rounds: [...], cur, last }` (`last`: the last players, for Same again). Solo rounds stay in `golf.<id>.sim.v1`, byte for byte as today. So an older cached `sim.js` never opens a group round, and `open()` never resumes a group round as a solo one (`sim.js` 808–811).

```
rnd = {
  id, date,
  route: [7, 8, 9], at: 0,          // the holes to play, and the index of the current one
  players: [{ id, name, color, char, bag: "learned" | "default" | "long" | "short", me: true? }],
  game: "stroke" | "skins" | "match",
  opts: { mulls: 1, caddy: true, wind: {...}, stimp: 8 },   // locked at the first shot
  by: { pid: { holes: { n: { shots: [...], done, pickedUp } } } },
  used: { pid: { mulls: 0, breakfast: false } }
}
```

- **Each player's holes have the solo shape** (`{shots, done, pickedUp}`), so `SL.holeStrokes` (`sim-logic.js` 275) and the hole and card code read them unchanged. One accessor in `sim.js`, `holes()`, returns `rnd.holes` in a solo round and `rnd.by[turn].holes` in a group round.
- **Every shot gets `seq`**: one more than the highest seq on that hole across all players. It's set when the shot is saved, and the gimme record gets one too (`sim.js` 677). There is no separate counter, so Mulligan has nothing to rewind.
- **Whose turn it is isn't saved.** It's worked out from the shots, so closing the page mid-hole and coming back resumes on the right player. `turn` is `null` when the hole is done. Code that needs a player even then (`paint`, `padIdle`, `onMapTap`) falls back to the last player who hit.
- **The round's wind and green speed live in `opts`.** In a group round, `holeWind()` and the green speed read from there. The solo wind (`golf.<id>.wind.v1`) and `foxhollow.stimp` (also used by the real play screen, `index.html` 947) are never written by a group round.

## The model: `sim-group.js` (new, pure)

Same wrapper as `sim-logic.js` (`window.SimGroup` and `module.exports`), with tests in `tests/sim-group.test.js`. Like the rest, they run on every built course.

- `newGroupRound(players, opts)` → a fresh `rnd`.
- `teeOrder(rnd, at)`: typed order on the first hole; honours after that, with ties keeping the previous order.
- `nextToPlay(rnd, n, pin, dist)` → pid or `null`, by the rules in "How a group round plays" (step 3 and the 6 ft putt-out in step 4). `dist(a, b)` is passed in, so the model needs no map.
- `holeDone(rnd, n)`, `isPickup(rnd, n, pid, par)` (par + 4).
- `undoLast(rnd, n)` → `{pid, shots}` removed: the highest seq, plus its gimme. It is used for Mulligan and Breakfast ball, and counted in `used`.
- `holeResults(rnd, pars)` and `roundResults(rnd, pars)`: stroke totals, skins with carry-over, match status ("2 up", "won 3 & 2"), and closest to the pin. Holes count in order, up to the first unfinished one.
- `bagFor(kind, learned, def)`: Long hitter is the default bag with 10% more distance and 10% more spread. Short hitter has 12% less distance and 10% less spread.

**Fun lines: `sim-banter.js` (new, pure)**, with tests in `tests/sim-banter.test.js`:
- `stakesLine(rnd, pid, ctx)`: "12 ft for birdie · to win 3 skins", "to halve the hole", "for the match".
- `shotLine(shot, ctx)`: "2nd closest", "longest drive so far", "Joe is wet!", "CHIP-IN!".
- `roundAwards(rnd, pars, dist)`: the awards list.

**Tests:**
- Honours: the lowest score tees first, ties keep the order, and the first hole uses the typed order.
- Turn order: players who haven't hit go first; then farthest; equal distances go to the lower last seq. An off-course tee shot re-tees after the others. A holed or picked-up player is skipped. A 6 ft putt-out keeps the same player. `null` once all are done.
- Resume: the same `rnd` gives the same next player, every time.
- `undoLast` takes the highest seq whoever hit it, plus its gimme.
- Skins: a tie carries; three ties then a win takes four. Leftover skins are reported. Results stop at the first unfinished hole.
- Match: up, down and all square; the match ends at "3 & 2".
- Closest to the pin ignores a tee shot off the green and only counts par 3s.
- Banter: the stakes line for a birdie putt with carried skins; "2nd closest"; the awards on a fixture round.

## The screen (`sim.js`, `sim.css`, and new `sim-group-ui.js`, `sim-group.css`)

`sim-group-ui.js` holds the HTML builders: `playersCard`, `handoffBanner`, `holeCard`, `roundCard` and `topBar`. They take plain data and return strings, so they can be checked on a preview page without the map. `sim.js` calls them and wires the taps.

Changes in `sim.js` for group rounds (a solo round behaves exactly as today):
- **Per-player state.** `holes()` (above), and `bag()` from the current player's bag kind. `cmp` ("Which club?") and the caddy `read` reset on every turn.
- **`after()`** saves the shot with its `seq`, works out the next player, then shows the hand-off banner, or skips it for the same player.
- **Mulligan** only on the banner, for the player who just hit. It uses `undoLast`, so it can never take back the next player's shot (today it acts on `H()`, `sim.js` 765–769).
- **Hidden in group rounds:**
  - the saved plan on the tee (`setup()` would hand your plan to a guest, `sim.js` 200–202);
  - **Save as my plan** and **Which club?**;
  - the bag toggle (it writes your solo `golf.sim.bag`, `sim.js` 761);
  - the green-speed button (it writes `foxhollow.stimp`, `sim.js` 773);
  - **Replay hole**;
  - **‹ ›**, the arrow keys and tapping a hole on the card (all four call `goHole`, `sim.js` 743–750, 843). **Next hole** moves along the route only once the hole is done.
- **`drawLines()`**: the `sim-past` layer reads a colour property (`["get", "c"]`), with the current player bright and others faint.
- **`drawMarkers()`**: a dot per ball in play, and the character at the current player's ball.
- **`camera()`**: after a shot, fit every live ball and the pin. On the hand-off tap, go to the next player's ball. On the green, use the hole line's bearing for everyone.
- **Top bar**: built by `topBar()`, without ‹ ›. It must fit at 320 px, so names are cut at 8 characters.

## Hooks elsewhere

- `index.html`: `<script>` tags for `sim-group.js`, `sim-banter.js`, `sim-group-ui.js` and `characters.js`, and a `<link>` for `sim-group.css`, next to the sim's own (`index.html` 1512–1514).
- `sw.js`: the same files in `APP_FILES` (line 12).
- `package.json`: the new test files in the `test` script.
- `tests/layout.check.js`: new states, seeded from a fixture round in localStorage: the players card, a 4-player hand-off banner, the 4-player round card with awards, a long name in the top bar, and the character picker. Run `npm run test:layout` (WebKit) after every screen unit.
- README: a short **Play with friends** part under Practice round.

## Build: who does what, in parallel

`sim.js` is one closure, so only one unit edits it at a time. Everything else goes in new files that each have a single owner.

| Unit | Owns (no one else edits these) | Builds against | Checked alone with | Starts after |
|---|---|---|---|---|
| **0. Contract** (lead) | this plan's shapes; `tests/fixtures/group-round.js` (a 3-player, 3-hole round with water, a chip-in, a carry-over and its expected results); the hook lines in `index.html`, `sw.js`, `package.json`, with stub files so the page loads | — | the page still loads; `npm test` | — |
| **A. Model** | `sim-group.js`, `tests/sim-group.test.js` | the signatures above | `node --test` on every course | 0 |
| **B. Cards** | `sim-group-ui.js`, `sim-group.css`, `tests/group-ui-preview.html`, the new states in `tests/layout.check.js` | the fixture's data shapes | the preview page in WebKit (`plain: true` states, as `group-page` does) | 0 |
| **E. Banter** | `sim-banter.js`, `tests/sim-banter.test.js` | the fixture | `node --test` | 0 |
| **D. Characters** | `characters.js`, `plans/characters-preview.html`, `tests/characters.test.js` | `SimCharacters.svg(id, color)` and the `addr` / `top` / `finish` pose classes | its preview page and `node --test` | — (drawn already; the three fixes under Characters are left, and can start at once) |
| **C. Wiring** (lead) | `sim.js`, `sim.css` | A, B, D, E by their signatures | by hand, plus a seeded layout state | C1: 0. C2: A and B. C3: D and E |
| **F. Docs and final check** | `README.md` | — | `npm test`, `npm run test:layout`, a hand check | C |

Order: unit 0, then A, B, D, E and C1 at the same time, then C2, then C3, then F.
- **C1** is the seam work: `holes()`, per-player `bag()`, the turn and hand-off state, the colour on `sim-past`, the group-round guards. A solo round must stay as it is, and `npm test` stays green.
- **C2** plugs in the model and cards: the group round plays end to end in stroke play.
- **C3** adds skins, match play, banter, awards and characters.
- **Running it in parallel.** A, B and E each run as a subagent in its own worktree, cut from unit 0's commit. They touch only their own files, so their branches merge without conflicts. The lead does C1 meanwhile, then merges A, B and E before C2.

**Hand check after C2 and again after C3.** Serve locally (not on 8765). Play 3 holes at Fox Hollow with 3 players with the mouse, and a par 3 at Spooky Brook on the mobile preset. Check:
- water, off course, an off-course re-tee;
- a Mulligan and a Breakfast ball;
- closing and reopening the page mid-hole;
- Same again;
- a solo round still plays, saves, shows plans and keeps its own wind and green speed, exactly as before.

## Later (not this plan)

- **Bingo Bango Bongo.** Cut from v1: scoring it fairly with picked-up and holed players is fiddly. The `seq` on every shot is already what it needs.
- **Play at your own pace, each on your own phone (the owner's idea, 2026-12-09; plan this next).** Friends play the same holes at different times, even days apart. When you play a hole someone in your group has already played, you see where their balls landed and what they scored. The recommended way to build it is a **challenge link**, with no server and no accounts:
  - You play, then share a link through iMessage. The link carries the course, the route, the wind, the green speed, the rules (mulligans, gimme, caddy) and every shot.
  - A friend opens it any time, plays the same holes in the same conditions, and sends it back or on to the group with their own shots added. A link has no 12-hour limit, unlike ntfy.
  - **Ghosts, shot by shot:** on your Nth shot, show where each friend's ball was after their Nth shot, so the hole feels like a race. When you finish the hole, show their score and the stakes ("Dana made 4 here: par wins it").
  - **The model mostly exists:** `sim-group.js` already keeps each player's shots in order with a `seq`. A friend who has already played is a player whose shots are filled in and can't be changed. You play your own ball straight through, with no farthest-first turns.
  - **Size:** store only where each shot stopped (the start is the previous stop), as small offsets. 18 holes for 4 players should fit in a link of about 1–2 KB.
  - **Privacy:** the link holds names and shots only.
  - **Open questions:** what one friend sees if two people both answer the same link (merge by player id); whether to add an ntfy topic for groups who play the same evening.
- **Mini games on top of it:**
  - Lowest score wins.
  - **Speed golf**: strokes plus minutes, not time alone, or whoever swipes fastest wins.
  - Closest to the pin and longest drive contests.
  - Beat your own ghost.
  - The daily challenge (below), shared as a challenge link.
- **Ghosts across phones (live).** Post each finished hole (its shots, with `pid` and `seq`) to the ntfy relay that the group scorecard uses. Friends at home would then see your balls on the same hole as faint ghosts, with a shared leaderboard.
- **Live turns across phones.** The same shot records, sent one at a time, plus a room, a shared wind and green speed, and rejoining.
  - Watch ntfy's limit of 250 messages a day per network: friends on the same Wi-Fi share it.
  - Send where the ball landed and stopped, and draw the arc on each phone, rather than sending the whole flight.
- **Daily challenge.** The same 3 holes, wind and pins for everyone on a date, ending in a share line for the group chat.

## Decisions (defaults in bold)

1. Default length: **3 holes** (with **Next 3 holes** at the end), or 9, or 18.
2. Bags: **you keep My bag; guests pick Default, Long or Short**, or everyone plays the Default bag so it's level.
3. Caddy read in group rounds: **on**, off, or a setting on the players card (built as a setting; this is its default).
4. Putting: **putt out inside 6 ft and 3 ft gimmes**, or strict farthest-first with today's 2 ft gimme.
5. Games in v1: **stroke play, skins, match play, closest to the pin**; Bingo Bango Bongo later.
6. Characters on the map: **only the current player's character is drawn**, or every player's character at their ball (busier, and slower on older phones).
7. Players: **up to 4**, or up to 6.
