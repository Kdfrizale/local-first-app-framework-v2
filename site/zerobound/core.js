/* Game rules: the fight, the route and the run. No DOM, and all state is plain JSON.
   Every number is a whole number of 0 or more. */
(function (root) {
  "use strict";
  const D = typeof require === "function" && typeof module !== "undefined" ? require("./data.js") : root.NData;
  const { CARDS, RELICS, BOSSES, KITS, EVENTS, LESSONS, ATTACKS } = D, SIEGE_BOSSES = D.SIEGE.bosses;

  const clone = o => JSON.parse(JSON.stringify(o));
  const digits = n => String(n).length;
  const isSquare = n => Number.isInteger(Math.sqrt(n));
  const isPrime = n => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
  const flipN = n => Number(String(n).split("").reverse().join(""));
  const nextPrime = n => { while (!isPrime(n)) n++; return n; };
  const stripZeros = n => { while (n > 0 && n % 10 === 0) n /= 10; return n; };
  const MAX_FOES = 6, ROWS = 6, ACTS = 3;

  /* ---------- randomness: every stop on the route has its own seed, so a daily run is the same for any path ---------- */
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h | 0; }
  function rand(run) {
    run.rng = (run.rng + 0x6D2B79F5) | 0;
    let t = Math.imul(run.rng ^ (run.rng >>> 15), 1 | run.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const int = (run, a, b) => a + Math.floor(rand(run) * (b - a + 1));
  const pick = (run, a) => a[Math.floor(rand(run) * a.length)];
  function shuffle(run, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(run) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const has = (run, r) => run.relics.includes(r);

  /* ---------- cards ---------- */
  function card(id) {
    const up = id.endsWith("+"), base = up ? id.slice(0, -1) : id;
    const m = /^s(\d+)$/.exec(base);
    if (m) {
      const k = Number(m[1]) + (up ? 1 : 0);
      return { id, base, up, k, face: "−" + k, hint: up ? "take up to " + k : "take " + k, fam: "nudge", cost: 1, kind: "one", rarity: k >= 10 ? "uncommon" : "common" };
    }
    const c = Object.assign({ id, base, up, cost: 1, kind: "one" }, CARDS[base]);
    if (!up) return c;
    if (base === "d2" || base === "d3" || base === "d5") c.hint += ", rounds down";
    else if (base === "rt") c.hint = "root, rounds down";
    else if (base === "avg") c.hint = "average, rounds down";
    else if (base === "guard") c.hint = "block 9";
    else if (base === "plan") c.hint = "draw 3";
    else if (base === "sweep") { c.face = "−3"; }
    else if (base === "vol") { c.face = "−3↓"; }
    else if (c.cost === 2) c.cost = 1;
    else c.cost = 0;
    return c;
  }
  const canUpgrade = id => !id.endsWith("+");

  /* A boss can't be touched while any of its bodyguards is standing. */
  /* In a siege it's a captain instead: whatever stands behind one in its column is out of reach. */
  const guarded = (run, e) => !!(run.fight && (run.mode === "siege"
    ? e.row !== undefined && run.fight.enemies.some(o => o !== e && o.kind === "captain" && o.v > 0 && o.lane === e.lane && o.row > e.row)
    : e.boss && run.fight.enemies.some(o => o.guard)));

  /* how much a minus card takes from this number */
  function minus(run, e, c) {
    const k = c.k + (has(run, "whetstone") ? 1 : 0);
    return e.boss === "tyrant" ? Math.ceil(k / 2) : k;
  }

  /* What two numbers become under a two-number card, or null when it does nothing to them. */
  function pair(a, b, c) {
    if (c.base === "gcd" || c.base === "avg") {
      if (a.boss || b.boss || a.sb || b.sb) return null;
      let to;
      if (c.base === "gcd") { let x = a.v, y = b.v; while (y) [x, y] = [y, x % y]; to = x; }
      else { if (a.v === b.v || ((a.v + b.v) % 2 && !c.up)) return null; to = Math.floor((a.v + b.v) / 2); }
      return to === a.v && to === b.v ? null : [to, to];
    }
    if (a.v === b.v) return [0, 0];
    return a.v > b.v ? [a.v - b.v, b.v] : [a.v, b.v - a.v];
  }

  /* What a card would turn this number into, or null when it can't be played on it. */
  function result(run, e, id) {
    if (guarded(run, e) || e.down) return null;
    let c = card(id);
    if (c.base === "echo") { const last = run.fight && run.fight.last; if (!last) return null; c = card(last); if (c.once) return null; }
    const n = e.v;
    let r = null;
    if (c.fam === "nudge" && c.k !== undefined) {
      const k = minus(run, e, c);
      if (k < 1) return null;
      /* upgraded, whetted and overflowing minus cards stop at zero; plain ones must fit */
      r = c.up || has(run, "whetstone") || has(run, "overflow") ? Math.max(0, n - k) : n - k;
    } else if (c.base === "dsum") r = String(n).split("").reduce((s, d) => s + Number(d), 0);
    else if (c.base === "trim") r = n - (n % 10);
    else if (c.base === "a1") r = n + 1;
    else if (c.base === "a3") r = n + 3;
    else if (c.base === "x2") r = n * 2;
    else if (c.base === "d2" || c.base === "d3" || c.base === "d5") {
      const by = Number(c.base[1]);
      const floors = c.up || (by === 2 && has(run, "oddhalf")) || (by === 3 && has(run, "snips")) || (by < 5 && has(run, "nutcracker") && isPrime(n));
      r = n % by === 0 ? n / by : floors ? Math.floor(n / by) : null;
    } else if (c.base === "rt") r = isSquare(n) ? Math.sqrt(n) : c.up || has(run, "compass") ? Math.floor(Math.sqrt(n)) : null;
    else if (c.base === "evens") r = n % 2 === 0 ? n / 2 : has(run, "oddhalf") || (has(run, "nutcracker") && isPrime(n)) ? Math.floor(n / 2) : null;
    else if (c.base === "thirds") r = n % 3 === 0 ? n / 3 : has(run, "snips") || (has(run, "nutcracker") && isPrime(n)) ? Math.floor(n / 3) : null;
    else if (c.base === "roots") r = isSquare(n) ? Math.sqrt(n) : has(run, "compass") ? Math.floor(Math.sqrt(n)) : null;
    else if (c.base === "flip") r = flipN(n);
    else if (c.base === "behead") r = n < 10 ? null : Number(String(n).slice(1));
    else if (c.base === "chop") r = n < 10 ? null : Math.floor(n / 10);
    else if (c.base === "rem7") r = n < 7 ? null : n % 7;
    else if (c.base === "split") r = n < 10 || (run.fight && (run.mode === "siege" ? !freeCell(run, e) : run.fight.enemies.length >= MAX_FOES)) ? null : Number(String(n)[0]);
    else if (c.base === "sweep" || c.base === "vol") {
      /* a minus card like any other, so the whetstone and the Tyrant apply to it too */
      let k = (c.up ? 3 : 2) + (has(run, "whetstone") ? 1 : 0);
      if (e.boss === "tyrant") k = Math.ceil(k / 2);
      r = Math.max(0, n - k);
    }
    if (r === null || !Number.isInteger(r) || r < 0 || r === n || r > 9999) return null;
    return r;
  }

  const isSum = c => c.fam === "nudge" || c.base === "sweep" || c.base === "vol";   /* the + and − cards */
  const isDivide = c => /^(d[235]|evens|thirds)$/.test(c.base);
  /* while the Auditor stands, a kind of card can be played once a turn */
  const audited = (run, id) => run.fight.enemies.some(e => e.boss === "auditor") && (run.fight.used.kinds || []).includes(card(id).base);

  function cost(run, id) {
    const c = card(id), f = run.fight;
    if (!f) return c.cost;
    if (has(run, "metronome") && f.used.plays % 3 === 2) return 0;
    const eff = c.base === "echo" && f.last ? card(f.last) : c;
    if (has(run, "bead") && !f.used.bead && isSum(eff)) return 0;
    if (has(run, "longdiv") && !f.used.divide && isDivide(eff)) return 0;
    return c.cost;
  }

  /* Which numbers the card in this hand slot could be used on. "self" cards answer [0]. */
  function targets(run, idx) {
    const f = run.fight;
    if (run.phase !== "fight" || !f) return [];
    const id = f.hand[idx];
    if (id === undefined || cost(run, id) > f.energy || audited(run, id)) return [];
    const c = card(id), es = f.enemies;
    if (c.kind === "self") return [0];
    if (c.kind === "push") return es.filter(e => movable(run, e.lane).length).map(e => e.uid);
    if (c.kind === "lane") return es.filter(e => es.some(o => o.lane === e.lane && !guarded(run, o) && (o.shell || result(run, o, id) !== null))).map(e => e.uid);
    if (c.kind === "two") {
      const open = es.filter(e => !guarded(run, e) && !e.down);
      return open.filter(a => open.some(b => b !== a && (pair(a, b, c) !== null || ((a.shell || b.shell) && !a.boss && !b.boss)))).map(e => e.uid);
    }
    /* any single-number card can crack a shell, whether or not its math fits */
    return es.filter(e => !guarded(run, e) && !e.down && ((e.shell && c.kind === "one" && c.base !== "echo") || result(run, e, id) !== null)).map(e => e.uid);
  }

  /* ---------- the fight ---------- */
  function draw(run, k) {
    const f = run.fight;
    let drawn = 0;
    for (let i = 0; i < k && f.hand.length < 9; i++) {
      if (!f.draw.length) { if (!f.discard.length) break; f.draw = shuffle(run, f.discard); f.discard = []; }
      f.hand.push(f.draw.pop()); drawn++;
    }
    return drawn;
  }

  const rush = run => Math.max(0, (run.fight ? run.fight.turn : 1) - (run.fight && run.fight.type === "boss" ? 10 : 6));
  const loud = (run, e) => (e.boss === "oddfellow" && e.v % 2 === 1 ? 2 : e.boss === "bellringer" && run.fight && run.fight.turn % 3 === 0 ? 2 : 1);
  /* what this enemy will do to you when the turn ends: a kind of math attack, or null for a plain hit */
  const intent = (run, e) => (e.ops && !e.down && run.fight ? e.ops[run.mode === "siege" ? 0 : (run.fight.turn - 1) % e.ops.length] : null);
  /* what an attack would make of your health, or null when the math doesn't allow it */
  function strikes(op, h) {
    let to = null;
    if (op === "half") to = h % 2 === 0 ? h / 2 : null;
    else if (op === "third") to = h % 3 === 0 ? h / 3 : null;
    else if (op === "flip") to = flipN(h);
    else if (op === "trim") to = h - (h % 10);
    else if (op === "root") to = isSquare(h) ? Math.sqrt(h) : null;
    return to !== null && to < h ? to : null;
  }

  /* in a siege a number hits once, hard, when it gets through the wall */
  const breachHit = (run, e) => {
    if (e.sb === "colossus") return run.hp;   /* nothing walks that off */
    const hit = (4 + 4 * digits(e.v) + Math.floor(2.5 * run.act) + (has(run, "spring") ? 1 : 0)) * (e.ram ? 2 : 1);
    return e.kind === "runner" ? Math.ceil(hit * 2 / 3) : hit;
  };
  const bite = (run, e) => (e.down || intent(run, e) ? 0 : run.mode === "siege" ? breachHit(run, e) : loud(run, e) * (1 + rush(run) + digits(e.v) + run.act - (e.guard ? 1 : 0) + (e.elite ? 1 : 0) + (has(run, "spring") ? 1 : 0) + (run.pressure >= 4 ? 1 : 0) + (e.ops ? run.act : 0)));
  const incoming = run => (run.mode === "siege" ? breaching(run) : run.fight.enemies).reduce((s, e) => s + bite(run, e), 0);
  /* Does the boss put half its shield back when this turn ends? Shown on the board beforehand. */
  const raises = run => !!run.fight && run.fight.turn % 3 === 0;

  const height = e => e.v + (e.shield || 0);

  const FIB = [1, 1, 2, 3, 5, 8, 13];
  const fibNext = e => FIB[e.fib || 0] || 0;

  function newTurn(run) {
    const f = run.fight;
    f.discard.push(...f.hand); f.hand = [];
    draw(run, (has(run, "pockets") ? 6 : 5) - (f.enemies.some(e => e.boss === "magpie") ? 1 : 0));
    /* a hand with no minus card at all can leave nothing to do, so trade one in */
    const minus = id => /^s\d/.test(id);
    if (!f.hand.some(minus)) {
      const src = f.draw.some(minus) ? f.draw : f.discard, i = src.findIndex(minus);
      if (i >= 0 && f.hand.length) { const [m] = src.splice(i, 1); src.push(f.hand.pop()); f.hand.push(m); }
    }
    const saved = has(run, "piggy") && f.turn > 1 ? Math.min(2, f.energy) : 0;
    f.energy = 3 + saved + (has(run, "spring") ? 1 : 0) + (f.turn === 1 && has(run, "warmup") ? 1 : 0);
    f.block = has(run, "shield") ? 3 : 0;
    f.combo = 0; f.last = null;
    f.used = { plays: 0, bead: false, square: false, spark: 0, fork: false, jab: false, struck: false, divide: false, kinds: [], jabbed: [] };
    f.enemies.forEach(e => { if (e.low === undefined) e.low = height(e); });
    f.enemies.forEach(e => { if (e.trait === "shell") e.shell = true; });
  }

  const foe = (run, v, more) => Object.assign({ uid: run.uid++, v: Math.max(1, v) }, more);
  const sized = (run, v) => Math.round(v * (run.pressure >= 1 ? 1.1 : 1));

  const FIGHT_OPS = [["half", "trim"], ["half", "flip", "trim"], ["third", "flip", "root", "half"]];
  const BOSS_OPS = [[null, "half"], [null, "flip", null, "half"], [null, "third", null, "flip"]];
  const RANGES = [[[7, 16], [10, 26], [12, 36]], [[18, 50], [24, 72], [32, 96]], [[36, 90], [48, 130], [60, 180]]];
  function makeEnemies(run, type, row) {
    if (type === "boss") {
      const b = BOSSES[run.bosses[run.act]];
      /* a life never starts on a number one card can finish: no multiple of 7, nothing like 80 */
      const soft = n => n % 7 === 0 || (n >= 10 && Number(String(n).slice(1)) === 0);
      const big = v => { let n = Math.round(sized(run, v) * (run.pressure >= 6 ? 1.1 : 1)); while (soft(n)) n++; return n; };
      const [first, ...rest] = b.lives.map(big), shield = big(b.shield);
      /* the Twins are two numbers side by side; other bosses keep their later numbers as extra lives */
      const list = b.twins
        ? [first, ...rest].map(v => foe(run, v, { boss: run.bosses[run.act], shield, shieldMax: shield, next: [] }))
        : [foe(run, first, { boss: run.bosses[run.act], shield, shieldMax: shield, next: rest })];
      /* a boss does math every other turn, harder kinds on later lines */
      list[0].ops = BOSS_OPS[run.act].slice();
      b.guards.forEach(v => list.push(foe(run, sized(run, v + int(run, -2, 2)), { guard: true })));
      return list;
    }
    const tier = row < 2 ? 0 : row < 4 ? 1 : 2, [lo, hi] = RANGES[run.act][tier];
    const count = run.act === 0 ? (tier === 2 ? int(run, 2, 3) : 2) : run.act === 1 ? int(run, 2, 3) : 3;
    const list = Array.from({ length: count }, () => foe(run, sized(run, int(run, lo, hi))));
    if (type === "elite") {
      list.length = Math.min(list.length, 2);
      list[0].v = sized(run, Math.round(hi * 1.6));
      list[0].elite = true;
      list[0].trait = pick(run, ["grow", "shell", "thorns"]);
    } else if (run.act > 0 && rand(run) < 0.35) list[0].trait = pick(run, ["grow", "shell"]);
    /* tough numbers always attack with math; ordinary ones now and then, never in the first stops */
    if (type === "elite" || (row >= 2 || run.act > 0) && rand(run) < [0.3, 0.4, 0.5][run.act]) {
      const op = pick(run, FIGHT_OPS[run.act]);
      list[list.length - 1].ops = type === "elite" ? [op, null] : [null, op];
    }
    return list;
  }

  function startFight(run, type, row) {
    const f = { type, enemies: [], draw: [], discard: [], spent: [], hand: [], turn: 1, energy: 3, block: 0, combo: 0, last: null, used: {} };
    run.fight = f; run.phase = "fight";
    f.enemies = makeEnemies(run, type, row);
    if (has(run, "cleaver")) {
      const big = f.enemies.reduce((a, b) => (b.v > a.v ? b : a));
      if (big.shield) big.shield = Math.floor(big.shield / 2);
      else big.v = Math.max(1, Math.floor(big.v / 2));
    }
    f.draw = shuffle(run, run.deck.slice());
    if (has(run, "lunch")) run.hp = Math.min(run.maxHp, run.hp + 3);
    f.startHp = run.hp; f.healed = 0;
    newTurn(run);
  }

  /* ---------- siege: numbers march down three columns toward the wall ---------- */
  const SIEGE = { lanes: 3, rows: 6, waves: 9 };
  /* how many rows a number steps down when this turn ends */
  function pace(run, e) {
    const f = run.fight;
    if (e.sb === "colossus") return f.turn % 3 === 0 ? 1 : 0;
    if (e.ram && f.turn % 2 === 0) return 0;
    let n = e.kind === "runner" ? 2 : 1;
    if (f.twist === "uneven") {
      if (e.lane === f.mud && f.turn % 2 === 0) return 0;
      if (e.lane === f.slope) n *= 2;
    }
    return n;
  }
  /* the numbers that will reach the wall when this turn ends, found by walking a copy */
  const breaching = run => { const copy = clone(run); return advance(copy, []).map(e => run.fight.enemies.find(o => o.uid === e.uid)).filter(Boolean); };
  const occupied = (f, lane, row) => f.enemies.some(e => e.lane === lane && e.row === row);
  /* where a split-off number can stand: behind in its own column first, then beside it */
  function freeCell(run, e) {
    const f = run.fight;
    for (const lane of [e.lane, 0, 1, 2].filter((l, i, a) => a.indexOf(l) === i)) {
      for (let row = lane === e.lane ? e.row - 1 : e.row; row >= 0; row--) if (!occupied(f, lane, row)) return { lane, row };
    }
    return null;
  }
  /* the numbers in a column that have room to step back, top one first */
  function movable(run, lane) {
    let floor = -1;
    return run.fight.enemies.filter(e => e.lane === lane).sort((a, b) => a.row - b.row).filter(e => {
      const moves = e.row - 1 > floor;
      floor = moves ? e.row - 1 : e.row;
      return moves;
    });
  }
  /* What each of the nine waves brings. It comes from the run's seed alone, so it can be shown before it arrives. */
  function siegePlan(run) {
    const r = { rng: hash(run.seed + ":siege") };
    const [a, b] = shuffle(r, ["runner", "hopper"]), [c, d] = shuffle(r, ["splitter", "captain"]), [e, g] = shuffle(r, ["drummer", "mirror"]);
    const tw = shuffle(r, ["marks", "uneven", "wind", "swarm"]);
    const boss = slot => pick(r, Object.keys(SIEGE_BOSSES).filter(k => SIEGE_BOSSES[k].slot === slot));
    return [
      { kinds: [] },
      { kinds: [a] },
      { kinds: [a], boss: boss(0) },
      { kinds: [c], twist: tw[0] },
      { kinds: [b], twist: tw[1] },
      { kinds: [c], boss: boss(1) },
      { kinds: [e, d], twist: tw[2] },
      { kinds: [g, a], twist: tw[3] },
      { kinds: [d, e], boss: boss(2) }
    ];
  }
  /* a number one card can't finish, so a boss never falls to the first thing you play */
  const sturdy = n => { while (n % 7 === 0 || (n >= 10 && Number(String(n).slice(1)) === 0)) n++; return n; };
  function siegeBoss(run, key, hi, mul) {
    const act = run.act, big = v => sturdy(Math.round(v * mul)), shield = 10 + 12 * act;
    const e = { sb: key, v: big(hi * 1.6), shield, shieldMax: shield, ram: true };
    if (key === "tower") e.v = big(hi * 1.4);
    if (key === "drumlord") e.v = big(hi * 1.2);
    if (key === "glass") e.v = sturdy(int(run, 105, 138));
    if (key === "king") Object.assign(e, { v: sturdy(int(run, 118, 140)), next: [sturdy(int(run, 88, 104)), sturdy(int(run, 62, 80))], shield: 30, shieldMax: 30 });
    if (key === "colossus") Object.assign(e, { v: sturdy(int(run, 250, 330)), next: [sturdy(int(run, 160, 220))], shield: 40, shieldMax: 40, ram: false });
    /* no siege boss goes down in one life */
    if (!e.next) e.next = [sturdy(Math.round(e.v * .6))];
    return e;
  }
  function siegeWave(run) {
    const act = Math.floor(run.wave / 3), step = run.wave % 3, [lo, hi] = RANGES[act][step], mul = [1, 1.15, 1.25][act];
    const plan = siegePlan(run)[run.wave], swarm = plan.twist === "swarm";
    const list = Array.from({ length: [6, 6, 7][step] + act + (swarm ? 4 : 0) - (plan.boss ? 1 : 0) }, () => ({ v: Math.round(int(run, lo, hi) * mul * (swarm ? .6 : 1)) }));
    const plain = shuffle(run, list.slice());
    plan.kinds.forEach(kind => {
      for (let i = 0; i < (plan.kinds.length > 1 || plan.boss ? 2 : 3) && plain.length; i++) {
        const e = plain.pop();
        e.kind = kind;
        if (kind === "runner") e.v = Math.max(3, Math.round(e.v * .6));
        if (kind === "drummer" || kind === "captain") e.v = Math.max(3, Math.round(e.v * .75));
      }
    });
    if (run.wave > 0) for (let i = 0; i < (act ? 2 : 1) && plain.length; i++) plain.pop().ops = [pick(run, FIGHT_OPS[act])];
    if (act > 0 && plain.length) plain.pop().trait = pick(run, act > 1 ? ["grow", "shell", "thorns"] : ["grow", "shell"]);
    if (plan.boss) list.splice(plan.boss === "colossus" ? 0 : int(run, 2, 3), 0, siegeBoss(run, plan.boss, hi, mul));
    return list;
  }
  /* send numbers onto the top row */
  function spawn(run, count, events) {
    const f = run.fight, open = shuffle(run, [0, 1, 2].filter(l => !occupied(f, l, 0)));
    for (let i = 0; i < count && f.queue.length && open.length; i++) {
      const next = f.queue.shift(), e = foe(run, next.v, Object.assign({}, next, { lane: open.pop(), row: 0 }));
      if (e.trait === "shell") e.shell = true;
      e.low = height(e);
      f.enemies.push(e);
      if (events) events.push({ type: "born", uid: e.uid });
    }
  }
  function startWave(run) {
    const f = { type: "siege", enemies: [], queue: [], draw: [], discard: [], spent: [], hand: [], turn: 1, energy: 3, block: 0, combo: 0, last: null, used: {} };
    run.act = Math.floor(run.wave / 3); run.fight = f; run.phase = "fight";
    f.queue = siegeWave(run);
    const plan = siegePlan(run)[run.wave];
    f.twist = plan.twist || null;
    if (f.twist === "marks") {
      const rows = shuffle(run, [2, 3, 4]), ops = shuffle(run, ["−6", "÷2", "+6"]);
      f.marks = [0, 1, 2].map(lane => ({ lane, row: rows[lane], op: ops[lane] }));
    }
    if (f.twist === "uneven") [f.slope, f.mud] = shuffle(run, [0, 1, 2]);
    if (has(run, "cleaver")) {
      const big = f.queue.reduce((a, b) => (b.v > a.v ? b : a));
      if (big.shield) big.shield = Math.floor(big.shield / 2);
      else big.v = Math.max(1, Math.floor(big.v / 2));
    }
    f.draw = shuffle(run, run.deck.slice());
    if (has(run, "lunch")) run.hp = Math.min(run.maxHp, run.hp + 3);
    f.startHp = run.hp; f.healed = 0;
    spawn(run, run.act ? 3 : 2);
    newTurn(run);
  }
  /* a marked square does its math to a number that steps onto it */
  function mark(run, e, events) {
    const m = (run.fight.marks || []).find(m => m.lane === e.lane && m.row === e.row);
    if (!m || guarded(run, e)) return;
    const to = m.op === "−6" ? Math.max(0, e.v - 6) : m.op === "÷2" ? (e.v % 2 ? e.v : e.v / 2) : Math.min(9999, e.v + 6);
    if (to === e.v) return;
    events.push({ type: "mark", uid: e.uid, op: m.op });
    if (to < e.v) lower(run, e, to, events, "mark");
    else { events.push({ type: "change", uid: e.uid, from: e.v, to, why: "mark" }); e.v = to; }
  }
  /* turns its digits around when that makes it bigger, never to the same number twice */
  function turnUp(run, e, events) {
    const to = flipN(e.v);
    if (to <= e.v || to > 9999 || (e.held || []).includes(to)) return;
    e.held = (e.held || []).concat(to);
    events.push({ type: "change", uid: e.uid, from: e.v, to, why: "boss" });
    e.v = to;
    erase(run, e, events);
  }
  /* everything steps down, the front ones first; returns what reaches the wall */
  function advance(run, events) {
    const f = run.fight, through = [];
    const there = (lane, row) => f.enemies.some(o => o.lane === lane && o.row === row && o.v > 0 && !through.includes(o));
    f.enemies.slice().sort((a, b) => b.row - a.row || a.lane - b.lane).forEach(e => {
      let stepped = false;
      for (let i = 0, n = pace(run, e); i < n && e.v > 0; i++) {
        if (e.row + 1 >= SIEGE.rows) { through.push(e); return; }
        if (there(e.lane, e.row + 1)) break;
        e.row++; stepped = true;
        mark(run, e, events);
      }
      if (!stepped || e.v <= 0) return;
      if (e.kind === "hopper" && !there((e.lane + 1) % 3, e.row)) { e.lane = (e.lane + 1) % 3; mark(run, e, events); }
      if (e.kind === "mirror") turnUp(run, e, events);
    });
    /* the whole board shifts at once, so nobody ends up sharing a square */
    if (f.twist === "wind" && f.turn % 2 === 0) { f.enemies.forEach(e => { if (!through.includes(e)) e.lane = (e.lane + 1) % 3; }); events.push({ type: "wind" }); }
    return through;
  }
  /* what numbers do on their own once they've moved: split, drum, send soldiers, grow */
  function stir(run, events) {
    const f = run.fight;
    f.enemies.slice().forEach(e => {
      if (e.kind !== "splitter" || e.row < 3 || e.v < 2) return;
      const cell = [1, 2].map(k => ({ lane: (e.lane + k) % 3, row: e.row })).find(c => !occupied(f, c.lane, c.row)) || freeCell(run, e);
      if (!cell) return;
      const half = Math.floor(e.v / 2), rest = e.v - half;
      delete e.kind;
      events.push({ type: "change", uid: e.uid, from: e.v, to: half, why: "boss" });
      e.v = half;
      const other = foe(run, rest, cell);
      other.low = height(other);
      f.enemies.push(other);
      events.push({ type: "born", uid: other.uid }, { type: "note", text: "It splits" });
    });
    const drums = f.enemies.filter(e => e.v > 0 && (e.kind === "drummer" || e.sb === "drumlord"));
    if (drums.length) f.enemies.forEach(e => {
      const add = drums.reduce((s, d) => s + (d === e ? 0 : d.sb ? 3 : 2), 0);
      if (!add || e.v <= 0 || e.v + add > 9999) return;
      events.push({ type: "change", uid: e.uid, from: e.v, to: e.v + add, why: "boss" });
      e.v += add;
      erase(run, e, events);
    });
    f.enemies.slice().forEach(e => {
      if (e.v <= 0) return;
      if (e.sb === "glass") turnUp(run, e, events);
      if (e.sb === "tower" && f.turn % 2 === 0 && (e.sent || 0) < 3) {
        const lane = [1, 2].map(k => (e.lane + k) % 3).find(l => !occupied(f, l, e.row));
        if (lane !== undefined) {
          const soldier = foe(run, int(run, 8, 16), { lane, row: e.row });
          soldier.low = height(soldier);
          f.enemies.push(soldier); e.sent = (e.sent || 0) + 1;
          events.push({ type: "born", uid: soldier.uid });
        }
      }
      if (e.trait === "grow" && (e.grown || 0) < 5) { events.push({ type: "change", uid: e.uid, from: e.v, to: e.v + 3, why: "boss" }); e.v += 3; e.grown = (e.grown || 0) + 1; erase(run, e, events); }
    });
  }
  /* the end of a siege turn: everything steps down, and what reaches the wall does its damage and is gone */
  function march(prev) {
    const run = clone(prev), f = run.fight, events = [];
    if (run.phase !== "fight") return { run, events };
    f.enemies.forEach(e => {
      if (has(run, "dust") && e.v <= 2) lower(run, e, 0, events, "relic");
      else if (has(run, "seven") && e.v % 10 === 7) lower(run, e, e.v - 7, events, "relic");
    });
    sweepDead(run, events);
    const through = advance(run, events);
    through.sort((a, b) => a.lane - b.lane);
    through.forEach(e => {
      events.push({ type: "breach", uid: e.uid, sb: e.sb });
      const op = intent(run, e);
      if (!op) return;
      const to = strikes(op, run.hp);
      if (to === null) events.push({ type: "fizzle", uid: e.uid, op, at: run.hp });
      else { events.push({ type: "math", uid: e.uid, op, from: run.hp, to }); run.hp = to; }
    });
    const raw = through.reduce((s, e) => s + bite(run, e), 0), dmg = Math.max(0, raw - f.block);
    f.enemies = f.enemies.filter(e => !through.includes(e));
    /* no block stops the Colossus */
    const lost = through.some(e => e.sb === "colossus");
    run.hp = lost ? 0 : Math.max(0, run.hp - dmg);
    if (raw) events.push({ type: dmg || lost ? "hurt" : "blocked", amount: lost ? raw : dmg });
    if (run.hp <= 0) { die(run, events); if (run.phase !== "fight") return { run, events }; }
    sweepDead(run, events);
    stir(run, events);
    sweepDead(run, events);
    if (!f.enemies.length && !f.queue.length) { win(run, events); return { run, events }; }
    spawn(run, !f.enemies.length || f.turn % [5, 3, 3][run.act] === 0 || (f.twist === "swarm" && f.turn % 2 === 0) ? 2 : 1, events);
    f.turn++;
    newTurn(run);
    return { run, events };
  }
  const REPAIR = 18;   /* what patching the wall gives back */
  /* a card or two from the usual pool, and always one that only a siege has */
  function siegeOffers(run) {
    const out = cardOffers(run, 2, 0.1), own = Object.keys(CARDS).filter(id => CARDS[id].siege);
    out.push(pick(run, own.filter(id => !out.includes(id))));
    return out;
  }

  /* A shield takes the whole of whatever would come off the number, until it runs out. The math itself never changes. */
  const palindrome = n => n >= 10 && flipN(n) === n;
  function soak(run, e, to, events) {
    if (!(e.shield > 0) || to >= e.v) return false;
    if (has(run, "shard") && palindrome(to)) {
      events.push({ type: "shield", uid: e.uid, taken: e.shield, left: 0 }, { type: "note", text: "Shield shattered" });
      e.shield = 0;
      return false;
    }
    const taken = Math.min(e.shield, (e.v - to) * (has(run, "chisel") ? 2 : 1));
    e.shield -= taken;
    events.push({ type: "shield", uid: e.uid, taken, left: e.shield });
    return true;
  }
  /* Anything that takes from a number without being aimed at it goes through here: relics and crossfire. */
  function lower(run, e, to, events, why) {
    if (guarded(run, e) || to === e.v || soak(run, e, to, events)) return;
    events.push({ type: "change", uid: e.uid, from: e.v, to, why });
    e.v = to;
    erase(run, e, events);
  }
  /* The zero eraser works however a number got there. */
  function erase(run, e, events) {
    if (!has(run, "eraser") || e.v < 10 || e.v % 10 !== 0) return;
    const short = stripZeros(e.v);
    events.push({ type: "change", uid: e.uid, from: e.v, to: short, why: "eraser" }, { type: "note", text: "Zeros erased" });
    e.v = short;
  }
  /* A boss with lives left stands up again as a new number, behind a fresh shield. */
  function revive(run, e, events) {
    const f = run.fight;
    e.v = e.next.shift();
    e.shield = e.shieldMax;
    e.raised = 0; e.held = []; e.fib = 0; e.low = height(e);
    events.push({ type: "revive", uid: e.uid, v: e.v, left: e.next.length + 1 });
    if (run.mode === "siege") {
      const lane = [e.lane, (e.lane + 1) % 3, (e.lane + 2) % 3].find(l => !f.enemies.some(o => o !== e && o.lane === l && o.row === 0));
      if (lane !== undefined) { e.lane = lane; e.row = 0; }
    }
    if (run.mode !== "siege" && run.act > 0 && f.enemies.length < MAX_FOES && !f.enemies.some(o => o.guard)) {
      const g = foe(run, int(run, 9, 16) * run.act, { guard: true });
      f.enemies.push(g);
      events.push({ type: "born", uid: g.uid });
    }
  }

  /* Zeroed numbers leave; a domino can knock over more. */
  function sweepDead(run, events) {
    const f = run.fight;
    for (;;) {
      const fallen = f.enemies.filter(e => e.v <= 0 && e.next && e.next.length);
      /* a Twin that falls alone lies there until the turn ends */
      const standing = f.enemies.some(e => e.boss === "twins" && e.v > 0);
      const downed = standing ? f.enemies.filter(e => e.boss === "twins" && e.v <= 0 && !e.down) : [];
      downed.forEach(e => { e.down = true; e.shield = 0; events.push({ type: "down", uid: e.uid }); });
      const dead = f.enemies.filter(e => e.v <= 0 && !(e.next && e.next.length) && !(e.boss === "twins" && standing));
      fallen.forEach(e => revive(run, e, events));
      if (!dead.length && !fallen.length && !downed.length) return;
      f.enemies = f.enemies.filter(e => e.v > 0 || (e.boss === "twins" && standing));
      dead.forEach(e => {
        events.push({ type: "kill", uid: e.uid, boss: e.boss || e.sb });
        if (e.sb) run.stats.siegeBosses = (run.stats.siegeBosses || []).concat(e.sb);
        run.stats.kills++;
      });
      /* a Twin that was already down has been counted */
      const zeros = dead.filter(e => !e.down).concat(fallen, downed);
      if (has(run, "till")) run.coins += 3 * zeros.length;
      if (has(run, "carry")) { f.block += 3 * zeros.length; events.push({ type: "note", text: "Carried: +" + 3 * zeros.length + " block" }); }
      if (has(run, "entry")) { const n = draw(run, zeros.length); if (n) events.push({ type: "drew", amount: n }, { type: "note", text: "Double entry: +" + n }); }
      if (has(run, "domino")) zeros.forEach(z => f.enemies.forEach(e => { if (e !== z) lower(run, e, Math.max(0, e.v - 3), events, "domino"); }));
    }
  }

  function apply(run, e, id, events) {
    if (guarded(run, e) || e.down) return false;
    const f = run.fight;
    const eff = card(id).base === "echo" ? card(f.last) : card(id);
    if (e.shell && card(id).base !== "echo") { e.shell = false; events.push({ type: "shell", uid: e.uid }); return true; }
    let to = result(run, e, id);
    if (to === null) return false;
    if (e.shell) { e.shell = false; events.push({ type: "shell", uid: e.uid }); return true; }
    if (soak(run, e, to, events)) return true;
    const from = e.v;
    if (eff.base === "split") {
      const rest = Number(String(from).slice(1));
      if (rest > 0) { const n = foe(run, rest, run.mode === "siege" ? freeCell(run, e) : null); f.enemies.splice(f.enemies.indexOf(e) + 1, 0, n); events.push({ type: "born", uid: n.uid }); }
    }
    e.v = to;
    events.push({ type: "change", uid: e.uid, from, to });
    erase(run, e, events);
    if (has(run, "overflow") && eff.k !== undefined && minus(run, e, eff) > from) spill(run, e, minus(run, e, eff) - from, events);
    if (e.boss === "hydra" && eff.fam === "cut" && e.v > 0 && f.enemies.length < MAX_FOES) {
      const n = foe(run, e.v);
      f.enemies.splice(f.enemies.indexOf(e) + 1, 0, n);
      events.push({ type: "born", uid: n.uid }, { type: "note", text: "It splits" });
    }
    return true;
  }

  /* what a minus card had left over comes off the number to the right, or the left */
  function spill(run, e, amount, events) {
    const f = run.fight, i = f.enemies.indexOf(e), open = o => o && o.v > 0 && !guarded(run, o);
    const next = f.enemies.slice(i + 1).find(open) || f.enemies.slice(0, i).reverse().find(open);
    if (!next) return;
    events.push({ type: "note", text: "Overflow −" + amount });
    lower(run, next, Math.max(0, next.v - amount), events, "spill");
  }

  const ME = 0;          /* stands for you where a card asks which number */
  const GIVEBACK = 6;    /* the most health cards can return in one fight */
  /* Never to zero by your own hand, and no healing past the start of the fight or the fight's allowance. */
  function setHealth(run, to, events) {
    const f = run.fight;
    if (to < 1 || (to > run.hp && (to > (f.startHp || run.maxHp) || to - run.hp > GIVEBACK - (f.healed || 0)))) return false;
    events.push({ type: "self", from: run.hp, to });
    if (to > run.hp) f.healed = (f.healed || 0) + to - run.hp;
    run.hp = to;
    return true;
  }
  const tick = (run, events) => run.fight.enemies.forEach(e => {
    if (e.boss === "odometer" && e.v > 0) { events.push({ type: "change", uid: e.uid, from: e.v, to: e.v + 3, why: "boss" }); e.v += 3; }
  });

  /* a one-number card played on you: your health is the number */
  function playSelf(prev, idx) {
    const run = clone(prev), f = run.fight, events = [];
    if (run.phase !== "fight" || !f || f.hand[idx] === undefined) return null;
    const id = f.hand[idx], c = card(id), price = cost(run, id), eff = c.base === "echo" && f.last ? card(f.last) : c;
    if (price > f.energy || audited(run, id) || (c.base === "echo" && (!f.last || eff.once))) return null;
    let to, rest = 0;
    /* split: you keep the first digit, and the other part stands in front of you as block */
    if (eff.base === "split") { to = run.hp < 10 ? null : Number(String(run.hp)[0]); rest = run.hp < 10 ? 0 : Number(String(run.hp).slice(1)); }
    else to = result(run, { uid: ME, v: run.hp }, id);
    if (to === null || !setHealth(run, to, events)) return null;
    if (rest) { f.block += rest; events.push({ type: "block", amount: rest }); }
    f.hand.splice(idx, 1);
    f.energy -= price;
    if (price === 0 && c.cost > 0) events.push({ type: "free" });
    (c.once ? f.spent : f.discard).push(id);
    if (has(run, "bead") && !f.used.bead && isSum(eff)) f.used.bead = true;
    if (has(run, "longdiv") && isDivide(eff)) f.used.divide = true;
    f.used.kinds = (f.used.kinds || []).concat(c.base);
    f.used.plays++;
    run.stats.plays++;
    if (c.kind === "one" && c.base !== "echo") f.last = id;
    /* the Odometer counts every card, wherever it lands. No streak and no score for changing only yourself. */
    tick(run, events);
    return { run, events };
  }

  /* What playing this card on you would leave your health at, or null when it can't be.
     A two-number card takes the other number's uid. Block and draw cards leave it alone. */
  function selfResult(run, idx, uid) {
    const f = run.fight;
    if (run.phase !== "fight" || !f || f.hand[idx] === undefined) return null;
    const two = card(f.hand[idx]).kind === "two";
    if (two !== (uid !== undefined)) return null;
    const res = two ? play(run, idx, ME, uid) : play(run, idx, ME);
    if (!res) return null;
    const me = res.events.find(e => e.type === "self"), bitten = res.events.find(e => e.type === "hurt");
    return (me ? me.to : run.hp) - (bitten ? bitten.amount : 0);
  }
  /* the numbers a two-number card could pair with you */
  const selfPairs = (run, idx) => (run.fight ? run.fight.enemies.filter(e => selfResult(run, idx, e.uid) !== null).map(e => e.uid) : []);
  const canSelf = (run, idx) => !!run.fight && run.fight.hand[idx] !== undefined && (card(run.fight.hand[idx]).kind === "two" ? selfPairs(run, idx).length > 0 : selfResult(run, idx) !== null);

  /* Play the card in slot idx. Returns { run, events }, or null when the move isn't allowed. */
  function play(prev, idx, uid, uid2) {
    const mine = uid === ME || uid2 === ME, held = prev.fight && prev.fight.hand[idx];
    const holds = mine && held !== undefined ? card(held).kind : null;
    if (holds === "one" || holds === "lane") return playSelf(prev, idx);
    if (holds === "push") return null;
    const run = clone(prev), f = run.fight;
    if (run.phase !== "fight" || !f || f.hand[idx] === undefined) return null;
    const id = f.hand[idx], c = card(id), price = cost(run, id), events = [];
    if (price > f.energy || audited(run, id)) return null;
    const target = f.enemies.find(e => e.uid === uid);
    const eff = c.base === "echo" && f.last ? card(f.last) : c;
    const touched = [], aimed = [];
    /* a pair with you in it is never struck twice */
    const forked = has(run, "fork") && !f.used.fork && c.kind !== "self" && c.kind !== "push" && !(mine && c.kind === "two");
    const again = () => events.push({ type: "note", text: "Strikes twice" });

    f.hand.splice(idx, 1);   /* out of the hand before any draw it causes */

    if (c.kind === "self") {
      if (c.base === "guard") { const n = (c.up ? 9 : 6) + (has(run, "tray") ? 3 : 0); f.block += n; events.push({ type: "block", amount: n }); }
      else { const n = draw(run, c.up ? 3 : 2); events.push({ type: "drew", amount: n }); }
    } else if (c.kind === "two" && mine) {
      const other = f.enemies.find(e => e.uid === (uid === ME ? uid2 : uid));
      if (!other || guarded(run, other) || other.down) return null;
      const me = { uid: ME, v: run.hp }, to = pair(me, other, c);
      /* against you, the sword only ever takes from you: your health is never a weapon */
      if (!to || (c.base === "collide" && me.v <= other.v)) return null;
      if (!setHealth(run, to[0], events)) return null;
      aimed.push(other);
      if (other.shell) { other.shell = false; events.push({ type: "shell", uid: other.uid }); }
      else lower(run, other, to[1], events);
      touched.push(other);
    } else if (c.kind === "two") {
      const other = f.enemies.find(e => e.uid === uid2);
      if (!target || !other || target === other || guarded(run, target) || guarded(run, other) || target.down || other.down) return null;
      const shelled = (target.shell || other.shell) && !target.boss && !other.boss;
      if (!pair(target, other, c) && !shelled) return null;
      aimed.push(target, other);
      /* a shell takes the card's first hit, whatever the card */
      const strike = (e, to) => { if (e.shell) { e.shell = false; events.push({ type: "shell", uid: e.uid }); } else lower(run, e, to, events); };
      const clash = () => {
        if (target.v <= 0 || other.v <= 0) return false;
        const to = pair(target, other, c) || [target.v, other.v];
        [target, other].forEach((e, i) => { if (to[i] !== e.v || e.shell) { strike(e, to[i]); touched.push(e); } });
        return true;
      };
      clash();
      if (forked && target.v > 0 && other.v > 0 && pair(target, other, c)) { clash(); again(); }
    } else if (c.kind === "push") {
      const column = target ? movable(run, target.lane) : [];
      if (!column.length) return null;
      column.forEach(e => { e.row--; });
      events.push({ type: "push", lane: target.lane });
    } else if (c.kind === "lane") {
      if (!target) return null;
      const column = () => f.enemies.filter(e => e.lane === target.lane).forEach(e => { if (e.v > 0 && (e.shell || result(run, e, id) !== null) && apply(run, e, id, events)) { touched.push(e); aimed.push(e); } });
      column();
      if (!events.length) return null;
      if (forked) { again(); column(); }
    } else if (c.kind === "all") {
      /* "all numbers" includes yours when you tap your heart */
      if (mine) {
        const to = c.base === "sweep" ? run.hp - ((c.up ? 3 : 2) + (has(run, "whetstone") ? 1 : 0)) : result(run, { uid: ME, v: run.hp }, id);
        if (to === null || !setHealth(run, to, events)) return null;
      }
      const sweep = () => f.enemies.slice().forEach(e => { if (e.v > 0 && result(run, e, id) !== null && apply(run, e, id, events)) { touched.push(e); aimed.push(e); } });
      sweep();
      if (!events.length) return null;
      if (forked) { again(); sweep(); }
    } else {
      if (!target || !apply(run, target, id, events)) return null;
      touched.push(target); aimed.push(target);
      if (forked && target.v > 0 && apply(run, target, id, events)) again();
    }
    if (c.kind !== "self" && c.kind !== "push" && !(mine && c.kind === "two")) f.used.fork = true;

    f.energy -= price;
    if (price === 0 && c.cost > 0) events.push({ type: "free" });
    (c.once ? f.spent : f.discard).push(id);
    if (has(run, "bead") && !f.used.bead && isSum(eff)) f.used.bead = true;
    if (has(run, "longdiv") && isDivide(eff)) f.used.divide = true;
    f.used.kinds = (f.used.kinds || []).concat(c.base);
    f.used.plays++;
    run.stats.plays++;
    if (c.base !== "echo" && c.kind === "one") f.last = id;

    /* thorns bite back once per card, and block takes the bite first */
    if (aimed.some(e => e.trait === "thorns")) {
      const stopped = Math.min(f.block, 2), taken = 2 - stopped;
      f.block -= stopped;
      run.hp = Math.max(0, run.hp - taken);
      events.push(taken ? { type: "hurt", amount: taken } : { type: "blocked", amount: 0 });
    }
    if (mine && run.hp <= 0) return null;   /* thorns can't finish what you started on yourself */
    /* a pair that only changed you earns no streak and no score */
    if (mine && c.kind !== "self" && !events.some(v => v.type === "change" || v.type === "shell")) { tick(run, events); return { run, events }; }

    /* only a number that actually moved has landed anywhere */
    const moved = [...new Set(touched)].filter(e => events.some(v => v.type === "change" && v.uid === e.uid));
    landed(run, moved, events);
    if (has(run, "glass")) {
      moved.forEach(e => {
        if (e.v <= 0) return;
        const twin = f.enemies.find(o => o !== e && o.v === e.v && !o.boss && !o.sb);
        if (twin && !e.boss && !e.sb && !guarded(run, e) && !guarded(run, twin)) { [e, twin].forEach(o => lower(run, o, 0, events)); events.push({ type: "note", text: "Matched" }); }
      });
    }
    tick(run, events);

    f.combo++;
    run.stats.best = Math.max(run.stats.best, f.combo);
    settle(run, events, f.combo);
    if (events.some(e => e.type === "kill" || e.type === "revive")) f.used.struck = true;
    return { run, events };
  }

  function landed(run, list, events) {
    const f = run.fight;
    list.forEach(e => {
      if (e.v <= 0) return;
      if (has(run, "square") && !f.used.square && e.v >= 4 && isSquare(e.v)) { f.used.square = true; f.energy++; events.push({ type: "note", text: "Square: 1 play back" }); }
      if (has(run, "spark") && f.used.spark < 2 && isPrime(e.v) && draw(run, 1)) { f.used.spark++; events.push({ type: "note", text: "Prime: +1 card" }); }
    });
  }

  /* after anything you do: count it, clear the zeros, and see whether the fight is over */
  function settle(run, events, times) {
    const f = run.fight;
    const zeroed = f.enemies.filter(e => e.v <= 0 && !e.down).length;
    const cut = events.reduce((s, e) => s + (e.type === "change" ? Math.max(0, e.from - e.to) : e.type === "shield" ? e.taken : 0), 0);
    sweepDead(run, events);
    if (zeroed >= 2 && has(run, "medal")) { f.energy++; events.push({ type: "note", text: "Tally: 1 play back" }); }
    const base = 10 + cut, bonus = 100 * zeroed;
    const points = (base + bonus) * times;
    run.score += points;
    events.push({ type: "score", points, base, bonus, combo: times });
    if (run.hp <= 0) die(run, events);
    else if (!f.enemies.length) { if (f.queue && f.queue.length) spawn(run, 2, events); else win(run, events); }
  }

  /* ---------- the rescue −1 ----------
     Three turns in a row in which your cards got nothing lower than it had been, and a free −1 turns up, once a turn,
     until your own cards get somewhere again. It isn't a card: relics, the streak, the Odometer and thorns ignore it. */
  const STUCK = 3;
  /* a siege can't stick: everything reaches the wall in the end */
  const rescue = run => !!run.fight && run.tutorial === null && run.mode !== "siege" && (run.fight.stall || 0) >= STUCK;
  function jabTargets(run) {
    const f = run.fight;
    if (run.phase !== "fight" || !rescue(run)) return [];
    const open = f.enemies.filter(e => !guarded(run, e) && !e.down);
    if (!f.used.jab) return open.map(e => e.uid);
    /* one a turn, but the Twins have to fall together, so it may visit each of them */
    const done = f.used.jabbed || [];
    return done.length && f.enemies.some(e => done.includes(e.uid) && e.boss === "twins") ? open.filter(e => e.boss === "twins" && !done.includes(e.uid)).map(e => e.uid) : [];
  }
  function jab(prev, uid) {
    if (!jabTargets(prev).includes(uid)) return null;
    const run = clone(prev), f = run.fight, events = [], e = f.enemies.find(x => x.uid === uid);
    f.used.jab = true;
    f.used.jabbed = (f.used.jabbed || []).concat(uid);
    if (e.shell) { e.shell = false; events.push({ type: "shell", uid }); }
    else lower(run, e, Math.max(0, e.v - 1), events, "spare");
    /* the rescue's own cut is not your progress */
    e.low = Math.min(e.low === undefined ? height(e) : e.low, height(e));
    landed(run, events.some(v => v.type === "change") ? [e] : [], events);
    settle(run, events, Math.max(1, f.combo));
    return { run, events };
  }

  function die(run, events) {
    if (has(run, "fuse") && !run.fuseUsed) { run.fuseUsed = true; run.hp = 15; events.push({ type: "note", text: "The spare fuse holds" }); if (!run.fight.enemies.length && !(run.fight.queue && run.fight.queue.length) && run.mode !== "siege") win(run, events); return; }
    run.hp = 0; run.phase = "over"; run.won = false;
  }

  function endTurn(prev) {
    if (prev.mode === "siege") return march(prev);
    const run = clone(prev), f = run.fight, events = [];
    if (run.phase !== "fight") return { run, events };
    const progress = f.used.struck || f.enemies.some(e => height(e) < (e.low === undefined ? height(e) : e.low));
    f.enemies.forEach(e => { e.low = e.low === undefined ? height(e) : Math.min(e.low, height(e)); });
    f.stall = progress ? 0 : (f.stall || 0) + 1;
    f.enemies.forEach(e => {
      if (has(run, "dust") && e.v <= 2) lower(run, e, 0, events, "relic");
      else if (has(run, "seven") && e.v % 10 === 7) lower(run, e, e.v - 7, events, "relic");
    });
    sweepDead(run, events);
    if (!f.enemies.length) { win(run, events); return { run, events }; }

    f.enemies.forEach(e => {
      const op = intent(run, e);
      if (!op || run.hp <= 0) return;
      const to = strikes(op, run.hp);
      if (to === null) events.push({ type: "fizzle", uid: e.uid, op, at: run.hp });
      else { events.push({ type: "math", uid: e.uid, op, from: run.hp, to }); run.hp = to; }
    });
    const raw = incoming(run), dmg = Math.max(0, raw - f.block);
    run.hp = Math.max(0, run.hp - dmg);
    if (raw) events.push({ type: dmg ? "hurt" : "blocked", amount: dmg });
    if (run.hp <= 0) { die(run, events); if (run.phase === "over") return { run, events }; }

    f.enemies.forEach(e => {
      let to = e.v;
      const fresh = n => !(e.held || []).includes(n), keep = n => { e.held = (e.held || []).concat(n); return n; };
      if (e.trait === "grow" && (e.grown || 0) < 5) { to = e.v + 3; e.grown = (e.grown || 0) + 1; }
      if (e.boss === "warden" && f.turn % 2 === 0) { const p = nextPrime(e.v); if (p !== e.v && fresh(p)) to = keep(p); }
      if (e.boss === "clock") to = (e.v + 7) % 60;
      if (e.boss === "collatz") to = e.v % 2 === 0 ? e.v / 2 : 3 * e.v + 1 <= 999 ? 3 * e.v + 1 : e.v;
      if (e.boss === "fibonacci" && fibNext(e)) { to = e.v + fibNext(e); e.fib = (e.fib || 0) + 1; }
      if (e.boss === "mirror" && flipN(e.v) > e.v && fresh(flipN(e.v))) to = keep(flipN(e.v));
      if (to !== e.v) { events.push({ type: "change", uid: e.uid, from: e.v, to, why: "boss" }); e.v = to; erase(run, e, events); }
      if (e.boss && raises(run)) {
        /* half its size twice, then smaller each time, so a slow deck still gets through */
        const up = Math.floor(Math.min(e.shieldMax, e.v) / Math.pow(2, Math.max(1, e.raised || 0)));
        if (!e.down && e.shield < up) { e.shield = up; e.raised = (e.raised || 0) + 1; events.push({ type: "raise", uid: e.uid }); }
      }
    });
    /* a Twin left down stands up as a copy of the one still standing */
    const other = f.enemies.find(e => e.boss === "twins" && !e.down);
    f.enemies.forEach(e => {
      if (!e.down || !other) return;
      e.down = false; e.v = other.v; e.shield = other.shield; e.low = height(e);
      events.push({ type: "stand", uid: e.uid, v: e.v });
    });
    /* what a number did by itself isn't your progress */
    f.enemies.forEach(e => { if (!e.down) e.low = Math.min(e.low === undefined ? height(e) : e.low, height(e)); });
    sweepDead(run, events);
    if (!f.enemies.length) { win(run, events); return { run, events }; }
    f.turn++;
    newTurn(run);
    return { run, events };
  }

  /* ---------- rewards ---------- */
  const rarityOf = id => card(id).rarity;
  const POOL = ["s2", "s3", "s5", "s10", "a1", "a3", "x2", "d2", "d3", "d5", "rt", "flip", "behead", "chop", "rem7", "split", "echo", "collide", "sweep", "guard", "plan", "dsum", "gcd", "avg", "trim"];
  const LEAN = { halver: ["d2", "d3", "a1", "echo", "gcd"], squarer: ["rt", "a3", "x2", "s5", "avg"], surgeon: ["flip", "behead", "chop", "s10", "trim", "dsum"], collider: ["collide", "split", "sweep", "d2", "avg", "gcd"], gambler: ["rem7", "a3", "plan", "s5", "dsum"] };

  function cardOffers(run, n, rareBoost) {
    const out = [];
    for (let guard = 0; out.length < n && guard < 200; guard++) {
      const roll = rand(run);
      const want = roll < 0.08 + run.act * 0.04 + (rareBoost || 0) ? "rare" : roll < 0.45 + (rareBoost || 0) ? "uncommon" : "common";
      let from = POOL.filter(id => rarityOf(id) === want);
      if (!out.length && rand(run) < 0.7) from = LEAN[run.kit];
      let id = pick(run, from);
      if (rand(run) < run.act * 0.12) id += "+";
      if (!out.some(o => o.replace("+", "") === id.replace("+", ""))) out.push(id);
    }
    return out;
  }
  /* relics about coins, shops, short fights or neighbors have nothing to do in a siege */
  const NOT_IN_SIEGE = ["till", "ticket", "flask", "overflow"];
  function relicOffers(run, n, tier) {
    const usable = k => !has(run, k) && !(run.mode === "siege" && NOT_IN_SIEGE.includes(k));
    let left = Object.keys(RELICS).filter(k => usable(k) && (tier ? RELICS[k].tier === tier : RELICS[k].tier !== "boss"));
    if (left.length < n) left = Object.keys(RELICS).filter(usable);
    return shuffle(run, left).slice(0, n);
  }

  function win(run, events) {
    const f = run.fight;
    events.push({ type: "cleared" });
    run.stats.fights++;
    const points = 100 * (run.act + 1) * (f.type === "boss" ? 5 : f.type === "elite" ? 2 : 1);
    run.score += points;
    events.push({ type: "stage", points });
    if (has(run, "flask") && f.turn <= 3) run.hp = Math.min(run.maxHp, run.hp + 4);
    if (run.tutorial !== null) { run.phase = "lessondone"; return; }
    if (run.mode === "siege") {
      run.stats.waves = run.wave + 1;
      if (run.wave === SIEGE.waves - 1) { run.phase = "over"; run.won = true; run.score += run.hp * 20; return; }
      /* a breather after each wave, a bigger one after each boss */
      const before = run.hp, bossDown = run.wave % 3 === 2;
      run.hp = Math.min(run.maxHp, run.hp + (bossDown ? 30 : 6));
      /* a boss wave pays a relic on top; every wave then lets you take one more thing */
      const relics = bossDown ? relicOffers(run, 3, run.wave > 2 ? "rare" : "common") : [];
      run.reward = { siege: true, wave: run.wave, healed: run.hp - before, coins: 0, boss: false, relics,
        relic: relicOffers(run, 6, "common").find(k => !relics.includes(k)) || null, cards: siegeOffers(run) };
      run.phase = "reward";
      return;
    }
    const coins = f.type === "boss" ? 70 : f.type === "elite" ? int(run, 32, 40) : int(run, 14, 22);
    run.coins += coins;
    if (f.type === "boss") {
      run.stats.bosses.push(run.bosses[run.act]);
      if (run.act === ACTS - 1) { run.phase = "over"; run.won = true; run.score += run.hp * 20; return; }
      run.hp = run.maxHp;
      run.reward = { coins, boss: true, relics: relicOffers(run, 3, "boss"), cards: cardOffers(run, 3, 0.35) };
    } else {
      run.reward = { coins, boss: false, cards: cardOffers(run, 3), relics: f.type === "elite" ? relicOffers(run, 1) : [] };
    }
    run.phase = "reward";
  }

  /* ---------- the route ---------- */
  function makeMap(seed, act) {
    const r = { rng: hash(seed + ":map:" + act) };
    const rows = Array.from({ length: ROWS }, () => ({}));
    const edges = Array.from({ length: ROWS }, () => []);
    for (let p = 0; p < 4; p++) {
      let lane = p < 3 ? p : int(r, 0, 2);
      for (let y = 0; y < ROWS; y++) {
        rows[y][lane] = rows[y][lane] || { lane, next: [] };
        if (y === ROWS - 1) break;
        let to = Math.max(0, Math.min(2, lane + int(r, -1, 1)));
        /* lines may not cross */
        if (edges[y].some(([a, b]) => (a < lane && b > to) || (a > lane && b < to))) to = lane;
        edges[y].push([lane, to]);
        if (!rows[y][lane].next.includes(to)) rows[y][lane].next.push(to);
        lane = to;
      }
    }
    const out = rows.map((row, y) => Object.values(row).map(n => {
      const roll = rand(r);
      let type = y === 0 ? "fight" : y === ROWS - 1 ? "rest" : roll < 0.45 ? "fight" : roll < 0.68 ? "event" : roll < 0.8 ? "elite" : roll < 0.9 ? "shop" : "rest";
      if (type === "elite" && y < 2) type = "fight";
      return { id: act + "-" + y + "-" + n.lane, y, lane: n.lane, next: n.next.sort(), type };
    }));
    /* every line has a shop and an elite somewhere */
    const need = (type, y) => { if (!out.some(row => row.some(n => n.type === type))) pick(r, out[y]).type = type; };
    need("shop", 2); need("elite", 3);
    out.push([{ id: act + "-" + ROWS + "-1", y: ROWS, lane: 1, next: [], type: "boss" }]);
    return out;
  }

  /* The stops you can ride to now. */
  function reachable(run) {
    const map = run.map;
    if (run.at === null) return map[0].map(n => n.id);
    const here = map.flat().find(n => n.id === run.at);
    if (here.y === ROWS - 1) return [map[ROWS][0].id];
    return map[here.y + 1] ? map[here.y + 1].filter(n => here.next.includes(n.lane)).map(n => n.id) : [];
  }

  function newRun(opts) {
    const kit = opts.kit, pressure = opts.pressure || 0, seed = String(opts.seed);
    const maxHp = 68 - (pressure >= 3 ? 8 : 0);
    const run = { seed, rng: hash(seed), kit, pressure, daily: opts.daily || null, tutorial: null, uid: 1, act: 0, at: null, phase: "map", deck: KITS[kit].deck.slice(), relics: [], hp: maxHp, maxHp, coins: 40, score: 0,
      seenEvents: [], visited: [], fight: null, reward: null, shop: null, event: null, stats: { kills: 0, plays: 0, best: 0, fights: 0, bosses: [], path: 0 } };
    if (opts.mode === "siege") {
      const own = { halver: ["evens"], squarer: ["roots"], surgeon: ["thirds"], collider: ["push"], gambler: ["rem7", "rem7"] }[kit];
      Object.assign(run, { mode: "siege", wave: 0, bosses: [], map: [], stats: Object.assign(run.stats, { waves: 0 }) });
      run.deck.push("vol", "push", ...own);
      startWave(run);
      return run;
    }
    run.bosses = [0, 1, 2].map(a => pick(run, Object.keys(BOSSES).filter(k => BOSSES[k].act === a)));
    if (opts.daily) run.relics.push(relicOffers(run, 1, "common")[0]);
    run.map = makeMap(seed, 0);
    return run;
  }

  function lesson(i) {
    const l = LESSONS[i];
    const run = { seed: "lesson", rng: 1, kit: "halver", pressure: 0, daily: null, tutorial: i, uid: 1, act: 0, at: null, phase: "fight", deck: l.hand.slice(), relics: (l.relics || []).slice(), hp: 30, maxHp: 30, coins: 0, score: 0, seenEvents: [], stats: { kills: 0, plays: 0, best: 0, fights: 0, bosses: [], path: 0 } };
    run.fight = { type: "lesson", startHp: 30, enemies: l.enemies.map(v => foe(run, v, l.ops ? { ops: l.ops.slice() } : null)), draw: [], discard: [], spent: [], hand: l.hand.slice(), turn: 1, energy: 3, block: 0, combo: 0, last: null, used: { plays: 0, bead: false, square: false, spark: 0 } };
    return run;
  }

  function travel(prev, id) {
    const run = clone(prev);
    if (run.phase !== "map" || !reachable(run).includes(id)) return run;
    const node = run.map.flat().find(n => n.id === id);
    run.at = id; run.visited.push(id); run.stats.path++;
    run.rng = hash(run.seed + ":" + id);
    if (node.type === "fight" || node.type === "elite" || node.type === "boss") startFight(run, node.type, node.y);
    else if (node.type === "rest") run.phase = "rest";
    else if (node.type === "shop") openShop(run);
    else openEvent(run);
    return run;
  }

  /* ---------- stops ---------- */
  function priceOf(run, base) { return Math.round(base * (has(run, "ticket") ? 0.75 : 1) * (run.pressure >= 5 ? 1.25 : 1)); }
  function openShop(run) {
    const cards = cardOffers(run, 4, 0.2).map(id => ({ id, price: priceOf(run, { common: 35, uncommon: 55, rare: 85 }[rarityOf(id)] + (id.endsWith("+") ? 25 : 0) + int(run, -4, 4)), sold: false }));
    const relics = relicOffers(run, 2).map(key => ({ key, price: priceOf(run, RELICS[key].tier === "rare" ? 130 : 95), sold: false }));
    run.shop = { cards, relics, remove: priceOf(run, 55), removed: false };
    run.phase = "shop";
  }
  /* Any card can go, the last minus card too: a fight that stops moving hands you a free −1. */
  const tradable = (deck, i) => /^s\d/.test(deck[i]);
  const canRemove = (deck, i) => deck[i] !== undefined && deck.length > 6;

  function openEvent(run) {
    let left = Object.keys(EVENTS).filter(k => !run.seenEvents.includes(k));
    if (!left.length) left = Object.keys(EVENTS);
    const key = pick(run, left);
    run.seenEvents.push(key);
    const ev = { key, done: null };
    if (key === "riddle") ev.riddle = makeRiddle(run);
    run.event = ev;
    run.phase = "event";
  }
  /* Three chains of cards; exactly one lands on zero. */
  function makeRiddle(run) {
    const d = int(run, 2, 3), a = int(run, 3, 8), b = int(run, 2, 9);
    const n = a * d + b;             /* solution: −b, ÷d, −a */
    const run3 = steps => steps.reduce((v, [op, k]) => (v === null ? null : op === "−" ? (v - k >= 0 ? v - k : null) : v % k === 0 ? v / k : null), n);
    const right = [["−", b], ["÷", d], ["−", a]];
    const wrong = [];
    for (let guard = 0; wrong.length < 2 && guard < 100; guard++) {
      const w = [["−", b + int(run, -1, 2)], ["÷", int(run, 2, 3)], ["−", a + int(run, -2, 2)]];
      if (w.every(s => s[1] > 0) && run3(w) !== 0 && !wrong.some(o => String(o) === String(w))) wrong.push(w);
    }
    const keys = shuffle(run, [right, ...wrong]);
    return { n, keys: keys.map(k => k.map(s => s.join("")).join("  ")), answer: keys.indexOf(right) };
  }

  /* What each choice of an event says, and whether it can be taken. */
  function eventChoices(run) {
    const k = run.event.key, upgradable = run.deck.filter(canUpgrade).length, minus = run.deck.filter((x, i) => tradable(run.deck, i)).length;
    if (k === "changer") return [{ label: "Trade a minus card for ÷3", off: !minus }, { label: "Walk on" }];
    if (k === "chalk") return [{ label: "Lose 7 health, upgrade 2 cards", off: run.hp <= 7 || !upgradable }, { label: "Walk on" }];
    if (k === "lost") return [{ label: "Take the relic, lose 8 max health" }, { label: "Take 45 coins" }, { label: "Walk on" }];
    if (k === "tailor") return [{ label: "Remove a card", pick: "remove" }, { label: "Walk on" }];
    if (k === "fountain") return [{ label: "Heal 18" }, { label: "Gain 6 max health" }];
    if (k === "copyist") return [{ label: "Copy a card", pick: "copy" }, { label: "Walk on" }];
    if (k === "inspector") return [{ label: "Pay 30 coins, get an upgraded card", off: run.coins < 30 }, { label: "Slip away, lose 6 health", off: run.hp <= 6 }];
    return run.event.riddle.keys.map(label => ({ label }));
  }

  /* One function for every decision made outside a fight. */
  function choose(prev, action) {
    const run = clone(prev);
    const removeAt = i => { if (canRemove(run.deck, i)) { run.deck.splice(i, 1); return true; } return false; };
    if (run.phase === "reward" && run.reward.siege) {
      /* one relic when offered, and either a new card or one card fewer */
      const r = run.reward;
      if (action.card !== undefined && r.cards[action.card] && !r.tookCard) { run.deck.push(r.cards[action.card]); r.tookCard = true; }
      if (action.remove !== undefined && !r.tookCard && removeAt(action.remove)) r.tookCard = true;
      if (action.upgrade !== undefined && !r.tookCard && run.deck[action.upgrade] && canUpgrade(run.deck[action.upgrade])) { run.deck[action.upgrade] += "+"; r.tookCard = true; }
      if (action.spare && !r.tookCard && r.relic && !has(run, r.relic)) { run.relics.push(r.relic); r.tookCard = true; }
      if (action.repair && !r.tookCard) { run.hp = Math.min(run.maxHp, run.hp + REPAIR); r.tookCard = true; }
      if (action.relic !== undefined && r.relics[action.relic] && !r.tookRelic) { run.relics.push(r.relics[action.relic]); r.tookRelic = true; }
      if (action.done) { run.wave++; run.reward = null; startWave(run); }
    } else if (run.phase === "reward") {
      const r = run.reward;
      if (action.card !== undefined && r.cards[action.card] && !r.tookCard) { run.deck.push(r.cards[action.card]); r.tookCard = true; }
      if (action.relic !== undefined && r.relics[action.relic] && !r.tookRelic) { run.relics.push(r.relics[action.relic]); r.tookRelic = true; }
      if (action.done) {
        if (r.boss) { run.act++; run.map = makeMap(run.seed, run.act); run.at = null; run.visited = []; }
        run.phase = "map"; run.reward = null; run.fight = null;
      }
    } else if (run.phase === "rest") {
      if (action.heal) run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * (run.pressure >= 2 ? 0.22 : 0.35)));
      else if (action.upgrade !== undefined) { if (!run.deck[action.upgrade] || !canUpgrade(run.deck[action.upgrade])) return run; run.deck[action.upgrade] += "+"; }
      else return run;
      run.phase = "map";
    } else if (run.phase === "shop") {
      const s = run.shop;
      const item = action.card !== undefined ? s.cards[action.card] : action.relic !== undefined ? s.relics[action.relic] : null;
      if (item && !item.sold && run.coins >= item.price) {
        run.coins -= item.price; item.sold = true;
        if (item.id) run.deck.push(item.id); else run.relics.push(item.key);
        if (item.key === "ticket") { s.cards.concat(s.relics).forEach(x => { if (!x.sold) x.price = Math.round(x.price * 0.75); }); s.remove = Math.round(s.remove * 0.75); }
      }
      else if (action.remove !== undefined && !s.removed && run.coins >= s.remove && removeAt(action.remove)) { run.coins -= s.remove; s.removed = true; }
      else if (action.done) { run.phase = "map"; run.shop = null; }
    } else if (run.phase === "event") {
      if (action.done) { run.phase = "map"; run.event = null; return run; }
      const ev = run.event, i = action.option, c = eventChoices(run)[i];
      if (ev.done !== null || !c || c.off) return run;
      let said = "You walk on.";
      const relic = () => { const key = relicOffers(run, 1)[0]; if (!key) return "The case is empty."; run.relics.push(key); return "You found: " + RELICS[key].name + ". " + RELICS[key].text; };
      if (ev.key === "changer" && i === 0) { const idx = run.deck.findIndex((x, k) => tradable(run.deck, k)); run.deck[idx] = "d3"; said = "One minus card is now ÷3."; }
      else if (ev.key === "chalk" && i === 0) {
        run.hp -= 7;
        const at = shuffle(run, run.deck.map((id, k) => k).filter(k => canUpgrade(run.deck[k]))).slice(0, 2);
        at.forEach(k => { run.deck[k] += "+"; });
        said = "Upgraded: " + at.map(k => card(run.deck[k]).face).join(" and ") + ".";
      } else if (ev.key === "lost" && i === 0) { run.maxHp -= 8; run.hp = Math.min(run.hp, run.maxHp); said = relic(); }
      else if (ev.key === "lost" && i === 1) { run.coins += 45; said = "45 coins."; }
      else if (ev.key === "tailor" && i === 0) { if (!removeAt(action.index)) return run; said = "Your deck is one card lighter."; }
      else if (ev.key === "fountain") { if (i === 0) { run.hp = Math.min(run.maxHp, run.hp + 18); said = "Refreshed."; } else { run.maxHp += 6; run.hp += 6; said = "You feel sturdier."; } }
      else if (ev.key === "copyist" && i === 0) { if (!run.deck[action.index]) return run; run.deck.push(run.deck[action.index]); said = "A second copy joins your deck."; }
      else if (ev.key === "inspector") {
        if (i === 0) { run.coins -= 30; const id = cardOffers(run, 1, 0.5)[0].replace("+", "") + "+"; run.deck.push(id); said = "He hands you a " + card(id).face + " as change."; }
        else { run.hp -= 6; said = "You lose him in the crowd, and scrape a knee."; }
      } else if (ev.key === "riddle") {
        if (i === ev.riddle.answer) said = "Click. " + relic();
        else { run.hp = Math.max(1, run.hp - 5); said = "Wrong key. The lock snaps at your fingers: −5 health."; }
      }
      ev.done = said;
    }
    return run;
  }

  /* The daily run: the date alone decides the seed and the deck. */
  function daily(date) {
    const kits = Object.keys(KITS), h = Math.abs(hash("daily:" + date));
    return { kit: kits[h % kits.length], pressure: 1, seed: "daily:" + date, daily: date };
  }

  const api = { ME, SIEGE, REPAIR, siegePlan, pace, breaching, movable, intent, strikes, selfResult, selfPairs, canSelf, pair, audited, fibNext, guarded, raises, card, result, cost, targets, play, jab, jabTargets, rescue, endTurn, choose, travel, reachable, newRun, lesson, daily, bite, incoming, eventChoices, canRemove, canUpgrade, clone, hash, ROWS, ACTS, isSquare, isPrime };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NCore = api;
})(typeof window !== "undefined" ? window : globalThis);
