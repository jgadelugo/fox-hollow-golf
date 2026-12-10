/* Pass-and-play: the cards and banner, as HTML strings. No state, no map, no event handlers: each builder takes a
   plain view-model and returns markup; sim.js puts it on screen and handles the taps through data-a attributes.
   Styles: sim-group.css (scoped under #sim, like sim.css). Plan: plans/pass-and-play.md.
   View-models to build against: tests/fixtures/group-round.js (vm.*). Preview: tests/group-ui-preview.html.

   The names, view-models and data-a actions below are the contract with sim.js. Every string that came from a
   player (names) or a view-model is escaped; colours are checked before they go into a style attribute.

   Taps (data-a on a <button>, plus data-i = player index, data-v / data-c where listed):
     top bar:   exit, card
     banner:    ho-go (the big "tap when you have the phone" target), ho-mull, ho-breakfast
                (the mull / breakfast button also carries data-pid = vm.mull.pid)
     players:   gp-char data-i (open/close that player's picker), gp-pick data-i data-c, gp-bag data-i (cycle),
                gp-add, gp-del data-i, gp-holes data-v, gp-game data-v, gp-caddy, gp-mulls, gp-wind, gp-speed,
                gp-same, gp-teeoff, close
                inputs (no data-a): <input data-gp="name" data-i>, <select data-gp="start"> (start hole 1..nh)
     hole card: gp-next | gp-round (whichever vm.next.a says), close
     round card: gp-same, gp-next3, gp-share, close, and td[data-hole] is NOT tappable in a group round */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimGroupUI = f(); })(this, function () {
  "use strict";

  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ESC[c]);
  const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\))$/i;
  const col = c => (typeof c === "string" && SAFE_COLOR.test(c.trim()) ? c.trim() : "#888888");
  /** The colour lifted 45% toward white, for a name on the banner's dark panel: the full red and blue read 3.7:1
      there, under the 4.5:1 the layout check asks for. Yellow and white stay near themselves. */
  function lift(c) {
    const m = /^#([0-9a-f]{6})$/i.exec(col(c)); if (!m) return "#ffffff";
    const v = parseInt(m[1], 16), ch = s => Math.round(((v >> s) & 255) * 0.55 + 255 * 0.45);
    return "#" + [16, 8, 0].map(s => ch(s).toString(16).padStart(2, "0")).join("");
  }
  /** The first n characters of a name (whole characters, so an emoji isn't cut in half), with "…" if it was cut. */
  const cut = (s, n) => { const a = Array.from(String(s == null ? "" : s)); return a.length > n ? a.slice(0, n).join("").trimEnd() + "…" : a.join(""); };
  const chip = (c, cls) => `<i class="sg-chip${cls ? " " + cls : ""}" style="--c:${col(c)}"></i>`;
  const golfer = (charSvg, id, c) => {
    const s = typeof charSvg === "function" ? charSvg(id, c) : null;
    return s ? `<span class="sim-golfer addr">${s}</span>` : "";
  };

  /** The top bar of a group round. */
  function topBar(vm) {
    return `<button data-a="exit" class="sim-x" aria-label="Leave the practice round">✕</button>
      <div class="sim-hole sg-hole"><b>${chip(vm.color)}<span class="sg-nm">${esc(cut(vm.name, 8))}</span></b><span>${esc(vm.line2)}</span></div>
      <div class="sim-score"><b>${esc(vm.standing)}</b><span>${esc(vm.standingSub)}</span></div>
      <button data-a="card" class="sim-sm">Card</button>`;
  }

  /** The hand-off banner: takes the place of the bag row and the swing pad together, at their height (143 px). */
  function handoffBanner(vm, charSvg) {
    const r = vm.result, ch = vm.cheer, m = vm.mull, nx = vm.next;
    const tone = r && /^(plain|good|bad|big)$/.test(r.tone) ? r.tone : "plain";
    const hasTop = !!(r || ch || m);
    const top = hasTop ? `<div class="sg-bn-top${ch ? " has-cheer" : ""}">
        <div class="sg-bn-res">
          ${r ? `<p class="sg-result ${tone}" style="--c:${col(r.color)}">${chip(r.color)}<span>${esc(r.text)}</span></p>` : ""}
          ${ch ? `<p class="sg-cheer"><b>${esc(ch.charName)}:</b> ${esc(ch.line)}</p>` : ""}
        </div>
        ${m ? `<button data-a="${m.breakfast ? "ho-breakfast" : "ho-mull"}" data-pid="${esc(m.pid)}" class="sg-mull${m.breakfast ? " free" : ""}">${esc(m.label)}</button>` : ""}
      </div>` : "";
    // The phone's owner is "Me": "My turn" (as sim-banter says "I'm wet!"), never "Me's turn".
    const whose = /^me$/i.test(String(nx.name).trim()) ? "My turn" : `${nx.name}'s turn`;
    const go = `<button data-a="ho-go" class="sg-go" style="--c:${col(nx.color)};--ct:${lift(nx.color)}" aria-label="${esc(whose)}. ${esc(nx.sub)}">
        <span class="sg-gochar">${golfer(charSvg, nx.char, nx.color)}</span>
        <span class="sg-gotxt"><b class="sg-goname">${esc(whose)}</b>
          <span class="sg-stakes">${esc(nx.stakes)}</span>
          <span class="sg-gosub">${esc(nx.sub)}</span></span>
      </button>`;
    return `<div class="sg-banner${hasTop ? " has-top" : ""}">${top}${go}</div>`;
  }

  const SEG = (a, items, cur, extra) => `<div class="sim-seg sg-seg">${items.map(it =>
    `<button data-a="${a}" data-v="${esc(it.v)}" class="${it.v === cur ? "on" : ""}" aria-pressed="${it.v === cur}"${it.off ? " disabled" : ""}>${it.html}</button>`).join("")}</div>`;

  /** The inside of .sim-card for setting up a group round. */
  function playersCard(vm, charSvg, chars) {
    chars = chars || [];
    const byId = id => chars.find(c => c.id === id) || { id, name: id, bio: "" };
    const n = vm.players.length;
    const rows = vm.players.map((p, i) => {
      const c = byId(p.char);
      const picker = p.open ? `<div class="sg-picker" role="listbox" aria-label="Character for ${esc(p.name || "player " + (i + 1))}">${chars.map(k =>
          `<button class="pk" role="option" data-a="gp-pick" data-i="${i}" data-c="${esc(k.id)}" aria-pressed="${k.id === p.char}"><span class="art">${golfer(charSvg, k.id, p.color)}</span><span class="nm">${esc(k.name)}</span></button>`).join("")}</div>
        <p class="sg-bio"><b>${esc(c.name)}.</b> ${esc(c.bio)}</p>` : "";
      return `<div class="sg-prow${p.open ? " open" : ""}" style="--c:${col(p.color)}">
        <div class="sg-pl1">${chip(p.color, "big")}
          <input type="text" data-gp="name" data-i="${i}" value="${esc(p.name)}" placeholder="${p.me ? "Me" : "Player " + (i + 1)}" maxlength="12" autocomplete="off" autocapitalize="words" enterkeyhint="done" aria-label="Player ${i + 1} name">
          <button class="sg-ctile" data-a="gp-char" data-i="${i}" aria-expanded="${!!p.open}" aria-label="Character: ${esc(c.name)}. Tap to change.">${golfer(charSvg, p.char, p.color)}</button></div>
        <div class="sg-pl2"><button data-a="gp-bag" data-i="${i}" class="sg-bagbtn" aria-label="Bag: ${esc(vm.bags[p.bag])}. Tap to change.">${esc(vm.bags[p.bag])} ⟳</button>
          <span class="sg-cname">${esc(c.name)}</span>
          ${n > 2 && !p.me ? `<button data-a="gp-del" data-i="${i}" class="sg-del" aria-label="Remove player ${i + 1}">✕</button>` : ""}</div>
        ${picker}</div>`;
    }).join("");
    const h = vm.holes, starts = [];
    for (let i = 1; i <= h.nh; i++) starts.push(`<option value="${i}"${i === h.start ? " selected" : ""}>Hole ${i}</option>`);
    const games = [{ v: "stroke", html: "<b>Stroke play</b>" }, { v: "skins", html: "<b>Skins</b>" },
      { v: "match", html: "<b>Match play</b>" + (vm.canMatch ? "" : "<small>2 players</small>"), off: !vm.canMatch }];
    const mulls = vm.opts.mulls ? vm.opts.mulls + " each" : "Off";
    return `<div class="sim-cardin sim-wide sg-players">
      <p class="sim-name">Play with friends</p>
      <div class="sg-plist">${rows}</div>
      ${vm.canAdd ? `<button data-a="gp-add" class="sg-add">+ Add player</button>` : ""}
      <p class="sg-h">Holes</p>
      ${SEG("gp-holes", h.options.map(o => ({ v: o.v, html: `<b>${esc(o.label)}</b><small>${esc(o.sub)}</small>` })), h.kind)}
      <label class="sg-fld"><span>Start at</span><select data-gp="start">${starts.join("")}</select></label>
      <p class="sg-h">Game</p>
      ${SEG("gp-game", games, vm.game)}
      <p class="sg-h">Settings</p>
      <div class="sg-opts">
        <button data-a="gp-caddy"><small>Caddy read</small><b>${vm.opts.caddy ? "On" : "Off"}</b></button>
        <button data-a="gp-mulls"><small>Mulligans</small><b>${esc(mulls)}</b></button>
        <button data-a="gp-wind"><small>Wind</small><b>${esc(vm.windText)}</b></button>
        <button data-a="gp-speed"><small>Green speed</small><b>${esc(vm.speedText)}</b></button>
      </div>
      ${vm.same ? `<button data-a="gp-same" class="sg-same">${esc(vm.same.text)}</button>` : ""}
      <div class="sim-row sg-go2"><button data-a="close">Cancel</button><button data-a="gp-teeoff" class="primary"${vm.canStart ? "" : " disabled"}>Tee off</button></div>
    </div>`;
  }

  /** The inside of .sim-card when a hole is done. */
  function holeCard(vm) {
    const rows = vm.rows.map(r => `<div class="sg-hrow${r.best ? " best" : ""}" style="--c:${col(r.color)}">
        ${chip(r.color, "big")}<span class="sg-hn">${esc(cut(r.name, 12))}</span><span class="sg-hl">${esc(r.label)}</span><b class="sg-hs">${esc(r.strokes)}</b></div>`).join("");
    return `<div class="sim-cardin sg-hole-card">
      <p class="sim-k">Hole ${esc(vm.n)} · Par ${esc(vm.par)}</p>
      <div class="sg-hrows">${rows}</div>
      ${vm.result ? `<p class="sim-name">${esc(vm.result)}</p>` : ""}
      ${vm.ctp ? `<p class="sim-k">${esc(vm.ctp)}</p>` : ""}
      <button data-a="${esc(vm.next.a)}" class="primary">${esc(vm.next.label)}</button>
      <button data-a="close">Look at the hole</button>
    </div>`;
  }

  /** The group scorecard. Two tables of 9, as the solo card. */
  function roundCard(vm) {
    const nh = vm.holes.length;
    const score = (v, par) => {
      if (v === "" || v == null) return "";
      const d = typeof v === "number" ? v - par : 0;
      const cls = d <= -2 ? "eagle" : d === -1 ? "birdie" : d === 1 ? "bogey" : d >= 2 ? "double" : "";
      return cls ? `<span class="s ${cls}">${esc(v)}</span>` : esc(v);
    };
    const half = (from, label) => {
      const hs = vm.holes.slice(from, from + 9);
      if (!hs.length) return "";
      const cur = h => (vm.cur === h.n ? " cur" : "");
      let t = `<table class="sc sg-sc"><tr><th>Hole</th>${hs.map(h => `<td class="hn${cur(h)}">${esc(h.n)}</td>`).join("")}<td class="tot">${label}</td></tr>` +
        `<tr><th>Par</th>${hs.map(h => `<td>${esc(h.par)}</td>`).join("")}<td class="tot">${hs.reduce((a, h) => a + h.par, 0)}</td></tr>`;
      vm.rows.forEach(r => {
        const cs = r.cells.slice(from, from + 9);
        const sum = cs.reduce((a, v) => a + (typeof v === "number" ? v : 0), 0), any = cs.some(v => typeof v === "number");
        t += `<tr style="--c:${col(r.color)}"><th class="sg-th">${chip(r.color)}<span>${esc(Array.from(String(r.name)).slice(0, 3).join(""))}</span></th>${hs.map((h, i) => `<td>${score(cs[i], h.par)}</td>`).join("")}<td class="tot">${any ? sum : ""}</td></tr>`;
      });
      return t + "</table>";
    };
    const stand = vm.rows.map(r => `<div class="sg-srow" style="--c:${col(r.color)}">${chip(r.color, "big")}<span class="sg-sn">${esc(cut(r.name, 12))}</span>` +
      `<span class="sg-ss">${esc(r.standing)}</span><b class="sg-st">${esc(r.total)}</b></div>`).join("");
    const awards = vm.awards && vm.awards.length ? `<p class="sg-h">Awards</p><div class="sg-awards">${vm.awards.map(a =>
      `<div class="sg-award"><small>${esc(a.title)}</small><span class="sg-an">${chip(a.color)}${esc(cut(a.name, 10))}</span><span class="sg-ad">${esc(a.detail)}</span></div>`).join("")}</div>` : "";
    const buttons = vm.done
      ? `<div class="sim-row"><button data-a="gp-same">Same again</button><button data-a="gp-next3">Next 3 holes</button></div>
         <div class="sim-row"><button data-a="gp-share">Share</button><button data-a="close" class="primary">Close</button></div>`
      : `<button data-a="close" class="primary">Back to hole ${esc(vm.cur)}</button>`;
    return `<div class="sim-cardin sim-wide sg-round">
      <p class="sim-k">${esc(vm.title)}</p>
      <p class="sim-name">${esc(vm.sub)}</p>
      <div class="sg-stand">${stand}</div>
      ${half(0, nh > 9 ? "Out" : "Tot")}${nh > 9 ? half(9, "In") : ""}
      ${vm.gameLine ? `<p class="sim-k sg-gameline">${esc(vm.gameLine)}</p>` : ""}
      ${awards}
      ${buttons}
    </div>`;
  }

  return { topBar, handoffBanner, playersCard, holeCard, roundCard };
});
