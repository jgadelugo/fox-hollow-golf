/* Practice round: the golfer characters. Pure strings, no DOM, loads in node and the browser.
   svg(id, color) gives a drop-in for the old GOLFER: the same viewBox (0 0 34 46), the same 34x46 size and
   a `.sg-club` group that sim.css rotates for the addr / top / finish poses. `color` is the player's colour
   and is used for the shirt, cape, hat, sash or scarf, so the player can be told apart at a glance.
   Cosmetic only: nothing here touches a shot. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimCharacters = f(); })(this, function () {
  "use strict";
  const INK = "#1b2430", SKIN = "#e9b98a", DEFAULT = "classic", STORE_KEY = "golf.sim.chars";
  // The four player colours of plans/pass-and-play.md (a preview default; sim.js owns the real values).
  const COLORS = { red: "#e8402f", blue: "#2f7de8", yellow: "#f5c518", white: "#ffffff" };

  /* ---------- shared parts ---------- */
  const shadow = `<ellipse cx="15" cy="43.5" rx="10" ry="2.5" fill="rgba(0,0,0,.35)"/>`;
  const legs = (col, ink = INK) =>
    `<path d="M11.5 28 L10 42 M18.5 28 L20 42" stroke="${ink}" stroke-width="5.2" stroke-linecap="round"/>` +
    `<path d="M11.5 28 L10 42 M18.5 28 L20 42" stroke="${col}" stroke-width="3.6" stroke-linecap="round"/>`;
  // The club: arm from the shoulder (15,17), shaft, head. Everything in here swings with .sg-club.
  const club = (arm = SKIN, armInk = INK) =>
    `<g class="sg-club"><path d="M15 17 L21 27" stroke="${armInk}" stroke-width="4.8" stroke-linecap="round"/>` +
    `<path d="M21 27 L27.5 40" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M27 40.4 h4" stroke="${INK}" stroke-width="4.6" stroke-linecap="round"/>` +
    `<path d="M15 17 L21 27" stroke="${arm}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<path d="M21 27 L27.5 40" stroke="#eeeeee" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="M27 40.4 h4" stroke="#9aa5ad" stroke-width="2.8" stroke-linecap="round"/></g>`;
  const star = (x, y, r) => { const k = r * 0.32; return `M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`; };
  // Hidden by the opacity attribute, so the golfer looks right with no extra CSS. The `cheer` and `sulk`
  // CSS classes in plans/characters.md switch them on.
  const fx =
    `<path class="sg-fx sg-fx-cheer" opacity="0" d="${star(4.5, 6, 3.4)}${star(29.5, 4.5, 3.4)}${star(30, 19, 2.8)}" fill="#ffd84a" stroke="${INK}" stroke-width=".5"/>` +
    `<g class="sg-fx sg-fx-sulk" opacity="0"><path d="M21.5 5 a3 3 0 0 1 5.4-1.6 3.2 3.2 0 0 1 5.6 1.9 2 2 0 0 1-.4 3.7h-9.6 a2 2 0 0 1-1-4z" fill="#8a96a3" stroke="${INK}" stroke-width=".6"/>` +
    `<path d="M24 11v3M27 11.5v4M30 11v3" stroke="#6ec3ff" stroke-width="1.3" stroke-linecap="round"/></g>`;
  const o = (w = 0.9, k = INK) => ` stroke="${k}" stroke-width="${w}" stroke-linejoin="round"`;
  // A fluffy shape: circles drawn once in ink (grown a little) and once in fill, so only the outer edge shows.
  const blob = (cs, fill) => `<g fill="${INK}" stroke="${INK}" stroke-width="1.8">` + cs.map(c => `<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}"/>`).join("") + `</g>` +
    `<g fill="${fill}">` + cs.map(c => `<circle cx="${c[0]}" cy="${c[1]}" r="${c[2]}"/>`).join("") + `</g>`;

  /* ---------- the roster ---------- */
  // body(c) draws everything except shadow, club and fx. arm: sleeve/hand colour for the club arm.
  const LIST = [
    { id: "classic", name: "Classic", kind: "original",
      bio: "Plain shirt, white cap, no nonsense. Has never lost a ball. (Has lost forty.)",
      cheer: "Calmly tips the cap.", sulk: "Checks the rules. Again.",
      body: c => legs("#26313d") +
        `<rect x="8.5" y="14" width="13" height="16" rx="5" fill="${c}"${o()}/>` +
        `<circle cx="15" cy="9" r="4.6" fill="${SKIN}"${o(.7)}/>` +
        `<path d="M10.2 8.6 a4.8 4.8 0 0 1 9.6 0 z" fill="#fff"${o(.7)}/><path d="M19 8.2 h3.4" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>` },

    { id: "robin", name: "Robin Hood", kind: "folklore",
      bio: "Takes from the rough and gives to the green. Never misses what he aims at. Aims at the wrong thing.",
      cheer: "Splits the pin. Obviously.", sulk: "Blames the bowstring.",
      // Silhouette: a tall bow on the back, a short tunic over bare green tights, a big pointed cap with a long feather.
      body: c => `<path d="M7.6 4 Q-1.4 22 7.6 40" stroke="${INK}" stroke-width="3.6" fill="none" stroke-linecap="round"/><path d="M7.6 4 Q-1.4 22 7.6 40" stroke="#8a5a2c" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M7.6 4 L7.6 40" stroke="#f1ead0" stroke-width=".7"/>` +
        legs("#3c8a3f") +
        `<path d="M9 14 Q15 12.4 21 14 L22 24.6 L8 24.6 Z" fill="${c}"${o()}/><path d="M8.2 20.4 h13.6" stroke="#5b3d1e" stroke-width="2"/><path d="M8 24.6 l1.4 2.4 1.4-2.4 1.4 2.4 1.4-2.4 1.4 2.4 1.4-2.4 1.4 2.4 1.4-2.4 1.4 2.4 1.4-2.4" stroke="${INK}" stroke-width=".7" fill="${c}"/>` +
        `<circle cx="15" cy="9.4" r="4.4" fill="${SKIN}"${o(.7)}/>` +
        `<path d="M9.6 9 Q9.6 2.6 17 1.6 L27.4 .8 Q22 3.4 20.6 9 Z" fill="#3f8f3f"${o(.8)}/>` +
        `<path d="M14.4 3 Q17 -.2 21.6 .6 Q26.4 1.4 28.4 6.4 Q24.4 3.4 20.2 3.6 Q17.4 3.8 15.6 5.4Z" fill="${c}"${o(.6)}/>` },

    { id: "knight", name: "Sir Putt-a-Lot", kind: "original",
      bio: "Sworn to defend the fairway. Hates dragons and bunkers equally.",
      cheer: "Raises the visor, then the club.", sulk: "Rusts on the spot.",
      arm: "#aeb9c6",
      body: c => legs("#8e99a6") +
        `<rect x="8.5" y="14" width="13" height="16" rx="4" fill="#aeb9c6"${o()}/><rect x="10.8" y="14.6" width="8.4" height="14.6" rx="2" fill="${c}"${o(.7)}/>` +
        `<path d="M13 4.8 C11.2 .8 6.2 1.2 4.4 4.8 C8 3.8 10.6 5.4 12.2 7.4Z" fill="${c}"${o(.7)}/>` +
        `<circle cx="15" cy="9" r="5.3" fill="#aeb9c6"${o()}/><path d="M10.8 8.6 h8.6" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/><path d="M15 5 v8.6" stroke="#7d8996" stroke-width=".8"/>` },

    { id: "pirate", name: "Captain Bogey", kind: "original",
      bio: "Buried treasure by the 7th. Lost the map, and the fairway.",
      cheer: "Yo-ho-hole!", sulk: "Walks the plank. Into the water, naturally.",
      body: c => `<path d="M11.5 28 L10 42" stroke="${INK}" stroke-width="5.2" stroke-linecap="round"/><path d="M11.5 28 L10 42" stroke="#2f3a4a" stroke-width="3.6" stroke-linecap="round"/>` +
        `<path d="M18.5 28 L19.6 42" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><path d="M18.5 28 L19.6 42" stroke="#9a6a3a" stroke-width="2.4" stroke-linecap="round"/>` +
        `<rect x="8.5" y="14" width="13" height="16" rx="5" fill="${c}"${o()}/><path d="M8.8 19.4 h12.4 M8.8 24 h12.4" stroke="rgba(10,20,40,.5)" stroke-width="1.7"/><path d="M8.8 27.6 h12.4" stroke="${INK}" stroke-width="2.4"/>` +
        `<circle cx="15" cy="9" r="4.6" fill="${SKIN}"${o(.7)}/>` +
        `<path d="M10 9.4 Q10 17 15 18.6 Q20 17 20 9.4 Q15 12 10 9.4Z" fill="#5e3a1c"${o(.7)}/>` +
        `<circle cx="17.2" cy="8" r="1.5" fill="${INK}"/><path d="M10.6 6.6 L19.4 9.4" stroke="${INK}" stroke-width=".8"/>` +
        `<path d="M9 7 Q15 -.4 21 7 Z" fill="#232a35"${o(.7)}/><path d="M5.2 8.2 Q15 5.4 24.8 8.2 Q15 7.4 5.2 8.2Z" fill="#232a35"${o(1.2)}/>` +
        `<path d="M9.6 6.6 Q15 4.4 20.4 6.6" stroke="${c}" stroke-width="1.5" fill="none"/><circle cx="15" cy="3.6" r="1.3" fill="#fff"/>` },

    { id: "yeti", name: "Yeti", kind: "folklore",
      bio: "Drives it a mile. The mile is mostly snow. Wears a sash because manners.",
      cheer: "Roars. A bird falls out of a tree.", sulk: "Melts a little.",
      arm: "#a9bdd0",
      // Mid blue-grey fur (not white), so every player colour reads: a big sash, a scarf and a headband.
      body: c => `<ellipse cx="10.4" cy="41" rx="5" ry="3" fill="#8ea6bc"${o()}/><ellipse cx="20" cy="41" rx="5" ry="3" fill="#8ea6bc"${o()}/>` +
        blob([[15, 23, 9.2], [7.4, 19.5, 3.8], [22.6, 19.5, 3.8], [10, 31, 4.2], [20, 31, 4.2], [15, 10.4, 6.6], [8.6, 5, 2.4], [21.4, 5, 2.4]], "#a9bdd0") +
        `<path d="M21.4 16.6 L8.8 30.6" stroke="${INK}" stroke-width="6.4" stroke-linecap="round"/><path d="M21.4 16.6 L8.8 30.6" stroke="${c}" stroke-width="4.6" stroke-linecap="round"/>` +
        `<ellipse cx="15" cy="10.8" rx="4.4" ry="4" fill="#44607c"/><circle cx="13.1" cy="9.8" r="1.2" fill="#fff"/><circle cx="16.9" cy="9.8" r="1.2" fill="#fff"/><circle cx="13.3" cy="9.9" r=".6" fill="${INK}"/><circle cx="17.1" cy="9.9" r=".6" fill="${INK}"/>` +
        `<path d="M13 12.6 h4" stroke="${INK}" stroke-width=".9"/><path d="M13.6 12.6 l.5 1.4 .5-1.4 M15.9 12.6 l.5 1.4 .5-1.4" fill="#fff"/>` +
        `<path d="M9.2 5.6 Q15 3 20.8 5.6" stroke="${INK}" stroke-width="3.4" fill="none"/><path d="M9.2 5.6 Q15 3 20.8 5.6" stroke="${c}" stroke-width="2" fill="none"/>` },

    { id: "wizard", name: "Wilfred the Wise", kind: "original",
      bio: "Casts Fade. Casts Draw. Casts doubt on your lie. (Wands are not in the bag.)",
      cheer: "Fireworks. Mostly his beard.", sulk: "Turns the water to wine. Still wet.",
      body: c => `<path d="M9 14 Q15 12.4 21 14 L25.2 41.4 Q15 43.6 4.8 41.4 Z" fill="#3d3a7a"${o()}/>` +
        `<path d="M8.4 22.4 Q15 24.6 21.6 22.4" stroke="${INK}" stroke-width="3.6" fill="none"/><path d="M8.4 22.4 Q15 24.6 21.6 22.4" stroke="${c}" stroke-width="2.2" fill="none"/>` +
        `<path d="M10.4 33h.01M20 29.4h.01M15.6 38h.01" stroke="#ffd84a" stroke-width="2" stroke-linecap="round"/>` +
        `<circle cx="15" cy="9.2" r="4.6" fill="${SKIN}"${o(.7)}/>` +
        `<path d="M10.4 10.6 Q15 12.2 19.6 10.6 L16.8 24 Q15 25.6 13.2 24Z" fill="#f2f2f2"${o(.8)}/>` +
        `<path d="M9.4 8 Q11 2.6 17.6 1.4 Q21.4 1 24 3.4 Q19.6 3.2 20.6 8 Z" fill="${c}"${o(.8)}/><ellipse cx="15" cy="8" rx="8.4" ry="2.1" fill="${c}"${o(.8)}/><circle cx="15" cy="5.6" r=".9" fill="#ffd84a"/>` },

    { id: "sherlock", name: "Sherlock Holmes", kind: "pd",
      bio: "Elementary: you hooked it. Deduces your lie from the grass stains on your shoes.",
      cheer: "Pipe, puff, and a small smile.", sulk: "Never a mistake, only a case unsolved.",
      pd: { work: "Sherlock Holmes stories, A. Conan Doyle, 1887-1927; Sidney Paget illustrations 1891-1904",
            status: "Public domain in the US (all canonical stories, since 1 Jan 2023)",
            source: "https://en.wikipedia.org/wiki/Klinger_v._Conan_Doyle_Estate,_Ltd." },
      // Silhouette: a long bell-shaped Inverness cape that hides the legs, a two-peaked deerstalker and a long pipe.
      body: c => `<path d="M11 36 L10 42 M19 36 L20 42" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M11 36 L10 42 M19 36 L20 42" stroke="#4a4036" stroke-width="3.4" stroke-linecap="round"/>` +
        `<path d="M8.6 14 Q15 11.6 21.4 14 L27.4 37 Q15 40.2 2.6 37 Z" fill="${c}"${o()}/><path d="M5.6 29 Q15 32.4 24.4 29" stroke="rgba(0,0,0,.35)" stroke-width="1" fill="none"/><path d="M8.8 15.6 Q15 18 21.2 15.6" stroke="rgba(0,0,0,.35)" stroke-width="1" fill="none"/>` +
        `<circle cx="15" cy="9.2" r="4.4" fill="${SKIN}"${o(.7)}/>` +
        `<path d="M18.6 11.6 Q22.4 11.8 25 14.6" stroke="#5a3a20" stroke-width="1.3" fill="none" stroke-linecap="round"/><path d="M23.6 14.6 h3.2 v-1.6 q-1.8-.6 -3.2 1.6z" fill="#4a2f1c"${o(.6)}/>` +
        `<path d="M9.6 7.8 Q9.6 1.8 15 1.8 Q20.4 1.8 20.4 7.8 Z" fill="#b79a6b"${o(.8)}/><path d="M20.2 6.6 h5.6 l-.8 1.8 h-4.8z M9.8 6.6 h-5.4 l.8 1.8 h4.6z" fill="#8a6f46"${o(.6)}/><path d="M10.2 7.4 h9.6" stroke="#8a6f46" stroke-width="1"/>` },

    { id: "astro", name: "Astro Ace", kind: "original",
      bio: "One small step for man, one giant leap for the 3-wood. Treats gravity as a suggestion.",
      cheer: "Zero-G fist pump.", sulk: "Houston, we have a water hazard.",
      arm: "#8d99a8",
      // Mid-grey suit (not white) with big trim in the player colour: wide chest panel, thick belt, helmet ring, boots.
      body: c => `<rect x="6" y="14.6" width="4.8" height="11" rx="1.6" fill="#5d6877"${o(.8)}/>` +
        legs("#8d99a8") + `<path d="M10.1 38.6 L10 42 M19.9 38.6 L20 42" stroke="${INK}" stroke-width="5.8" stroke-linecap="round"/><path d="M10.1 38.6 L10 42 M19.9 38.6 L20 42" stroke="${c}" stroke-width="4.2" stroke-linecap="round"/>` +
        `<rect x="8.5" y="14" width="13" height="16" rx="5" fill="#8d99a8"${o()}/><rect x="10" y="17" width="10" height="6.4" rx="1.6" fill="${c}"${o(.7)}/><path d="M8.8 26.4 h12.4" stroke="${INK}" stroke-width="4"/><path d="M8.8 26.4 h12.4" stroke="${c}" stroke-width="2.6"/>` +
        `<path d="M20.4 6 L23.2 1.4" stroke="${INK}" stroke-width="1.2" stroke-linecap="round"/><circle cx="23.3" cy="1.8" r="1.4" fill="${c}"${o(.5)}/>` +
        `<circle cx="15" cy="9.4" r="6.3" fill="#f2f6fa"${o()}/><ellipse cx="15.6" cy="9.6" rx="4.5" ry="3.7" fill="#1c2a4a"/><path d="M13.2 8 q1.3-1.3 2.8-1" stroke="#fff" stroke-width="1" fill="none" stroke-linecap="round"/>` +
        `<path d="M9.4 14.2 Q15 17 20.6 14.2" stroke="${INK}" stroke-width="3.6" fill="none"/><path d="M9.4 14.2 Q15 17 20.6 14.2" stroke="${c}" stroke-width="2.4" fill="none"/>` },

    { id: "lumberjack", name: "Big Timber", kind: "folklore",
      bio: "Swings like he is felling a pine. The ball has never had a chance. Neither has the tee box.",
      cheer: "Chops the air in triumph.", sulk: "Mutters at the pond. The pond is not sorry.",
      // Silhouette: the widest golfer. Huge shoulders, a thick stubby build, a beard that fills the chest, a big axe on the back.
      body: c => `<path d="M5.4 33 L5.6 3.6" stroke="${INK}" stroke-width="3.8" stroke-linecap="round"/><path d="M5.4 33 L5.6 3.6" stroke="#8a5a2c" stroke-width="2.2" stroke-linecap="round"/>` +
        `<path d="M5.6 3.6 Q-.4 6.4 .8 14.4 Q4 12.4 5.8 12.8Z" fill="#b8c2cc"${o(.8)}/>` +
        `<path d="M10.4 29 L9.6 42 M19.6 29 L20.4 42" stroke="${INK}" stroke-width="6.6" stroke-linecap="round"/><path d="M10.4 29 L9.6 42 M19.6 29 L20.4 42" stroke="#2e4766" stroke-width="5" stroke-linecap="round"/>` +
        `<rect x="4.4" y="13.6" width="21.2" height="17.4" rx="6" fill="${c}"${o()}/>` +
        `<path d="M4.8 19.6 h20.4 M4.8 25.4 h20.4 M10 14.2 v16 M20 14.2 v16" stroke="rgba(10,10,20,.4)" stroke-width="1.4"/><path d="M4.8 29 h20.4" stroke="${INK}" stroke-width="2.4"/>` +
        `<circle cx="15" cy="9.4" r="4.8" fill="${SKIN}"${o(.7)}/>` +
        `<path d="M9.4 9.4 Q7.6 21.6 15 23 Q22.4 21.6 20.6 9.4 Q15 13 9.4 9.4Z" fill="#7a4a22"${o(.8)}/>` +
        `<path d="M9.6 8 Q9.8 2.6 15 2.6 Q20.2 2.6 20.4 8 Z" fill="#34363c"${o(.8)}/><path d="M9.4 7 h11.2" stroke="${c}" stroke-width="2"/><circle cx="15" cy="2.2" r="1.5" fill="${c}"${o(.6)}/>` },

    { id: "ninja", name: "The Silent Swing", kind: "original",
      bio: "You never see the swing. You only see the score. Leaves no divots.",
      cheer: "Vanishes in a puff, back with the ball.", sulk: "Honour lost. Mostly a towel.",
      arm: "#2a2f3a", armInk: "#9aa7b8",
      body: c => `<path d="M21 17.4 L25.6 8.6" stroke="#9aa7b8" stroke-width="3.4" stroke-linecap="round"/><path d="M21 17.4 L25.6 8.6" stroke="#4a505c" stroke-width="2" stroke-linecap="round"/><path d="M23.2 11.4 l2.8 1.6" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>` +
        legs("#2a2f3a", "#9aa7b8") +
        `<rect x="8.5" y="14" width="13" height="16" rx="5" fill="#2a2f3a"${o(.9, "#9aa7b8")}/><path d="M8.6 25.4 h12.8" stroke="${INK}" stroke-width="3.8"/><path d="M8.6 25.4 h12.8" stroke="${c}" stroke-width="2.4"/><path d="M19.4 26 L21.4 32" stroke="${c}" stroke-width="2" stroke-linecap="round"/>` +
        `<path d="M10.4 6.6 Q6 5 3 8.6 M10.4 7.2 Q6.6 9 4.4 13.4" stroke="${INK}" stroke-width="3.4" stroke-linecap="round" fill="none"/><path d="M10.4 6.6 Q6 5 3 8.6 M10.4 7.2 Q6.6 9 4.4 13.4" stroke="${c}" stroke-width="1.8" stroke-linecap="round" fill="none"/>` +
        `<circle cx="15" cy="9" r="5" fill="#2a2f3a"${o(.9, "#9aa7b8")}/><rect x="11" y="7.4" width="8.4" height="2.8" rx="1.2" fill="${SKIN}"/><path d="M10 6.4 h10" stroke="${INK}" stroke-width="3.2"/><path d="M10 6.4 h10" stroke="${c}" stroke-width="1.9"/>` },

    { id: "hen", name: "Birdie the Hen", kind: "original",
      bio: "Lays an egg on every par 5. Makes birdies when she feels like it. Is the birdie.",
      cheer: "Flaps. Lays a golden egg.", sulk: "Ruffled. Properly ruffled.",
      arm: "#c9894a",
      // A brown hen (not white) so every player colour reads: a big vest over the whole belly, a sun visor and a tail ribbon.
      body: c => `<path d="M12 33 L11 42 M18 33 L19 42 M8.2 42 h5.6 M16.2 42 h5.6" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/><path d="M12 33 L11 42 M18 33 L19 42 M8.2 42 h5.6 M16.2 42 h5.6" stroke="#f29e1f" stroke-width="2" stroke-linecap="round"/>` +
        `<path d="M7.6 20 Q1.8 14.6 3.8 9 Q6.4 12.4 9.6 15.6Z" fill="#8a5a2c"${o(.8)}/>` +
        `<ellipse cx="15" cy="24" rx="9.2" ry="9.6" fill="#c9894a"${o()}/><path d="M6.4 22 Q15 28 23.6 22 Q24.6 30 20 33 Q15 34.6 10 33 Q5.4 30 6.4 22Z" fill="${c}"${o(.8)}/>` +
        `<path d="M11.6 6.6 Q11 2.4 13.6 4.2 Q14.8 1.2 16.4 3.8 Q19 2.4 18.4 6.6Z" fill="#e63946"${o(.7)}/>` +
        `<circle cx="15" cy="10.8" r="5.6" fill="#c9894a"${o()}/><path d="M19.2 9.6 L24.8 11.2 L19.2 12.8Z" fill="#f2c21f"${o(.7)}/><circle cx="19.4" cy="14.2" r="1.3" fill="#e63946"/><circle cx="16.8" cy="9.2" r="1" fill="${INK}"/>` +
        `<path d="M9.8 7.8 Q15 5.2 20.2 7.8" stroke="${INK}" stroke-width="3.6" fill="none"/><path d="M9.8 7.8 Q15 5.2 20.2 7.8" stroke="${c}" stroke-width="2.3" fill="none"/><path d="M19.4 7.4 h6.2 q-.6 2.4 -3.2 2.4h-3z" fill="${c}"${o(.7)}/>` },
  ];

  /* ---------- public ---------- */
  const BY_ID = {};
  LIST.forEach(ch => { BY_ID[ch.id] = ch; });
  const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\))$/i;

  function get(id) { return BY_ID[id] || BY_ID[DEFAULT]; }
  /** The golfer as an inline SVG string, same size and `.sg-club` group as the old GOLFER. */
  function svg(id, color) {
    const ch = get(id), c = typeof color === "string" && SAFE_COLOR.test(color.trim()) ? color.trim() : COLORS.red;
    return `<svg viewBox="0 0 34 46" width="34" height="46" aria-hidden="true">${shadow}${ch.body(c)}${club(ch.arm, ch.armInk)}${fx}</svg>`;
  }
  /** A saved choice for a player name, or the default when there is none or the id is gone. `map` is the parsed `golf.sim.chars` object. */
  function choiceFor(map, name) {
    const id = map && typeof map === "object" ? map[String(name || "").trim().toLowerCase()] : null;
    return BY_ID[id] ? id : DEFAULT;
  }

  return {
    list: LIST.map(ch => ({ id: ch.id, name: ch.name, bio: ch.bio, kind: ch.kind, cheer: ch.cheer, sulk: ch.sulk, pd: ch.pd || null })),
    svg, get: id => { const c = get(id); return { id: c.id, name: c.name, bio: c.bio, kind: c.kind, cheer: c.cheer, sulk: c.sulk, pd: c.pd || null }; },
    choiceFor, DEFAULT, STORE_KEY, COLORS,
  };
});
