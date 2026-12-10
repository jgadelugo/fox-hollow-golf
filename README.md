# Fox Hollow shot map

Plot a round at **Fox Hollow Golf Club** (Branchburg, NJ) shot by shot on a satellite map of the course, then see your scorecard and stats.

## Use it

**On your phone:** open https://jgadelugo.github.io/fox-hollow-golf/ and add it to your home screen (Safari: Share → Add to Home Screen; Chrome: ⋮ → Add to Home screen). It's served from this repo's `main` branch by GitHub Pages, so pushing a change updates it within a minute or two.

**Without signal:** once you have opened the page with a connection, it opens again without one (`sw.js` keeps a copy of the pages, the map library and the satellite tiles you have looked at). Holes you haven't viewed yet show the course outlines without the satellite photo, so flick through the holes before you head out if you want the imagery everywhere.

**On your computer:** open `index.html` in a browser (double-click works), or serve the folder:

```
python scripts/serve.py      # http://localhost:8765
```

**Play screen (on the course).** A round dated today opens on a big, simple screen that shows only what you need for the shot in front of you. **Details** opens the full map below, and **▶ Play** brings the play screen back.
- A strip at the top shows four modes: **Tee**, **To the pin**, **Short game** and **Green**. The app picks one from your GPS position (or your last plotted shot) and says why. Tap another mode if it guessed wrong.
- **Tee** shows the yardage and the bunkers and water in reach, with how far it is to reach and to carry each one. On a par 3 it shows front / pin / back of the green.
- **To the pin** shows front / pin / back from where you are. **Short game** shows the distance to the pin and to the front edge.
- **I'm at my ball** plots the shot you just hit at your GPS position. You can pick the club afterwards, or skip it. **Penalty +1** adds a penalty stroke to that shot.
- **Green** gives the putt read in one line ("1½ cups left · hit it like 20 ft"). Tap your number of putts to finish the hole and move to the next one. Each of these actions has an **Undo**.
- **Just score** is for players who don't want to plot shots. Each hole becomes a strokes picker that starts at par, and the scores still post to a linked group round.

1. **New round**. To name it or change its date, open **⋯**.
2. On each hole the map is turned so the hole plays bottom → top.
   - Tap the tee box you played from (or drag the **T**).
   - Tap where each shot finished. Each shot shows its length and the lie (fairway, rough, bunker, water, green), worked out from the course map.
   - Drag the red flag to where the pin was that day; drag any ball to fix its spot.
   - Pick the club for each shot. Tap **+0** to add penalty strokes (cycles 0/1/2). **✕** deletes a shot; **Undo** on the message that follows puts it back.
   - Tap your number of **Putts** once you're on the green (**0** if you holed out from off the green). That finishes the hole: it now counts in your score, and **Next: Hole …** takes you on. Putts unlock once the hole has a shot. A finished hole takes no more shots, so a stray tap on the map can't change the score: tap **Clear putts** first if you need to add one.
   - On the course, **📍 Ball is here** adds a shot at your phone's GPS position (needs https or localhost).
   - **⛳ Green** zooms in on the green and shows its slopes: blue is low and red is high, arrows point downhill (longer = steeper), and lines mark every few inches of height. Mark where your ball is on the green and it reads the putt like a caddy: where to aim ("2 cups outside the left edge"), how hard to hit it ("like a 24 ft putt on flat ground") and which way it breaks, with the predicted roll drawn on the map. Pick the green speed (Slow 8 / Medium 10 / Fast 12). It starts on Slow: most of these greens tilt 4–6.5% in the survey, and at Medium a ball could not be stopped by the hole on about one putt in eight. **Read from a spot** gives a read from anywhere you tap, or from your GPS position with 📍, without adding a shot. The read rolls a ball over the slopes from a USGS lidar survey at the speed you picked, so treat it as a guide to the main breaks and read the putt yourself too: the survey is about 1 m resolution and a few years old, and the green speed is a guess. Putts over 60 ft get no aim point, and where the survey shows a slope too steep for a ball to stop by the hole the read says so instead of counting cups.
3. **All holes** shows every shot on the whole course, plus round stats: score, putts, fairways hit, greens in regulation, average tee shot and distance per club.

Rounds are saved in this browser only, along with the hole each round was last on, so reopening the page mid-round brings you back to that hole. Use **⋯ → Export rounds** to keep a JSON backup (or to move rounds to your phone), and **Import** to load them back.

How stats are counted:
- **Score**: only finished holes (putts entered) count toward your total and "thru". A hole in progress shows its strokes so far, like `3…`.
- **Fairway hit**: on a par 4 or 5, the tee shot finished on this hole's fairway with no penalty.
- **Green in regulation**: strokes before putting (including penalties) ≤ par − 2, and you putted at least once.

## Practice round (the night before)

Play the course on your phone before you play it for real: **⋯ → Practice round (night before)**, or open the page with `?sim=1` (`?course=spooky-brook&sim=1` for another course).

- A golfer stands at the ball on the satellite map. The app picks a club (the driver off a par 4 or 5 tee, else the longest club that doesn't fly past the pin) and puts a target on the hole line at that club's distance. Tap another club, tap the map to move the target, or drag it.
- **Swing on the pad** at the bottom: drag down for the backswing (the bar shows how far that hits it), then flick up. A flick that leans left or right starts the ball that way, and a flick that bows curves it. Dragging past the black line is an overswing: a little longer, a lot wilder. After each full shot the label by the ball adds a line on what your swing did ("Straight · 98%", "Started 4° left, curved right · 102%"). The golfer turns to face your target, and a tap past the club's range says how far it is.
- The ball flies and rolls by where it lands (long on the fairway, short in the rough, not at all in sand). Water costs a stroke and drops you where the ball went in. Off the course costs a stroke and you play again from the same spot. Rough and fairway bunkers take distance off the next shot.
- On the green you putt: the drag sets the pace ("like a 20 ft putt on flat ground") and the ball rolls over the green's lidar slopes at the green speed you pick. **Caddy read** shows the aim and pace. Putts that finish inside 2 ft are given.
- **Mulligan** takes the last shot back. **Card** shows the practice scorecard, where you can tap a hole to play it.
- **My bag**: once you've logged a club 3 or more times in your real rounds (at any course), the practice round uses your median distance for it. Those clubs are underlined. Tap **My bag** to switch to the default bag.
- **Your plan for tomorrow.** After a tee shot, tap **📌 Save as my plan** (also on the card when the hole is done) to keep that club and target as the hole's plan. Replaying the hole and saving again replaces it. The next day, the play screen's **Tee** mode shows it under the yardage, e.g. "📌 Plan: 5W at the left half · leaves ~150": left, centre or right of the hole line, and about what the club leaves to the pin. When you replay a hole with a plan, the tee starts with your planned club and target. **Card** has a Plan row showing which holes have one.
- **Which club?** On a par 4 or 5 tee, this plays the tee shot 500 times with the driver, the club you picked and a club or two shorter, using your bag's spread, and scores where each one finishes with a rough strokes-to-hole-out table for a bogey golfer. It shows the average for the hole ("Driver 4.6 · 5W 4.3"), highlights the lowest, and names the trouble (water, off course, sand) a club finds often. Tap a club to pick it. It's an estimate: use it to compare clubs, not as a prediction of your score.
- **Wind.** The badge at the top left of the map (tap it) sets the wind: **Typed in** ("20 mph from E", with optional gusts; works with no signal) or **Forecast** for a date and tee time. The arrow shows where the wind blows to on the screen, and the words always say where it is **from** ("from the E · into, from the right"). The wind changes the flight: about 1% of carry lost per mph into the wind, 0.5% gained down it, and about a yard of drift per mph for every 100 yds of carry (more with the driver and wedges). Each shot draws its own wind between the steady speed and the gust. Putts ignore it. The bag chips show what each club goes in this wind, and the app picks a club from those. The caddy line reads like "Into 15, off the right: plays 168, take 5i, aim 12 yds right", and **Wind aim** moves the target upwind to allow for it. The forecast is 10 m up in the open, so the practice round plays in 75% of it (changeable on the card, and the card says so). The forecast comes from [Open-Meteo](https://open-meteo.com/) (free, no key): the app sends only the course's location and the date, nothing about you. It uses one forecast hour per hole, about 13 minutes a hole from your tee time, keeps it on the phone (`golf.<course>.wind.v1`) with the time it was fetched, and warns that forecasts more than 2–3 days out are unreliable. The wind is saved with each hole's plan ("Plan: Driver 25 yds right · leaves ~115 · for 20 mph from the E"). On the day, the play screen's **To the pin** mode shows "Plays 296 · down 10, off the right" next to the real yardage, but only when you have fetched today's forecast for that course. Exposure per hole (trees, shelter, hills) isn't built yet.

### Play with friends (pass-and-play)

2 to 4 people play the same holes on one phone. On the practice round's **Card**, tap **👥 Play with friends**.
- **Players.** Type the names, and tap the golfer next to each name to pick a character. There are 11, from Classic to Birdie the Hen, and each wears that player's colour. Characters are only for looks: they don't change a shot. The phone remembers each name's character.
- **Bags.** You keep **My bag**. Each friend picks Default, Long hitter or Short hitter.
- **Holes.** 3 (the default), 6, 9, 18 or **Par 3s**, from the start hole you pick.
- **Game.** Stroke play, Skins (ties carry the skin to the next hole) or Match play (2 players). Closest to the pin on the par 3s is always on.
- **Settings.** Caddy read on or off, and 1 mulligan each per 9 holes or none. Wind and green speed are set here (the wind from the solo wind card), and stay the same for everyone all round.

The first hole goes in the order you typed the names. After that, the lowest score on the hole before tees off first. Then the player farthest from the pin plays, as in real golf. Putts within 6 ft are played out by the same player, putts inside 3 ft are given, and you pick up at par + 4. After each shot the map pulls back to show everyone's ball. A banner then takes the swing pad's place with the result ("Captain Bogey is wet!"), the next player and what's at stake ("12 ft for birdie · to win 3 skins"), and a **Mulligan** button for whoever just hit. Each player also gets one free retake of their first tee shot (the breakfast ball). The pad only wakes when the next player taps the banner, so nobody hits a shot for someone else. Each hole ends on a card with everyone's score and who won it. The final card has the scorecard, the game's result, awards (longest drive, closest to the pin, longest putt holed, most water balls, most putts, worst hole), **Same again**, **Next 3 holes** and **Share**.

A group round is saved on the phone under `golf.<course>.simgroup.v1`, and closing the page mid-hole brings it back on the right player. It never touches your solo practice round, your plans, or your solo wind, green speed and bag. **Back to solo practice** on the final card returns to them. The players' characters are kept under `golf.sim.chars`.

Practice rounds and plans are saved per course in this browser (plans under `golf.<course>.plan.v1`) and never count in your real rounds, stats or group scorecard. The ball flight is a simple model, so use it to learn the holes and plan your clubs and targets, not for exact yardages. There are no trees in the course data, so a ball in the woods plays from the rough.

## Group scorecard (for friends)

https://jgadelugo.github.io/fox-hollow-golf/group/ is a live scorecard for your group.

1. One person taps **Start a new round** and then **Invite**, which shares a link like `…/group/?r=K7Q2XM`.
2. Everyone opens the link and types their name. Use **Add** for someone without a phone.
3. Anyone can enter anyone's score. Tap **+** to start at par and **−** for a birdie. Everyone sees the leaderboard and scorecard update live.

**Using the shot map too?** After you join a group round on your phone, open the shot map and tap **Post my scores to group round …** under *Group round*. From then on, every hole you finish in the shot map (shots + penalties + putts) posts to the group leaderboard by itself, and corrections post too. Tap ✕ to stop.

Scores travel through [ntfy.sh](https://ntfy.sh), a free public message relay, under a topic named `fhgolf-<code>`. ntfy.sh keeps them for 12 hours, so latecomers catch up. Each phone also keeps its own copy and holds unsent scores until it has signal again. Anyone with the code can see and edit the round, so keep it to names and scores.

ntfy.sh allows 250 messages a day per network (IP address). The page saves up score taps for 2.5 seconds and sends them as one message, which works out to about one message per hole, so a full round uses roughly 20–40. If the limit is hit anyway, the page says so and keeps the scores on that phone until they can be sent.

## Course data

Hole lines, par, tees, greens, fairways, bunkers and water come from OpenStreetMap (© OpenStreetMap contributors, ODbL). Satellite imagery is from Esri. Yardages are measured on the map and won't match the scorecard exactly. OSM lists the course as par 70 (35/35); check that against the real scorecard.

To refresh the course data:

```
python scripts/fetch_osm.py      # downloads data/osm_raw.json (sh scripts/fetch_osm.sh does the same for Fox Hollow)
python scripts/build_course.py   # writes course-data.js and data/fox-hollow.geojson (needs shapely)
```

Green slopes come from the [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) lidar elevation service (1 m, public domain). After rebuilding the course data, refresh them with:

```
python scripts/build_greens.py   # writes green-data.js (needs numpy, shapely, Pillow)
```

Pass-and-play is in four files:
- `sim-group.js`: turns and scoring, tested by `tests/sim-group.test.js`;
- `sim-banter.js`: the lines and awards, tested by `tests/sim-banter.test.js`;
- `sim-group-ui.js` and `sim-group.css`: the cards and banner, which you can see in `tests/group-ui-preview.html`;
- `characters.js`: the characters, tested by `tests/characters.test.js`.

`npm run test:group` plays a whole group round in WebKit through the screen. It swings on the pad, taps each banner and reloads mid-hole. It fails on any page error, a stuck screen, or a solo setting the group round changed. It takes `--players=2..4`, `--game=stroke|skins|match` and `--holes=3|6|9|18|par3`.

The play screen's distance and mode logic lives in `play-logic.js` (no page needed). Its tests run with `node --test tests/play-logic.test.js`. The practice round's model (swing, flight, roll, penalties, putting) lives in `sim-logic.js`, tested on every built course with `node --test tests/sim-logic.test.js`.

#### Phone layout check

A narrow desktop window is not an iPhone. Every iPhone browser runs on WebKit (Safari's engine), which sizes dropdowns and flex rows differently from Chrome, and iPhone Safari lets you pan a page that is even slightly too wide. So a layout that looks fine in a narrow Chrome window can slide sideways on the phone. Check phone layout with:

```
npm install                      # once: Playwright
npx playwright install webkit    # once: the WebKit browser
npm run test:layout
```

It opens the app in WebKit as an iPhone SE, 15, 15 Pro Max and 15 turned sideways. It walks each one through the states a round goes through: play screen, mid-round map, ⋯ menu open, all holes, green view, a long round name, practice round and a swing in it (the golfer must stay by the ball), the other courses, and the group page. Then it runs every state again with the phone set to dark mode (on the iPhone 15; `--dark-all` for every phone). On each it measures four things:

- the page is no wider than the screen;
- nothing runs off screen or is cut off;
- no text field or dropdown has text under 16px (iPhone Safari zooms in when you tap one);
- text is readable: WCAG AA contrast against what is behind it, 4.5:1 (3:1 for large text, 24px and up or 18.66px and up in bold). Left out: disabled controls (allowed to be dim), anything over the map (inside it, or a see-through overlay on it, where the colour behind is the map), text on background images, and svg/canvas.

Failures name the element (a contrast failure reads like `span.lie.lie-green "Tee" text contrast 1.9:1 (needs 4.5:1)`). The dark pass takes about 15 extra seconds; the whole check runs in about 85 seconds. Screenshots go to `tests/layout-shots/`, and the run exits non-zero on any failure. `--only=<name>` runs some states; `--chromium` adds Chrome's engine to compare (first `npx playwright install chromium`).

It is still not a real iPhone. On the phone, open the app with `?debug=1` (also `group/?debug=1`) and a bar at the bottom shows the screen and page widths, zoom and sideways pan. It outlines in red anything that doesn't fit, using the same rules as the check (`layout-debug.js`), so a screenshot of it shows what broke. Tap the bar to hide it for a few seconds.

### Other courses (trial)

The same scripts build any course listed in `scripts/courses.json` (its OpenStreetMap boundary id, name and town). Each goes in its own folder, `courses/<id>/`, and `courses/index.js` lists the built courses:

```
python scripts/fetch_osm.py --course spooky-brook
python scripts/build_course.py --course spooky-brook
python scripts/build_greens.py --course spooky-brook
```

Open one with `?course=<id>` (e.g. `index.html?course=spooky-brook`) or from **⋯ → Course**. Each course keeps its own rounds. The group scorecard is Fox Hollow only for now. The build stops if a course has fewer than 9 numbered holes, holes mapped twice (a club with several courses) or gaps in the numbering. See `plans/any-course.md` for the plan. Built so far: Spooky Brook (Somerset, NJ) and Grassy Hill Country Club (Orange, CT, `?course=grassy-hill`; 18 holes, par 70, lidar slopes on all 18 greens).

The home-screen icons in `icons/` are drawn by `python scripts/make_icons.py icons` (needs Pillow).

`build_course.py` assigns each tee, green and fairway to its hole. Hole 16's green is mapped just outside the club's boundary in OSM, which is why the download uses a bounding box.
