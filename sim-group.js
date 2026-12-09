/* Pass-and-play: the model for a practice round with friends on one phone. Pure functions, no DOM, loads in
   node and the browser, like sim-logic.js. Plan: plans/pass-and-play.md. Test data: tests/fixtures/group-round.js.

   The signatures and shapes in the JSDoc below are the contract with sim.js: keep every name, argument and
   return shape.

   A round (rnd):
     { id, date, route: [n, ...], at: index into route,
       players: [{ id: "p1".., name, color: "#hex", char, bag: "learned"|"default"|"long"|"short", me?: true }],
       game: "stroke" | "skins" | "match",
       opts: { mulls, caddy, gimmeFt, puttOutFt, wind, stimp },
       by: { pid: { holes: { n: { shots: [...], done, pickedUp? } } } },
       used: { pid: { mulls, breakfast } } }
   Shots have the solo practice round's shape (sim.js hit / hitPutt) plus `seq`, the order of play on that hole
   across all players. Distances: every function that needs one takes dist(a, b) -> yards from the caller. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimGroup = f(); })(this, function () {
  "use strict";

  /** The four player colours, in the order players get them. The same hexes as SimCharacters.COLORS. */
  const COLORS = [
    { id: "red", hex: "#e8402f" }, { id: "blue", hex: "#2f7de8" },
    { id: "yellow", hex: "#f5c518" }, { id: "white", hex: "#ffffff" },
  ];
  const MAX_PLAYERS = 4;
  const DEFAULT_OPTS = { mulls: 1, caddy: true, gimmeFt: 3, puttOutFt: 6, wind: null, stimp: 8 };


  const ptsOf = h => h ? h.shots : [];
  const finished = h => !!(h && (h.done || h.pickedUp));
  const fmtDiff = d => d === 0 ? "E" : (d > 0 ? "+" + d : String(d));
  const plural = (k, w) => k + " " + w + (k === 1 ? "" : "s");

  /** newGroupRound({ id, date, players: [{ name, char, bag, me? }], route, game, opts }) -> rnd.
      Players get ids p1..pN and colours from COLORS in order. opts fills from DEFAULT_OPTS. Throws on fewer than
      2 or more than MAX_PLAYERS players, an empty route, or match play without exactly 2 players.
      by and used get an entry per player (not bare {}), so reads never meet a missing player. */
  function newGroupRound({ id, date, players, route, game, opts } = {}) {
    if (!Array.isArray(players) || players.length < 2 || players.length > MAX_PLAYERS) throw new Error("A group round needs 2 to " + MAX_PLAYERS + " players");
    if (!Array.isArray(route) || !route.length) throw new Error("A group round needs at least one hole");
    game = game || "stroke";
    if (game === "match" && players.length !== 2) throw new Error("Match play needs exactly 2 players");
    const rnd = {
      id, date, route: route.slice(), at: 0,
      players: players.map((p, i) => {
        const q = { id: "p" + (i + 1), name: p.name, color: COLORS[i].hex, char: p.char || "classic", bag: p.bag || (p.me ? "learned" : "default") };
        if (p.me) q.me = true;
        return q;
      }),
      game, opts: Object.assign({}, DEFAULT_OPTS, opts || {}), by: {}, used: {},
    };
    rnd.players.forEach(p => { rnd.by[p.id] = { holes: {} }; rnd.used[p.id] = { mulls: 0, breakfast: false }; });
    return rnd;
  }

  /** makeRoute(kind, start, nh, pars) -> [n, ...]. kind: "3" | "6" | "9" | "18" | "par3". */
  function makeRoute(kind, start, nh, pars) {
    const s = ((((start | 0) || 1) - 1) % nh + nh) % nh;
    const order = Array.from({ length: nh }, (_, i) => (s + i) % nh + 1);
    if (kind === "par3") return order.filter(n => pars && pars[n] === 3);
    return order.slice(0, Math.min(parseInt(kind, 10) || nh, nh));
  }

  /** holeOf(rnd, pid, n, create) -> { shots, done, pickedUp? } or null. */
  function holeOf(rnd, pid, n, create) {
    let b = rnd.by[pid];
    if (!b) { if (!create) return null; b = rnd.by[pid] = { holes: {} }; }
    if (!b.holes[n] && create) b.holes[n] = { shots: [], done: false };
    return b.holes[n] || null;
  }

  /** strokesOf(rnd, pid, n) -> shots + penalties (gimmes are shots), 0 for an unstarted hole. */
  function strokesOf(rnd, pid, n) {
    const h = holeOf(rnd, pid, n);
    return h ? h.shots.length + h.shots.reduce((a, s) => a + (s.pen || 0), 0) : 0;
  }

  /** ballOf(rnd, pid, n) -> the last shot's `to`, or null before the player has hit on n. */
  function ballOf(rnd, pid, n) {
    const sh = ptsOf(holeOf(rnd, pid, n));
    return sh.length ? sh[sh.length - 1].to : null;
  }

  const lastSeqOf = (rnd, pid, n) => { const sh = ptsOf(holeOf(rnd, pid, n)); return sh.length ? sh[sh.length - 1].seq || 0 : 0; };

  /** nextSeq(rnd, n) -> 1 + the highest seq on hole n across every player (1 on a fresh hole). */
  function nextSeq(rnd, n) {
    const l = lastShot(rnd, n);
    return l ? (l.shot.seq || 0) + 1 : 1;
  }

  /** lastShot(rnd, n) -> { pid, shot } with the highest seq on n, or null. */
  function lastShot(rnd, n) {
    let best = null;
    rnd.players.forEach(p => ptsOf(holeOf(rnd, p.id, n)).forEach(s => { if (!best || (s.seq || 0) > (best.shot.seq || 0)) best = { pid: p.id, shot: s }; }));
    return best;
  }

  /** teeOrder(rnd, at) -> [pid, ...] for route[at]. at 0: the players' order. After that: honours. */
  function teeOrder(rnd, at) {
    const prev = at > 0 ? teeOrder(rnd, at - 1) : rnd.players.map(p => p.id);
    if (!(at > 0)) return prev;
    const n = rnd.route[at - 1];
    return prev.slice().sort((a, b) => strokesOf(rnd, a, n) - strokesOf(rnd, b, n));   // stable: ties keep the order
  }

  /** nextToPlay(rnd, n, pin, dist) -> pid, or null when every player is done on n. */
  function nextToPlay(rnd, n, pin, dist) {
    const live = rnd.players.map(p => p.id).filter(pid => !finished(holeOf(rnd, pid, n)));
    if (!live.length) return null;
    // 1. Anyone who hasn't hit yet, in tee order.
    const at = rnd.route.indexOf(n);
    const tee = at >= 0 ? teeOrder(rnd, at) : rnd.players.map(p => p.id);
    const fresh = tee.find(pid => live.includes(pid) && !ptsOf(holeOf(rnd, pid, n)).length);
    if (fresh) return fresh;
    // 2. Putt-out: a putt that stopped within puttOutFt keeps the same player.
    const last = lastShot(rnd, n);
    if (last && live.includes(last.pid) && last.shot.club === "Putter" && !last.shot.gimme && !last.shot.holed && last.shot.k === "green") {
      const ft = rnd.opts.puttOutFt == null ? 6 : rnd.opts.puttOutFt;
      if (dist(last.shot.to, pin) * 3 <= ft) return last.pid;
    }
    // 3. Farthest from the pin; within 0.5 yd is a tie, and the one who has waited longer goes first.
    const d = {};
    live.forEach(pid => { d[pid] = dist(ballOf(rnd, pid, n), pin); });
    const far = Math.max(...live.map(pid => d[pid]));
    const tied = live.filter(pid => far - d[pid] <= 0.5);
    tied.sort((a, b) => lastSeqOf(rnd, a, n) - lastSeqOf(rnd, b, n));
    return tied[0];
  }

  /** holeDone(rnd, n) -> every player's hole n is done (holed or picked up). */
  function holeDone(rnd, n) {
    return rnd.players.every(p => finished(holeOf(rnd, p.id, n)));
  }

  /** pickupAt(par) -> the stroke count at which a group player picks up: par + 4. */
  const pickupAt = par => par + 4;

  /** undoLast(rnd, n) -> { pid, removed: [shot, ...] } or null. Removed shots are in the order they were played. */
  function undoLast(rnd, n) {
    const l = lastShot(rnd, n);
    if (!l) return null;
    const h = holeOf(rnd, l.pid, n), removed = [h.shots.pop()];
    if (removed[0].gimme && h.shots.length) removed.unshift(h.shots.pop());   // the putt under a gimme goes too
    h.done = false;
    delete h.pickedUp;
    return { pid: l.pid, removed };
  }

  /** retakes(rnd, pid, n) -> { mull: left, breakfast: bool }. Call it after the player's shot is saved.
      opts.mulls null is read as unlimited, 0 as none. */
  function retakes(rnd, pid, n) {
    const u = (rnd.used && rnd.used[pid]) || { mulls: 0, breakfast: false };
    const per = rnd.opts.mulls;
    const mull = per == null ? Infinity : Math.max(0, per * Math.ceil(rnd.route.length / 9) - (u.mulls || 0));
    const first = n === rnd.route[0] && ptsOf(holeOf(rnd, pid, n)).length === 1;
    return { mull, breakfast: first && !u.breakfast };
  }

  /** spend(rnd, pid, kind) -> rnd.used[pid] after counting one "mull" or "breakfast". */
  function spend(rnd, pid, kind) {
    const u = rnd.used[pid] = rnd.used[pid] || { mulls: 0, breakfast: false };
    if (kind === "mull") u.mulls = (u.mulls || 0) + 1;
    else if (kind === "breakfast") u.breakfast = true;
    return u;
  }

  /** holeResults(rnd, ctx): see the contract in the header comment of each field.
      An unfinished hole gets low [], skin { pid: null, worth, carriedIn }, match null, ctp null.
      match is only filled in a match-play round. */
  function holeResults(rnd, ctx) {
    const out = [];
    let carry = 0;
    for (const n of rnd.route) {
      const done = holeDone(rnd, n), par = ctx.pars[n];
      const r = { n, par, done, strokes: {}, pickedUp: {}, low: [], skin: { pid: null, worth: 1 + carry, carriedIn: carry }, match: null, ctp: null };
      rnd.players.forEach(p => {
        r.strokes[p.id] = strokesOf(rnd, p.id, n);
        const h = holeOf(rnd, p.id, n);
        r.pickedUp[p.id] = !!(h && h.pickedUp);
      });
      out.push(r);
      if (!done) break;
      const best = Math.min(...rnd.players.map(p => r.strokes[p.id]));
      r.low = rnd.players.map(p => p.id).filter(pid => r.strokes[pid] === best);
      if (r.low.length === 1) { r.skin.pid = r.low[0]; carry = 0; } else carry = r.skin.worth;
      if (rnd.game === "match" && rnd.players.length === 2) r.match = { winner: r.low.length === 1 ? r.low[0] : null };
      if (par === 3) {
        let top = null;
        rnd.players.forEach(p => {
          const s = ptsOf(holeOf(rnd, p.id, n))[0];
          if (!s || s.k !== "green" || s.own === false) return;
          const ft = Math.round(ctx.dist(s.to, ctx.pins[n]) * 3);
          if (!top || ft < top.ft) top = { pid: p.id, ft };
        });
        r.ctp = top;
      }
    }
    return out;
  }

  /** roundResults(rnd, ctx) -> see the header contract. match.up is how many holes the leader is up (>= 0). */
  function roundResults(rnd, ctx) {
    const holes = holeResults(rnd, ctx), ids = rnd.players.map(p => p.id);
    const done = holes.filter(h => h.done), thru = done.length, over = thru === rnd.route.length;
    const totals = {}, won = {};
    ids.forEach(pid => { totals[pid] = { strokes: 0, par: 0, toPar: 0 }; won[pid] = 0; });
    done.forEach(h => ids.forEach(pid => { totals[pid].strokes += h.strokes[pid]; totals[pid].par += h.par; }));
    ids.forEach(pid => { totals[pid].toPar = totals[pid].strokes - totals[pid].par; });
    done.forEach(h => { if (h.skin.pid) won[h.skin.pid] += h.skin.worth; });
    const lastDone = done[done.length - 1];
    const riding = lastDone && !lastDone.skin.pid ? lastDone.skin.worth : 0;
    const skins = { won, carry: over ? 0 : riding, leftover: over ? riding : 0 };

    let match = null;
    if (rnd.game === "match" && ids.length === 2) {
      const diff = done.reduce((a, h) => a + (h.match.winner === ids[0] ? 1 : h.match.winner === ids[1] ? -1 : 0), 0);
      const k = Math.abs(diff), left = rnd.route.length - thru, leader = diff ? (diff > 0 ? ids[0] : ids[1]) : null;
      const nm = leader && rnd.players.find(p => p.id === leader).name;
      const clinched = k > left;   // can't be caught
      let text;
      if (!leader) text = over ? "Halved" : "All square";
      else if (left === 0) text = nm + " wins " + k + " up";
      else if (clinched) text = nm + " wins " + k + " & " + left;
      else text = nm + " " + k + " up";
      match = { leader, up: k, left, over: over || clinched, text };
    }

    const standing = {};
    ids.forEach(pid => {
      if (rnd.game === "skins") standing[pid] = plural(won[pid], "skin");
      else if (rnd.game === "match") standing[pid] = !match.leader ? "AS" : match.leader === pid ? match.up + " up" : match.up + " dn";
      else standing[pid] = fmtDiff(totals[pid].toPar);
    });

    let winner = null;
    if (over) {
      const score = rnd.game === "skins" ? pid => -won[pid] : pid => totals[pid].strokes;
      if (rnd.game === "match") winner = match.leader || "tie";
      else {
        const best = Math.min(...ids.map(score)), top = ids.filter(pid => score(pid) === best);
        winner = top.length === 1 ? top[0] : "tie";
      }
    }
    const ctp = done.filter(h => h.ctp).map(h => ({ n: h.n, pid: h.ctp.pid, ft: h.ctp.ft }));
    return { holes, thru, over, totals, skins, match, ctp, standing, winner };
  }

  const scaleBag = (bag, t, s) => {
    const out = {};
    Object.keys(bag).forEach(c => { out[c] = Object.assign({}, bag[c], { total: bag[c].total * t, side: bag[c].side * s, len: bag[c].len * s }); });
    return out;
  };
  const cloneBag = bag => { const out = {}; Object.keys(bag).forEach(c => { out[c] = Object.assign({}, bag[c]); }); return out; };

  /** bagFor(kind, learned, def) -> a bag in SimLogic.learnedBag's shape. Always new objects. */
  function bagFor(kind, learned, def) {
    if (kind === "learned") return cloneBag(learned);
    if (kind === "long") return scaleBag(def, 1.1, 1.1);
    if (kind === "short") return scaleBag(def, 0.88, 0.9);
    return cloneBag(def);
  }

  return {
    COLORS, MAX_PLAYERS, DEFAULT_OPTS,
    newGroupRound, makeRoute, holeOf, strokesOf, ballOf, nextSeq, lastShot, teeOrder, nextToPlay,
    holeDone, pickupAt, undoLast, retakes, spend, holeResults, roundResults, bagFor,
  };
});
