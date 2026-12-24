/* Achievements and what the codex has seen. No DOM: it reads the profile and the rules' own events. */
(function (root) {
  "use strict";
  const D = typeof require === "function" && typeof module !== "undefined" ? require("./data.js") : root.NData;

  const relicCount = Object.keys(D.RELICS).length, bossCount = Object.keys(D.BOSSES).length, kitCount = Object.keys(D.KITS).length;
  const CARD_IDS = ["s1", "s2", "s3", "s5", "s10"].concat(Object.keys(D.CARDS));

  /* at(P) is how far along you are; it's earned once that reaches the goal */
  const LIST = [
    { id: "zero", name: "First zero", text: "Zero a number.", goal: 1, at: P => P.multi },
    { id: "pair", name: "Two at once", text: "Zero two numbers with one card.", goal: 2, at: P => P.multi, hidden: true },
    { id: "triple", name: "Clean sweep", text: "Zero three numbers with one card.", goal: 3, at: P => P.multi, hidden: true },
    { id: "streak", name: "On a roll", text: "Reach a streak of ×5.", goal: 5, at: P => P.streak },
    { id: "heavy", name: "Heavy cut", text: "Cut 100 or more with one card.", goal: 100, at: P => P.big },
    { id: "self", name: "Look inward", text: "Play a card on your own health.", goal: 1, at: P => P.self },
    { id: "spoil", name: "Spoiled it", text: "Have a math attack fail against you.", goal: 1, at: P => P.spoils },
    { id: "spoil25", name: "Human calculator", text: "Have 25 math attacks fail.", goal: 25, at: P => P.spoils },
    { id: "flawless", name: "Untouched", text: "Win a fight without losing health to them.", goal: 1, at: P => P.flawless },
    { id: "quick", name: "One turn", text: "Win a fight before you ever end a turn.", goal: 1, at: P => P.quick },
    { id: "zeros", name: "Five hundred", text: "Zero 500 numbers, counted when a run ends.", goal: 500, at: P => P.kills },
    { id: "boss", name: "End of the line", text: "Beat a boss.", goal: 1, at: P => P.bosses.length },
    { id: "bosses", name: "Every conductor", text: "Beat every boss.", goal: bossCount, at: P => P.bosses.length },
    { id: "win", name: "Terminus", text: "Win a run.", goal: 1, at: P => P.wins },
    { id: "decks", name: "Season ticket", text: "Win with all five decks.", goal: kitCount, at: P => P.kitWins.length },
    { id: "thin", name: "Travel light", text: "Win a run with 12 cards or fewer.", goal: 1, at: P => P.thin },
    { id: "pressure3", name: "Under pressure", text: "Win at pressure 3 or higher.", goal: 3, at: P => P.pressureWon },
    { id: "pressure6", name: "Full pressure", text: "Win at pressure 6.", goal: 6, at: P => P.pressureWon },
    { id: "relics10", name: "Collector", text: "Find 10 relics.", goal: 10, at: P => P.relics.length },
    { id: "relics", name: "Complete set", text: "Find every relic.", goal: relicCount, at: P => P.relics.length },
    { id: "cards", name: "Card index", text: "See every card.", goal: CARD_IDS.length, at: P => P.cards.length },
    { id: "lessons", name: "Top of the class", text: "Finish every lesson.", goal: D.LESSONS.length, at: P => P.lessons.length },
    { id: "siege1", name: "Hold the wall", text: "Hold a siege wave.", goal: 1, at: P => P.siegeBest },
    { id: "siege9", name: "The wall stands", text: "Win a siege.", goal: 1, at: P => P.siegeWins },
    { id: "giant", name: "Giant at the gate", text: "Bring down a siege boss.", goal: 1, at: P => P.siegeBosses.length },
    { id: "giants", name: "Every giant", text: "Bring down all six siege bosses.", goal: 6, at: P => P.siegeBosses.length },
    { id: "clean", name: "Nothing gets past", text: "Hold a siege wave with nothing getting through.", goal: 1, at: P => P.clean },
    { id: "daily", name: "Regular", text: "Finish daily runs on 5 different days.", goal: 5, at: P => Object.keys(P.daily).length }
  ];

  /* what a profile holds for all of this; older saves get the missing parts */
  const fields = () => ({ multi: 0, streak: 0, big: 0, self: 0, spoils: 0, flawless: 0, quick: 0, thin: 0, pressureWon: 0, siegeBest: 0, siegeWins: 0, sieges: 0, siegeScore: 0, clean: 0, siegeMet: [], siegeBosses: [], kitWins: [], cards: [], met: [], ach: {} });
  function upgrade(P) {
    const had = P.ach !== undefined;
    for (const [k, v] of Object.entries(fields())) if (P[k] === undefined || P[k] === null) P[k] = v;
    /* what an older save already proves */
    if (!had) {
      if (P.wins > 0) P.pressureWon = Math.max(P.pressureWon, P.maxPressure - 1);
      if (P.kills > 0) P.multi = Math.max(P.multi, 1);
      P.bosses.forEach(b => add(P.met, b));
    }
    return P;
  }

  const add = (list, x) => { if (x && !list.includes(x)) { list.push(x); return true; } return false; };
  const base = id => (id.endsWith("+") ? id.slice(0, -1) : id);

  /* every card and boss the run has put in front of you */
  function seen(P, run) {
    let fresh = false;
    const ids = run.deck.concat(run.reward ? run.reward.cards : [], run.shop ? run.shop.cards.map(c => c.id) : []);
    ids.forEach(id => { if (add(P.cards, base(id))) fresh = true; });
    if (run.fight && run.fight.type === "boss" && add(P.met, run.bosses[run.act])) fresh = true;
    /* what a siege has shown you, for the codex */
    if (run.mode === "siege" && run.fight) {
      run.fight.enemies.forEach(e => { if (add(P.siegeMet, e.sb || e.kind)) fresh = true; });
      if (add(P.siegeMet, run.fight.twist)) fresh = true;
    }
    if (run.mode === "siege") ((run.stats && run.stats.siegeBosses) || []).forEach(k => { if (add(P.siegeBosses, k)) fresh = true; add(P.siegeMet, k); });
    if (run.phase === "over" && run.won && run.mode !== "siege") {
      add(P.kitWins, run.kit);
      P.pressureWon = Math.max(P.pressureWon, run.pressure);
      if (run.deck.length <= 12) P.thin = 1;
    }
    return fresh;
  }

  /* one play or one turn's end: before is the run as it was, res is what the rules answered */
  function record(P, before, res) {
    const run = res.run;
    if (!before.fight || before.tutorial !== null) return;
    const ev = res.events, score = ev.find(e => e.type === "score");
    if (ev.some(e => e.type === "hurt" || e.type === "math") && run.fight) run.fight.hit = true;
    if (ev.some(e => e.type === "breach") && run.fight) run.fight.breached = true;
    if (score) {
      P.multi = Math.max(P.multi, Math.round(score.bonus / 100));
      P.streak = Math.max(P.streak, score.combo);
      P.big = Math.max(P.big, score.base - 10);
    }
    if (ev.some(e => e.type === "self")) P.self++;
    P.spoils += ev.filter(e => e.type === "fizzle").length;
    if (ev.some(e => e.type === "cleared")) {
      if (!(run.fight && run.fight.hit)) P.flawless++;
      if (before.fight.turn === 1) P.quick++;
      if (run.mode === "siege" && !(run.fight && run.fight.breached)) P.clean++;
    }
  }

  /* marks what has been reached and returns the ones that are new */
  function check(P, date) {
    const fresh = LIST.filter(a => !P.ach[a.id] && a.at(P) >= a.goal);
    fresh.forEach(a => { P.ach[a.id] = date; });
    return fresh;
  }

  const api = { LIST, CARD_IDS, fields, upgrade, seen, record, check };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NAch = api;
})(typeof window !== "undefined" ? window : globalThis);
