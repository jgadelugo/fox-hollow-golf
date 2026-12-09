# Golf: any course

Status: Phase 0 (spike) done on branch `claude/any-course-pilot-90e506` (2026-12-04): Spooky Brook works end to end in the preview, and Fox Hollow is unchanged. On 2026-12-08 it was merged with the play screen (tee / to the pin / short game / green) on branch `claude/golf-courses-progress-35a5ad` and checked at 375x812: at Spooky Brook, "I'm at my ball" plots shots with the right lie, To the pin and Green modes switch on their own, the lidar putt read shows, putts finish the hole, and rounds save under the course's own key. Not yet on main, not pushed. Phases 1 to 3 wait for the owner.

The goal: the Fox Hollow shot map working at any golf course the player picks, with putt reads wherever lidar exists. This plan covers whether it is worth doing for other people, whether the free data supports it, how to build it, and in what order.

## Verdict, up front

- **For the owner and friends: yes.** The data for central NJ and Long Island is better than expected. Every course I sampled has 1 m lidar under its greens, and most have full hole-by-hole OSM mapping. Adding a course is a one-command build. The cost stays at zero.
- **As a product for strangers: not yet, and probably not as a paid subscription.** A putt read is not a gap in the market. 18Birdies, TheGrint, GolfLogix, Garmin, Arccos and SwingU already sell green slope maps or putt breaks on 12,000 to 25,000 courses, at about $40 to $100 a year. They buy surveyed data, mostly from one supplier (Stracka). Outside well-mapped regions, this app would offer no hole outlines and so no lie detection. Only about 17% of new subscription apps reach $1k MRR within two years. Recommendation: keep it personal, share it free with friends, and revisit only if Phase 2 shows that strangers would use it (see the "go/no-go" check in Phase 3).

## 1. Market check

Researched 2026-12-04 from vendor pages, App Store listings and reviews. Prices on third-party pages often conflict. Those are marked.

| App | Free | Paid | Green slope / putt read | Courses | Price |
|---|---|---|---|---|---|
| 18Birdies | GPS, scorecard | Premium: shot tracking, analysis, 3D green maps (slope, contours, break) | Yes, Premium only, "when available" | 40,000+ GPS | $99.99/yr or $19.99/mo ([help](https://help.18birdies.com/article/661-whats-included-with-18birdies-premium), [green maps](https://help.18birdies.com/article/672-3d-green-maps)) |
| TheGrint | GPS, phone shot tracker, scoring, USGA handicap | Pro: green maps ("slopes & breaks"), advanced stats | Yes, Pro only, 25,000+ courses | 40,000+ GPS | $39.99/yr on the [App Store](https://apps.apple.com/us/app/532085262); a competitor page says $59.99 |
| GolfLogix | Premium features on the first 9 holes | Tiers plus a 2-day "putt breaks" pass | Yes, paid. Its own laser scans | Putt breaks on 12,000+ ([company](https://golflogix.com/?p=10524), [Golf.com](https://golf.com/news/features/making-golf-logix-green-book)) | In-app purchases $6.99 to $79.99; 2-day pass $12.99 ([App Store](https://apps.apple.com/ca/app/id322399059)) |
| Garmin Golf | Free with a Garmin device | Membership: Green Contours, PlaysLike | Yes, paid | 8,900+ N. America at 2022 launch ([Garmin](https://www.garmin.com/en-US/newsroom/press-release/sports-fitness/see-the-greens-like-never-before-with-the-introduction-of-green-contour-data-to-the-garmin-golf-app-and-compatible-devices/)) | $9.99/mo or $99.99/yr |
| Arccos | Needs sensors or its laser | AI caddie, strokes gained, Green Maps | Yes, iOS, US | 13,000+ ([App Store](https://apps.apple.com/us/app/-/id841396631)) | Sensors about $200 to $250, then about $99.99/yr ([Golf Digest](https://www.golfdigest.com/story/arccos-smart-laser-rangefinder-now-to-include-app-access-to-ai-c)) |
| SwingU | GPS, scorecard | Plus: green maps, wind, elevation | Yes (Strackaline data). Plus, or free per one review | 20,000+ | Plus $59.99/yr, Pro $99.99/yr ([help](https://help.swingu.com/article/24-how-much-does-swingu-cost)) |
| Golf Pad | GPS, scorecard, stats | Premium: 3D green contours, handicap | Paid per its own listing (one review says free) | 40,000+ | $29.99 to $59.99/yr, sources conflict ([Golf Pad](https://golfpadgps.com/news/best-golf-gps-apps-2026)) |
| Hole19 | GPS, scorecard | Premium: shot tracker, handicap; PRO: PlaysLike | Not found (unconfirmed) | 42,000+ | $49.99 to $69.99/yr, sources conflict ([Hole19](https://hole19golf.com/premium)) |
| Golfshot | Basic GPS | Plus / Pro | Not found for Golfshot itself (unconfirmed) | unconfirmed | Plus $79.99/yr, Pro $99.99/yr, third-party ([Golfshot help](https://shotzoom.zendesk.com/hc/en-us/articles/360000956554-What-is-Golfshot-Pro-and-what-does-it-cost)) |
| Newer: Undula, Putt Break, Slopegraide, PuttArc | Free or $4.99 | | Scans the green with a Pro iPhone's own LiDAR, on the spot | Any green you stand on | Free to $4.99 ([Undula](https://apps.apple.com/app/id6817827208), [Putt Break](https://apps.apple.com/app/id6778635389)) |
| BadCaddie | Free exploration and one round | Lifetime purchase, no subscription | No | OSM courses; users add missing greens on the device | ([OSM forum](https://community.openstreetmap.org/t/badcaddie-an-iphone-and-apple-watch-golf-companion-using-osm-course-data/147627)) |

**Is a putt read common?** Yes. Green slope maps are a standard paid tier in the big apps. [Stracka](https://thegolfwire.com/stracka-golf-course-data-api/) says it has scanned 38,000 courses and supplies 18Birdies, Golfshot, SwingU, TheGrint and Garmin (its own undated claim). I found no consumer app built on free USGS 3DEP lidar. Phone-LiDAR apps already give a free read for owners of Pro iPhones.

**Rules note.** Several listings cite Rule 4.3a: under the Rules of Golf, using a device to measure slope is not allowed in competition, and a pre-computed green map may count. Check the current rule and USGA guidance before marketing the read for tournament use.

**Market size.** NGF counts 29M+ US on-course golfers in 2025 ([NGF](https://www.ngf.org/member-publication/golf-participation-in-the-u-s-2025/)). More than 75% of Core golfers (8+ rounds a year) have a golf app ([NGF, Oct 2025](https://www.ngf.org/full-shots/golf-app-usage-on-the-rise/)). I found no figure for how many of them pay.

**Indie odds.** [RevenueCat State of Subscription Apps 2026](https://www.revenuecat.com/state-of-subscription-apps-2026/) covers 115,000 apps. 17% of new apps reach $1k MRR within two years and 4.6% reach $10k. The median day-35 trial-to-paid rate is 10.7% with a hard paywall and 2.1% for freemium ([RevenueCat](https://www.revenuecat.com/blog/growth/subscription-app-trends-benchmarks-2026)).

**What would make this app different:**
1. The caddy read itself: an aim point in cups, a pace ("like a 24 ft putt on flat ground") and the predicted roll, not just a slope picture. I could not confirm that the big apps give an aim point and pace this way.
2. Zero cost and no account: a PWA with a free live group scorecard for the whole foursome.
3. Open data you can fix: a golfer who maps a missing green in OSM gets the read the next time the pack is built.

None of these is a moat. The first is a feature others could add on top of the data they already own. The second is not a revenue model. The third works only where volunteers map.

**Verdict.** Keep it personal and free for friends. It is not worth offering as a paid product now: the read already exists on 12,000+ courses in apps golfers already use. Lidar and good OSM mapping are regional, and support would cost time. A free, open "any course in the NJ/NY area" version for a golf group is a reasonable middle step, and it costs nothing to run.

## 2. Data feasibility

### OSM golf mapping (surveyed 2026-12-04 via Overpass)

I counted features inside each `leisure=golf_course` polygon (plus 150 m) in central NJ and western Long Island. Of 71 course polygons, 44 have at least 9 numbered holes and at least 9 greens. 52 have any hole lines. The polygons with nothing are mostly unnamed fragments, ranges, or clubs that nobody has mapped (Basking Ridge CC, Black Oak, Colonia, Shady Rest).

| Course | Access | `golf=hole` (refs / with par) | Greens | Tees | Fairways | Bunkers | 1 m lidar at a green |
|---|---|---|---|---|---|---|---|
| Fox Hollow GC (`way/40419138`) | private | 18 / 18 | 19 | 55 | 15 | 57 | yes (NJ 2023) |
| **Spooky Brook GC** (`way/202645759`) | public (county) | 18 / 18 | 19 | 45 | 14 | 52 | yes (NJ 2023, 2017, 2014) |
| Green Knoll GC (`way/40139801`) | public (county) | 18 / 18 | 19 | 45 | 7 | 43 | yes |
| Quail Brook GC (`way/40164392`) | public (county) | 18 / 18 | 18 | 46 | 16 | 61 | not sampled |
| Mattawang GC (`way/40179063`) | public | 18 / 18 | 19 | 39 | 20 | 39 | yes |
| Royce Brook East (`way/677331775`) | semi-private | 18 / 18 | 24 | 67 | 20 | 187 | yes |
| Neshanic Valley (`way/698906445`) | public (county), 27 + 9 holes | 38 / 38 | 44 | 165 | 46 | 118 | yes |
| Trump National Bedminster (`way/40164869`) | private, 36 holes | 18 / 18 | 46 | 198 | 15 | 142 | yes |
| Somerset Hills CC (`way/40376254`) | private | 18 / 18 | 21 | 11 | 59 | 111 | yes |
| Rutgers GC (`way/39854594`) | public | 0 | 19 | 39 | 4 | 46 | not sampled |
| Bethpage State Park, NY (`way/29468839`) | public, 5 courses | 90 / 90 | 96 | 214 | 21 | 270 | yes (NY 2014) |
| Piping Rock Club, NY (`way/1072066296`) | private | 18 / 17 | 20 | 63 | 11 | 137 | yes (NY 2024, 2014) |

Statewide totals (Overpass `out count`, 2026-12-04) put that in context:

| State | Course polygons | `golf=hole` ways | `golf=green` ways | Hole ways / 18 as a share of polygons |
|---|---|---|---|---|
| NJ | 321 | 2,764 | 3,561 | about 48% |
| NY | 806 | 8,298 | 9,714 | about 57% |
| OH | 683 | 7,734 | 9,098 | about 63% |
| AZ | 371 | 3,572 | 4,486 | about 53% |

That last column is rough: polygons include ranges and multi-course clubs. Still, roughly half of US courses in these states appear to have hole lines. That contradicts a claim on the OSM wiki's [Golf course extended proposal](https://wiki.openstreetmap.org/wiki/Proposal:Golf_course_extended) that under 1% have per-hole detail (I saw that only in a search summary). Expect worse coverage in rural areas and outside the US.

Known gaps the app must handle:
- **Fairways are often missing** (Green Knoll: 7 of about 14). Lie detection then calls the fairway "Rough", and "fairway hit" undercounts.
- **Multi-course clubs** (Bethpage, Neshanic, Trump) reuse refs 1 to 18 under one boundary. They need a per-course split by `golf:course:name` or by hand.
- **Holes without a hole line** (Rutgers) have greens and tees but no numbers, so the app cannot know which green is which hole without a hand fallback.
- **Unnamed boundary polygons** (`?` in the survey) need a name from the `golf=hole` ways or from the user.

### USGS 3DEP lidar

The 3DEPElevation ImageServer returns a 1 m lidar catalog item (`LowPS` = 1) at every green sampled: 7 NJ courses and 3 on Long Island. NJ greens sit on the 2023 NE six-county survey (`NJ_NE6County_B23`). Some also have 2017 and 2014 surveys. Long Island has 2014 and 2024 surveys. Nationally, 1 m lidar covers most of the lower 48 but not all of it. A pack build should check `identify` and mark greens with only 1/3 arc-second (10 m) data as "no read", since 10 m data is useless on a green.

### Calling it from the browser

| Service | CORS | Limits / behaviour seen | Terms |
|---|---|---|---|
| Overpass API (`overpass-api.de`) | `Access-Control-Allow-Origin: *` | Guideline: under 10,000 queries and 1 GB a day ([manual](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html), [wiki](https://wiki.openstreetmap.org/wiki/Overpass_API)). For a regular service, divide by 100. On 2026-12-04 the main server returned 504 and 502 errors on 3 of 6 survey queries, and a mirror (`overpass.private.coffee`) returned a database error. | Data is ODbL |
| 3DEP ImageServer (`elevation.nationalmap.gov`) | `Access-Control-Allow-Origin: *` | No key. About 1 in 5 `identify` calls returned 504 that day. `build_greens.py` already retries. | Public domain (USGS) |
| Esri World Imagery tiles | Works today | Free use reportedly needs a developer account, non-revenue use and under 1M tiles a month. Bulk harvesting is not allowed ([OSM wiki summary](https://wiki.openstreetmap.org/wiki/Esri), [Esri terms summary](https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf)) | Attribution: "Powered by Esri" plus providers ([Esri](https://developers.arcgis.com/documentation/mapping-apis-and-services/deployment/basemap-attribution/)) |

Both data services can be called from the page, but both are flaky enough that a golfer standing on the first tee must not depend on them. A course needs about 1 Overpass call and 18 to 30 lidar calls.

### Licences and attribution

- **OpenStreetMap (ODbL 1.0):** "© OpenStreetMap contributors" with a link to the copyright page. A course pack is a derived database, so the packs themselves must be offered under ODbL (share-alike) if they are distributed. The page already shows this.
- **USGS 3DEP:** public domain. Credit "USGS 3DEP" as a courtesy. The page already does.
- **Esri World Imagery:** the attribution is already in the map's credit line. **This is the one licence that changes if the app goes public or makes money.** Free use is for non-commercial apps under a tile limit, with a free ArcGIS developer account. A paid app would need an ArcGIS Location Platform plan, or another imagery source such as USGS NAIP (public domain, coarser). The owner must decide this, and must approve any keyed API, before any public launch.

## 3. Architecture

**Choice: prebuilt course packs now; on-demand building in the browser later, as a fallback for courses not yet packed.**

- *Prebuilt packs* (a script on the owner's PC now, a GitHub Action later): the Python build already exists and uses shapely. Overpass and 3DEP flakiness gets absorbed at build time with retries. A human can check the hole report before a pack ships. The page stays a static site that works offline from the first tee.
- *In the browser on demand*: both services allow CORS, so it is possible. But it needs the hole, tee and green assignment ported to JS, 20 to 30 lidar calls while the golfer waits, and it fails exactly when signal is poor. That comes later, behind "Build this course (needs signal, about a minute)".

**Data files.** Each course is a folder, `courses/<id>/course-data.js` and `courses/<id>/green-data.js`, still as `window.COURSE` / `window.GREENS` globals, so the page keeps working when opened from disk (`file://` cannot `fetch` JSON). `courses/index.js` sets `window.COURSE_LIST`: id, name, location, centre and file list for each course. Fox Hollow keeps its root files (`course-data.js`, `green-data.js`) so the live site and saved rounds are untouched. A pack adds `id`, `lat0` (the latitude for the flat-earth maths) and `osm` to `COURSE`.

**Loading.** A small inline loader reads `?course=<id>`, looks it up in `COURSE_LIST` and writes the pack's two `<script>` tags, which block like the current ones. With no parameter it loads the Fox Hollow files exactly as today. Rounds are stored per course: Fox Hollow keeps `foxhollow.rounds.v1`, and other courses use `golf.<id>.rounds.v1`, so rounds never mix.

**Course picker.**
- Phase 0: a list in the ⋯ menu linking to `?course=<id>`.
- Phase 1: a picker page (`courses/`) with search by name over `COURSE_LIST`, and "Courses near me" that sorts by distance from the phone's GPS. Remember the last course, so the home-screen icon opens where you play. Each listing shows its coverage: holes mapped, greens with reads.

**Missing OSM data.** The build report flags holes with no line, no green or no fairway. On the course:
- No hole line, but a green and tee exist: "Set up this hole" lets you tap the tee and then the green. That is saved per course in localStorage as an override (`golf.<id>.fixes.v1`), and it becomes the hole line.
- No green polygon: tap the green's centre. Lie detection uses a 12 m circle, and the read is off unless lidar was fetched for that spot. The fix can be exported to paste into OSM.
- No fairway: lie shows "Fairway/rough (not mapped)", and "fairway hit" is left out of stats for that hole.

**Offline per course.** `sw.js` already caches every same-origin file it serves (network first, by path), so a pack is cached once opened. Phase 1 adds a "Save for offline" button that pre-fetches the pack and the satellite tiles for the course's bounding box at zooms 15 to 19. That is about 300 to 600 tiles. The tile cache cap (`MAX_TILES = 800`) becomes per course, or rises to about 2,000, with the oldest course evicted first.

**Group scorecard.** `group/index.html` hard-codes Fox Hollow's pars. A group round should carry the course id in its first message (`{t:"c", course:"spooky-brook"}`) and load pars from the pack. Until then, the shot map offers group linking only at Fox Hollow.

## 4. Phases

Out of scope throughout: accounts, payments, App Store, native Android or iOS.

### Phase 0: spike (this branch)
Prove one other course end to end.
- [x] `scripts/courses.json` lists courses. `fetch_osm.py`, `build_course.py` and `build_greens.py` take `--course <id>` and write `courses/<id>/`. Run with no argument, they still build Fox Hollow at the root.
- [x] The Fox Hollow rebuild from the saved `data/osm_raw.json` matches the committed `course-data.js` byte for byte.
- [x] Spooky Brook pack built: 18 holes (par 72), a green on every hole, fairways on all 14 par 4s and 5s, and 18 lidar grids (1.5 to 3.2 m high to low). The Overpass download needed 7 attempts and the lidar fetch about 20 retries, all of them 502 or 504.
- [x] `?course=spooky-brook` loads it, and the ⋯ menu lists both courses. Rounds are saved under `golf.spooky-brook.rounds.v1`. The group scorecard is hidden there, with a note.
- [x] Phone-size preview (375x812): outlines and satellite imagery; tapped shots read Fairway (215 yds), Bunker (251 yds) and Green; also checked in code: tee box, water, off course, wrong green, another hole's fairway. Putt reads on holes 1 (a putt from a shot), 7 and 13 (from **Read from a spot**). All 18 holes show on the overview, and the scorecard gives Out 36 / In 36. The pack is in the offline cache after one visit.
- [x] Fox Hollow with no parameter, compared with the committed `index.html` in the same browser: identical putt reads on holes 2, 5, 9 and 14, identical lies at 198 points along the holes, same store key, title and header. The group link is still offered. The only visible change is the new Course list in ⋯.

Known limits of the spike: the course must be in `courses/index.js` (no search or "near me" yet); remembering the last course for the home-screen icon is Phase 1; the group scorecard is Fox Hollow only.

### Phase 1: a handful of courses for the owner and friends
- Pack 5 to 10 nearby courses (Green Knoll, Quail Brook, Mattawang, Royce Brook, Neshanic's three nines as separate courses).
- Picker page with name search and "Courses near me". Remember the last course.
- The build report lists missing holes, greens and fairways. The pack records coverage, and the picker shows it.
- "Save for offline" per course.
- Group scorecard carries the course and its pars.
- **Checks:** every pack opens offline after "Save for offline" (airplane mode in the preview); the picker sorts correctly by distance from a mocked GPS position; a group round at a non-Fox Hollow course shows that course's pars; Fox Hollow rounds and links are unchanged.

### Phase 2: any well-mapped US course
- A GitHub Action builds a pack on request: a workflow dispatch with an OSM id, which commits `courses/<id>/`. Run it with the owner's yes only, since it commits to the repo.
- Split multi-course clubs by `golf:course:name`, or by hand config.
- Hand fixes for missing holes or greens, saved per course and exportable.
- Mark greens without 1 m lidar as "no read".
- **Checks:** 20 packs built across 4 states with no manual edits for at least 15 of them; the build fails loudly on a course with fewer than 9 holes; a hand-set hole works for shots, lie and stats.

### Phase 3: decide whether to go public (go/no-go)
- Share with 10 to 20 golfers outside the owner's group for a month.
- **Go only if:** at least 5 use it for 3 or more rounds without being asked, and someone asks for a course outside NJ/NY. Also settle the Esri imagery licence and the Rule 4.3a wording first.
- If go: in-browser builds for unpacked courses, a privacy page, and an imagery plan. If no-go: it stays a free tool for friends.
