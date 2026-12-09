/* Pass-and-play: the lines that make it fun. What's at stake on the next shot, the shout after a shot, and the
   end-of-round awards. Pure functions, no DOM, loads in node and the browser. Plan: plans/pass-and-play.md.
   Test data: tests/fixtures/group-round.js (banter.stakes, banter.shots, rnd + expected.awards).

   The voice is a friendly caddy who enjoys a bit of trash talk: short, punchy, never mean about a real person.
   Every stakes line fits the hand-off banner on an iPhone SE (320 px): 48 characters at most. shotLine's text
   may wrap to two lines. Same input, same words: no randomness. */
(function (root, f) { typeof module === "object" && module.exports ? module.exports = f() : root.SimBanter = f(); })(this, function () {
  "use strict";
  const MAX_STAKES = 48, FT_PER_YD = 3;

  /* ---------- small helpers ---------- */
  // The same words as the score table in index.html (scoreName): "Hole in one", "Albatross", "Eagle", "Birdie", "Par",
  // "Bogey", "Double bogey", "Triple bogey", then "+4" and up.
  const SCORE_NAMES = { "-3": "Albatross", "-2": "Eagle", "-1": "Birdie", "0": "Par", "1": "Bogey", "2": "Double bogey", "3": "Triple bogey" };
  function scoreName(score, par) {
    if (score === 1) return "Hole in one";
    return SCORE_NAMES[String(score - par)] || ("+" + (score - par));
  }
  function ordinal(n) {
    const m100 = n % 100, m10 = n % 10;
    const s = m100 >= 11 && m100 <= 13 ? "th" : m10 === 1 ? "st" : m10 === 2 ? "nd" : m10 === 3 ? "rd" : "th";
    return n + s;
  }
  const clip = (s, n) => { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
  const lower = s => s.charAt(0).toLowerCase() + s.slice(1);
  const num = v => typeof v === "number" && isFinite(v);
  const isMe = name => String(name || "").trim().toLowerCase() === "me";
  // A character's name replaces the player's only where it reads funnier, and never for the plain "Classic".
  function charOr(ctx) {
    const c = ctx.charName;
    return c && String(c).trim().toLowerCase() !== "classic" ? c : ctx.name;
  }

  /* ---------- the next shot ---------- */
  // What this shot would do if it went in, given who has finished: "win" | "tie" | "lose" | null (not decided yet).
  function holeResult(ctx) {
    const next = (ctx.strokes || 0) + 1;
    if ((ctx.othersLeft || 0) > 0 || !num(ctx.bestOther)) return null;
    return next < ctx.bestOther ? "win" : next === ctx.bestOther ? "tie" : "lose";
  }
  const skinsPhrase = w => w > 1 ? w + " skins" : "a skin";

  function stakesLine(ctx) {
    ctx = ctx || {};
    const par = ctx.par, strokes = ctx.strokes || 0, next = strokes + 1, game = ctx.game;
    const parts = [];
    const m = game === "match" ? ctx.match : null;
    // Winning this hole ends the match when the lead would beat the holes left after it.
    const clinches = !!m && m.up + 1 > m.left - 1;
    const res = holeResult(ctx);
    if (ctx.onGreen) {
      const ft = Math.max(1, Math.round(num(ctx.toPinFt) ? ctx.toPinFt : (ctx.toPinYds || 0) * FT_PER_YD));
      const diff = next - par;
      parts.push(ft + " ft for " + (diff >= 4 ? "a " + next : lower(scoreName(next, par))));
      if (game === "skins" && ctx.skinsWorth) {
        if (res === "win") parts.push(ctx.skinsWorth > 1 ? "to win " + ctx.skinsWorth + " skins" : "to win the skin");
        else if (res === "tie") parts.push(ctx.skinsWorth > 1 ? "to keep " + ctx.skinsWorth + " skins alive" : "to halve the skin");
        else if (res === null) parts.push("for " + skinsPhrase(ctx.skinsWorth));
      } else if (m) {
        if (res === "win") parts.push(clinches ? "to win the match" : m.up + 1 === 0 ? "to square the match" : "to win the hole");
        else if (res === "tie") parts.push(m.up > m.left - 1 ? "to win the match" : "to halve the hole");
      }
      return fit(parts);
    }
    const yds = Math.round(ctx.toPinYds || 0);
    const tee = strokes === 0;
    const ctp = tee && par === 3 && ctx.ctpBest && ctx.ctpBest.name ? ctx.ctpBest : null;
    let tail = null;
    if (ctp) tail = "to beat " + clip(ctp.name, 9) + "'s " + Math.round(ctp.ft) + " ft";
    else if (game === "skins" && ctx.skinsWorth) tail = "for " + skinsPhrase(ctx.skinsWorth);
    else if (m && clinches) tail = "for the match";
    // Longest first; drop the "Par 4" lead, then the tail, until it fits.
    const lead = tee ? "Par " + par : null;
    const core = yds + " to the pin";
    const tries = [[lead, core, tail], [core, tail], [lead, core], [core]];
    for (const t of tries) { const s = t.filter(Boolean).join(" · "); if (s.length <= MAX_STAKES) return s; }
    return core;
  }
  // Drop trailing parts until the line fits the banner.
  function fit(parts) {
    const p = parts.slice();
    while (p.length > 1 && p.join(" · ").length > MAX_STAKES) p.pop();
    return p.join(" · ");
  }

  /* ---------- the shot just hit ---------- */
  function rankWord(rank, ofBalls, word) {
    if (!rank || !(ofBalls > 1)) return null;
    return rank === 1 ? word : ordinal(rank) + " " + word;
  }

  function shotLine(ctx) {
    ctx = ctx || {};
    const me = isMe(ctx.name), name = ctx.name, who = charOr(ctx);
    const par = ctx.par, strokes = ctx.strokes;
    const hasScore = num(strokes) && num(par);
    const putter = ctx.club === "Putter";
    const ftPutt = num(ctx.ft) ? Math.round(ctx.ft) : num(ctx.yds) ? Math.round(ctx.yds * FT_PER_YD) : null;
    const holes = me ? "hole" : "holes";
    const subj = me ? "I" : name;
    const label = hasScore ? scoreName(strokes, par) : "";
    const forWin = ctx.forWin ? " · for the " + ctx.forWin : "";

    if (ctx.kind === "water") {
      const is = (who === name && me) ? "I'm" : who + " is";
      return { text: is + " wet! +1, dropped where it went in", tone: "bad", pose: "sulk" };
    }
    if (ctx.kind === "off") {
      const is = me ? "I'm" : name + " is";
      return { text: is + " off the course! +1, " + (ctx.isTee ? "hit again from the tee" : "hit it again"), tone: "bad", pose: "sulk" };
    }
    if (ctx.holed) {
      const win = ctx.forWin ? " · wins the " + ctx.forWin : "";
      const toneUp = ctx.forWin ? { tone: "big", pose: "cheer" } : null;
      if (hasScore && strokes === 1) return { text: "HOLE IN ONE! " + (me ? "Legend behaviour." : name + ", you legend."), tone: "big", pose: "cheer" };
      if (ctx.chipIn) {
        const sc = hasScore ? " " + (strokes === 1 ? "" : label + " " + strokes) : "";
        const lead = who === name ? "CHIP-IN!" : "CHIP-IN! " + who + ",";
        return { text: (lead + sc).trim() + win, tone: "big", pose: "cheer" };
      }
      if (hasScore && strokes - par <= -1) {
        const what = putter && ftPutt >= 8 ? "a " + ftPutt + " ft putt" : "out";
        return { text: label.toUpperCase() + "! " + subj + " " + holes + " " + what + win, tone: "big", pose: "cheer" };
      }
      const putts = ctx.putts;
      if (hasScore && num(putts) && putts >= 3) {
        return Object.assign({ text: subj + " " + holes + " out · " + label + " · " + putts + " putts" + win, tone: "bad", pose: null }, toneUp);
      }
      const t = subj + " " + holes + " out" + (hasScore ? " · " + label : "") + win;
      return Object.assign({ text: t, tone: "plain", pose: null }, toneUp);
    }
    if (ctx.gimme) {
      return { text: "Gimme! " + name + (hasScore ? " · " + label : ""), tone: "plain", pose: null };
    }
    if (putter) {
      const near = num(ctx.toPinFt) && ctx.toPinFt <= 1;
      const first = near
        ? "So close! " + name + "'s " + (ftPutt != null ? ftPutt + " ft putt" : "putt") + " stops " + Math.max(1, Math.round(ctx.toPinFt * 12)) + " in away"
        : (ctx.forWin ? "Missed it! " : "") + name + " · Putter" + (ftPutt != null ? " · " + ftPutt + " ft" : "") +
          (num(ctx.toPinFt) ? " · " + Math.max(1, Math.round(ctx.toPinFt)) + " ft to go" : "");
      const bad = near || !!ctx.forWin;
      return { text: first + forWin, tone: bad ? "bad" : "plain", pose: null };
    }
    // A full shot that stayed on the course.
    const drive = !!ctx.isTee && num(par) && par >= 4;
    const parts = [name, ctx.club, num(ctx.yds) ? Math.round(ctx.yds) + " yds" : null, ctx.lie];
    if (ctx.onGreen && num(ctx.toPinFt) && ctx.toPinFt >= 1 && String(ctx.lie || "").toLowerCase() === "green") parts.push(Math.round(ctx.toPinFt) + " ft out");
    let tone = "plain";
    if (drive && ctx.kind === "ok" && num(ctx.longestDriveSoFar) && ctx.longestDriveSoFar > 0 && num(ctx.yds) && ctx.yds >= ctx.longestDriveSoFar) {
      parts.push("longest drive so far");
      tone = "good";
    } else {
      const r = drive ? rankWord(ctx.rankLongest, ctx.ofBalls, "longest") : rankWord(ctx.rankClosest, ctx.ofBalls, "closest");
      if (r) parts.push(r);
    }
    return { text: parts.filter(Boolean).join(" · ") || "Shot taken", tone, pose: null };
  }

  /* ---------- the end-of-round awards ---------- */
  function roundAwards(rnd, ctx) {
    ctx = ctx || {};
    const pars = ctx.pars || {}, pins = ctx.pins || {}, dist = ctx.dist;
    const players = (rnd && rnd.players) || [];
    const by = (rnd && rnd.by) || {};
    // Holes in route order, then any other hole someone has played.
    const order = (rnd && Array.isArray(rnd.route) ? rnd.route.slice() : []);
    players.forEach(p => Object.keys((by[p.id] || {}).holes || {}).forEach(k => { if (order.indexOf(+k) < 0) order.push(+k); }));
    const holeOf = (p, n) => ((by[p.id] || {}).holes || {})[n] || null;
    const pinFt = (pt, n) => pins[n] && dist ? dist(pt, pins[n]) * FT_PER_YD : null;
    const isOn = s => s.k === "green" || String(s.lie || "").toLowerCase() === "green" || !!s.holed;

    // Walk every shot in the order that settles ties: earliest hole, then player order.
    const best = {};   // id -> { pid, v, n, ... }
    const take = (id, pid, v, n, better, extra) => {
      const c = best[id];
      if (!c || better(v, c.v)) best[id] = Object.assign({ pid, v, n }, extra || {});
    };
    const gt = (a, b) => a > b, lt = (a, b) => a < b;
    const counts = { water: {}, putts: {} };   // pid -> { total, at: route index when the count last rose }
    const bump = (kind, pid, idx) => { const c = counts[kind][pid] || (counts[kind][pid] = { total: 0, at: 0 }); c.total++; c.at = idx; };

    order.forEach((n, idx) => {
      players.forEach(p => {
        const h = holeOf(p, n);
        if (!h) return;
        const shots = h.shots || [];
        shots.forEach((s, i) => {
          const putt = s.club === "Putter" && !s.gimme;
          // Tee shots: the first shot, or a re-tee after only off-course shots.
          const tee = shots.slice(0, i).every(q => q.kind === "off");
          if (tee && s.kind === "ok" && (pars[n] === 4 || pars[n] === 5) && num(s.yds)) take("longestDrive", p.id, s.yds, n, gt);
          if (i === 0 && pars[n] === 3 && isOn(s) && s.kind !== "water" && s.kind !== "off") {
            const ft = pinFt(s.to, n);
            if (ft != null) take("closest", p.id, ft, n, lt);
          }
          if (putt && s.holed) {
            const ft = pinFt(s.from, n);
            if (ft != null) take("longestPutt", p.id, ft, n, gt);
          }
          if (s.kind === "water") bump("water", p.id, idx);
          if (putt) bump("putts", p.id, idx);
        });
      });
    });

    // Counts: most wins; a tie goes to whoever got there first (earliest hole), then player order.
    const topCount = kind => {
      let top = null;
      players.forEach(p => {
        const c = counts[kind][p.id];
        if (c && (!top || c.total > top.total || (c.total === top.total && c.at < top.at))) top = { pid: p.id, total: c.total, at: c.at };
      });
      return top;
    };

    let worst = null;
    order.forEach(n => {
      players.forEach(p => {
        const h = holeOf(p, n);
        if (!h || !h.done || !num(pars[n])) return;
        const strokes = (h.shots || []).reduce((a, s) => a + 1 + (s.pen || 0), 0);
        const over = strokes - pars[n];
        if (over >= 1 && (!worst || over > worst.over)) worst = { pid: p.id, n, strokes, over };
      });
    });

    const out = [];
    const ld = best.longestDrive;
    if (ld) out.push({ id: "longestDrive", title: "Longest drive", pid: ld.pid, detail: Math.round(ld.v) + " yds, hole " + ld.n, value: Math.round(ld.v) });
    const cl = best.closest;
    if (cl) out.push({ id: "closest", title: "Closest to the pin", pid: cl.pid, detail: Math.round(cl.v) + " ft, hole " + cl.n, value: Math.round(cl.v) });
    const lp = best.longestPutt;
    if (lp) out.push({ id: "longestPutt", title: "Longest putt holed", pid: lp.pid, detail: Math.round(lp.v) + " ft, hole " + lp.n, value: Math.round(lp.v) });
    const mw = topCount("water");
    if (mw) out.push({ id: "mostWater", title: "Most water balls", pid: mw.pid, detail: String(mw.total), value: mw.total });
    const mp = topCount("putts");
    if (mp) out.push({ id: "mostPutts", title: "Most putts", pid: mp.pid, detail: String(mp.total), value: mp.total });
    if (worst) out.push({ id: "worstHole", title: "Worst hole", pid: worst.pid, detail: worst.strokes + " on the par-" + pars[worst.n] + " " + ordinal(worst.n), value: worst.over });
    return out;
  }

  /** stakesLine(ctx) -> string. What's riding on the next shot, for the player about to hit.
      ctx: { game: "stroke"|"skins"|"match", par, strokes (taken so far on this hole), onGreen, toPinYds, toPinFt,
             bestOther (lowest finished score of the others on this hole, or null), othersLeft (others not done),
             skinsWorth (skins: this hole's worth, carry included), match: { up (this player's view: + ahead,
             - behind), left (holes left, this one included) } (match only), ctpBest: { name, ft } | null (par 3
             tee shots) }
      On the green: "<ft> ft for <birdie|par|bogey|eagle|...>" (a score of +4 or worse reads "for a 9"), then what
      holing it does when it decides something: "to win 3 skins", "to win the skin", "to halve the skin", "to keep
      3 skins alive" (a tie on a carried hole), "to win the hole", "to halve the hole", "to square the match", "to win
      the match". Nothing is added while others are still to play, except in skins, which says "for a skin" or "for
      3 skins". Off the green: "<yds> to the pin", or "Par 5 · 500 to the pin" on the tee; "to beat Dana's 14 ft" on
      a par-3 tee with ctpBest; skins add "for a skin"; a match hole that would end the match adds "for the match".
      Never longer than 48 characters: trailing parts are dropped, and a ctpBest name is cut at 9. */
  /** shotLine(ctx) -> { text, tone: "plain"|"good"|"bad"|"big", pose: "cheer"|"sulk"|null }.
      ctx: { name, charName, club, yds, lie, kind: "ok"|"water"|"off", holed, chipIn, gimme, isTee, strokes
             (after this shot), par, toPinYds, toPinFt, onGreen, rankClosest (1-based among balls on this hole,
             or null), ofBalls, rankLongest (tee shots on par 4/5, or null), longestDriveSoFar (of the round) }
      Optional ctx fields (all may be left out):
        ft        putt length in feet (a putter shot). Falls back to yds * 3.
        putts     putts taken on this hole so far, this one included. 3 or more on a holed putt reads "3 putts" (bad).
        forWin    "skin" | "hole" | "match": this shot was for it. Holed: "... · wins the skin" (big, cheer). Missed:
                  "Missed it! ... · for the skin" (bad).
      Loud when it deserves it: water "Captain Bogey is wet! +1, dropped where it went in" (bad, sulk), off course
      "Dana is off the course! +1, ..." (bad, sulk), hole in one / albatross / eagle / birdie holed (big, cheer), a
      chip-in "CHIP-IN! Birdie 2" (big, cheer), longest drive so far of the round (good; longestDriveSoFar is the
      longest before this shot, but counting this shot too works), a putt that stops within a foot "So close!
      Dana's 15 ft putt stops 8 in away" (bad), a three-putt (bad). Otherwise plain, like today's toast:
      "Dana · Driver · 240 yds · Fairway · 2nd longest". charName replaces name only where it reads funnier
      (water, a chip-in), and never when charName is "Classic". A player called "Me" gets first-person lines
      ("I'm wet!"). */
  /** roundAwards(rnd, ctx) -> [{ id, title, pid, detail, value }] in this order, leaving out any with no winner:
        longestDrive "Longest drive"       tee shots on par 4/5 with kind "ok", most yds      detail "260 yds, hole 3"
        closest      "Closest to the pin"  par-3 first shots on the green, fewest ft          detail "16 ft, hole 2"
        longestPutt  "Longest putt holed"  holed putts (not gimmes), dist(from, pin) in ft    detail "26 ft, hole 1"
        mostWater    "Most water balls"    shots with kind "water", at least 1                detail "1" (or "2")
        mostPutts    "Most putts"          putter shots that aren't gimmes                    detail "3"
        worstHole    "Worst hole"          most over par on a finished hole (at least +1)     detail "5 on the par-4 1st"
      ctx: { pars, pins, dist }. Uses every shot in rnd, the unfinished hole included, except worstHole (finished
      holes only). Ties: the earliest hole, then player order (for the counts, whoever reached the top count first).
      A tee shot is the first shot, or a re-tee after only off-course shots; closest uses the first shot only. value:
      the number behind it (yds, ft, count, over par), rounded. */
  return { stakesLine, shotLine, roundAwards, scoreName, ordinal };
});
