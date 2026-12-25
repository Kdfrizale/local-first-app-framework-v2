// Rules engine: no DOM. State is plain JSON so it can be saved, undone and tested.
(function () {
  const E = (globalThis.Engine = {});

  E.SKILLS = ['Strength', 'Agility', 'Observation', 'Lore', 'Influence', 'Will'];
  E.INVESTIGATORS = ['Agatha Crane', 'Carson Sinclair', 'Father Mateo', 'Minh Thi Phan', 'Preston Fairmont', 'Rita Young', 'Wendy Adams', 'William Yorick', 'Agnes Baker', 'Jim Culver', 'Silas Marsh', 'Trish Scarborough'];
  // Weapon types and the skill each one tests.
  E.WEAPONS = { unarmed: 'Strength', melee: 'Strength', firearm: 'Agility', spell: 'Lore' };

  E.tileDef = function (id) {
    for (const s in SETS) if (SETS[s].tiles[id]) return { set: s, ...SETS[s].tiles[id] };
    return null;
  };
  E.monsterDef = function (type) {
    for (const s in SETS) if (SETS[s].monsters[type]) return SETS[s].monsters[type];
    return null;
  };

  // ---------- geometry ----------
  const rot = (x, y, deg) => {
    const r = (deg * Math.PI) / 180, c = Math.round(Math.cos(r)), s = Math.round(Math.sin(r));
    return [x * c - y * s, x * s + y * c];
  };
  E.rect = function (sc, id) {
    const t = sc.tiles[id], [W, H] = E.tileDef(id).size;
    const pts = [[0, 0], [W, 0], [0, -H], [W, -H]].map(([a, b]) => rot(a, b, t.r));
    const xs = pts.map(p => t.x + p[0]), ys = pts.map(p => t.y + p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  // Where a doorway slot sits in tile-local coordinates (x right, y up, origin at the name corner).
  E.slot = function (def, slot) {
    const [W, H] = def.size, m = 1.75 + 3.5 * Number(slot.slice(1));
    return { N: [m, 0, 0, 1], S: [m, -H, 0, -1], W: [0, -m, -1, 0], E: [W, -m, 1, 0] }[slot[0]];
  };
  // Doorways of a placed tile, in table coordinates.
  E.doors = function (sc, id) {
    const t = sc.tiles[id], def = E.tileDef(id);
    return Object.keys(def.doors).map(slot => {
      const [lx, ly, nx, ny] = E.slot(def, slot);
      const [px, py] = rot(lx, ly, t.r), [dx, dy] = rot(nx, ny, t.r);
      return { slot, x: t.x + px, y: t.y + py, nx: dx, ny: dy, seen: def.doors[slot] };
    });
  };

  // ---------- shorthand used by newer scenarios ----------
  const near = (a, b) => Math.abs(a.x - b.x) < .1 && Math.abs(a.y - b.y) < .1;
  const SPOTS = { 1: [[.5, .5]], 2: [[.3, .42], [.72, .6]], 3: [[.2, .55], [.5, .35], [.8, .6]], 4: [[.2, .35], [.42, .68], [.64, .35], [.84, .66]] };
  // Turns `things` on a reveal and the `exits` list into markers and story cards.
  E.prepare = function (sc) {
    if (sc.ready) return sc;
    sc.ready = true;
    for (const k of ['tokenDefs', 'nodes', 'people']) sc[k] = sc[k] || {};
    sc.monsterText = { ...(globalThis.BESTIARY || {}), ...(sc.monsterText || {}) };
    for (const [tile, r] of Object.entries(sc.reveals)) {
      r.tokens = r.tokens || [];
      const list = r.things || [];
      list.forEach(([id, type, label, ref], i) => {
        const box = E.rect(sc, tile), wide = box.x1 - box.x0 >= box.y1 - box.y0;
        const [a, b] = SPOTS[list.length][i];
        sc.tokenDefs[id] = { tile, type, label, at: wide ? [a, b] : [b, a], ...(type === 'person' ? { talk: ref } : typeof ref === 'object' ? ref : { node: ref || id }) };
        r.tokens.push(id);
      });
    }
    for (const [from, to, label, text, extra] of sc.exits || []) {
      const id = `go_${from}_${to}`;
      const door = E.doors(sc, from).find(a => E.doors(sc, to).some(b => near(a, b)));
      if (!door) throw new Error(`${sc.id}: no doorway between ${from} and ${to}`);
      sc.tokenDefs[id] = { tile: from, type: 'explore', label, door: [door.x, door.y], node: id };
      sc.nodes[id] = { title: label, text, do: [{ remove: id }, { reveal: to }], ...(extra || {}) };
      sc.reveals[from].tokens.push(id);
    }
    return sc;
  };

  // ---------- helpers ----------
  const rand = n => Math.floor(Math.random() * n);
  const pick = a => a[rand(a.length)];
  E.cond = function (st, c) {
    if (!c) return true;
    // A list means all of them; "a|b" means either.
    if (Array.isArray(c)) return c.every(x => E.cond(st, x));
    if (c.includes('|')) return c.split('|').some(x => E.cond(st, x));
    if (c[0] === '!') return !E.cond(st, c.slice(1));
    // asked:who:question — that has already come up in conversation.
    if (c.startsWith('asked:')) { const [, who, id] = c.split(':'); return ((st.asked || {})[who] || []).includes(id); }
    const under = /^noise<(\d+)$/.exec(c), over = /^supplies>(\d+)$/.exec(c);
    if (under) return st.noise < Number(under[1]);
    if (over) return st.supplies > Number(over[1]);
    if (c.startsWith('item:')) return st.items.includes(c.slice(5));
    if (c.startsWith('revealed:')) return st.revealed.includes(c.slice(9));
    return !!st.flags[c];
  };
  E.total = function (st, total) {
    if (typeof total === 'number') return total;
    let n = total.base + total.perHero * st.players;
    if (total.lessIf && st.flags[total.lessIf[0]]) n -= total.lessIf[1];
    return n;
  };
  const log = (st, text) => st.log.unshift({ r: st.round, text });
  E.free = (st, type) => st.figures[type] - st.monsters.filter(m => m.type === type).length;

  // ---------- dice ----------
  // Eight-sided investigator die: 3 success, 2 clue, 3 blank.
  const FACES = ['success', 'success', 'success', 'clue', 'clue', 'blank', 'blank', 'blank'];
  E.roll = n => Array.from({ length: Math.max(0, n) }, () => pick(FACES));

  // ---------- investigators ----------
  E.investigator = function (i, spec) {
    const s = spec || {};
    return {
      name: s.name || E.INVESTIGATORS[i % E.INVESTIGATORS.length], health: s.health || 7, sanity: s.sanity || 6,
      skills: Object.fromEntries(E.SKILLS.map(k => [k, (s.skills && s.skills[k]) || 3])),
      damage: 0, horror: 0, clues: 0, used: 0, lose: 0, gear: [], wounded: false, insane: false, out: false
    };
  };
  E.alive = st => st.inv.map((v, i) => i).filter(i => !st.inv[i].out);
  E.actionsLeft = (st, i) => (st.inv[i].out ? 0 : Math.max(0, 2 - st.inv[i].used));
  E.canAct = (st, i) => E.actionsLeft(st, i) > 0;
  E.spend = function (st, i) {
    if (!E.canAct(st, i)) return false;
    st.inv[i].used++;
    return true;
  };
  E.addClues = function (st, i, n) {
    st.inv[i].clues = Math.max(0, st.inv[i].clues + n);
  };
  // Apply harm. Returns cards announcing anything the players must do at the table.
  E.harm = function (st, i, harm) {
    const v = st.inv[i], out = [];
    if (v.out) return out;
    for (const [kind, limit, flag, label, cond] of [['damage', 'health', 'wounded', 'Damage', 'Wounded'], ['horror', 'sanity', 'insane', 'Horror', 'Insane']]) {
      const n = harm[kind] || 0;
      if (!n || v.out) continue;
      v[kind] += n;
      out.push({ t: 'notice', who: i, tone: kind, title: `${v.name} suffers ${n} ${label}`, body: `Draw ${n} ${label} card${n > 1 ? 's' : ''} and follow ${n > 1 ? 'them' : 'it'}.` });
      if (v[kind] >= v[limit]) {
        if (!v[flag]) {
          v[flag] = true;
          v[kind] = 0;
          out.push({ t: 'notice', who: i, tone: kind, title: `${v.name} is ${cond}`, body: flag === 'insane' ? 'Discard their facedown Horror cards. Do not draw an Insane card: the app gives them a secret of their own.' : `Take the ${cond} card and discard their facedown ${label} cards.` });
          if (flag === 'insane') out.push({ t: 'madness', who: i });
        } else {
          v.out = true;
          log(st, `${v.name} was eliminated.`);
          if (st.fallenRound === null) st.fallenRound = st.round;
          out.push({ t: 'notice', who: i, tone: kind, title: `${v.name} is eliminated`, body: 'Leave their possessions where they fell and remove the figure. The others have until the end of the next investigator phase.' });
        }
      }
    }
    return out;
  };

  // ---------- item and spell cards ----------
  E.giveCard = function (st, i, id, start) {
    const c = CARDS[id];
    st.inv[i].gear.push({ id: 'g' + ++st.uid, card: id, name: c.name, type: c.kind, damage: ['melee', 'firearm'].includes(c.kind) ? 2 : 0, start: !!start });
  };
  // Trade a card the players cannot find for another one, or drop it.
  E.swapCard = function (st, i, gearId, id) {
    const at = st.inv[i].gear.findIndex(g => g.id === gearId);
    if (at < 0) return;
    const [old] = st.inv[i].gear.splice(at, 1);
    if (id) E.giveCard(st, i, id, old.start);
  };

  E.newGame = function (sc, opts) {
    const n = opts.players;
    const limit = sc.rounds[opts.difficulty || 'standard'] + rand(3) - 1;
    const st = {
      v: 2, sid: sc.id, players: n, limit,
      clockAt: sc.clock.map(c => (c.at < 0 ? limit - 1 : c.at + rand(3) - 1)),
      secrets: !!sc.agendas && n >= 3, pot: {}, confines: 0, holder: {},
      figures: { ...sc.figures, ...(opts.figures || {}) },
      inv: Array.from({ length: n }, (_, i) => E.investigator(i, (opts.investigators || [])[i])),
      round: 1, phase: 'intro', queue: [], revealed: [], tokens: [], flags: {}, items: [], monsters: [],
      progress: {}, guesses: {}, asked: {}, chat: {}, log: [], uid: 0, fallenRound: null, usedEvents: [], checked: [],
      ended: null, objective: sc.start.objective, bossDownRound: null,
      past: opts.past || [], printed: null,
      rev: sc.rev || 1, noise: 0, fired: [], supplies: sc.supplies ? sc.supplies.base + sc.supplies.perHero * n : 0, gone: []
    };
    // A later night of a campaign starts from what the last one left behind.
    const carry = opts.carry;
    if (carry) {
      carry.flags.forEach(f => (st.flags[f] = true));
      st.items = [...carry.items];
      st.items.forEach(item => (st.holder[item] = 0));
      carry.inv.slice(0, n).forEach((c, i) => Object.assign(st.inv[i], { name: c.name, health: c.health, sanity: c.sanity, skills: { ...c.skills }, gear: c.gear.map(g => ({ ...g, start: false })), clues: c.clues, damage: c.damage, horror: c.horror }));
      st.uid = 100;
    }
    // Starting cards: each scenario names them. A later night only adds what nobody already holds.
    const held = id => st.inv.some(v => v.gear.some(g => g.card === id));
    (sc.loadout || []).slice(0, n).forEach((id, i) => { if (!held(id)) E.giveCard(st, i, id, true); });
    if (sc.spell && !held(sc.spell)) E.giveCard(st, 1 % n, sc.spell, true);
    st.queue.push(...sc.intro.filter(p => E.cond(st, p.if)).map(p => ({ t: 'text', title: p.title, body: p.text, voice: `${sc.id}-intro${sc.intro.indexOf(p)}` })));
    st.queue.push({ t: 'setup' });
    for (const [key, list] of Object.entries(sc.random || {})) st.flags[`${key}:${pick(list)}`] = true;
    if (st.secrets) st.queue.push({ t: 'deal' }, ...st.inv.map((v, i) => ({ t: 'agenda', who: i })));
    E.reveal(sc, st, sc.start.tile, st.queue);
    st.queue.push({ t: 'figures' });
    st.queue.push({ t: 'begin' });
    return st;
  };

  E.spawn = function (sc, st, spec, tile, out) {
    if (spec.minPlayers && st.players < spec.minPlayers) return;
    if (E.free(st, spec.type) <= 0) return;
    const def = E.monsterDef(spec.type);
    const max = def.health + def.perHero * st.players + (spec.extraPerHero || 0) * st.players;
    let at = spec.tile || tile;
    // 'rear' means the hindmost car still on the table.
    if (at === 'rear') at = sc.train.find(t => st.revealed.includes(t)) || st.revealed[0];
    if (!st.revealed.includes(at)) at = st.revealed[st.revealed.length - 1] || tile;
    const m = { uid: ++st.uid, type: spec.type, name: spec.name || def.name, tile: at, hp: max, max, boss: !!spec.boss, spec };
    st.monsters.push(m);
    out.push({ t: 'spawn', uid: m.uid });
    log(st, `${m.name} appeared.`);
  };

  E.reveal = function (sc, st, tile, out) {
    if (st.revealed.includes(tile) || (st.gone || []).includes(tile)) return;
    const r = sc.reveals[tile];
    st.revealed.push(tile);
    out.push({ t: 'place', tile });
    (r.remove || []).forEach(id => { st.tokens = st.tokens.filter(x => x !== id); (st.taken = st.taken || []).push(id); });
    st.tokens.push(...r.tokens);
    if (r.objective) st.objective = r.objective;
    (r.spawn || []).forEach(s => E.spawn(sc, st, s, tile, out));
    if (r.moment) out.push(...E.moment(sc, st, r.moment));
    log(st, `Revealed ${E.tileDef(tile).name}.`);
  };

  // Turn a list of effects into cards. `who` is the acting investigator, if any.
  E.run = function (sc, st, effects, title, who) {
    const out = [];
    for (const f of effects || []) {
      if (f.if && !E.cond(st, f.if)) continue;
      if (f.say) out.push({ t: 'text', title: title || 'You find', body: f.say });
      if (f.flag) st.flags[f.flag] = true;
      if (f.objective) st.objective = f.objective;
      if (f.pot) for (const [k, d] of Object.entries(f.pot)) st.pot[k] = (st.pot[k] || 0) + d;
      if (f.clue) {
        const i = who ?? E.alive(st)[0];
        E.addClues(st, i, f.clue);
        out.push({ t: 'notice', who: i, tone: 'clue', title: `${st.inv[i].name} gains ${f.clue} Clue`, body: `Give them ${f.clue} Clue token.` });
      }
      if (f.harm) out.push(...E.harm(st, who ?? E.alive(st)[0], f.harm));
      if (f.item && !st.items.includes(f.item)) { st.items.push(f.item); st.holder[f.item] = who ?? E.alive(st)[0]; out.push({ t: 'item', item: f.item }); log(st, `Took: ${f.item}.`); }
      if (f.remove) { st.tokens = st.tokens.filter(x => x !== f.remove); (st.taken = st.taken || []).push(f.remove); }
      if (f.reveal) E.reveal(sc, st, f.reveal, out);
      if (f.spawn && !(f.onlyIfNoMonsterOn && st.monsters.some(m => m.tile === f.onlyIfNoMonsterOn))) E.spawn(sc, st, f.spawn, f.spawn.tile, out);
      if (f.node) out.push({ t: 'node', id: f.node, who, free: true });
      if (f.puzzle) out.push({ t: 'puzzle', id: f.puzzle, who });
      if (f.end) out.push({ t: 'end', id: f.end });
      if (f.card) out.push({ t: 'card', card: f.card, who: who ?? E.alive(st)[0] });
      if (f.noise) E.addNoise(sc, st, f.noise, out);
      if (f.supplies) st.supplies = Math.max(0, st.supplies + f.supplies);
      if (f.heal) { for (const i of E.alive(st)) for (const k of ['damage', 'horror']) st.inv[i][k] = Math.max(0, st.inv[i][k] - f.heal); out.push({ t: 'text', title: 'Catch your breath', body: `Every investigator may discard ${f.heal} facedown Damage card and ${f.heal} facedown Horror card.` }); }
      if (f.harmAll) for (const i of E.alive(st)) out.push(...E.harm(st, i, f.harmAll));
      if (f.dropRear) E.dropRear(sc, st, out);
      if (f.flip) E.flip(sc, st, f.flip[0], f.flip[1], out);
      if (f.check) out.push({ t: 'check', check: f.check, title: f.check.title || title, text: f.check.text });
      if (f.choice) out.push({ t: 'choice', id: f.choice });
      if (f.edition) out.push({ t: 'edition' });
      // Time gained: the end of the night moves back, and so does its last warning.
      if (f.delay) { st.limit += f.delay; if (st.clockAt) st.clockAt = st.clockAt.map((a, i) => (sc.clock[i].at < 0 ? a + f.delay : a)); }
      // Old front pages, one for each other story this shelf remembers finishing.
      if (f.morgue) out.push({ t: 'text', title: 'Back numbers', body: st.past.length
        ? `You turn over the bundles and find that the paper has been following you. ${st.past.map(p => `${p.title.toUpperCase()}: "${p.ending.toUpperCase()}."`).join(' ')} Each one is dated the day before it happened.`
        : 'A year of front pages, each dated the day before the thing it reports. The last is about tonight. The one before it is about a reporter named Crale, found at her desk.' });
    }
    return out;
  };

  // A public meter. Crossing a mark sets something off, once.
  E.addNoise = function (sc, st, n, out) {
    if (!sc.noise) return;
    st.noise = Math.max(0, Math.min(sc.noise.max, st.noise + n));
    sc.noise.marks.forEach((m, i) => { if (!st.fired[i] && st.noise >= m.at) { st.fired[i] = true; out.push({ t: 'alarm', i }); } });
  };
  // Lose the rearmost car, once the party has found the way past it.
  E.dropRear = function (sc, st, out) {
    const cars = sc.train;
    const n = cars.findIndex((t, i) => !st.gone.includes(t) && st.revealed.includes(t) && st.revealed.includes(cars[i + 1]) && !(sc.keep || []).includes(t));
    if (n < 0) return;
    const lost = cars.slice(0, n + 1).filter(t => !st.gone.includes(t)), seen = lost.filter(t => st.revealed.includes(t));
    st.gone.push(...lost);
    st.revealed = st.revealed.filter(t => !lost.includes(t));
    st.tokens = st.tokens.filter(id => { const k = sc.tokenDefs[id], nd = k.node && sc.nodes[k.node]; return !lost.includes(k.tile) && !(nd && (nd.do || []).some(f => lost.includes(f.reveal))); });
    st.monsters = st.monsters.filter(m => !lost.includes(m.tile));
    out.push({ t: 'drop', tiles: seen, to: cars[n + 1] }, { t: 'check', check: sc.drop, title: sc.drop.title, text: sc.drop.text });
    log(st, `${seen.map(t => E.tileDef(t).name).join(' and ')} was lost.`);
  };
  // Turn a tile over to its other side, in the same spot.
  E.flip = function (sc, st, from, to, out) {
    const i = st.revealed.indexOf(from);
    if (i < 0) return;
    st.revealed[i] = to;
    st.gone.push(from);
    (st.taken = st.taken || []).push(...st.tokens.filter(id => sc.tokenDefs[id].tile === from));
    st.tokens = st.tokens.filter(id => sc.tokenDefs[id].tile !== from);
    st.monsters.forEach(m => { if (m.tile === from) m.tile = to; });
    const r = sc.reveals[to];
    st.tokens.push(...r.tokens);
    out.push({ t: 'flip', from, to });
    (r.spawn || []).forEach(sp => E.spawn(sc, st, sp, to, out));
    if (r.objective) st.objective = r.objective;
    if (r.moment) out.push(...E.moment(sc, st, r.moment));
    log(st, `${E.tileDef(from).name} turned into ${E.tileDef(to).name}.`);
  };

  // Which telling of an outcome the players earned. A variant replaces an ending when all its conditions hold;
  // `done:station`, `hurt` and `someoneLost` are worked out here, the rest are ordinary conditions.
  E.ending = function (sc, st, id) {
    const now = { ...st, flags: { ...st.flags } };
    for (const [k, s] of Object.entries(sc.stations || {})) if ((st.progress[k] || 0) >= E.total(st, s.need)) now.flags[`done:${k}`] = true;
    if (st.inv.some(v => v.out)) now.flags.someoneLost = true;
    if (st.inv.some(v => v.out || v.wounded || v.insane)) now.flags.hurt = true;
    const v = (sc.variants || []).find(x => x.from === id && [].concat(x.if).every(c => E.cond(now, c)));
    return v ? v.to : id;
  };
  const finish = (sc, st, id) => { const end = sc ? E.ending(sc, st, id) : id; st.ended = end; st.phase = 'ended'; st.queue = [{ t: 'end', id: end, chosen: true }]; };

  // Replace the front card with the cards it produced.
  E.advance = function (sc, st, produced) {
    st.queue.shift();
    st.queue.unshift(...(produced || []));
    E.settle(sc, st);
  };

  // Resolve cards that need no input.
  E.settle = function (sc, st) {
    for (;;) {
      if (st.inv.every(v => v.out) && !st.ended && !(st.queue[0] && st.queue[0].t === 'notice')) return finish(sc, st, 'fallen');
      const c = st.queue[0];
      if (!c) return;
      if (c.t === 'end') { if (!c.chosen) { c.id = E.ending(sc, st, c.id); c.chosen = true; } st.ended = c.id; st.phase = 'ended'; st.queue = [c]; return; }
      // Someone has lost their reason: choose their secret before the phone is handed over.
      if (c.t === 'madness') {
        const v = st.inv[c.who];
        if (!v.out && !v.madness) E.madden(sc, st, c.who);
        if (v.out || !v.madness) { st.queue.shift(); continue; }
        return;
      }
      // The last page: a fallen investigator writes nothing.
      if (c.t === 'line' && st.inv[c.who].out) { st.queue.shift(); continue; }
      // Only one line prints: the writer who found out the most, with the notebook counting one more. Ties are drawn.
      if (c.t === 'press' && c.who === undefined) {
        const wrote = E.alive(st).filter(i => st.inv[i].line);
        if (!wrote.length) { st.queue.shift(); continue; }
        const weight = i => st.inv[i].clues + (st.items.includes(sc.edition.favour) && st.holder[sc.edition.favour] === i ? 1 : 0);
        const best = Math.max(...wrote.map(weight));
        c.who = pick(wrote.filter(i => weight(i) === best));
        const line = st.inv[c.who].line, def = sc.edition.lines.find(l => l.id === line.id);
        st.printed = { who: c.who, id: def.id, name: def.name ? line.name : null, words: line.words || '', ok: (def.need || []).every(x => E.cond(st, x)) };
        return;
      }
      if (c.t === 'tally' && !c.changes) {
        c.changes = Object.keys(sc.stations).map(k => {
          const before = st.progress[k] || 0;
          // The ship fights back on its own, so a loss does not point at anyone for certain.
          const delta = (st.pot[k] || 0) - (st.secrets && before > 0 ? rand(2) : 0);
          st.progress[k] = Math.max(0, before + delta);
          return { k, delta: st.progress[k] - before };
        });
        st.pot = {};
        return;
      }
      if (c.t === 'monsters') {
        st.queue.shift();
        st.checked = [];
        const acts = st.monsters.map(m => ({ t: 'activate', uid: m.uid, atk: rand(sc.monsterText[m.type].attacks.length) }));
        const types = [...new Set(st.monsters.map(m => m.type))].sort((a, b) => E.monsterDef(b).horror - E.monsterDef(a).horror);
        const horror = types.map(type => ({ t: 'horror', type, i: rand(sc.monsterText[type].horror.length) }));
        st.queue.unshift(...acts, ...horror);
        continue;
      }
      return;
    }
  };

  E.endPhase = function (sc, st) {
    if (st.phase !== 'investigator' || st.queue.length) return;
    if (st.fallenRound !== null && st.round > st.fallenRound) return finish(sc, st, 'fallen');
    if (st.round >= st.limit) {
      // Work already done is counted before the end.
      if (sc.stations) { for (const [k, d] of Object.entries(st.pot)) st.progress[k] = Math.max(0, (st.progress[k] || 0) + d); st.pot = {}; if (E.stationsDone(sc, st)) return finish(sc, st, sc.win); }
      return finish(sc, st, sc.lose || 'tide');
    }
    st.phase = 'mythos';
    for (const [item, i] of Object.entries(st.holder || {})) if (st.inv[i].out && E.alive(st).length) st.holder[item] = E.alive(st)[0];
    const q = [{ t: 'mythos' }];
    sc.clock.forEach((c, i) => {
      const at = st.clockAt ? st.clockAt[i] : c.at < 0 ? st.limit - 1 : c.at;
      if (at === st.round) q.push({ t: 'clock', i });
    });
    if (sc.burden && st.items.includes(sc.burden.item)) q.push({ t: 'burden' });
    if (st.bossDownRound !== null && st.round >= st.bossDownRound + 1) q.push({ t: 'return' });
    if (sc.noise) st.noise = Math.max(0, st.noise - (sc.noise.decay || 0));
    if (sc.supplies) {
      st.supplies = Math.max(0, st.supplies - sc.supplies.drain);
      if (!st.supplies) q.push({ t: 'check', check: sc.supplies.starve, title: sc.supplies.starve.title, text: sc.supplies.starve.text });
    }
    if (sc.camp && st.round % sc.camp.every === 0) q.push({ t: 'choice', id: sc.camp.id });
    let pool = sc.events.filter(ev => E.cond(st, ev.if) && !st.usedEvents.includes(ev.id));
    if (!pool.length) { st.usedEvents = []; pool = sc.events.filter(ev => E.cond(st, ev.if)); }
    const ev = pick(pool);
    st.usedEvents.push(ev.id);
    q.push({ t: 'event', id: ev.id }, { t: 'monsters' });
    if (sc.stations) q.push({ t: 'tally' });
    q.push({ t: 'newround' });
    st.queue = q;
  };

  const clueNotice = (v, i, n) => ({ t: 'notice', who: i, tone: 'clue', title: n > 1 ? `${v.name} gains ${n} Clues` : `${v.name} gains a Clue`, body: n > 1 ? `Give them ${n} Clue tokens.` : 'Give them a Clue token.' });
  // Apply a group test (events and the clock). results: [{i, s}]
  const applyCheck = function (st, check, results) {
    const out = [];
    for (const { i, s } of results || []) {
      const v = st.inv[i];
      if (!v || v.out) continue;
      if (!check.skill) { if (check.gain) { E.addClues(st, i, check.gain); out.push(clueNotice(v, i, check.gain)); } continue; }
      if (s > 0) {
        if (check.gain) { E.addClues(st, i, check.gain); out.push(clueNotice(v, i, check.gain)); }
      } else {
        if (check.actions) { v.lose += check.actions; out.push({ t: 'notice', who: i, tone: 'horror', title: `${v.name} is shaken`, body: 'They have one action fewer next turn.' }); }
        out.push(...E.harm(st, i, { damage: check.damage, horror: check.horror }));
      }
    }
    return out;
  };

  // Confirm the front card. `arg` depends on the card.
  E.resolve = function (sc, st, arg) {
    const c = st.queue[0];
    if (!c) return;
    let out = [];
    switch (c.t) {
      case 'begin': st.phase = 'investigator'; break;
      case 'newround': {
        st.round++;
        st.phase = 'investigator';
        for (const v of st.inv) { v.used = Math.min(2, v.lose); v.lose = 0; }
        break;
      }
      case 'clock': {
        const k = sc.clock[c.i];
        out = E.run(sc, st, k.effects).concat(k.check ? applyCheck(st, k.check, arg) : []);
        break;
      }
      case 'burden': out = applyCheck(st, sc.burden.check, arg); break;
      case 'check': out = applyCheck(st, c.check, arg); break;
      case 'drop': case 'flip': break;
      case 'card':
        // arg: { i, id } where id is the card actually taken, or nothing if they go without
        if (arg && arg.id && st.inv[arg.i]) { E.giveCard(st, arg.i, arg.id); log(st, `${st.inv[arg.i].name} took ${CARDS[arg.id].name}.`); }
        break;
      case 'alarm': { const m = sc.noise.marks[c.i]; out = E.run(sc, st, m.effects, m.title); break; }
      case 'choice': {
        const o = sc.choices[c.id].options[arg];
        if (o && E.cond(st, o.if)) out = E.run(sc, st, o.do, sc.choices[c.id].title).concat(o.check ? [{ t: 'check', check: o.check, title: sc.choices[c.id].title, text: o.check.text }] : []);
        else return;
        break;
      }
      case 'tally': if (E.stationsDone(sc, st)) return finish(sc, st, sc.win); break;
      case 'agenda': case 'deal': case 'madness': break;
      case 'edition': out = [...E.alive(st).map(i => ({ t: 'line', who: i })), { t: 'press' }]; break;
      case 'line': {
        // arg: { id, name, words }, chosen in private
        if (arg && sc.edition.lines.some(l => l.id === arg.id)) st.inv[c.who].line = { id: arg.id, name: arg.name, words: String(arg.words || '').slice(0, 90) };
        else return;
        break;
      }
      case 'press': return finish(sc, st, st.printed.ok ? sc.edition.lines.find(l => l.id === st.printed.id).to : sc.edition.fail);
      case 'moment': {
        // arg: index of the choice made in private
        const m = sc.moments[c.id], v = st.inv[c.who], opt = v.secret && m[v.secret.role][arg];
        if (opt) for (const f of opt.effects) {
          if (f.pot) for (const [k, d] of Object.entries(f.pot)) st.pot[k] = (st.pot[k] || 0) + d;
          if (f.clueSelf) E.addClues(st, c.who, f.clueSelf);
        }
        break;
      }
      case 'station': {
        // arg: { successes, mode: 'help' | 'careful' | 'foul' }
        if (arg === 'cancel') break;
        const s = sc.stations[c.id], v = st.inv[c.who];
        if (!E.spend(st, c.who)) return;
        let d = arg.successes;
        if (arg.mode === 'careful') { d = Math.floor(d / 2); E.addClues(st, c.who, 1); }
        if (arg.mode === 'foul') d = v.secret && v.secret.role === 'hybrid' ? -Math.max(1, d) : 0;
        v.did = v.did || {};
        v.did[arg.mode] = true;
        v.did.count = (v.did.count || 0) + 1;
        log(st, `${v.name} ${s.verb}.`);
        if (st.secrets) {
          st.pot[c.id] = (st.pot[c.id] || 0) + d;
          out.push({ t: 'text', title: `${v.name} ${s.verb}`, body: 'What it came to will show when the night takes its turn.' });
        } else {
          st.progress[c.id] = (st.progress[c.id] || 0) + d;
          if (E.stationsDone(sc, st)) return finish(sc, st, sc.win);
          out.push({ t: 'text', title: s.title, body: `${s.name}: ${Math.min(st.progress[c.id], E.total(st, s.need))} of ${E.total(st, s.need)}.` });
        }
        break;
      }
      case 'return': {
        const spec = st.flags.bossSpec;
        st.bossDownRound = null;
        if (spec) E.spawn(sc, st, spec, spec.tile || sc.returnTile, out);
        break;
      }
      case 'event': {
        const ev = sc.events.find(e => e.id === c.id);
        out = E.run(sc, st, ev.effects).concat(ev.check ? applyCheck(st, ev.check, arg) : []);
        break;
      }
      case 'node': {
        const n = sc.nodes[c.id];
        if (arg === 'cancel') break;
        if (n.need && !E.cond(st, n.need)) break;
        // Using a marker costs the acting investigator an action, once.
        if (c.token && !E.spend(st, c.who)) return;
        if (c.token) sought(st, c.who, c.token);
        if (n.buttons) {
          const b = n.buttons[arg];
          if (b && E.cond(st, b.if)) out = E.run(sc, st, b.do, n.title, c.who);
        } else if (n.test) {
          const s = Number(arg);
          if (n.test.progress) {
            const k = n.test.progress;
            st.progress[k] = (st.progress[k] || 0) + s;
            const done = st.progress[k] >= E.total(st, n.test.total);
            out = E.run(sc, st, done ? n.pass : n.partial, n.title, c.who);
          } else out = E.run(sc, st, s >= (n.test.need || 1) ? n.pass : n.fail, n.title, c.who);
        } else out = E.run(sc, st, n.do, n.title, c.who);
        break;
      }
      case 'puzzle': {
        if (arg === 'solved') out = E.run(sc, st, sc.puzzles[c.id].solved, null, c.who);
        break;
      }
      case 'attack': {
        // arg: { gear, successes, damage }
        if (arg === 'cancel') break;
        const m = st.monsters.find(x => x.uid === c.uid);
        if (!m || !E.spend(st, c.who)) return;
        const dmg = Math.max(0, Number(arg.damage) || 0);
        const loud = sc.noise ? (arg.weapon === 'firearm' ? 3 : 1) : 0;
        if (!dmg) { log(st, `${st.inv[c.who].name} missed ${m.name}.`); if (loud) E.addNoise(sc, st, loud, out); break; }
        m.hp -= dmg;
        log(st, `${st.inv[c.who].name} dealt ${dmg} to ${m.name}.`);
        if (m.hp <= 0) {
          st.monsters = st.monsters.filter(x => x !== m);
          log(st, `${m.name} is down.`);
          out.push({ t: 'fallenMonster', name: m.name, type: m.type, boss: m.boss });
          if (m.boss) { st.bossDownRound = st.round; st.flags.bossSpec = { ...m.spec, tile: m.spec.tile || sc.returnTile }; }
        }
        if (loud) E.addNoise(sc, st, loud, out);
        break;
      }
      case 'evade': {
        if (arg === 'cancel') break;
        const v = st.inv[c.who];
        if (Number(arg) <= 0) { v.used = Math.min(2, v.used + 1); log(st, `${v.name} failed to evade.`); if (sc.noise) E.addNoise(sc, st, 1, out); }
        break;
      }
      case 'activate': {
        // arg: { target, successes } or null when nobody is in reach
        const m = st.monsters.find(x => x.uid === c.uid);
        if (m && arg && arg.target !== undefined) {
          const a = sc.monsterText[m.type].attacks[c.atk];
          const dmg = Math.max(0, (a.damage || 0) - arg.successes);
          const spare = Math.max(0, arg.successes - (a.damage || 0));
          const horror = Math.max(0, (a.horror || 0) - spare);
          out = E.harm(st, arg.target, { damage: dmg, horror });
          if (!out.length) out = [{ t: 'notice', who: arg.target, tone: 'safe', title: `${st.inv[arg.target].name} is unhurt`, body: 'Every bit of it was turned aside.' }];
        }
        break;
      }
      case 'horror': {
        const h = sc.monsterText[c.type].horror[c.i];
        for (const { i, s } of arg || []) {
          st.checked.push(i);
          out.push(...E.harm(st, i, { horror: Math.max(0, h.amount - s) }));
        }
        break;
      }
    }
    E.advance(sc, st, out);
  };

  // ---------- conversations ----------
  E.topics = function (sc, st, who) {
    const p = sc.people[who];
    return p.topics.filter(t => E.cond(st, t.if) && (t.repeat || !(st.asked[who] || []).includes(t.id)));
  };
  // Ask one thing. A test ends the conversation; so does a topic that leads to an action.
  E.ask = function (sc, st, topicId, successes) {
    const c = st.queue[0];
    if (!c || c.t !== 'talk') return;
    const t = E.topics(sc, st, c.who_).find(x => x.id === topicId);
    if (!t) return;
    if (!c.paid) { if (!E.spend(st, c.who)) return; c.paid = true; }
    (st.asked[c.who_] = st.asked[c.who_] || []).push(t.id);
    sought(st, c.who, c.token);
    const branch = t.test ? (successes > 0 ? t.pass : t.fail) : t;
    const chat = (st.chat[c.who_] = st.chat[c.who_] || []);
    chat.push({ from: 'you', name: st.inv[c.who].name, text: t.ask }, { from: 'them', text: branch.reply });
    const out = E.run(sc, st, branch.do, sc.people[c.who_].name, c.who);
    // What happens at the table is shown after the conversation is left.
    st.queue.splice(st.queue.length, 0, ...out);
    const closes = t.test || (branch.do || []).some(f => f.node || f.spawn || f.remove);
    if (closes) c.closed = true;
  };
  E.leaveTalk = function (sc, st) {
    if (st.queue[0] && st.queue[0].t === 'talk') E.advance(sc, st, []);
  };

  // ---------- actions started from the board ----------
  const idle = st => st.phase === 'investigator' && !st.queue.length;
  // What an investigator has gone and done since losing their reason.
  const sought = (st, i, token) => { const v = st.inv[i]; if (v.madness) (v.sought = v.sought || []).push(token); };
  E.openToken = function (sc, st, id, who) {
    if (!idle(st) || !st.tokens.includes(id)) return;
    const k = sc.tokenDefs[id];
    st.queue = [k.talk ? { t: 'talk', who_: k.talk, who, token: id } : k.station ? { t: 'station', id: k.station, who, token: id } : { t: 'node', id: k.node, token: id, who }];
  };

  E.stationsDone = (sc, st) => Object.entries(sc.stations).every(([k, s]) => (st.progress[k] || 0) >= E.total(st, s.need));
  E.confined = (st, i) => (st.inv[i].confinedUntil || 0) >= st.round;

  // ---------- secrets ----------
  E.moment = (sc, st, id) => {
    const m = sc.moments[id], alive = E.alive(st);
    if (!m.visions) return st.secrets ? alive.map(i => ({ t: 'moment', id, who: i })) : [];
    // Everyone is shown a sign in private. With three or more, one of them is shown the wrong one.
    const truth = m.options.findIndex(o => st.flags[`${m.visions}:${o.id}`]);
    const liar = alive.length >= 3 ? pick(alive) : null, wrong = pick(m.options.map((o, i) => i).filter(i => i !== truth));
    return alive.map(i => ({ t: 'moment', id, who: i, see: i === liar ? wrong : truth }));
  };
  // What a finished night hands on to the next.
  E.carry = (sc, st) => ({
    chapter: sc.campaign.chapter + 1, flags: Object.keys(st.flags).filter(f => f.startsWith('c:')), items: [...st.items],
    inv: st.inv.map(v => ({ name: v.name, health: v.health, sanity: v.sanity, skills: v.skills, gear: v.gear, clues: v.clues, damage: v.out ? 3 : v.wounded ? 2 : 0, horror: v.insane ? 2 : 0 }))
  });
  // ---------- secret insanity goals ----------
  // Conditions a goal can ask for, on top of the ordinary ones. `i` is the investigator it belongs to.
  E.holds = function (sc, st, i, c) {
    if (c[0] === '!') return !E.holds(sc, st, i, c.slice(1));
    const v = st.inv[i], [kind, arg] = c.split(/:(.*)/);
    if (kind === 'end') return arg.split('|').includes(st.ended);
    if (c === 'won') return !!(sc.endings[st.ended] || {}).win;
    if (kind === 'holds') return st.items.includes(arg) && st.holder[arg] === i;
    if (kind === 'did') return (v.sought || []).includes(arg);
    if (kind === 'left') return !(st.taken || []).includes(arg) && !(st.gone || []).includes(sc.tokenDefs[arg].tile);
    if (kind === 'printed') return !!st.printed && st.printed.who === i;
    if (kind === 'named') return !!st.printed && st.printed.ok && st.printed.name === i;
    if (kind === 'done') return (st.progress[arg] || 0) >= E.total(st, sc.stations[arg].need);
    const clues = /^clues>=(\d+)$/.exec(c);
    if (clues) return v.clues >= Number(clues[1]);
    return E.cond(st, c);
  };
  // A goal nobody else has, that can still be done from here.
  E.madden = function (sc, st, i) {
    const used = st.inv.map(v => v.madness);
    const open = (sc.madness || []).filter(g => (st.players > 1 || g.solo !== false) && (g.can || []).every(c => E.holds(sc, st, i, c)));
    const fresh = open.filter(g => !used.includes(g.id));
    // Rather than leave someone with no secret, two may share one that waits on nothing.
    const fits = fresh.length ? fresh : open.filter(g => !g.can);
    if (fits.length) st.inv[i].madness = pick(fits).id;
  };
  E.madGoal = (sc, st, i) => (sc.madness || []).find(g => g.id === st.inv[i].madness);
  // True, false, or null while a question only the player can answer is still open.
  E.madMet = function (sc, st, i) {
    const v = st.inv[i], g = E.madGoal(sc, st, i);
    if (v.out || st.ended === 'fallen') return false;
    if (!(g.check || []).every(c => E.holds(sc, st, i, c))) return false;
    if (g.ask) return v.answer === undefined ? null : !!v.answer;
    return true;
  };

  // Record the allegiance printed on a player's Agenda card and give them a secret goal.
  E.setAgenda = function (sc, st, i, role, sign) {
    const taken = st.inv.filter((v, n) => n !== i && v.secret && v.secret.role === role).map(v => v.secret.goal);
    const pool = sc.goals[role].filter(g => !taken.includes(g.id));
    st.inv[i].secret = { role, goal: pick(pool.length ? pool : sc.goals[role]).id, sign };
  };
  E.goalMet = function (sc, st, i) {
    // Losing your reason replaces whatever you wanted before.
    if (st.inv[i].madness) return E.madMet(sc, st, i) === true;
    const v = st.inv[i], { role, goal } = v.secret, saved = !!(sc.endings[st.ended] || {}).win;
    const side = role === 'human' ? saved : !saved;
    const item = sc.burden && sc.burden.item;
    const extra = {
      careful: () => !!(v.did && v.did.careful), clues: () => v.clues >= 2, unbroken: () => !v.wounded && !v.insane && !v.out,
      worker: () => !!v.did && v.did.count >= 3, sinkFree: () => !v.wasConfined, sink: () => true,
      bearer: () => st.items.includes(item) && st.holder[item] === i
    }[goal];
    return side && extra();
  };
  // Lock a suspect in the brig: costs the accuser an action, and the suspect loses their next turn.
  E.confine = function (st, accuser, target) {
    if (!idle(st) || !st.secrets || st.confines >= 2 || accuser === target || !E.spend(st, accuser)) return;
    const v = st.inv[target];
    st.confines++;
    v.confinedUntil = st.round + 1;
    v.wasConfined = true;
    v.used = 2;
    v.lose = 2;
    log(st, `${v.name} was locked up.`);
    st.queue = [{ t: 'text', title: `${v.name} is locked up`, body: 'Lay their figure on its side. They lose the rest of this turn and all of the next one. Whether that was wise, nobody will say until the end.' }];
  };
  E.attack = function (st, uid, who) { if (idle(st)) st.queue = [{ t: 'attack', uid, who }]; };
  E.evade = function (st, uid, who) { if (idle(st)) st.queue = [{ t: 'evade', uid, who }]; };
  E.giveUp = function (st) { finish(null, st, 'fallen'); };

  // Saves made by the first version had no investigators.
  E.migrate = function (sc, st) {
    if (st.v === 2) return Object.assign(st, { pot: st.pot || {}, holder: st.holder || {}, confines: st.confines || 0, noise: st.noise || 0, fired: st.fired || [], supplies: st.supplies || 0, gone: st.gone || [] });
    const fresh = E.newGame(sc, { players: st.players });
    return { ...fresh, ...st, v: 2, inv: fresh.inv, asked: {}, chat: {}, checked: [], queue: st.queue.filter(c => !['node', 'attack', 'activate', 'horror', 'clue'].includes(c.t)) };
  };
})();
