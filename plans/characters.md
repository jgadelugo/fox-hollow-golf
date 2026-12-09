# Golfer characters for the practice round

Status: written 2026-12-09. Module, preview and test are done; nothing is wired into `sim.js` yet. Made for `plans/pass-and-play.md`, and useful for a solo round too.

Files: `characters.js` (the module), `plans/characters-preview.html` (look at every character, poses and the picker on a phone; open it through a local server, not on port 8765), `tests/characters.test.js`.

## The idea

Today the game draws one golfer. Each player now picks a character. The character is only a costume: it changes nothing about a shot. The player's colour (red, blue, yellow, white) is always worn somewhere big: a shirt, a cape, a hat or a scarf. So you can still tell whose turn it is from the golfer alone.

## The roster (11)

Colour column says where the player colour goes. The rest of each character keeps fixed colours.

| id | Name | Look | Player colour on | Bio |
|---|---|---|---|---|
| `classic` (default) | Classic | The current golfer: white cap, plain shirt. | Shirt | Plain shirt, white cap, no nonsense. Has never lost a ball. (Has lost forty.) |
| `robin` | Robin Hood | Green pointed cap, feather, tunic, quiver behind the shoulder. | Tunic and feather | Takes from the rough and gives to the green. Never misses what he aims at. Aims at the wrong thing. |
| `knight` | Sir Putt-a-Lot | Grey armour, round visor helmet, plume. | Tabard and plume | Sworn to defend the fairway. Hates dragons and bunkers equally. |
| `pirate` | Captain Bogey | Tricorn with skull, eyepatch, big beard, peg leg, striped shirt. | Shirt and hat band | Buried treasure by the 7th. Lost the map, and the fairway. |
| `yeti` | Yeti | Big white fluffy shape, blue face, fangs, big feet. | Scarf | Drives it a mile. The mile is mostly snow. Wears a scarf because manners. |
| `wizard` | Wilfred the Wise | Tall bent hat, long white beard, starry indigo robe to the ground. | Hat and belt | Casts Fade. Casts Draw. Casts doubt on your lie. (Wands are not in the bag.) |
| `sherlock` | Sherlock Holmes | Deerstalker, pipe, shoulder cape. | Cape | Elementary: you hooked it. Deduces your lie from the grass stains on your shoes. |
| `astro` | Astro Ace | Round helmet with dark visor, grey suit, backpack, antenna. | Chest panel, helmet ring, boots, antenna | One small step for man, one giant leap for the 3-wood. Treats gravity as a suggestion. |
| `lumberjack` | Big Timber | Huge beard, plaid shirt, knit cap with pom-pom, axe on the back. | Plaid shirt, cap band, pom-pom | Swings like he is felling a pine. The ball has never had a chance. Neither has the tee box. |
| `ninja` | The Silent Swing | Black hood, eye slit, flying headband, sword hilt over the shoulder. | Headband, sash, sword wrap | You never see the swing. You only see the score. Leaves no divots. |
| `hen` | Birdie the Hen | A chicken with a comb, orange legs and a sun visor. Birdie, get it. | Visor and vest | Lays an egg on every par 5. Makes birdies when she feels like it. Is the birdie. |

Each also has a one-line `cheer` and `sulk` text, shown with the celebration or the splash (see below). They are in `characters.js`.

Silhouettes at 34 by 46 px: the hat or head shape, the width and a back prop (quiver, axe, sword, backpack, tail) are what tell them apart. Knight (plume, grey), wizard (cone and a long robe), yeti (round white blob), hen (orange legs), astronaut (round helmet) and ninja (dark with light outline) are the most distinct. Sherlock, Robin and Big Timber are closest to each other (a hat on a stick body), so each has a different back prop and hat colour.

White is the weak spot for the characters that are white themselves (yeti, hen, astronaut): the white player's colour is still there but is less loud. Their dark outline keeps them readable over fairway, sand and trees.

## Public domain check (US, as of December 2026)

Rule used: public-domain named people only when I could cite a source. Everything else is an original or a generic archetype.

| Character | Verdict | Why and source |
|---|---|---|
| Sherlock Holmes | **Public domain in the US.** Used. | Conan Doyle published Holmes from 1887 to 1927. 50 of the 60 stories were already public domain by 2013, and the last ten expired from 2019 to 2023 (all canonical works since 1 January 2023). The 7th Circuit held in 2014 that the characters themselves were free to use. [Klinger v. Conan Doyle Estate (Wikipedia)](https://en.wikipedia.org/wiki/Klinger_v._Conan_Doyle_Estate,_Ltd.). The deerstalker and cape come from Sidney Paget's magazine illustrations, not the text. Paget died in 1908 and the illustrations are from 1891 to 1904, so they are old enough as well: [Sidney Paget (Wikipedia)](https://en.wikipedia.org/wiki/Sidney_Paget). Drawn from the illustrations, not from any film or TV look. |
| Robin Hood | **Folklore.** Used. | Medieval English ballads, with no author or owner. [Britannica: Robin Hood](https://www.britannica.com/topic/Robin-Hood). Drawn as the plain archetype (green cap, feather, bow quiver), not from a film or a TV series. Named "Robin Hood", with no "of Sherwood" series name. |
| Yeti | **Folklore.** Used, generic. | A Himalayan legend. Drawn as a plain white furry figure with no film look. |
| Big Timber (lumberjack) | **Original, nodding at Paul Bunyan folklore.** | Named and drawn generically, because Paul Bunyan's modern stories come from 1910s advertising, and I did not check that source. Ask first before naming him Paul Bunyan. |
| Pirate, knight, wizard, ninja, astronaut, hen, classic | **Original or generic archetypes.** | No named character. |

Left out on purpose: Dracula (the book is public domain, but the well-known cape and slicked hair belong to the 1931 film), Peter Pan, Alice, Winnie-the-Pooh (rights are tied to later artwork), Popeye and anything Disney. None is needed to make the roster fun.

This is a quick check from web sources, not legal advice.

## How picking works

- **Pass-and-play.** On the players card, each player row has the name field, then a horizontally scrolling row of character tiles, then the picked character's name and bio in one line. Tap a tile to pick. See the iPhone mock at the bottom of `characters-preview.html` (375 and 320 px). New players start on a character that nobody in the round has yet (the first free one in list order), or on their saved choice.
- **Solo.** On the round card, a small **Golfer** row with the same tiles, above **New practice round**. Same choice as the player named "Me".
- **Remembered per player name.** In localStorage under `golf.sim.chars`: `{ "me": "wizard", "dana": "hen" }`. Keys are the trimmed, lower-case name. When a name field changes and matches a saved key, the tile jumps to the saved character. Picking saves straight away. `SimCharacters.choiceFor(map, name)` does the look-up and falls back to `classic` for an unknown name or a retired id.
- **In the round.** The round stores the id on the player (`players[i].char`). A solo round stores `rnd.char`. If it is missing, use `classic`, so old saved rounds keep working.

## Data shape

```
SimCharacters = {
  list: [{ id, name, bio, kind, cheer, sulk, pd }],   // kind: "original" | "folklore" | "pd"; pd: { work, status, source } or null
  svg(id, color) -> string,        // an <svg viewBox="0 0 34 46" width="34" height="46"> with a .sg-club group
  get(id) -> one list entry (the default for an unknown id),
  choiceFor(map, name) -> id,      // map is the parsed golf.sim.chars
  DEFAULT: "classic", STORE_KEY: "golf.sim.chars",
  COLORS: { red, blue, yellow, white }   // preview defaults; sim.js keeps the real values
}
```

`svg` uses no `id` attributes, so many can sit on one page. The colour is checked (a hex, a name or `rgb()`), and an odd value falls back to red, so a typed name can never put markup into the page. Each svg is about 25 to 40 elements.

## Extra CSS (proposed, for sim.css)

The three poses work as they are, because every character has the same `.sg-club` group with the same pivot (15, 17). The svg also holds two hidden effect shapes (`opacity="0"` in the markup, so they stay hidden without any CSS): stars `.sg-fx-cheer` and a rain cloud `.sg-fx-sulk`. Two new classes on the marker element turn them on. Put the classes on the **inner svg**, never the marker element, because MapLibre sets `transform` on the marker.

```css
.sim-golfer.cheer svg { animation: sg-hop .55s ease-out 3; transform-origin: 50% 100%; }
.sim-golfer.cheer .sg-club { transform: rotate(200deg); animation: sg-wave .3s ease-in-out infinite alternate; }
.sim-golfer.cheer .sg-fx-cheer { opacity: 1; animation: sg-twinkle .5s ease-in-out infinite alternate; transform-box: fill-box; transform-origin: center; }
.sim-golfer.sulk svg { transform: rotate(-5deg) translateY(1px); transform-origin: 50% 100%; }
.sim-golfer.sulk .sg-club { transform: rotate(28deg); }
.sim-golfer.sulk .sg-fx-sulk { opacity: 1; }
@keyframes sg-hop { 0%, 100% { transform: translateY(0); } 45% { transform: translateY(-6px); } }
@keyframes sg-wave { from { transform: rotate(186deg); } to { transform: rotate(214deg); } }
@keyframes sg-twinkle { from { transform: scale(.7); } to { transform: scale(1.15); } }
@media (prefers-reduced-motion: reduce) { .sim-golfer.cheer svg, .sim-golfer.cheer .sg-club, .sim-golfer.cheer .sg-fx-cheer { animation: none; } }
```

When to use them: `cheer` after a hole-in-one, a birdie or better, or a chip-in. `sulk` after a ball in the water. Go back to `addr` when the next shot is set up. The line to toast with it is the character's `cheer` or `sulk` text, for example "Birdie the Hen: Flaps. Lays a golden egg."

## How sim.js would integrate it

Short, because it is small.

1. `index.html` and `sw.js`: load `characters.js` before `sim.js`, and add it to the service worker's cached file list (the one place those two files change; this task did not touch them).
2. `sim.js` lines 253 to 261: delete the `GOLFER` constant. Replace it with a function `golferSvg()` that returns `SimCharacters.svg(charId(), playerColor())`. In a solo round `charId()` is `rnd.char` and the colour is red, which is today's look.
3. `sim.js` line 270 (`gEl.innerHTML = GOLFER;`): use `gEl.innerHTML = golferSvg();`.
4. The golfer is redrawn by `drawMarkers()`, so a changed pick shows after the next `paint()`. In a group round `charId()` and the colour come from the current player, so the golfer changes at each hand-off with no other code.
5. After a shot (the finish at line 697), `gEl.className = "sim-golfer finish"` stays. For the new poses, set `"sim-golfer cheer"` in the holed or birdie branch and `"sim-golfer sulk"` where the splash is handled, and put it back to `"sim-golfer addr"` in `setup()` as the other places do (lines 608, 634, 639).
6. Round card (solo): a `buildPicker(current, color, onPick)` helper that makes the tile row. Players card (group): the same helper once per player row. It is about 20 lines: a `div.picker` of `button.pk` tiles with `SimCharacters.svg(id, color)`, `aria-pressed` for the selected one, and the bio line under it. The markup and CSS are in `plans/characters-preview.html` (`.picker`, `.pk`).
7. Persist: `load()` reads `JSON.parse(localStorage["golf.sim.chars"] || "{}")`. `choose(name, id)` writes it back inside a `try`, as the rest of the app does for localStorage.
8. `sim.css`: add the picker styles and the cheer and sulk block above.
9. `tests/layout.check.js`: one state for the players card with 4 pickers, and one for the solo round card, at iPhone SE width. Run `npm run test:layout` (WebKit), as the project notes say.

## What I'm not sure of

- Look at the real thing in the app, over real satellite tiles, on an iPhone: I could only check the preview page in a desktop browser, not WebKit.
- The astronaut, yeti and hen are white characters, so the white player's colour is quiet on them. If that matters, give those three a coloured vest or trim.
- Colour values for the four players are placeholders in `SimCharacters.COLORS`. Use the real ones from `sim.js` when wiring.
- Big Timber is not named Paul Bunyan on purpose (see above).
