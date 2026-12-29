// Screens and cards. Game rules live in engine.js, story in scenarios/, drawings in art.js.
(function () {
  const $app = document.getElementById('app');
  const KEY = 'keeper.save.v1', PREF = 'keeper.prefs.v1';
  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} if (window.LF) window.LF.mirror(k, v); };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const prefs = Object.assign({ owned: ['base', 'btt', 'soa', 'sot', 'hj', 'pots'], players: 2, difficulty: 'standard', sound: true, music: .6, fx: .8, figures: {}, roster: [] }, load(PREF));
  SCENARIOS.forEach(Engine.prepare);
  // Campaigns remember which night comes next and what each night handed on.
  const CAMP = 'keeper.campaign.v1';
  const campaigns = load(CAMP) || {};
  const night = s => (campaigns[s.campaign.id] || {}).chapter || 1;
  const carried = s => s && s.campaign && night(s) > 1 ? campaigns[s.campaign.id].carries[night(s)] : null;
  const nightsOf = s => SCENARIOS.filter(x => x.campaign && x.campaign.id === s.campaign.id).length;
  // Every box listed is one the owner has; choices saved earlier may name ones they don't.
  if (prefs.setsVersion !== 2) { prefs.owned = Object.keys(SETS); prefs.setsVersion = 2; delete prefs.allSets; store(PREF, prefs); }
  let st = load(KEY), sc = st && SCENARIOS.find(s => s.id === st.sid);
  // A game saved before a story's map was redrawn cannot carry on.
  if (sc && (st.rev || 1) === (sc.rev || 1)) st = Engine.migrate(sc, st); else st = null;
  let wholeMap = false;
  let screen = 'home', panel = null, history = [], view = null, viewKey = '', draft = {}, openSet = null, back = 'home';
  const save = () => { store(KEY, st); store(PREF, prefs); };
  const first = n => (n.startsWith('Father ') ? n.slice(7) : n.split(' ')[0]);

  // ---------- sound (all of it made in audio.js) ----------
  // Private screens stay silent, so nobody can hear what another player is doing.
  const secretScreen = () => screen === 'game' && (!!draft.priv || panel === 'secret' || ['agenda', 'moment', 'madness', 'line'].includes(st && st.queue[0] && st.queue[0].t));
  const sound = name => { if (!secretScreen()) Sound.fx(name); };
  const levels = () => Sound.volume({ on: prefs.sound, music: prefs.music, fx: prefs.fx });
  // ---------- the narrator (recorded clips in voice/) ----------
  // Openings and endings are read aloud. Nothing private is ever spoken.
  const voice = new Audio();
  // The recordings in voice/ are the plain reading, which the owner prefers to the performed ones.
  const VOICED = true;
  let spoken = null;
  const narration = () => {
    const c = screen === 'game' && st && st.queue[0];
    if (!c || !VOICED) return null;
    return c.t === 'text' ? c.voice || null : c.t === 'end' ? `${sc.id}-end-${c.id}` : null;
  };
  const speaking = () => !voice.paused && !voice.ended;
  const hearLabel = () => (speaking() ? '❚❚ Pause the narrator' : voice.currentTime > 0 && !voice.ended ? '▶ Carry on' : voice.ended ? '↺ Hear it again' : '▶ Hear it read');
  function voiceState() {
    Sound.duck(speaking());
    const b = $app.querySelector('[data-a=hear]');
    if (b) b.textContent = hearLabel();
  }
  for (const type of ['play', 'pause', 'ended', 'error', 'emptied']) voice.addEventListener(type, voiceState);
  const playVoice = () => voice.play().catch(voiceState);
  // Called after every redraw: a new card with a recording starts it, leaving the card stops it.
  function narrate() {
    const id = narration();
    if (id !== spoken) {
      spoken = id;
      voice.pause();
      if (id) { voice.src = `voice/${id}.mp3`; if (prefs.sound && prefs.voice !== false) playVoice(); }
      else voice.removeAttribute('src');
    }
    voiceState();
  }
  const hearButton = () => `<div class="row narr">${btn('hear', hearLabel())}</div>`;

  // Which music the screen calls for. Nothing here reads the round, so the music cannot hint at time left.
  function soundScene() {
    if (screen !== 'game' || !st) return { theme: 'title', mood: 'title' };
    const c = st.queue[0], t = c && c.t;
    const tile = c && (c.token ? sc.tokenDefs[c.token].tile : c.t === 'place' ? c.tile : null);
    let mood = 'explore';
    if (secretScreen()) mood = 'private';
    else if (t === 'end') mood = sc.endings[c.id].win ? 'win' : 'lose';
    else if (['attack', 'evade', 'activate', 'horror'].includes(t)) mood = 'combat';
    else if (t === 'alarm' || t === 'drop') mood = 'combat';
    else if (st.phase === 'mythos') mood = 'mythos';
    else if (t === 'talk') mood = 'talk';
    return { theme: sc.sound || 'gaslamp', mood, room: (tile && sc.tiles[tile].sound) || null, menace: st.monsters.length > 0 };
  }
  // The sound that goes with a card as it comes up.
  function cue(c) {
    if (c.t === 'notice') return { damage: 'hit', horror: 'horror', clue: 'clue' }[c.tone] || 'tap';
    if (c.t === 'end') return sc.endings[c.id].win ? 'win' : 'lose';
    return { card: 'item', drop: 'fall', flip: 'horror', check: 'event', choice: 'page', alarm: 'clank', text: 'page', place: 'place', spawn: 'spawn', mythos: 'mythos', clock: 'toll', event: 'event', burden: 'event', return: 'spawn', fallenMonster: 'fall', item: 'item', tally: 'ratchet', talk: 'page', node: 'page' }[c.t];
  }
  const soundControls = () => `<label class="check"><input type="checkbox" id="snd-on" data-snd="on" ${prefs.sound ? 'checked' : ''}><span>Sound on</span></label>
    ${VOICED ? `<label class="check"><input type="checkbox" id="snd-voice" data-narr="1" ${prefs.voice !== false ? 'checked' : ''}><span>Narrator reads openings and endings</span></label>` : ''}
    ${[['music', 'Music and ambience'], ['fx', 'Effects']].map(([k, label]) => `<label class="slider"><span>${label}</span><input type="range" id="snd-${k}" data-snd="${k}" min="0" max="100" step="5" value="${Math.round(prefs[k] * 100)}"></label>`).join('')}`;
  const SPEAKER = on => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>${on ? '<path d="M15.5 8.5q3 3.5 0 7M18.5 5.5q5.5 6.5 0 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' : '<path d="M15 9l6 6M21 9l-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'}</svg>`;

  // ---------- artwork for a tile ----------
  const tileDef = id => ({ ...Engine.tileDef(id), id });
  const side = (nx, ny) => (ny === 1 ? 'n' : ny === -1 ? 's' : nx === 1 ? 'e' : 'w');
  // A photo if there is one, else a drawing in the tile's own orientation (used away from the map).
  function picture(id, ppi = 40) {
    if (Photos.get(id)) return Photos.get(id).img;
    const def = tileDef(id), [W, H] = def.size;
    const doors = Object.keys(def.doors).map(s => { const [x, y, nx, ny] = Engine.slot(def, s); return { x, y: -y, side: side(nx, ny) }; });
    // In a game, dress it like the tile on the map, turned back to read upright.
    const t = screen === 'game' && sc && sc.tiles[id];
    const turn = { 0: (x, y) => [x, y], 90: (x, y) => [1 - y, x], 180: (x, y) => [1 - x, 1 - y], 270: (x, y) => [y, 1 - x] };
    const decor = t && t.decor && t.decor.map(([kind, x, y, extra]) => [kind, ...turn[t.r](x, y), extra]);
    return Art.room({ name: def.name, floor: t ? t.floor : undefined, decor: decor || undefined, w: W, h: H, ppi, doors, corner: 'tl' });
  }
  // Drawing laid out as the tile sits on the table.
  function tableArt(id, ppi = 80) {
    const t = sc.tiles[id], r = Engine.rect(sc, id), def = tileDef(id);
    const doors = Engine.doors(sc, id).map(d => ({ x: d.x - r.x0, y: r.y1 - d.y, side: side(d.nx, d.ny) }));
    return Art.room({ name: def.name, floor: t.floor, decor: t.decor, w: r.x1 - r.x0, h: r.y1 - r.y0, ppi, doors, corner: { 0: 'tl', 90: 'bl', 180: 'br', 270: 'tr' }[t.r] });
  }
  function mapTile(id, hi) {
    const r = Engine.rect(sc, id), t = sc.tiles[id], def = tileDef(id), photo = Photos.get(id);
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    let s = `<g class="tile" data-tile="${id}">`;
    if (photo) {
      const [W, H] = def.size;
      s += `<g transform="translate(${t.x} ${-t.y}) rotate(${-t.r})"><image href="${photo.img}" width="${W}" height="${H}" preserveAspectRatio="none"/><rect width="${W}" height="${H}" fill="none" stroke="#14100d" stroke-width=".14"/>` +
        photo.doors.map(slot => { const [x, y, nx] = Engine.slot(def, slot), vert = nx !== 0; return `<rect class="door" x="${x - (vert ? .16 : .8)}" y="${-y - (vert ? .8 : .16)}" width="${vert ? .32 : 1.6}" height="${vert ? 1.6 : .32}" rx=".12"/>`; }).join('') + '</g>';
    } else s += `<image href="${tableArt(id)}" x="${r.x0}" y="${-r.y1}" width="${w}" height="${h}" preserveAspectRatio="none"/>`;
    if (hi) s += `<rect x="${r.x0}" y="${-r.y1}" width="${w}" height="${h}" class="hi"/>`;
    return s + '</g>';
  }
  function tokenPos(k) {
    if (k.door) return [k.door[0], -k.door[1]];
    const r = Engine.rect(sc, k.tile), w = r.x1 - r.x0, h = r.y1 - r.y0;
    let x = k.at[0] * w, y = k.at[1] * h;
    // Keep clear of the drawn name plate, which sits on the printed corner of the room.
    const corner = { 0: 'tl', 90: 'bl', 180: 'br', 270: 'tr' }[sc.tiles[k.tile].r], wide = Math.min(w, tileDef(k.tile).name.length * .17 + .6), clear = 1.3;
    if (!Photos.get(k.tile) && corner) {
      const inX = corner[1] === 'l' ? x < wide + .3 : x > w - wide - .3, inY = corner[0] === 't' ? y < clear : y > h - clear;
      if (inX && inY) y = corner[0] === 't' ? clear : h - clear;
    }
    return [r.x0 + x, -r.y1 + y];
  }
  const nest = (svg, x, y, size) => svg.replace('<svg class="portrait"', `<svg x="${x}" y="${y}" width="${size}" height="${size}"`);

  // ---------- title ----------
  const setNames = ids => ids.map(i => SETS[i].name).join(', ');
  const LAMP = `<svg class="hero" viewBox="0 0 400 190" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><radialGradient id="hg"><stop offset="0" stop-color="#ffd479" stop-opacity=".9"/><stop offset=".35" stop-color="#f2b33d" stop-opacity=".25"/><stop offset="1" stop-color="#f2b33d" stop-opacity="0"/></radialGradient></defs>
    <path d="M0 190V96l28-22 30 20V60h38v30l26-18 34 24v-48l22-16 22 16v92h20V84l30-20 30 20V70h34v34l32-24 34 24v86z" fill="#1b2d30"/>
    <g fill="#f2b33d" opacity=".55"><rect x="70" y="112" width="7" height="11"/><rect x="175" y="92" width="7" height="11"/><rect x="330" y="124" width="7" height="11"/></g>
    <circle cx="272" cy="62" r="70" fill="url(#hg)" class="flicker"/><path d="M269 80h6v110h-6z" fill="#05090a"/><path d="M258 52h28l-6 28h-16z" fill="#ffd479"/><path d="M254 52l18-13 18 13z M262 80h20v5h-20z M271 30h2v10h-2z" fill="#05090a"/>
    <path d="M0 172q50-8 100 0t100 0 100 0 100 0v18H0z" fill="#0f2a2e"/></svg>`;
  // ---------- the story library ----------
  const SHELF = 'keeper.shelf.v1';
  // What has been played here and which endings it reached. Never anything about the story itself.
  let shelf = load(SHELF) || {};
  const played = id => shelf[id] || { plays: 0, endings: [] };
  function shelve() {
    const was = played(st.sid);
    shelf = { ...shelf, [st.sid]: { plays: was.plays + 1, endings: [...new Set([...was.endings, st.ended])] } };
    st.shelved = true;
    store(SHELF, shelf); save();
  }
  const found = s => Object.keys(s.endings).filter(e => played(s.id).endings.includes(e));
  const seals = s => `<span class="seals" aria-label="${found(s).length} of ${Object.keys(s.endings).length} endings found">${Object.keys(s.endings).map((_, i) => `<i class="${i < found(s).length ? 'full' : ''}"></i>`).join('')}<small>${found(s).length} of ${Object.keys(s.endings).length} endings</small></span>`;
  const minutes = s => (s.length.includes('hour') ? 120 : Math.max(...s.length.match(/\d+/g).map(Number)));
  const CHIPS = [
    ['len', 'short', '75 min or less', s => minutes(s) <= 75], ['len', 'mid', 'About 90 min', s => minutes(s) > 75 && minutes(s) <= 100], ['len', 'long', '2 hours', s => minutes(s) > 100],
    ['level', 'intro', 'Introductory', s => s.difficulty === 'Introductory'], ['level', 'mid', 'Intermediate', s => s.difficulty === 'Intermediate'], ['level', 'hard', 'Hard', s => s.difficulty === 'Hard'],
    ['kind', 'traitor', 'Hidden traitor', s => !!s.agendas], ['kind', 'camp', 'Campaign', s => !!s.campaign],
    ['seen', 'new', 'Not played yet', s => !played(s.id).plays]
  ];
  const filter = { q: '', on: new Set() };
  // One entry a story; a campaign shows the night it has reached.
  const listed = () => SCENARIOS.filter(s => !s.campaign || s.campaign.chapter === Math.min(night(s), nightsOf(s)));
  const haystack = s => {
    const all = s.campaign ? SCENARIOS.filter(x => x.campaign && x.campaign.id === s.campaign.id) : [s];
    return [...all.flatMap(x => [x.title, x.teaser, Covers.about(x.id).line, ...Covers.about(x.id).tags]), s.campaign ? s.campaign.name + ' campaign' : '', s.difficulty, s.agendas ? 'traitor secret' : '', setNames(s.sets)].join(' ').toLowerCase();
  };
  function matches() {
    const words = filter.q.toLowerCase().split(/\s+/).filter(Boolean), groups = {};
    for (const [group, id, , test] of CHIPS) if (filter.on.has(`${group}:${id}`)) (groups[group] = groups[group] || []).push(test);
    return listed().filter(s => Object.values(groups).every(tests => tests.some(t => t(s))) && words.every(w => haystack(s).includes(w)));
  }
  const nightLine = s => `${esc(s.campaign.name)} · ${night(s) > nightsOf(s) ? 'finished' : `night ${s.campaign.chapter} of ${nightsOf(s)}`}`;
  function storyCard(s) {
    const about = Covers.about(s.id);
    return `<button class="story" data-a="story" data-v="${s.id}">
      <span class="art">${Covers.img(s.id)}${played(s.id).plays ? '<span class="ribbon">Played</span>' : ''}</span>
      <span class="words">${s.campaign ? `<span class="kicker">${nightLine(s)}</span>` : ''}<span class="name">${esc(s.title)}</span>
        <span class="line">${esc(about.line)}</span>
        <span class="meta">${s.difficulty} · ${s.length}${s.agendas ? ' · Traitor' : ''}</span>${seals(s)}</span></button>`;
  }
  const storyList = () => {
    const list = matches(), total = listed().length;
    const count = list.length === total ? `${total} stories` : `${list.length} of ${total} stories`;
    return `<p class="count-line" role="status">${count}</p>${list.map(storyCard).join('') || `<div class="card col"><p>No story matches.</p>${btn('clear', 'Show them all')}</div>`}`;
  };
  function home() {
    const chips = CHIPS.map(([group, id, label]) => { const k = `${group}:${id}`; return `<button class="filter ${filter.on.has(k) ? 'on' : ''}" data-a="chip" data-v="${k}" aria-pressed="${filter.on.has(k)}">${label}</button>`; }).join('');
    return `<div class="page"><div class="col library">${LAMP}
      <div class="masthead"><h1>The Lamplighter's Table</h1>
      <p class="muted">A keeper for your own scenarios, played with your tiles, figures and cards. Unofficial and fan-made.</p></div>
      ${st && !st.ended ? `<div class="card resume">${Covers.img(sc.id)}<div class="col"><h3>Game in progress: ${esc(sc.title)}</h3><p class="muted">Your table is as you left it.</p><button class="go big" data-a="resume">Resume</button></div></div>` : ''}
      <input type="search" id="search" placeholder="Search stories: train, ship, family…" value="${esc(filter.q)}" aria-label="Search stories" autocomplete="off">
      <div class="filters">${chips}</div>
      <div class="stories" id="stories">${storyList()}</div>
      <button data-a="screen" data-v="sets">My sets and tile photos</button>
      <div id="extras"></div>
      <div class="card col"><h3>Sound</h3>${soundControls()}</div>
    </div></div>`;
  }
  function storyPage() {
    const s = SCENARIOS.find(x => x.id === draft.sid), about = Covers.about(s.id);
    const missing = s.sets.filter(x => !prefs.owned.includes(x));
    const camp = s.campaign, done = camp && night(s) > nightsOf(s);
    const ends = found(s).map(e => `<li>${esc(s.endings[e].title)}</li>`).join(''), rest = Object.keys(s.endings).length - found(s).length;
    return `<div class="page"><div class="col"><div class="row"><button data-a="screen" data-v="home">Back</button></div>
      <div class="poster">${Covers.img(s.id)}</div>
      ${camp ? `<p class="kicker">${nightLine(s)}</p>` : ''}<h1>${esc(s.title)}</h1>
      <div class="chips">${about.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>
      <div class="parch story"><p>${esc(s.teaser)}</p></div>
      <p class="muted">${s.difficulty} · ${s.length} · 1 to 5 investigators · uses the ${setNames(s.sets)}</p>
      ${s.agendas ? '<p class="secret-tag">Hidden traitors with 3 or more players, using your Agenda cards</p>' : ''}
      ${missing.length ? `<p class="rule">You have not ticked: ${setNames(missing)}.</p>` : ''}
      <button class="go big" data-a="setup" data-v="${s.id}" ${missing.length || done ? 'disabled' : ''}>Set up the table</button>
      ${camp && night(s) > 1 ? `<div class="row">${btn('replay', 'Replay the last night', '', camp.id)}${btn('restart', draft.wipe === camp.id ? 'Tap again to start over' : 'Start the story over', '', camp.id)}</div>` : ''}
      <div class="card col"><h3>Your shelf</h3>${seals(s)}${ends ? `<ul class="list">${ends}</ul>` : ''}<p class="muted">${played(s.id).plays ? `Played ${played(s.id).plays === 1 ? 'once' : played(s.id).plays + ' times'}. ${rest ? `${rest} ending${rest === 1 ? '' : 's'} still unseen.` : 'You have seen every ending.'}` : 'Not played yet.'}</p></div>
    </div></div>`;
  }

  // ---------- which box a piece comes from ----------
  // Our own mark for each set, or the owner's photo of the symbol printed on their pieces.
  const MARK = {
    base: ['#d9a53f', '<circle cx="16" cy="16" r="14.5"/>', '<path d="M7 16l9-8 9 8h-3v8h-4v-5h-4v5h-4v-8z"/>'],
    btt: ['#6fae72', '<rect x="2" y="2" width="28" height="28" rx="4"/>', '<path d="M9 26V13a7 7 0 0114 0v13h-3V13.5a4 4 0 00-8 0V26zM17 14l4 2v10h-4z"/>'],
    soa: ['#7fa3d6', '<path d="M16 1.5l13 7.25v14.5L16 30.5 3 23.25V8.75z"/>', '<path d="M15 15h2v11h-2zM12 25h8v2h-8zM11 8h10l-2 7h-6zM13 7l3-3 3 3z"/>'],
    sot: ['#b08ad8', '<path d="M16 1.5l14.5 11-5.5 18H7l-5.5-18z"/>', '<path d="M8 14l8-6 8 6zM10 15h2.5v8H10zM14.75 15h2.5v8h-2.5zM19.5 15H22v8h-2.5zM8 24h16v2.5H8z"/>'],
    hj: ['#58bfc4', '<path d="M10 1.5h12l8.5 8.5v12L22 30.5H10L1.5 22V10z"/>', '<path d="M16 5a3 3 0 011.2 5.8V13H21v2.4h-3.8v8.4c3-.5 4.800-2.200 5.3-4.3l-2.2.3 3.6-4.4 2 5.3-1.6-.5c-.9 4.4-4 6.8-8.3 7.3-4.3-.5-7.4-2.9-8.3-7.3l-1.6.5 2-5.3 3.6 4.4-2.2-.3c.5 2.1 2.3 3.8 5.3 4.3v-8.400H11V13h3.800v-2.200A3 3 0 0116 5zm0 2a1 1 0 100 2 1 1 0 000-2z"/>'],
    pots: ['#dd7a55', '<path d="M16 1l15 15-15 15L1 16z"/>', '<path d="M20 7c-6-2-11 1-10 5 1 3 9 3 9 6 0 2-4 3-9 1l1 4c7 2 13-1 12-6-1-4-9-3-9-6 0-2 3-2 5-1l3 1 2-3z"/><circle cx="19.5" cy="8.6" r="1" fill="#0b1210"/><path d="M24.5 9.5l3-1.5M24.5 9.5l3 1" stroke="#dd7a55" stroke-width="1"/>']
  };
  const markSvg = id => { const [colour, shape, glyph] = MARK[id]; return `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><g fill="#0b1210" stroke="${colour}" stroke-width="2">${shape}</g><g fill="${colour}">${glyph}</g></svg>`; };
  const mark = id => { const own = Photos.get('sym:' + id); return own ? `<img class="mark own" src="${own.img}" alt="">` : markSvg(id); };
  const boxTag = id => (id ? `<span class="box">${mark(id)}${SETS[id].name}</span>` : '');
  const tileBox = id => boxTag(Engine.tileDef(id).set);
  const monsterBox = type => boxTag(Object.keys(SETS).find(s => SETS[s].monsters[type]));
  const legend = ids => `<div class="legend">${ids.map(boxTag).join('')}</div>`;

  // ---------- sets and tile photos ----------
  const sizeName = d => (d.size[0] === 10.5 ? 'Big' : d.size[1] === 7 ? 'Medium' : 'Small') + ` · ${d.size[0]} × ${d.size[1]} in`;
  function tileCard(id) {
    const d = tileDef(id);
    return `<div class="tcard"><div class="shot" style="aspect-ratio:${d.size[0]}/${d.size[1]}"><img src="${picture(id)}" alt="${d.name}"></div>
      <div class="tmeta"><b>${d.name}</b>${tileBox(id)}<span class="muted">${sizeName(d)} · back: ${Engine.tileDef(d.back).name}</span>
      <button data-a="photo" data-v="${id}" class="${Photos.get(id) ? '' : 'go'}">${Photos.get(id) ? 'Retake or edit' : 'Add photo'}</button></div></div>`;
  }
  function sets() {
    return `<div class="page"><div class="col"><div class="row"><button data-a="screen" data-v="back">Back</button></div>
      <h1>My sets and tiles</h1><p class="muted">Tick what is on your shelf. Photos are kept on this device only. Until a tile has one, you see a drawing with its name, shape and doorways. Each set has a mark, shown beside every tile the story calls for. You can swap ours for a photo of the symbol printed on your pieces.</p>
      ${Object.entries(SETS).map(([sid, s]) => `<div class="card col"><label class="check"><input type="checkbox" id="set-${sid}" data-set="${sid}" ${prefs.owned.includes(sid) ? 'checked' : ''}>${mark(sid)}<h3>${s.name}</h3></label>
        <div class="row"><button data-a="symbol" data-v="${sid}">${Photos.get('sym:' + sid) ? 'Change symbol photo' : 'Photograph its printed symbol'}</button>${Photos.get('sym:' + sid) ? `<span class="muted">Our mark was ${markSvg(sid)}</span>` : ''}</div>
        <button data-a="openset" data-v="${sid}" aria-expanded="${openSet === sid}">${openSet === sid ? 'Hide' : 'Show'} ${Object.keys(s.tiles).length / 2} tiles (${Object.keys(s.tiles).filter(k => Photos.get(k)).length} sides photographed)</button>
        ${openSet === sid ? `<div class="tiles">${Object.keys(s.tiles).map(tileCard).join('')}</div><p class="muted">Monsters: ${Object.values(s.monsters).map(m => m.name).join(', ')}</p>` : ''}</div>`).join('')}
      <p class="muted">Tile and monster lists come from the open-source Valkyrie project (Apache 2.0). The drawings here are original.</p>
    </div></div>`;
  }

  // ---------- setup ----------
  const roster = i => Object.assign(Engine.investigator(i), prefs.roster[i] ? JSON.parse(JSON.stringify(prefs.roster[i])) : {});
  const stepper = (label, value, act, key) => `<div class="step"><span>${label}</span><button data-a="${act}" data-v="${key}|-1" aria-label="Less ${label}">−</button><b>${value}</b><button data-a="${act}" data-v="${key}|1" aria-label="More ${label}">+</button></div>`;
  function setup() {
    const s = SCENARIOS.find(x => x.id === draft.sid), ids = Object.keys(s.tiles), done = ids.filter(k => Photos.get(k)).length;
    const carry = carried(s), count = carry ? carry.inv.length : prefs.players;
    const people = carry ? `<div class="card col"><h3>Your investigators return</h3>${carry.inv.map((v, i) => `<div class="item">${Art.investigator(v.name, i)}<span><b>${esc(v.name)}</b><small>${[v.damage && `starts with ${v.damage} Damage`, v.horror && `starts with ${v.horror} Horror`, v.gear.length && `carries ${v.gear.map(g => g.name).join(', ')}`, v.clues && `${v.clues} Clue${v.clues > 1 ? 's' : ''}`].filter(Boolean).map(esc).join(' · ') || 'No lasting harm'}</small></span></div>`).join('')}<p class="muted">Deal each of them the same cards they ended with, and the Damage or Horror shown.</p></div>` : Array.from({ length: prefs.players }, (_, i) => {
      const v = roster(i);
      return `<details class="card inv" ${draft.open === i ? 'open' : ''} data-det="${i}"><summary>${Art.investigator(v.name, i)}<span class="grow"><b>${v.name}</b><small>Health ${v.health} · Sanity ${v.sanity} · tap to set up</small></span></summary>
        <label class="check">Investigator <select id="who-${i}" data-who="${i}">${Engine.INVESTIGATORS.map(n => `<option ${n === v.name ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <p class="muted">Copy these from the investigator card so the app can roll for you.</p>
        <div class="steps">${stepper('Health', v.health, 'rost', `${i}|health`)}${stepper('Sanity', v.sanity, 'rost', `${i}|sanity`)}${Engine.SKILLS.map(k => stepper(k, v.skills[k], 'rost', `${i}|${k}`)).join('')}</div></details>`;
    });
    const figs = Object.entries(s.figures).map(([k, n]) => `<label class="check"><select id="fig-${k}" data-fig="${k}">${Array.from({ length: n + 1 }, (_, i) => `<option ${i === (prefs.figures[k] ?? n) ? 'selected' : ''}>${i}</option>`).join('')}</select> <span>${Engine.monsterDef(k).name} ${monsterBox(k)}</span></label>`).join('');
    return `<div class="page"><div class="col"><div class="row"><button data-a="story" data-v="${s.id}">Back</button></div>
      <div class="poster slim">${Covers.img(s.id)}</div>
      <h1>${esc(s.title)}</h1>
      ${carry ? '' : `<div class="card col"><h3>Investigators</h3><div class="seg">${[1, 2, 3, 4, 5].map(n => `<button data-a="players" data-v="${n}" class="${prefs.players === n ? 'go' : ''}" aria-pressed="${prefs.players === n}">${n}</button>`).join('')}</div>
        ${s.agendas ? `<p class="rule">${prefs.players >= 3 ? 'Hidden traitors are <b>on</b>. Some of you may secretly be working against the rest.' : 'Hidden traitors need 3 or more investigators. With ' + prefs.players + ' you all play on the same side.'}</p>` : ''}</div>`}
      ${Array.isArray(people) ? people.join('') : people}
      <div class="card col"><h3>Pace</h3><div class="seg">${['standard', 'relaxed'].map(d => `<button data-a="difficulty" data-v="${d}" class="${prefs.difficulty === d ? 'go' : ''}" aria-pressed="${prefs.difficulty === d}">${d[0].toUpperCase() + d.slice(1)}</button>`).join('')}</div><p class="muted">Relaxed gives you longer. Nobody is told how long the night lasts.</p></div>
      <div class="card col"><h3>Get out of the box</h3>${legend(s.sets)}<p>Your investigator cards and figures, the dice, the Damage, Horror, Common Item, Unique Item and Spell decks${s.agendas && count >= 3 ? ', the Agenda deck from Horrific Journeys' : ''}, and the ${s.tokens.join(', ')} tokens.</p>${s.tableNote ? `<p class="rule">${s.tableNote}</p>` : ''}
        <details data-det="tiles" ${draft.open === 'tiles' ? 'open' : ''}><summary>Tile photos: ${done} of ${ids.length} (mild spoiler)</summary><p class="muted">You can also photograph each tile when the story first asks for it.</p><div class="tiles">${draft.open === 'tiles' ? ids.map(tileCard).join('') : ''}</div></details>
        <details data-det="figs" ${draft.open === 'figs' ? 'open' : ''}><summary>Check your figures (spoiler)</summary><p class="muted">Lower a number if you have fewer. The keeper never asks for more than this.</p>${figs}</details></div>
      <button class="go big" data-a="start">Begin the story</button>
      ${st && !st.ended ? '<p class="muted">Beginning replaces your game in progress.</p>' : ''}
    </div></div>`;
  }

  // ---------- shared pieces ----------
  const card = () => st.queue[0];
  const btn = (a, label, cls = '', v = '', extra = '') => `<button class="${cls}" data-a="${a}" data-v="${v}" ${extra}>${label}</button>`;
  const nextBtn = (label = 'Continue') => `<div class="row end">${btn('ok', label, 'go big')}</div>`;
  const head = (title, kicker, art) => `<div class="head">${art || ''}<div>${kicker ? `<p class="kicker">${kicker}</p>` : ''}<h2>${esc(title)}</h2></div></div>`;
  // Anything after ' ~ ' in a line of story is a rule for the table, so it is shown apart from the fiction.
  const effect = t => { const [words, ...rules] = String(t ?? '').split(' ~ '); return { words, rules: rules.map(r => `<p class="rule effect">${esc(r)}</p>`).join('') }; };
  const story = t => { const e = effect(t); return `<div class="parch story ${e.words.length > 150 ? 'long' : ''}"><p>${esc(e.words)}</p></div>${e.rules}`; };
  const rule = t => `<p class="rule">${t}</p>`;
  const who = (list, sel, act, note = () => '', disabled = () => false) =>
    `<div class="who">${list.map(i => `<button data-a="${act}" data-v="${i}" class="${[].concat(sel).includes(i) ? 'on' : ''}" aria-pressed="${[].concat(sel).includes(i)}" ${disabled(i) ? 'disabled' : ''}>${Art.investigator(st.inv[i].name, i)}<span>${first(st.inv[i].name)}</span><small>${note(i)}</small></button>`).join('')}</div>`;
  const bar = (label, val, max, cls) => `<div class="meter ${cls}"><span>${label}</span><i><b style="width:${Math.max(0, Math.min(100, (100 * val) / max))}%"></b></i><em>${val}/${max}</em></div>`;
  const monsterHead = (m, sub) => `<div class="talkhead">${Art.monster(m.type)}<div class="grow"><h2>${esc(m.name)}</h2>${sub ? `<p class="muted">${sub}</p>` : ''}${bar('Health', m.hp, m.max, 'damage')}</div></div>`;
  const moveSelect = m => `<label class="check">It is now in <select id="move-${m.uid}" data-move="${m.uid}">${st.revealed.map(t => `<option value="${t}" ${t === m.tile ? 'selected' : ''}>${Engine.tileDef(t).name}</option>`).join('')}</select></label>`;
  const match = (id, caption) => { const d = tileDef(id); return `<div class="match"><p class="from">From ${tileBox(id)}</p><div class="shot ${d.size[0] === d.size[1] ? 'sq' : ''}" style="aspect-ratio:${d.size[0]}/${d.size[1]}"><img src="${picture(id, 70)}" alt="The ${d.name} tile"></div>${caption ? `<p class="muted">${caption}</p>` : ''}${btn('photo', Photos.get(id) ? 'Edit photo' : 'Photograph this tile', '', id)}</div>`; };

  // A skill test for investigator i: roll in the app, or type what the real dice show.
  function test(i, skill, note = '', appOnly = false) {
    const v = st.inv[i], t = draft.test && draft.test.i === i && draft.test.skill === skill ? draft.test : (draft.test = { i, skill, mod: 0, rolls: null, flip: [] });
    const n = Math.max(0, v.skills[skill] + t.mod);
    let s = `<div class="test"><p><b>${first(v.name)}</b> tests <b>${skill}</b>${note ? `. ${note}` : ''}</p>`;
    if (!t.rolls) {
      s += `<div class="row center">${btn('mod', '−', 'round', -1, 'aria-label="One die fewer"')}${btn('roll', `Roll ${n} dice`, 'go big')}${btn('mod', '+', 'round', 1, 'aria-label="One die more"')}</div>
        ${appOnly ? '<p class="muted">Roll here, so nobody else sees the dice.</p>' : `<p class="muted">Or roll your own dice and tap your successes.</p><div class="nums">${[0, 1, 2, 3, 4, 5].map(k => btn('tested', k === 5 ? '5+' : k, '', k)).join('')}</div>`}`;
    } else {
      const ok = t.rolls.filter((f, k) => f === 'success' || t.flip.includes(k)).length;
      const spare = v.clues - t.flip.length;
      s += `<div class="dice">${t.rolls.map((f, k) => { const shown = t.flip.includes(k) ? 'success' : f; const can = f === 'clue' && (t.flip.includes(k) || spare > 0); return can ? `<button class="die" data-a="flip" data-v="${k}" aria-label="Spend a Clue on this die">${Art.die(shown)}</button>` : `<span class="die">${Art.die(shown)}</span>`; }).join('') || '<p class="muted">No dice to roll.</p>'}</div>
        <p class="count"><b>${ok}</b> success${ok === 1 ? '' : 'es'}</p>${t.rolls.includes('clue') ? `<p class="muted">${v.clues ? `Tap a magnifier to spend a Clue on it. ${spare} Clue${spare === 1 ? '' : 's'} left.` : 'A magnifier only counts if you spend a Clue, and there are none to spend.'}</p>` : ''}
        ${btn('tested', 'Use this result', 'go big', ok)}`;
    }
    return s + '</div>';
  }

  // Pick who is affected, then each of them tests in turn.
  function group(spec) {
    const alive = Engine.alive(st).filter(i => !spec.skip || !spec.skip.includes(i));
    if (!alive.length) return nextBtn('No one is left to test');
    const carrier = spec.who === 'carrier' && (alive.includes(st.holder[spec.item]) ? st.holder[spec.item] : alive[0]);
    const g = draft.group || (draft.group = { sel: spec.who === 'carrier' ? [carrier] : spec.who === 'all' ? [...alive] : [], at: spec.who === 'carrier' ? 0 : -1, results: [], one: spec.who === 'one' });
    if (g.at < 0) {
      return `<p><b>${spec.pick || 'Who is affected?'}</b></p>${who(alive, g.sel, 'gpick', () => '')}<div class="row end">${spec.who === 'some' ? btn('gnone', 'Nobody') : ''}${btn('ggo', g.sel.length > 1 ? `These ${g.sel.length}` : 'Confirm', 'go big', '', g.sel.length ? '' : 'disabled')}</div>`;
    }
    return (g.sel.length > 1 ? `<p class="kicker">${g.at + 1} of ${g.sel.length}</p>` : '') + test(g.sel[g.at], spec.skill, spec.stakes);
  }

  const stakes = c => [c.damage && `suffer ${c.damage} Damage`, c.horror && `suffer ${c.horror} Horror`, c.actions && 'lose an action'].filter(Boolean).join(' and ');
  const checkSpec = c => ({ who: c.who, pick: c.pick, skill: c.skill, stakes: [stakes(c) && `With no successes, ${stakes(c)}`, c.gain && (c.gain > 1 ? `A success gains ${c.gain} Clues` : 'A success gains a Clue')].filter(Boolean).join('. ') });
  const phaseSteps = k => `<div class="steps4">${['Night', 'Event', 'Monsters', 'Horror'].map((n, i) => `<span class="${i === k ? 'on' : i < k ? 'done' : ''}">${n}</span>`).join('')}</div>`;

  // ---------- cards ----------
  // The tile to fetch: its picture beside the box it comes from and the name on its other side.
  const tileRow = id => { const d = tileDef(id); return `<div class="lay"><div class="shot ${d.size[0] === d.size[1] ? 'sq' : ''}" style="aspect-ratio:${d.size[0]}/${d.size[1]}"><img src="${picture(id, 70)}" alt="The ${d.name} tile"></div><div><p class="from">From ${tileBox(id)}</p><p class="muted">${sizeName(d)} · back: ${Engine.tileDef(d.back).name}</p>${btn('photo', Photos.get(id) ? 'Edit photo' : 'Photograph it', '', id)}</div></div>`; };
  // Every marker in a room, with what the party can tell about it from where they stand.
  const marksIn = id => st.tokens.filter(k => sc.tokenDefs[k].tile === id);
  const markList = (id, title, numbered) => {
    const list = marksIn(id);
    return list.length ? `${title ? `<p class="kicker">${esc(title)}</p>` : ''}<ul class="marks">${list.map((k, n) => { const d = sc.tokenDefs[k]; return `<li><span class="mi">${Art.icon(d.type)}${numbered ? `<b class="num">${n + 1}</b>` : ''}</span><div><p><b>${esc(d.label)}</b> <small>${d.type[0].toUpperCase() + d.type.slice(1)}</small></p><p class="muted">${esc((sc.intros || {})[k] || '')}</p></div></li>`; }).join('')}</ul>` : '';
  };
  const marksTitle = id => `Put a token on each · ${marksIn(id).length} here`;
  function placement(id) {
    const photo = Photos.get(id);
    let need = null;
    for (const other of st.revealed) {
      if (other === id) break;
      const theirs = Engine.doors(sc, other);
      const d = Engine.doors(sc, id).find(a => theirs.some(b => Math.abs(a.x - b.x) < .1 && Math.abs(a.y - b.y) < .1));
      if (d) { need = d.slot; break; }
    }
    return head(`Lay the ${tileDef(id).name}`, 'Explore') + tileRow(id) +
      (sc.tableNote && st.revealed[0] === id ? rule(sc.tableNote) : '') +
      (photo && need && !photo.doors.includes(need) ? rule('Your photo has no doorway marked where this room joins. Check how the tile is turned, or edit its doorways.') : '') +
      `${story(sc.reveals[id].text)}${markList(id, marksTitle(id), true)}${nextBtn('It is placed')}`;
  }

  // A puzzle is drawn the first time it is opened and then kept with the game, so it can be left and come back to.
  function puzzleState(id) {
    st.puz = st.puz || {};
    if (!st.puz[id]) {
      const p = sc.puzzles[id], kind = PUZZLES.get(p.type), level = prefs.difficulty === 'relaxed' ? 'Introductory' : sc.difficulty;
      const start = Object.assign(kind.make(kind.byLevel ? PUZZLES.level(level) : PUZZLES.moves(level)), p.exit ? { exit: p.exit } : {});
      st.puz[id] = { start, now: JSON.parse(JSON.stringify(start)) };
      save();
    }
    return st.puz[id];
  }
  function puzzle(c) {
    const p = sc.puzzles[c.id];
    if (!p.type) return lensBox(c);
    const kind = PUZZLES.get(p.type), s = puzzleState(c.id), done = kind.solved(s.now);
    return head(p.title, 'Puzzle', Art.icon('interact')) + story(p.text) +
      `<p class="muted">${esc(p.how || kind.how)}${done || kind.byLevel ? '' : ` It can be done in ${s.now.need} moves from the start.`}</p><div class="pz">${kind.view(s.now)}</div>` +
      (done ? `<p class="rule">Solved.</p><div class="row end">${btn('pzdone', 'Continue', 'go big')}</div>`
        : `<div class="row end">${btn('cancel', 'Step away')}${btn('pzreset', 'Start over')}${btn('pzskip', draft.pzsure ? 'Tap again to skip it' : 'Call it solved')}</div>`);
  }
  // The lens code and its clues. An old save keeps the colours it was started with.
  const lensCode = () => (st && st.lens) || { answer: sc.puzzles.lenses.answer, start: sc.puzzles.lenses.colors.slice(0, 4) };
  function newLensCode(scn) {
    const p = scn.puzzles && scn.puzzles.lenses;
    if (!p) return undefined;
    const pick = n => Math.floor(Math.random() * n), n = p.colors.length;
    const answer = [...p.colors].map(c => [Math.random(), c]).sort().slice(0, p.answer.length).map(x => x[1]);
    // Share the wanted number of taps out among the lenses, then start each that many taps short.
    const taps = answer.map(() => 0);
    for (let left = PUZZLES.moves(scn.difficulty); left; ) { const i = pick(taps.length); if (taps[i] < n - 1) { taps[i]++; left--; } }
    return { answer, start: answer.map((c, i) => p.colors[(p.colors.indexOf(c) - taps[i] + n) % n]) };
  }
  const fillCodes = html => (sc && sc.puzzles && sc.puzzles.lenses ? html.replace(/\{([Ll])([1-4])\}/g, (m, l, i) => { const c = lensCode().answer[i - 1]; return l === 'L' ? c : c.toLowerCase(); }) : html);
  function lensBox(c) {
    const p = sc.puzzles[c.id], g = st.guesses[c.id] || [];
    draft.lens = draft.lens || [...lensCode().start];
    const hex = { Amber: '#f2b33d', Green: '#6fbf73', Red: '#d0634f', Blue: '#6f9bd8', White: '#e8e8df' };
    const hints = p.hints.filter(h => Engine.cond(st, h.if)).map(h => `<p class="rule">${esc(h.text)}</p>`).join('');
    const guesses = g.map(x => `<div class="guess">${x.g.map(k => `<span style="background:${hex[k]}" title="${k}"></span>`).join('')}<small>${x.exact} in place · ${x.near} elsewhere</small></div>`).join('');
    const i = c.who ?? st.actor ?? 0, v = st.inv[i];
    return head('The lens box', 'Puzzle', Art.icon('interact')) + `${hints || '<p class="muted">You have no hints yet. Searching the house may turn some up.</p>'}${guesses}
      <p class="muted">By the rules ${first(v.name)} gets one try for each point of ${p.movesSkill}, ${v.skills[p.movesSkill]} in all. The app does not count them. Tap a lens to turn it.</p>
      <div class="lenses">${draft.lens.map((k, n) => `<button class="lens" data-a="lens" data-v="${n}" style="--c:${hex[k]}">${k}</button>`).join('')}</div>
      <div class="row end">${btn('cancel', 'Step away')}${btn('guess', 'Try the catch', 'go big')}</div>`;
  }

  function nodeCard(c) {
    const n = sc.nodes[c.id], k = c.token && sc.tokenDefs[c.token], alive = Engine.alive(st);
    let out = head(n.title, k ? Engine.tileDef(k.tile).name : '', k ? Art.icon(k.type) : '') + story(n.text);
    if (c.token) {
      if (!Engine.canAct(st, c.who)) c.who = alive.find(i => Engine.canAct(st, i));
      out += `<p class="muted">Who is doing this?</p>${who(alive, c.who, 'actor')}`;
    }
    if (n.need && !Engine.cond(st, n.need)) return head(n.title, k ? Engine.tileDef(k.tile).name : '', k ? Art.icon(k.type) : '') + rule(n.locked) + `<div class="row end">${btn('cancel', 'Close', 'go')}</div>`;
    const i = c.who ?? alive[0], cancel = n.noCancel ? '' : btn('cancel', 'Not now');
    if (n.buttons) out += `<div class="choices">${n.buttons.map((b, j) => (Engine.cond(st, b.if) && b.do.length ? btn('choose', esc(b.label), '', j) : '')).join('')}</div><div class="row end">${cancel}</div>`;
    else if (n.test) out += (n.test.progress ? bar('Progress', st.progress[n.test.progress] || 0, Engine.total(st, n.test.total), 'prog') : '') + test(i, n.test.skill) + `<div class="row end">${cancel}</div>`;
    else out += `<div class="row end">${c.token ? cancel : ''}${btn('ok', !c.token ? 'Continue' : (n.do || []).some(f => f.puzzle) ? 'Take a closer look' : 'Do it', 'go big')}</div>`;
    return out;
  }

  function talkCard(c) {
    const p = sc.people[c.who_], alive = Engine.alive(st);
    if (!Engine.canAct(st, c.who)) c.who = alive[0] ?? c.who;
    const said = [{ from: 'them', text: p.greet }, ...(st.chat[c.who_] || [])];
    // Only what has just been said slides in.
    const fresh = heard.who === c.who_ ? heard.n : said.length;
    const bubbles = said.map((b, n) => { const e = effect(b.text); return `<div class="say ${b.from} ${n >= fresh ? 'new' : ''}">${b.from === 'you' ? `<small>${first(b.name)}</small>` : ''}<p>${esc(e.words)}</p>${e.rules}</div>`; }).join('');
    heard = { who: c.who_, n: said.length };
    const t = draft.topic && p.topics.find(x => x.id === draft.topic);
    let foot;
    if (c.closed) foot = `<div class="row end">${btn('leave', 'End the conversation', 'go big')}</div>`;
    else if (t) foot = `<p class="asking">“${esc(t.ask)}”</p>` + test(c.who, t.test.skill, 'This ends the conversation') + `<div class="row end">${btn('untopic', 'Ask something else')}</div>`;
    else foot = (c.begun ? '' : `<p class="muted">Who is talking?</p>${who(alive, c.who, 'actor')}`) +
      `<div class="choices">${Engine.topics(sc, st, c.who_).map(x => btn('topic', `${esc(x.ask)}${x.test ? `<small>${x.test.skill} test</small>` : ''}`, '', x.id)).join('') || '<p class="muted">Nothing more to ask.</p>'}</div><div class="row end">${btn('leave', c.begun ? 'End the conversation' : 'Step away')}</div>`;
    return `<div class="talkhead">${Art.person(p.portrait)}<div><h2>${p.name}</h2><p class="muted">${p.role}</p></div></div><div class="chat" id="chat">${bubbles}</div><div class="foot">${foot}</div>`;
  }

  const HITS = {
    unarmed: ['Your knuckles find something that gives.', 'You drive a shoulder into it and feel it stagger.', 'A boot, well placed. It folds further than a person should.'],
    melee: ['It connects with a wet, heavy sound.', 'The edge goes in and does not come out easily.', 'You feel the blow all the way up to your elbow. So does it.'],
    firearm: ['The shot tells. Something spatters the wall.', 'The muzzle flash shows you exactly where it went, and you wish it had not.', 'It jerks as the round goes home.'],
    spell: ['The words take hold, and it shudders as if something had it by the spine.', 'The air goes tight around it, and then tighter.', 'It hears you. It very much wishes it had not.']
  }, MISSES = {
    unarmed: ['It is like punching wet sacking.', 'You swing at where it was.', 'Your fist glances off something that should not be that hard.'],
    melee: ['The swing bites nothing but air.', 'It leans out of the way, far further than a spine allows.', 'You catch the furniture instead.'],
    firearm: ['The shot goes into the woodwork.', 'Your hand jumps, and the round goes high.', 'You would swear you hit it. It does not seem to think so.'],
    spell: ['The words come out wrong and die in the air.', 'Something else finishes your sentence, and nothing happens.', 'You lose your place, and it smiles.']
  };
  function attackCard(c) {
    const m = st.monsters.find(x => x.uid === c.uid), alive = Engine.alive(st);
    if (!m) return head('Attack') + nextBtn();
    const out = monsterHead(m, `In the ${Engine.tileDef(m.tile).name}`);
    if (!Engine.canAct(st, c.who)) c.who = alive.find(i => Engine.canAct(st, i));
    const v = st.inv[c.who], g = draft.weapon;
    if (!g) {
      const arms = [{ id: 'fists', name: 'Fists and elbows', type: 'unarmed', damage: 1 }, ...v.gear.filter(x => Engine.WEAPONS[x.type])];
      return out + `<p class="muted">Who attacks?</p>${who(alive, c.who, 'actor')}
        <p><b>With what?</b></p><div class="choices">${arms.map(x => btn('weapon', `${esc(x.name)}<small>${x.type === 'spell' ? 'Lore test, damage from the card' : `${Engine.WEAPONS[x.type]} test · ${x.damage} damage`}</small>`, '', x.id)).join('')}</div>
        <div class="row end">${btn('cancel', 'Back')}${btn('invof', 'Add a weapon card', '', c.who)}</div>`;
    }
    if (draft.hits === undefined) {
      const text = { unarmed: 'You go in with fists and elbows.', melee: 'You step inside its reach and swing.', firearm: 'You steady your wrist and squeeze.', spell: 'The words feel wrong in your mouth, which means they are working.' }[g.type];
      return out + story(text) + test(c.who, Engine.WEAPONS[g.type]) + `<div class="row end">${btn('unweapon', 'Different weapon')}</div>`;
    }
    const beat = (c.uid + st.round) % 3;
    if (!draft.hits) return out + story(MISSES[g.type][beat]) + `<div class="row end">${btn('strike', 'Continue', 'go big', 0)}</div>`;
    const dmg = draft.dmg ?? (g.type === 'spell' ? 1 : g.damage);
    return out + story(HITS[g.type][beat]) + `<p class="muted">${g.type === 'spell' ? 'Follow your Spell card, then set the damage it deals.' : 'Adjust if a card adds or takes away damage.'}</p>
      <div class="row center">${btn('dmg', '−', 'round', -1)}<b class="huge">${dmg}</b>${btn('dmg', '+', 'round', 1)}</div><div class="row end">${btn('strike', `Deal ${dmg} damage`, 'go big', dmg)}</div>`;
  }

  function mythosMonster(c) {
    const m = st.monsters.find(x => x.uid === c.uid);
    if (!m) return head('Monsters') + nextBtn();
    const mt = sc.monsterText[m.type], a = mt.attacks[c.atk], alive = Engine.alive(st);
    let out = phaseSteps(2) + monsterHead(m, `In the ${Engine.tileDef(m.tile).name}`);
    if (draft.target === undefined) {
      if (draft.moved) out += story(`The ${Engine.monsterDef(m.type).name} ${mt.move}`) + '<p class="muted">Move its figure. If it crossed into another room, change it here.</p>' + moveSelect(m) + '<p><b>Is it beside anyone now?</b></p>';
      else out += '<p><b>Is an investigator in its space?</b> Tap who it goes for.</p>';
      return out + who(alive, [], 'target', () => '') + `<div class="row end">${draft.moved ? btn('ok', 'Nobody, done', 'go') : btn('moved', 'Nobody in its space')}</div>`;
    }
    const what = [a.damage && `${a.damage} Damage`, a.horror && `${a.horror} Horror`].filter(Boolean).join(' and ');
    return out + story(a.text) + test(draft.target, a.skill, `Each success prevents 1 of ${what}`) + `<div class="row end">${btn('untarget', 'Change target')}</div>`;
  }

  const NIGHT = {
    'after-hours': 'The museum takes its turn.', 'black-cargo': 'The sea takes its turn.', 'green-mouth': 'The forest takes its turn.',
    'house-turns': 'The sleeper turns over.', 'last-lamp': 'The dark takes its turn.', 'night-mail': 'The line takes its turn.',
    'tomorrows-edition': 'The presses take their turn.', 'vellmouth-1': 'The family takes its turn.', 'vellmouth-2': 'The tide takes its turn.',
    'vellmouth-3': 'The deep takes its turn.', 'ward-nine': 'The night shift takes over.', 'waterline': 'The water takes its turn.'
  };
  function cardHTML(c) {
    const mon = c.uid && st.monsters.find(m => m.uid === c.uid);
    switch (c.t) {
      case 'text': return (/-intro0$/.test(c.voice || '') ? `<div class="poster slim">${Covers.img(sc.id)}</div>` : '') + head(c.title) + story(c.body) + (VOICED && c.voice ? hearButton() : '') + nextBtn();
      case 'setup': return setupCard();
      case 'card': return takeCard(c);
      case 'figures': return head('Place the investigators') + rule(`Set every investigator figure in the <b>${Engine.tileDef(sc.start.tile).name}</b> ${tileBox(sc.start.tile)}.`) + nextBtn('Done');
      case 'begin': return head('Investigator phase') + rule('Investigators usually take two actions each, in any order. The app does not count them. End the phase when you are ready.') + '<p>Tap a marker on the map to search, talk or explore. Tap a monster to attack it. Tap a portrait below to choose who is acting.</p>' + (st.secrets ? '<p>The Menu holds your secret, and a way to lock someone up if you stop trusting them.</p>' : '') + nextBtn('Start');
      case 'newround': return head('Investigator phase') + '<p>Take your turns, then end the phase when you are ready.</p>' + nextBtn();
      case 'drop': return head('A car is lost') + rule(`Take ${c.tiles.map(t => `the <b>${Engine.tileDef(t).name}</b> ${tileBox(t)}`).join(' and ')} off the table, with anything on ${c.tiles.length > 1 ? 'them' : 'it'}. Monsters there are gone.`) + nextBtn('It is gone');
      case 'flip': return head('The room turns over', 'Explore') + rule(`Turn the <b>${Engine.tileDef(c.from).name}</b> over to the <b>${Engine.tileDef(c.to).name}</b>. Its old tokens come off. Figures and monsters stay.`) + tileRow(c.to) + story(sc.reveals[c.to].text) + markList(c.to, marksTitle(c.to), true) + nextBtn('It is turned');
      case 'check': return head(c.title) + (c.text ? story(c.text) : '') + group(checkSpec(c.check));
      case 'choice': { const d = sc.choices[c.id]; return head(d.title) + story(d.text) + `<div class="choices">${d.options.map((o, j) => (Engine.cond(st, o.if) ? btn('option', `${esc(o.label)}${o.note ? `<small>${esc(o.note)}</small>` : ''}`, 'big', j) : '')).join('')}</div>`; }
      case 'alarm': { const m = sc.noise.marks[c.i]; return head(m.title, sc.noise.kicker || 'The noise') + story(m.text) + nextBtn(); }
      case 'deal': return head('Not everyone here is what they seem') + story('Some of you may have family under the sea.') + rule('You will each take one Agenda card in turn, and look at its back where nobody else can see. Ignore any goal printed on the card. This story gives its own, here on the screen.') + nextBtn('Begin, one at a time');
      case 'agenda': return agendaCard(c);
      case 'madness': return madnessCard(c);
      case 'edition': return head('The last page', 'Stop press') + story(sc.edition.text) + rule('One at a time, each investigator takes the phone, chooses a line and may add a few words of their own. Nobody else looks.') + nextBtn('Start writing');
      case 'line': return lineCard(c);
      case 'press': return pressCard(c);
      case 'moment': return momentCard(c);
      case 'station': return stationCard(c);
      case 'tally': return tallyCard(c);
      case 'burden': return phaseSteps(1) + head(sc.burden.title, 'Mythos event') + story(sc.burden.text) + group({ ...checkSpec(sc.burden.check), item: sc.burden.item });
      case 'place': return placement(c.tile);
      case 'spawn': return mon ? head(`${mon.name} appears`, 'Monster', Art.monster(mon.type)) + (sc.arrivals && sc.arrivals[mon.name] ? story(sc.arrivals[mon.name]) : '') + rule(`Place a <b>${Engine.monsterDef(mon.type).name}</b> figure ${monsterBox(mon.type)} in the <b>${Engine.tileDef(mon.tile).name}</b>, as far from the investigators as the room allows.`) + nextBtn('It is placed') : head('Monster') + nextBtn();
      case 'fallenMonster': return head(`${c.name} falls`, '', Art.monster(c.type)) + story(c.boss ? 'It folds back under the water. The water does not stop moving. Use the time.' : c.type === 'Ghost' ? 'It thins like breath on glass, and is gone.' : ['It goes down hard, and stays down.', 'It comes apart, and the pieces have the manners to stay apart.', 'It goes still. This time it means it.'][(c.name.length + st.round) % 3]) + rule('Remove its figure from the table.') + nextBtn();
      case 'notice': return head(c.title, '', Art.investigator(st.inv[c.who].name, c.who)) + rule(c.body) + nextBtn();
      case 'item': { const k = sc.itemCards && sc.itemCards[c.item]; return head(c.item, 'Story item', Art.icon('search')) + `<p>The party now carries the <b>${esc(c.item)}</b>. Any of you may use it.</p>${k ? rule(`To stand for it on the table, take <b>${CARDS[k].name}</b> from ${fromDeck(k)}. If you can't find it, any token will do.`) : ''}${nextBtn()}`; }
      case 'node': return nodeCard(c);
      case 'talk': return talkCard(c);
      case 'puzzle': return puzzle(c);
      case 'attack': return attackCard(c);
      case 'evade': {
        if (!mon) return head('Evade') + nextBtn();
        const mt = sc.monsterText[mon.type];
        if (draft.result === undefined) return head(`Slip past ${mon.name}`, 'Evade check', Art.monster(mon.type)) + '<p>Needed to leave its space, or to do anything but attack or move.</p>' + test(c.who, 'Agility') + `<div class="row end">${btn('cancel', 'Back')}</div>`;
        return head(draft.result ? 'You slip past' : 'It catches you', 'Evade check', Art.monster(mon.type)) + story(draft.result ? mt.evade : 'It is faster than you hoped. ~ By the rules that action is lost.') + `<div class="row end">${btn('evaded', 'Continue', 'go big', draft.result)}</div>`;
      }
      case 'mythos': return `<div class="banner"><h1>Mythos phase</h1><p>Hands off the investigators. ${NIGHT[sc.id] || 'The night takes its turn.'}</p>${nextBtn('Let it')}</div>`;
      case 'clock': { const k = sc.clock[c.i]; return phaseSteps(0) + head(k.title, 'The night') + story(k.text) + (k.check ? group(checkSpec(k.check)) : nextBtn()); }
      case 'return': return phaseSteps(0) + head('The water rises again') + story('The thing under the house has not gone. It has only been waiting.') + nextBtn();
      case 'event': { const ev = sc.events.find(e => e.id === c.id); return phaseSteps(1) + head(ev.title, 'Mythos event') + story(ev.text) + (ev.check ? group(checkSpec(ev.check)) : nextBtn()); }
      case 'activate': return mythosMonster(c);
      case 'horror': {
        const h = sc.monsterText[c.type].horror[c.i], mine = st.monsters.filter(m => m.type === c.type);
        if (!mine.length) return head('Horror') + nextBtn();
        return phaseSteps(3) + head('Horror check', mine.map(m => m.name).join(' and '), Art.monster(c.type)) + story(h.text) +
          group({ who: 'some', pick: 'Who is within 3 spaces of it?', skill: h.skill, stakes: `Each success prevents 1 of ${h.amount} Horror`, skip: st.checked });
      }
      case 'end': return endCard(c);
    }
    return '';
  }

  // ---------- private screens ----------
  const SIGNS = ['●', '■', '▲', '◆', '★', '✚', '☾︎', '♠︎', '♣︎'];
  const ROLE = { human: 'Human', hybrid: 'Deep One hybrid' };
  const goalText = v => sc.goals[v.secret.role].find(g => g.id === v.secret.goal).text;
  // The private step belongs to one investigator. Anyone else starts again at the hand-over screen.
  const priv = (i, start = 'pass') => (draft.priv && draft.priv.who === i ? draft.priv : (draft.priv = { who: i, step: start, sign: [], order: Math.random() < .5 ? ['human', 'hybrid'] : ['hybrid', 'human'] }));
  const passScreen = (i, label = `I am ${first(st.inv[i].name)}, and only I can see`) => `<div class="banner private">${Art.investigator(st.inv[i].name, i)}<h1>Pass the phone to ${first(st.inv[i].name)}</h1><p>Everyone else, eyes away from the screen.</p><div class="row end">${btn('pready', label, 'go big')}</div></div>`;
  function signPad(title, note) {
    const p = draft.priv;
    return `<div class="banner private"><p class="kicker">${first(st.inv[p.who].name)} only</p><h2>${title}</h2>${note ? `<p>${note}</p>` : ''}
      <p class="dots" aria-label="${p.sign.length} of 3 chosen">${[0, 1, 2].map(k => `<i class="${k < p.sign.length ? 'full' : ''}"></i>`).join('')}</p>
      <div class="pad">${SIGNS.map((s, k) => btn('psym', s, '', k)).join('')}</div>
      <div class="row center">${btn('pclear', 'Clear')}${p.step === 'check' ? btn('pforgot', p.sure ? 'Tap again. This goes in the journal' : 'I forgot my sign') : ''}</div></div>`;
  }
  const checkPad = () => signPad('Your three symbols', draft.priv.wrong ? '<b>That is not your sign.</b>' : '');
  const newPad = () => (draft.priv.step === 'sign' ? signPad('Choose a secret sign', 'Three symbols, in order. You will need them each time this app asks you something in private.') : signPad('Once more', draft.priv.wrong ? '<b>Those did not match.</b> Start again.' : 'Enter the same three symbols.'));

  function agendaCard(c) {
    const i = c.who, p = priv(i), v = st.inv[i];
    if (p.step === 'pass') return passScreen(i);
    if (p.step === 'sign' || p.step === 'again') return newPad();
    if (p.step === 'role') return `<div class="banner private"><p class="kicker">${first(v.name)} only</p><h2>Take the top Agenda card</h2><p>Look at its back without showing anyone. If it asks for more than ${st.players} players, slide it under the deck and take the next.</p><p><b>What does it say you are?</b></p>
      <div class="choices">${p.order.map(r => btn('prole', `I am ${r === 'human' ? 'Human' : 'a Deep One hybrid'}`, 'big', r)).join('')}</div><p class="muted">Keep the card face down in front of you.</p></div>`;
    return `<div class="banner private"><p class="kicker">${first(v.name)} only</p><h2>You are ${v.secret.role === 'human' ? 'Human' : 'a Deep One hybrid'}</h2>${story(goalText(v))}<p>Read it twice. You can see it again from the Menu.</p><div class="row end">${btn('pdone', 'Hide it and pass on', 'go big')}</div></div>`;
  }

  // ---------- losing your reason ----------
  // The story's own secret for one investigator. It is read in private and never spoken.
  const secretGoal = i => { const g = Engine.madGoal(sc, st, i); return `<h2>${esc(g.title)}</h2>${story(g.text)}<p>This replaces whatever you wanted before. You can still win or lose on your own, whatever happens to the others. If you are eliminated, you lose.</p>`; };
  function madnessCard(c) {
    const i = c.who, p = priv(i), v = st.inv[i];
    if (p.step === 'pass') return `<div class="banner private">${Art.investigator(v.name, i)}<h1>Something has changed in ${first(v.name)}</h1><p>Pass the phone to ${first(v.name)}. Everyone else, eyes away from the screen.</p><div class="row end">${btn('pready', `I am ${first(v.name)}, and only I can see`, 'go big')}</div></div>`;
    return `<div class="banner private"><p class="kicker">${first(v.name)} only</p>${secretGoal(i)}<p>Keep it to yourself. You can read it again from the Menu. Do not draw an Insane card.</p><div class="row end">${btn('pdone', 'Hide it and pass back', 'go big')}</div></div>`;
  }

  // ---------- the last page ----------
  const lineText = (l, i, name) => l.text.replace('{me}', first(st.inv[i].name).toUpperCase()).replace('{name}', name === undefined || name === null ? '…' : first(st.inv[name].name).toUpperCase());
  function lineCard(c) {
    const i = c.who, p = priv(i), v = st.inv[i];
    if (p.step === 'pass') return passScreen(i);
    const lines = sc.edition.lines.filter(l => Engine.cond(st, l.if)), chosen = lines.find(l => l.id === p.line);
    const names = chosen && chosen.name ? `<p><b>Who?</b></p>${who(st.inv.map((_, k) => k), p.named ?? [], 'lname', () => '')}` : '';
    return `<div class="banner private"><p class="kicker">${first(v.name)} only</p><h2>Write tomorrow's page</h2>
      <p>You hold ${v.clues} Clue${v.clues === 1 ? '' : 's'}. Only one line will print.</p>
      <div class="choices">${lines.map(l => btn('lpick', `<b>${esc(lineText(l, i, p.named))}</b><small>${esc(l.note)}</small>`, p.line === l.id ? 'go' : '', l.id)).join('')}</div>${names}
      <label class="words-in">A few words of your own, if you like<input type="text" id="lwords" maxlength="90" autocomplete="off" value="${esc(p.words || '')}"></label>
      <div class="row end">${btn('lsave', 'Set it and pass on', 'go big', '', chosen && (!chosen.name || p.named !== undefined) ? '' : 'disabled')}</div></div>`;
  }
  function pressCard(c) {
    const out = st.printed, def = sc.edition.lines.find(l => l.id === out.id);
    return `<div class="banner"><p class="kicker">Tomorrow's edition</p><div class="frontpage"><small>Late final · one line</small><h1>${esc(lineText(def, out.who, out.name))}</h1>${out.words ? `<p>${esc(out.words)}</p>` : ''}<small>Set by ${esc(first(st.inv[out.who].name))}</small></div>
      <p>${out.ok ? 'The rollers take it.' : 'The rollers stick on it. It is not true, and the press sets its own story instead.'}</p>${nextBtn('Read on')}</div>`;
  }

  function momentCard(c) {
    const i = c.who, p = priv(i), v = st.inv[i], m = sc.moments[c.id];
    if (p.step === 'pass') return passScreen(i);
    if (m.visions) return `<div class="banner private"><p class="kicker">${first(v.name)} only</p><h2>${esc(m.title)}</h2>${story(m.options[c.see].sign)}<p>Remember it. You may describe it to the others, truthfully or not.</p><div class="row end">${btn('pdone', 'Hide it and pass on', 'go big')}</div></div>`;
    if (p.step === 'check') return checkPad();
    if (p.step === 'newsign' || p.step === 'sign' || p.step === 'again') return newPad();
    const opts = m[v.secret.role];
    if (p.step === 'result') return `<div class="banner private"><h2>${esc(m.title)}</h2>${story(opts[p.pick].text)}<div class="row end">${btn('pmoment', 'Hide it and pass on', 'go big', p.pick)}</div></div>`;
    return `<div class="banner private"><p class="kicker">${first(v.name)} only</p><h2>${esc(m.title)}</h2>${story(m.text)}<div class="choices">${opts.map((o, k) => btn('pchoose', esc(o.label), 'big', k)).join('')}</div></div>`;
  }

  function stationCard(c) {
    const s = sc.stations[c.id], alive = Engine.alive(st), k = sc.tokenDefs[c.token], p = draft.priv;
    if (p) {
      if (p.step === 'check') return checkPad();
      if (p.step === 'newsign' || p.step === 'sign' || p.step === 'again') return newPad();
      if (p.step === 'mode') {
        const hybrid = st.inv[c.who].secret.role === 'hybrid';
        return `<div class="banner private"><p class="kicker">${first(st.inv[c.who].name)} only</p><h2>${p.hits} success${p.hits === 1 ? '' : 'es'}. What do you really do?</h2>
          <div class="choices">${btn('pmode', 'Give it everything<small>All your successes count</small>', 'big', 'help')}${btn('pmode', 'Go carefully<small>Half count, and you gain 1 Clue</small>', 'big', 'careful')}${btn('pmode', hybrid ? 'Quietly foul it<small>Your successes undo the work</small>' : 'Only look busy<small>Nothing you did counts</small>', 'big', 'foul')}</div></div>`;
      }
      return `<div class="banner private"><p class="kicker">${first(st.inv[c.who].name)} only</p><h2>${esc(s.title)}</h2>${test(c.who, s.skill, '', true)}</div>`;
    }
    const need = Engine.total(st, s.need);
    let out = head(s.title, Engine.tileDef(k.tile).name, Art.icon(k.type)) + bar(s.name, Math.min(need, st.progress[c.id] || 0), need, 'prog');
    const cancel = btn('cancel', 'Not now');
    if (s.needs && !Engine.cond(st, s.needs)) return out + rule(s.needsText) + `<div class="row end">${cancel}</div>`;
    if (!Engine.canAct(st, c.who)) c.who = alive.find(i => Engine.canAct(st, i));
    out += `<p class="muted">Who is doing this?</p>${who(alive, c.who, 'actor')}`;
    if (st.secrets) return out + `<p>What you really do here is between you and the phone. The gauges move when the mythos phase ends.</p><div class="row end">${cancel}${btn('pwork', `Pass the phone to ${first(st.inv[c.who].name)}`, 'go big')}</div>`;
    return out + test(c.who, s.skill) + `<div class="row end">${cancel}</div>`;
  }

  function tallyCard(c) {
    return phaseSteps(3) + head('The work so far') + c.changes.map(({ k, delta }) => { const s = sc.stations[k], need = Engine.total(st, s.need); return `<p><b>${s.name}:</b> ${delta > 0 ? `up ${delta}` : delta < 0 ? `slipped back ${-delta}` : 'no change'}</p>${bar(s.name, Math.min(need, st.progress[k] || 0), need, 'prog')}`; }).join('') +
      (st.secrets ? rule('The sea fights back on its own, so a small loss proves nothing about anyone.') : '') + nextBtn();
  }

  function secretPanel() {
    const mine = st.inv.map((_, n) => n).filter(n => st.secrets || st.inv[n].madness), p = draft.priv;
    const sel = mine.includes(draft.secretWho ?? st.actor ?? 0) ? draft.secretWho ?? st.actor ?? 0 : mine[0];
    if (!p) return head('My secret') + `<p>Choose yourself, then take the phone somewhere only you can see it.</p>${who(mine, sel, 'swho', () => '')}<div class="row end">${btn('panel', 'Close')}${btn('psee', `I am ${first(st.inv[sel].name)}`, 'go big', sel)}</div>`;
    const v = st.inv[p.who];
    if (!st.secrets) return `<div class="banner private"><p class="kicker">${first(v.name)} only</p>${secretGoal(p.who)}<div class="row end">${btn('panel', 'Hide it', 'go big')}</div></div>`;
    if (p.step === 'check') return checkPad() + close();
    if (p.step === 'newsign' || p.step === 'sign' || p.step === 'again') return newPad() + close();
    return `<div class="banner private"><p class="kicker">${first(v.name)} only</p><h2>You are ${v.secret.role === 'human' ? 'Human' : 'a Deep One hybrid'}</h2>${v.madness ? secretGoal(p.who) : story(goalText(v))}<div class="row end">${btn('panel', 'Hide it', 'go big')}</div></div>`;
  }

  function brigPanel() {
    const alive = Engine.alive(st);
    if (alive.length < 2) return head('Lock someone up') + rule('There is nobody left to do it.') + close();
    const a = alive.includes(draft.accuser) ? draft.accuser : alive[0];
    const t = alive.includes(draft.accused) && draft.accused !== a ? draft.accused : null;
    return head('Lock someone up') + '<p>Do it if you think they are working against you. By the rules they lose the rest of this turn and the next one, and you get two chances a night. No one learns whether you were right until the end.</p>' +
      `<p><b>Who takes them down?</b></p>${who(alive, a, 'baccuser', () => '')}<p><b>Who goes in?</b></p>${who(alive.filter(i => i !== a), t ?? [], 'baccused', () => '')}
      <div class="row end">${btn('panel', 'Cancel')}${btn('block', t === null ? 'Lock them up' : `Lock up ${first(st.inv[t].name)}`, 'go big', '', t === null ? 'disabled' : '')}</div>`;
  }

  function endCard(c) {
    const e = sc.endings[c.id];
    const traitors = st.secrets && st.inv.every(v => v.secret);
    const all = st.inv.map((v, i) => i), mad = all.filter(i => st.inv[i].madness);
    // true, false, or null while a question about the table is still unanswered
    const met = i => (st.inv[i].madness ? Engine.madMet(sc, st, i) : traitors ? Engine.goalMet(sc, st, i) : e.win);
    const winners = all.filter(i => met(i) === true), open = all.filter(i => met(i) === null);
    let verdict = `<p>${e.win ? 'The investigators win.' : 'The investigators lose.'}</p>`;
    if (traitors || mad.length) {
      const names = winners.map(i => first(st.inv[i].name));
      const line = names.length ? `${names.join(' and ')}${names.length === 1 ? ' wins' : ' win'}` : open.length ? 'Answer below to settle it' : 'Nobody wins';
      verdict = `<p class="count"><b>${line}</b></p>` + all.map(i => {
        const v = st.inv[i], m = met(i), g = v.madness && Engine.madGoal(sc, st, i);
        const role = traitors ? ROLE[v.secret.role] : g ? 'lost their reason' : 'kept their head';
        const what = g ? `${esc(g.title)}. ${esc(g.text)}` : traitors ? esc(goalText(v)) : '';
        const ask = m === null ? `<span class="row">${btn('madsay', 'Yes', '', `${i}|1`)}${btn('madsay', 'No', '', `${i}|0`)}</span>` : '';
        return `<div class="item">${Art.investigator(v.name, i)}<span><b>${first(v.name)}: ${role}</b>${what ? `<small>${what}</small>` : ''}${m === null ? `<small><b>${esc(g.ask.replace('{name}', first(v.name)))}</b></small>${ask}` : `<small class="${m ? 'met' : 'unmet'}">${m ? (g || traitors ? 'Goal met' : 'Wins with the team') : g || traitors ? 'Goal not met' : 'Loses with the team'}</small>`}</span></div>`;
      }).join('');
    }
    return `<div class="banner"><div class="poster slim">${Covers.img(sc.id)}</div><p class="kicker">Epilogue</p><h1>${e.title}</h1>${story(e.text)}${VOICED ? hearButton() : ''}${verdict}${sc.campaign && sc.campaign.chapter < nightsOf(sc) ? '<p>What happened tonight follows you to the next night.</p>' : ''}<div class="row end">${btn('finish', 'Back to the title', 'go big')}</div></div>`;
  }

  function secretActions() {
    // Nothing private can be rewound with Undo.
    const keep = () => { history = []; save(); render(); };
    const step = s => { draft.priv.step = s; draft.priv.sign = []; draft.priv.sure = false; render(); };
    // Where a person goes once the app knows it is them.
    const inside = () => (card() && card().t === 'station' ? 'roll' : card() && card().t === 'moment' ? 'choose' : 'show');
    return {
      lpick: v => { draft.priv.line = v; render(); },
      lname: v => { draft.priv.named = Number(v); render(); },
      lsave: () => { const p = draft.priv; act(() => Engine.resolve(sc, st, { id: p.line, name: p.named, words: (p.words || '').trim() })); history = []; },
      pready: () => { const c = card(), v = st.inv[c.who]; if (c.t === 'madness' || c.t === 'line') return step('show'); if (c.t === 'moment' && sc.moments[c.id].visions) return step('see'); step(c.t === 'agenda' ? 'role' : v.secret.sign ? 'check' : 'sign'); },
      pwork: () => { const c = card(); priv(c.who, 'check'); render(); },
      psee: v => { priv(Number(v), st.secrets ? 'check' : 'show'); render(); },
      swho: v => { draft.secretWho = Number(v); render(); },
      prole: v => { draft.priv.role = v; step('sign'); },
      pclear: () => { draft.priv.sign = []; render(); },
      pforgot: () => {
        const p = draft.priv;
        if (!p.sure) { p.sure = true; return render(); }
        st.log.unshift({ r: st.round, text: `${st.inv[p.who].name} reset their secret sign.` });
        save(); p.wrong = false; step('newsign');
      },
      psym: v => {
        const p = draft.priv, c = card();
        p.sign.push(Number(v));
        if (p.sign.length < 3) return render();
        const entered = p.sign.join('');
        if (p.step === 'check') {
          if (entered === st.inv[p.who].secret.sign) { p.wrong = false; return step(inside()); }
          p.wrong = true; return step('check');
        }
        if (p.step === 'sign' || p.step === 'newsign') { p.first = entered; p.wrong = false; return step('again'); }
        if (entered !== p.first) { p.wrong = true; return step('sign'); }
        p.wrong = false;
        if (c && c.t === 'agenda') Engine.setAgenda(sc, st, p.who, p.role, entered); else st.inv[p.who].secret.sign = entered;
        history = []; save();
        step(c && c.t === 'agenda' ? 'show' : inside());
      },
      pdone: () => { act(() => Engine.resolve(sc, st)); history = []; },
      pchoose: v => { draft.priv.pick = Number(v); step('result'); },
      pmoment: v => { act(() => Engine.resolve(sc, st, Number(v))); history = []; },
      pmode: v => { const hits = draft.priv.hits; act(() => { Engine.resolve(sc, st, { successes: hits, mode: v }); draft.priv = null; }); history = []; },
      baccuser: v => { draft.accuser = Number(v); render(); },
      baccused: v => { draft.accused = Number(v); render(); },
      block: () => {
        const alive = Engine.alive(st);
        const a = alive.includes(draft.accuser) ? draft.accuser : alive[0], t = draft.accused;
        act(() => { panel = null; Engine.confine(st, a, t); });
        sound('clank');
        keep();
      }
    };
  }

  // ---------- panels the players open ----------
  const close = () => `<div class="row end">${btn('panel', 'Close')}</div>`;
  const TYPES = { melee: 'Blade or club', firearm: 'Firearm', spell: 'Spell', light: 'Light source', other: 'Other item' };
  // ---------- which card to take ----------
  const fromDeck = id => `the <b>${CARDS[id].deck}</b> deck${CARDS[id].set === 'base' ? '' : ` (${SETS[CARDS[id].set].name})`}`;
  const holder = id => st.inv.findIndex(v => v.gear.some(g => g.card === id));
  // Cards this story still means to hand out are never offered as a stand-in.
  const promised = () => new Set([...(sc.loadout || []), sc.spell, ...Object.values(sc.itemCards || {}), ...JSON.stringify([sc.nodes, sc.people, sc.choices || {}]).matchAll(/"card":"(\w+)"/g)].map(x => (Array.isArray(x) ? x[1] : x)));
  function standIns(id) {
    const c = CARDS[id], busy = promised();
    return Object.keys(CARDS).filter(k => k !== id && CARDS[k].deck === c.deck && CARDS[k].kind === c.kind && prefs.owned.includes(CARDS[k].set) && holder(k) < 0 && !busy.has(k))
      .sort((a, b) => (CARDS[a].set === 'base' ? 0 : 1) - (CARDS[b].set === 'base' ? 0 : 1)).slice(0, 4);
  }
  const standInButtons = (id, act, prefix) => `<p class="muted">Take one of these in its place, or go without.</p><div class="choices">${standIns(id).map(k => btn(act, `${CARDS[k].name}<small>${CARDS[k].deck}${CARDS[k].set === 'base' ? '' : ` · ${SETS[CARDS[k].set].name}`}</small>`, '', prefix + k)).join('')}${btn(act, 'Go without it', '', prefix)}</div>`;
  function setupCard() {
    const deals = st.inv.flatMap((v, i) => v.gear.filter(g => g.start && g.card).map(g => ({ i, g })));
    if (draft.swap) {
      const { i, g } = deals.find(d => d.g.id === draft.swap) || {};
      if (g) return head(`Can't find ${g.name}?`, first(st.inv[i].name)) + standInButtons(g.card, 'swapto', `${i}|${g.id}|`) + `<div class="row end">${btn('noswap', 'Back')}</div>`;
    }
    return head('Before you begin') + `<ol class="list">${st.secrets ? '<li>Shuffle the Agenda deck from Horrific Journeys and set it down picture side up. Nobody looks at a back yet.</li>' : ''}<li>Each player takes an investigator card and figure.</li><li>Find these cards and deal them out.</li></ol>
      ${deals.map(({ i, g }) => `<div class="item">${Art.investigator(st.inv[i].name, i)}<span><b>${esc(g.name)}</b><small>${first(st.inv[i].name)} · from ${fromDeck(g.card)}</small></span>${btn('swap', 'Can\'t find it', '', g.id)}</div>`).join('')}
      <ol class="list" start="${st.secrets ? 4 : 3}"><li>Leave the Insane cards in the box. This app gives its own secret instead.</li><li>Now shuffle the Common Item, Unique Item and Spell decks, and the Damage and Horror decks. Put the dice and Clue tokens within reach.</li></ol>${nextBtn('Ready')}`;
  }
  function takeCard(c) {
    const card = CARDS[c.card], alive = Engine.alive(st), i = alive.includes(c.who) ? c.who : alive[0], has = holder(c.card);
    let out = head('Take a card', card.deck);
    if (draft.missing || has >= 0) return out + (has >= 0 ? rule(`<b>${card.name}</b> is already with ${first(st.inv[has].name)}.`) : '') + standInButtons(c.card, 'took', '') + (has >= 0 ? '' : `<div class="row end">${btn('nomissing', 'Back')}</div>`);
    return out + rule(`Find <b>${card.name}</b> in ${fromDeck(c.card)}.`) + `<p><b>Who takes it?</b></p>${who(alive, i, 'actor', () => '')}<div class="row end">${btn('missing', 'Can\'t find it')}${btn('took', 'Got it', 'go big', c.card)}</div>`;
  }
  function inventory(i) {
    const v = st.inv[i];
    const track = (label, val, max, key) => `<div class="track">${bar(label, val, max, key)}${btn('adj', '−', 'round', `${i}|${key}|-1`, `aria-label="Less ${label}"`)}${btn('adj', '+', 'round', `${i}|${key}|1`, `aria-label="More ${label}"`)}</div>`;
    return who(st.inv.map((_, n) => n), i, 'invof', n => (st.inv[n].out ? 'out' : '')) +
      head(v.name, [v.out && 'Eliminated', v.wounded && 'Wounded', v.insane && 'Insane'].filter(Boolean).join(' · ') || 'Investigator') +
      (v.out ? `<p class="rule">Eliminated. If you are bending the rules, you can bring them back.</p><div class="row end">${btn('revive', 'Put back in play', 'go', i)}</div>` : '') +
      track('Damage', v.damage, v.health, 'damage') + track('Horror', v.horror, v.sanity, 'horror') +
      `<div class="steps">${stepper('Clues', v.clues, 'adj', `${i}|clues`)}</div>
      <h3>Carrying</h3>${v.gear.map(g => `<div class="item"><span><b>${esc(g.name)}</b><small>${TYPES[g.type]}${Engine.WEAPONS[g.type] && g.type !== 'spell' ? ` · ${g.damage} damage` : ''}</small></span>
        ${Engine.WEAPONS[g.type] && g.type !== 'spell' ? btn('gdmg', '−', 'round', `${i}|${g.id}|-1`, `aria-label="Less damage for ${esc(g.name)}"`) + btn('gdmg', '+', 'round', `${i}|${g.id}|1`, `aria-label="More damage for ${esc(g.name)}"`) : ''}
        ${st.inv.length > 1 ? `<select data-give="${i}|${g.id}" id="give-${g.id}" aria-label="Give ${esc(g.name)} to"><option value="">Give to…</option>${st.inv.map((o, n) => (n !== i && !o.out ? `<option value="${n}">${first(o.name)}</option>` : '')).join('')}</select>` : ''}
        ${btn('drop', 'Remove', '', `${i}|${g.id}`)}</div>`).join('') || '<p class="muted">Nothing yet.</p>'}
      <p class="muted">A weapon starts at 2 damage here. Set it to what its card says.</p>
      <form class="add" data-form="${i}"><input type="text" id="gear-name" placeholder="Card name" aria-label="Card name" maxlength="40"><select id="gear-type" aria-label="Kind">${Object.entries(TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><select id="gear-dmg" aria-label="Damage">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${n === 2 ? 'selected' : ''}>${n} damage</option>`).join('')}</select><button class="go" type="submit">Add card</button></form>
      <h3>Story items</h3><div class="chips">${st.items.map(t => `<span class="chip">${esc(t)}${sc.burden && t === sc.burden.item ? ` · carried by ${first(st.inv[st.holder[t]].name)}` : ''}</span>`).join('') || '<p class="muted">None found yet.</p>'}</div>
      ${sc.burden && st.items.includes(sc.burden.item) && st.inv.length > 1 ? `<label class="check">Hand ${esc(sc.burden.item.replace(/^The/, 'the'))} to <select id="hold" data-hold="${esc(sc.burden.item)}">${st.inv.map((o, n) => (o.out ? '' : `<option value="${n}" ${n === st.holder[sc.burden.item] ? 'selected' : ''}>${first(o.name)}</option>`)).join('')}</select></label>` : ''}
      <details data-det="skills" ${draft.open === 'skills' ? 'open' : ''}><summary>Skills</summary><div class="steps">${Engine.SKILLS.map(k => stepper(k, v.skills[k], 'adj', `${i}|${k}`)).join('')}</div></details>${close()}`;
  }
  // Where the party stands, from the table's own record. Nothing here has not already been seen.
  function recap() {
    const list = (label, names) => (names.length ? `<p><b>${label}</b> ${names.map(esc).join(', ')}.</p>` : '');
    const rooms = st.revealed.map(t => Engine.tileDef(t).name);
    return head('Where you left off', 'Previously') + story(`Your task: ${st.objective}`) +
      list('Rooms on the table:', rooms) +
      list('You have spoken with', Object.keys(st.chat).map(w => sc.people[w].name)) +
      list('You carry', st.items) +
      list('Still abroad:', st.monsters.map(m => m.name)) +
      [...st.revealed].reverse().map(t => markList(t, `In the ${Engine.tileDef(t).name}`)).join('') +
      `<div class="row end">${btn('panel', 'Carry on', 'go big')}</div>`;
  }

  function panelHTML() {
    const [kind, arg] = panel.split(':');
    if (kind === 'inv') return inventory(Number(arg));
    if (kind === 'mon') {
      const m = st.monsters.find(x => x.uid === Number(arg));
      if (!m) return head('Gone') + close();
      const mine = st.phase === 'investigator';
      return monsterHead(m, `${Engine.monsterDef(m.type).name} in the ${Engine.tileDef(m.tile).name}`) +
        `<div class="row">${btn('attack', 'Attack', 'go big grow', m.uid, mine ? '' : 'disabled')}${btn('evade', 'Evade', 'big grow', m.uid, mine ? '' : 'disabled')}</div>${moveSelect(m)}${close()}`;
    }
    if (kind === 'room') {
      const d = tileDef(arg), here = st.monsters.filter(m => m.tile === arg);
      return head(d.name, sizeName(d)) + match(arg, `Back: ${Engine.tileDef(d.back).name}`) + story(sc.reveals[arg].text) + markList(arg, 'Still here') + (here.length ? `<p>Here now: ${here.map(m => esc(m.name)).join(', ')}.</p>` : '') + close();
    }
    if (kind === 'journal') return head('Journal') + rule(`<b>Objective:</b> ${esc(st.objective)}`) +
      Object.entries(st.chat).map(([w, lines]) => `<details data-det="chat-${w}" ${draft.open === 'chat-' + w ? 'open' : ''}><summary>Talk with ${sc.people[w].name}</summary>${lines.map(l => `<p class="muted">${l.from === 'you' ? `<b>${first(l.name)}:</b> ` : ''}${esc(l.text.replace(' ~ ', ' '))}</p>`).join('')}</details>`).join('') +
      st.log.slice(0, 30).map(l => `<p class="muted">${esc(l.text.replace(' ~ ', ' '))}</p>`).join('') + close();
    if (kind === 'secret') return secretPanel();
    if (kind === 'brig') return brigPanel();
    if (kind === 'sound') return head('Sound') + soundControls() + close();
    if (kind === 'recap') return recap();
    return head('Menu') + `<div class="choices menu">${st.secrets || st.inv.some(v => v.madness) ? btn('panel', 'My secret', '', 'secret') : ''}${st.secrets ? btn('panel', `Lock someone up<small>${st.confines} so far. The rules allow two a night</small>`, '', 'brig', st.phase === 'investigator' ? '' : 'disabled') : ''}${btn('undo', 'Undo my last tap', '', '', history.length ? '' : 'disabled')}${btn('panel', 'Journal', '', 'journal')}${btn('screen', 'My tile photos', '', 'sets')}${btn('panel', `Sound<small>${prefs.sound ? 'On' : 'Off'}</small>`, '', 'sound')}${btn('textsize', `Text size<small>${prefs.big ? 'Large' : 'Normal'}</small>`)}${btn('giveup', draft.sure ? 'Tap again to end the game as a loss' : 'Give up this game')}${btn('screen', 'Save and leave', '', 'home')}</div>${close()}`;
  }

  // ---------- the board ----------
  const spot = (m, i) => { const r = Engine.rect(sc, m.tile); return [r.x0 + (r.x1 - r.x0) * (.3 + .26 * (i % 3)), -r.y1 + (r.y1 - r.y0) * (.66 + .14 * Math.floor(i / 3))]; };
  function board() {
    const c = card();
    let hi = c && c.t === 'place' ? c.tile : c && c.t === 'flip' ? c.to : null;
    if (c && (c.t === 'spawn' || c.t === 'activate')) { const m = st.monsters.find(x => x.uid === c.uid); hi = m && m.tile; }
    const pending = st.queue.slice(1).filter(q => q.t === 'place').map(q => q.tile);
    const shown = st.revealed.filter(t => !pending.includes(t));
    let s = shown.map(t => mapTile(t, t === hi)).join('');
    const fresh = c && (c.t === 'place' || c.t === 'flip') ? marksIn(hi) : [];
    const badge = n => (n < 0 ? '' : `<g class="num" transform="translate(.55 -.55)"><circle r=".38"/><text y=".17">${n + 1}</text></g>`);
    s += st.tokens.filter(k => shown.includes(sc.tokenDefs[k].tile)).map(id => { const k = sc.tokenDefs[id], [x, y] = tokenPos(k); return `<g class="tok" data-token="${id}" transform="translate(${x} ${y})" role="button" tabindex="0" aria-label="${k.label}"><circle r="1.1" fill="transparent"/><g transform="scale(.82)"><circle class="pulse" r=".66" fill="none" stroke="${Art.RING[k.type]}" stroke-width=".1"/>${Art.marker(k.type)}</g>${badge(fresh.indexOf(id))}</g>`; }).join('');
    const count = {};
    for (const m of st.monsters) if (shown.includes(m.tile)) { const n = (count[m.tile] = (count[m.tile] || 0) + 1) - 1, [x, y] = spot(m, n); s += `<g class="mon" data-mon="${m.uid}" role="button" tabindex="0" aria-label="${m.name}">${nest(Art.monster(m.type), x - .8, y - .8, 1.6)}</g>`; }
    return { html: s, shown, hi };
  }
  function game() {
    const c = card(), inv = st.phase === 'investigator' && !c;
    const content = c ? cardHTML(c) : panel ? panelHTML() : '';
    // Private screens take the whole phone so nothing else shows round the edges.
    const full = c ? ['talk', 'mythos', 'end', 'agenda', 'moment', 'madness', 'edition', 'line', 'press'].includes(c.t) || (c.t === 'station' && !!draft.priv) : panel === 'secret';
    const sel = st.actor ?? 0;
    const gauge = (name, have, need, cls = '') => `<span class="${cls}">${name}<b>${have}${need ? `/${need}` : ''}</b>${need ? `<i><em style="width:${(100 * have) / need}%"></em></i>` : ''}</span>`;
    const meters = Object.entries(sc.stations || {}).map(([k, s]) => { const need = Engine.total(st, s.need); return gauge(s.name, Math.min(need, st.progress[k] || 0), need); })
      .concat(sc.noise ? gauge(sc.noise.name || 'Noise', st.noise, sc.noise.max, 'loud') : [], sc.supplies ? gauge('Supplies', st.supplies, 0) : []);
    const gauges = meters.length ? `<div class="gauges">${meters.join('')}</div>` : '';
    const dock = st.inv.map((v, i) => `<button class="pc ${i === sel ? 'on' : ''} ${v.out ? 'out' : ''} ${st.secrets && Engine.confined(st, i) ? 'brig' : ''}" data-a="pc" data-v="${i}" aria-label="${v.name}">${Art.investigator(v.name, i)}<span class="nm">${st.secrets && Engine.confined(st, i) ? 'Locked up' : first(v.name)}</span><span class="mini"><i class="d" style="width:${(100 * v.damage) / v.health}%"></i></span><span class="mini"><i class="h" style="width:${(100 * v.horror) / v.sanity}%"></i></span></button>`).join('');
    return `<div class="game ${st.phase === 'mythos' ? 'myth' : ''} ${c && c.t === 'end' ? 'over' : ''}"><div class="top"><button class="obj" data-a="panel" data-v="journal"><small>Objective</small>${esc(st.objective)}</button>${gauges}</div>
      <div class="stage"><svg id="map" aria-label="Map"></svg>
        <div class="rail">${st.monsters.map(m => `<button data-a="panel" data-v="mon:${m.uid}" aria-label="${m.name}" style="--hp:${(360 * m.hp) / m.max}deg">${Art.monster(m.type)}</button>`).join('')}</div>
        ${st.revealed.length ? '<button class="fit" data-a="fit">Fit map</button>' : ''}
        <button class="mute" data-a="mute" aria-label="${prefs.sound ? 'Turn sound off' : 'Turn sound on'}" aria-pressed="${!prefs.sound}">${SPEAKER(prefs.sound)}</button>
        ${content ? `<div class="sheet ${full ? 'full' : ''} k-${c ? c.t : 'panel'}" id="sheet">${content}</div>` : ''}</div>
      <div class="dock"><div class="party">${dock}</div>
        <div class="acts">${btn('invof', 'Bag', '', sel)}${btn('panel', 'Menu', '', 'menu')}<button class="go end" data-a="end" ${inv ? '' : 'disabled'}>End phase</button></div></div></div>`;
  }

  // ---------- the installable version ----------
  // pwa/main.js adds sync there. It sends what the other devices saved back through here.
  const extras = () => { const slot = document.getElementById('extras'); if (slot && window.LF) window.LF.mount(slot); };
  window.Keeper = {
    apply(k, v) {
      // A game on screen is never swapped out from under the players.
      if (k === KEY && screen === 'game') return false;
      try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {}
      if (k === PREF) Object.assign(prefs, v);
      else if (k === CAMP) { for (const id of Object.keys(campaigns)) delete campaigns[id]; Object.assign(campaigns, v); }
      else if (k === SHELF) shelf = v || {};
      else if (k === KEY) {
        st = v; sc = st && SCENARIOS.find(s => s.id === st.sid);
        st = sc && (st.rev || 1) === (sc.rev || 1) ? Engine.migrate(sc, st) : null;
      }
      return true;
    },
    redraw: () => { if (screen !== 'game') render(); }
  };

  // ---------- the screen stays lit while a game is on the table ----------
  let lock = null, locking = false;
  async function awake() {
    const want = screen === 'game' && st && !st.ended && document.visibilityState !== 'hidden';
    if (!want) { if (lock) { lock.release().catch(() => {}); lock = null; } return; }
    if (lock || locking || !navigator.wakeLock) return;
    locking = true;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch {}
    locking = false;
  }
  document.addEventListener('visibilitychange', awake);

  // ---------- render ----------
  let lastKey = '', lastRolls = null, heard = { who: null, n: 0 };
  function render() {
    const prev = document.querySelector('.page, .sheet'), top = prev ? prev.scrollTop : 0;
    const chips = document.querySelector('.filters'), across = chips ? chips.scrollLeft : 0;
    const c = screen === 'game' && card();
    const key = screen + (screen === 'game' ? JSON.stringify([c && [c.t, c.id, c.uid, c.tile, c.who, c.title, c.body, c.i], draft.priv && draft.priv.step, panel, draft.topic, draft.target, draft.weapon && draft.weapon.id, draft.group && draft.group.at]) : screen === 'sets' ? openSet : screen === 'game' ? '' : draft.sid || '');
    if (st && st.ended && !st.shelved && sc) shelve();
    $app.innerHTML = fillCodes({ home, sets, story: storyPage, setup, game }[screen]());
    const now = document.querySelector('.page, .sheet');
    if (now && key === lastKey) now.scrollTop = top;
    if (now && key !== lastKey) now.classList.add(screen === 'game' ? 'fresh' : 'enter');
    const row = document.querySelector('.filters');
    if (row) row.scrollLeft = across;
    // After a roll, bring the result and its button into view.
    const rolls = (screen === 'game' && draft.test && draft.test.rolls) || null;
    if (rolls && rolls !== lastRolls) document.querySelector('.sheet .test > .go')?.scrollIntoView?.({ block: 'nearest' });
    lastRolls = rolls;
    if (!(screen === 'game' && c && c.t === 'talk')) heard = { who: null, n: 0 };
    lastKey = key;
    extras();
    document.documentElement.classList.toggle('big', !!prefs.big);
    awake();
    for (const box of document.querySelectorAll('.sheet, .foot')) box.classList.toggle('scrolls', box.scrollHeight > box.clientHeight + 4);
    const chat = document.getElementById('chat');
    if (chat) chat.scrollTop = chat.scrollHeight;
    if (screen === 'game') drawMap();
    Sound.scene(soundScene());
    narrate();
  }
  function fit(svg, tiles, whole = false, focus = null) {
    const rs = (tiles.length ? tiles : [sc.start.tile]).map(t => Engine.rect(sc, t));
    const x0 = Math.min(...rs.map(r => r.x0)) - .8, x1 = Math.max(...rs.map(r => r.x1)) + .8;
    const y0 = -Math.max(...rs.map(r => r.y1)) - .8, y1 = -Math.min(...rs.map(r => r.y0)) + .8;
    // Keep the map in the part of the screen the sheet does not cover.
    const W = svg.clientWidth || 400, H = svg.clientHeight || 500, sh = document.getElementById('sheet');
    const part = sh && !sh.classList.contains('full') ? sh : null, beside = part && part.offsetWidth < W * .8;
    const rail = st.monsters.length && !beside ? 56 : 0, freeW = (beside ? W - part.offsetWidth : W) - rail, freeH = Math.max(100, H - (part && !beside ? part.offsetHeight : 0));
    let s = Math.min(freeW / (x1 - x0), freeH / (y1 - y0), freeW / 9);
    let left = x0 - (freeW / s - (x1 - x0)) / 2, top = y0 - (freeH / s - (y1 - y0)) / 2;
    if (!whole && s < 16) {
      // Too big to read at once: show the part around the newest tile, and let the player drag or tap Fit map.
      const r = Engine.rect(sc, focus || tiles[tiles.length - 1] || sc.start.tile);
      // The margin leaves room for the numbers on doorway markers.
      s = focus ? Math.min(16, freeW / (r.x1 - r.x0 + 1.8), freeH / (r.y1 - r.y0 + 1.8)) : 16;
      const clamp = (v, lo, hi) => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
      left = clamp((r.x0 + r.x1) / 2 - freeW / s / 2, x0, x1 - freeW / s);
      top = clamp(-(r.y0 + r.y1) / 2 - freeH / s / 2, y0, y1 - freeH / s);
    }
    return [left, top, W / s, H / s];
  }
  // A room that has just been laid comes up out of the dark. `laid` is null until the first
  // drawing of a resumed game, so rooms already on the table do not fade in again.
  let laid = null;
  const born = {};
  function veils(shown) {
    const now = performance.now();
    for (const t of shown) if (laid && !laid.has(t)) born[t] = now;
    laid = new Set(shown);
    return shown.filter(t => now - born[t] < 2200).map(t => {
      const r = Engine.rect(sc, t), at = `x="${r.x0}" y="${-r.y1}" width="${r.x1 - r.x0}" height="${r.y1 - r.y0}"`;
      // A redraw part way through picks the fade up where it was.
      return `<g class="reveal" pointer-events="none" style="--from:-${Math.round(now - born[t])}ms"><rect class="veil" ${at}/><rect class="glint" ${at}/></g>`;
    }).join('');
  }
  function drawMap() {
    const svg = document.getElementById('map'), b = board(), sh = document.getElementById('sheet');
    const key = b.shown.join() + '|' + b.hi + '|' + (sh ? Math.round(sh.offsetHeight / 80) : 0) + '|' + svg.clientWidth + 'x' + svg.clientHeight + '|' + !!st.monsters.length;
    if (key !== viewKey || !view) { view = fit(svg, b.shown, wholeMap, b.hi); viewKey = key; wholeMap = false; }
    svg.innerHTML = b.html + veils(b.shown);
    svg.setAttribute('viewBox', view.join(' '));
    gestures(svg);
  }
  // Drag to pan, pinch or wheel to zoom. A tap without movement opens what is under it.
  function gestures(svg) {
    const pts = new Map(); let moved = 0, pinch = 0;
    const toMap = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; };
    const apply = () => svg.setAttribute('viewBox', view.join(' '));
    const zoom = (f, cx, cy) => { f = Math.min(Math.max(f, 5 / view[2]), 60 / view[2]); const [mx, my] = toMap(cx, cy); view = [mx - (mx - view[0]) * f, my - (my - view[1]) * f, view[2] * f, view[3] * f]; apply(); };
    svg.onpointerdown = e => { pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 1) moved = 0; pinch = 0; };
    svg.onpointermove = e => {
      const p = pts.get(e.pointerId); if (!p) return;
      const before = toMap(...p), now = [e.clientX, e.clientY];
      moved += Math.hypot(now[0] - p[0], now[1] - p[1]);
      pts.set(e.pointerId, now);
      if (pts.size === 1 && moved > 8) { const after = toMap(...now); view[0] -= after[0] - before[0]; view[1] -= after[1] - before[1]; apply(); }
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; moved += 10; }
    };
    svg.onpointerup = svg.onpointercancel = svg.onpointerleave = e => { pts.delete(e.pointerId); pinch = 0; };
    svg.onwheel = e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.12 : .89, e.clientX, e.clientY); };
    svg.onclick = e => { if (moved <= 8) tapMap(e.target); };
    svg.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapMap(e.target); } };
  }
  // The selected investigator if they can still act, else the next one who can.
  const actor = () => { const sel = st.actor ?? 0; return Engine.canAct(st, sel) ? sel : (Engine.alive(st).find(i => Engine.canAct(st, i)) ?? sel); };
  function tapMap(el) {
    if (card()) return;
    const tok = el.closest('[data-token]'), mon = el.closest('[data-mon]'), tile = el.closest('[data-tile]');
    if (mon) A.panel('mon:' + mon.dataset.mon);
    else if (tok && st.phase === 'investigator') act(() => { panel = null; sound('tap'); Engine.openToken(sc, st, tok.dataset.token, actor()); });
    else if (tile) A.panel('room:' + tile.dataset.tile);
    else if (panel) A.panel('');
  }

  // Every change to the game goes through here so it can be undone and saved.
  const remember = () => { history.push(JSON.stringify(st)); if (history.length > 40) history.shift(); };
  const cardKey = c => c && JSON.stringify([c.t, c.card, c.id, c.uid, c.tile, c.title, c.type, c.who_, c.token, ['agenda', 'moment', 'madness', 'line'].includes(c.t) ? c.who : 0]);
  function act(fn) {
    remember();
    const before = cardKey(card());
    fn();
    const c = card();
    if (cardKey(c) !== before) {
      const open = draft.open;
      draft = { open };
      if (c && cue(c)) sound(cue(c));
    }
    save(); render();
  }
  // Spend the Clues that were used to turn dice.
  const payClues = () => { const t = draft.test; if (t && t.flip.length) { Engine.addClues(st, t.i, -t.flip.length); t.flip = []; } };

  const A = {
    screen: v => {
      if (v === 'sets') back = screen;
      screen = v === 'back' ? back : v;
      panel = null; view = null;
      if (v === 'home') draft = {};
      render();
    },
    story: v => { draft = { sid: v }; screen = 'story'; render(); },
    setup: v => { draft = { sid: v }; screen = 'setup'; render(); },
    chip: v => { filter.on.has(v) ? filter.on.delete(v) : filter.on.add(v); render(); },
    clear: () => { filter.q = ''; filter.on.clear(); render(); },
    openset: v => { openSet = openSet === v ? null : v; render(); },
    photo: v => Photos.edit(v, tileDef(v), () => { view = null; render(); }),
    symbol: v => Photos.symbol('sym:' + v, SETS[v].name, () => render()),
    players: v => { prefs.players = Number(v); save(); render(); },
    difficulty: v => { prefs.difficulty = v; save(); render(); },
    rost: v => { const [i, key, d] = v.split('|'), r = roster(Number(i)); if (key === 'health' || key === 'sanity') r[key] = Math.min(15, Math.max(3, r[key] + Number(d))); else r.skills[key] = Math.min(7, Math.max(1, r.skills[key] + Number(d))); prefs.roster[i] = r; draft.open = Number(i); save(); render(); },
    start: () => { sc = SCENARIOS.find(x => x.id === draft.sid); const carry = carried(sc), n = carry ? carry.inv.length : prefs.players; st = Engine.newGame(sc, { players: n, carry, difficulty: prefs.difficulty, figures: prefs.figures,
      // The other stories this shelf has finished, for a story that looks back over them.
      past: SCENARIOS.filter(x => x.id !== sc.id && played(x.id).endings.length).map(x => ({ title: x.title, ending: x.endings[played(x.id).endings[played(x.id).endings.length - 1]]?.title })).filter(x => x.ending).slice(-4), investigators: Array.from({ length: n }, (_, i) => roster(i)) }); st.lens = newLensCode(sc); st.gid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); history = []; view = null; laid = new Set(); draft = {}; panel = null; screen = 'game'; sound('door'); save(); render(); },
    resume: () => { screen = 'game'; view = null; laid = null; draft = {}; panel = st.queue.length || st.ended ? null : 'recap'; render(); },
    madsay: v => { const [i, yes] = v.split('|'); st.inv[Number(i)].answer = Number(yes); save(); render(); },
    finish: () => {
      if (sc.campaign) {
        const camp = campaigns[sc.campaign.id] || { carries: {} }, next = Engine.carry(sc, st);
        camp.chapter = next.chapter; camp.carries[next.chapter] = next;
        campaigns[sc.campaign.id] = camp; store(CAMP, campaigns);
      }
      st = null; store(KEY, null); screen = 'home'; render();
    },

    ok: () => act(() => { sound('tap'); Engine.resolve(sc, st); }),
    ...secretActions(),
    cancel: () => act(() => { if (card().t === 'puzzle') Engine.advance(sc, st); else Engine.resolve(sc, st, 'cancel'); }),
    choose: v => act(() => Engine.resolve(sc, st, Number(v))),
    option: v => act(() => { sound('tap'); Engine.resolve(sc, st, Number(v)); }),
    swap: v => { draft.swap = v; render(); },
    noswap: () => { draft.swap = null; render(); },
    swapto: v => { const [i, gear, id] = v.split('|'); act(() => Engine.swapCard(st, Number(i), gear, id)); draft.swap = null; render(); },
    missing: () => { draft.missing = true; render(); },
    nomissing: () => { draft.missing = false; render(); },
    took: id => act(() => { const c = card(), alive = Engine.alive(st); sound('item'); Engine.resolve(sc, st, { i: alive.includes(c.who) ? c.who : alive[0], id }); draft.missing = false; }),
    gdmg: v => { const [i, gear, d] = v.split('|'); act(() => { const g = st.inv[i].gear.find(x => x.id === gear); g.damage = Math.max(1, Math.min(9, g.damage + Number(d))); }); },
    replay: id => { const c = campaigns[id]; if (c) { c.chapter = Math.max(1, c.chapter - 1); store(CAMP, campaigns); } draft = { sid: listed().find(s => s.campaign && s.campaign.id === id).id }; render(); },
    restart: id => { if (draft.wipe !== id) { draft.wipe = id; return render(); } delete campaigns[id]; store(CAMP, campaigns); draft = { sid: listed().find(s => s.campaign && s.campaign.id === id).id }; render(); },
    actor: v => { card().who = Number(v); st.actor = Number(v); draft.weapon = draft.test = null; save(); render(); },
    mod: v => { draft.test.mod += Number(v); render(); },
    roll: () => { const t = draft.test; t.rolls = Engine.roll(st.inv[t.i].skills[t.skill] + t.mod); sound('dice'); setTimeout(() => sound(t.rolls.includes('success') ? 'success' : 'blank'), 550); render(); },
    flip: v => { const f = draft.test.flip, k = Number(v); f.includes(k) ? f.splice(f.indexOf(k), 1) : f.push(k); render(); },
    tested: v => {
      const s = Number(v), c = card();
      if (c.t === 'node') act(() => { payClues(); Engine.resolve(sc, st, s); draft.test = null; });
      else if (c.t === 'station') {
        if (st.secrets) { payClues(); draft.priv.hits = s; draft.priv.step = 'mode'; draft.test = null; history = []; save(); render(); }
        else act(() => { payClues(); Engine.resolve(sc, st, { successes: s, mode: 'help' }); draft.test = null; });
      }
      else if (c.t === 'talk') { const id = draft.topic; act(() => { payClues(); Engine.ask(sc, st, id, s); draft = {}; }); }
      else if (c.t === 'attack') { remember(); payClues(); draft.hits = s; draft.test = null; save(); render(); }
      else if (c.t === 'evade') { remember(); payClues(); draft.result = s > 0 ? 1 : 0; save(); render(); }
      else if (c.t === 'activate') act(() => { payClues(); Engine.resolve(sc, st, { target: draft.target, successes: s }); });
      else {
        const g = draft.group;
        remember(); payClues(); g.results.push({ i: g.sel[g.at], s }); g.at++; draft.test = null;
        if (g.at >= g.sel.length) act(() => Engine.resolve(sc, st, g.results)); else { save(); render(); }
      }
    },
    topic: v => { const c = card(), t = sc.people[c.who_].topics.find(x => x.id === v); if (t.test) { draft.topic = v; draft.test = null; render(); } else act(() => { sound('tap'); Engine.ask(sc, st, v); }); },
    untopic: () => { draft = {}; render(); },
    leave: () => act(() => Engine.leaveTalk(sc, st)),
    weapon: v => { draft.weapon = v === 'fists' ? { id: v, type: 'unarmed', damage: 1 } : st.inv[card().who].gear.find(g => g.id === v); draft.test = null; render(); },
    unweapon: () => { draft = {}; render(); },
    dmg: v => { draft.dmg = Math.max(1, (draft.dmg ?? (draft.weapon.type === 'spell' ? 1 : draft.weapon.damage)) + Number(v)); render(); },
    strike: v => act(() => { if (Number(v)) sound('hit'); Engine.resolve(sc, st, { damage: Number(v) }); }),
    evaded: v => act(() => Engine.resolve(sc, st, Number(v))),
    target: v => { draft.target = Number(v); draft.test = null; render(); },
    untarget: () => { draft.target = undefined; draft.test = null; render(); },
    moved: () => { draft.moved = true; render(); },
    gpick: v => { const g = draft.group, i = Number(v); g.sel = g.one ? [i] : g.sel.includes(i) ? g.sel.filter(x => x !== i) : [...g.sel, i]; render(); },
    gnone: () => act(() => Engine.resolve(sc, st, [])),
    ggo: () => {
      const c = card(), ev = c.t === 'event' && sc.events.find(e => e.id === c.id), g = draft.group;
      if (ev && !ev.check.skill) act(() => Engine.resolve(sc, st, g.sel.map(i => ({ i, s: 1 })))); else { g.at = 0; render(); }
    },
    lens: v => { const p = sc.puzzles[card().id]; draft.lens[v] = p.colors[(p.colors.indexOf(draft.lens[v]) + 1) % p.colors.length]; sound('tap'); render(); },
    pz: v => { const id = card().id, kind = PUZZLES.get(sc.puzzles[id].type), s = puzzleState(id), [a, x] = v.split(':'); if (!kind.solved(s.now) && kind.tap(s.now, a, x)) { sound(kind.solved(s.now) ? 'success' : 'tap'); save(); render(); } },
    pzreset: () => { const s = puzzleState(card().id); s.now = JSON.parse(JSON.stringify(s.start)); save(); render(); },
    pzskip: () => { if (draft.pzsure) act(() => Engine.resolve(sc, st, 'solved')); else { draft.pzsure = true; render(); } },
    pzdone: () => act(() => { sound('tap'); Engine.resolve(sc, st, 'solved'); }),
    guess: () => {
      const c = card(), p = { ...sc.puzzles[c.id], answer: lensCode().answer }, g = [...draft.lens];
      const exact = g.filter((k, i) => k === p.answer[i]).length;
      const near = p.colors.reduce((n, k) => n + Math.min(g.filter(x => x === k).length, p.answer.filter(x => x === k).length), 0) - exact;
      act(() => { (st.guesses[c.id] = st.guesses[c.id] || []).push({ g, exact, near }); if (exact === p.answer.length) Engine.resolve(sc, st, 'solved'); });
    },

    pc: v => { const i = Number(v); if ((st.actor ?? 0) === i && !card()) return A.panel('inv:' + i); st.actor = i; if (panel && panel.startsWith('inv')) panel = 'inv:' + i; save(); render(); },
    invof: v => { if (card() && card().t === 'attack') Engine.resolve(sc, st, 'cancel'); if (card()) return; st.actor = Number(v); A.panel('inv:' + v); },
    revive: v => act(() => { Engine.revive(st, Number(v)); }),
    adj: v => {
      const [i, key, d] = v.split('|');
      act(() => {
        const inv = st.inv[i], n = Number(d);
        if (key === 'damage' || key === 'horror') { if (n > 0) st.queue.push(...Engine.harm(st, Number(i), { [key]: 1 }).slice(1)); else inv[key] = Math.max(0, inv[key] - 1); }
        else if (key === 'clues') Engine.addClues(st, Number(i), n);
        else { inv.skills[key] = Math.min(7, Math.max(1, inv.skills[key] + n)); draft.open = 'skills'; }
      });
    },
    drop: v => { const [i, id] = v.split('|'); act(() => { st.inv[i].gear = st.inv[i].gear.filter(g => g.id !== id); }); },
    attack: v => act(() => { panel = null; Engine.attack(st, Number(v), actor()); }),
    evade: v => act(() => { panel = null; Engine.evade(st, Number(v), st.actor ?? 0); }),
    end: () => act(() => { panel = null; Engine.endPhase(sc, st); }),
    panel: v => { panel = v || null; draft = {}; render(); },
    fit: () => { view = null; wholeMap = true; drawMap(); },
    undo: () => { st = JSON.parse(history.pop()); draft = {}; panel = null; save(); render(); },
    giveup: () => { if (draft.sure) act(() => { panel = null; Engine.giveUp(st); }); else { draft.sure = true; render(); } },
    hear: () => { if (speaking()) voice.pause(); else { if (voice.ended) voice.currentTime = 0; playVoice(); } },
    mute: () => { if (prefs.sound) voice.pause(); prefs.sound = !prefs.sound; levels(); save(); render(); },
    textsize: () => { prefs.big = !prefs.big; store(PREF, prefs); render(); }
  };

  for (const type of ['pointerdown', 'keydown']) addEventListener(type, Sound.unlock, { capture: true });
  addEventListener('click', Sound.unlock, { capture: true });
  levels();
  $app.addEventListener('input', e => {
    // Only the list is redrawn while typing, so the search box keeps the keyboard.
    // Kept as typed, so choosing another line does not wipe the words.
    if (e.target.id === 'lwords') { if (draft.priv) draft.priv.words = e.target.value; return; }
    if (e.target.id === 'search') { filter.q = e.target.value; document.getElementById('stories').innerHTML = storyList(); return; }
    const k = e.target.dataset.snd;
    if (!k || k === 'on') return;
    prefs[k] = Number(e.target.value) / 100; levels(); save();
    if (k === 'fx') { clearTimeout(soundTest); soundTest = setTimeout(() => Sound.fx('tap'), 80); }
  });
  let soundTest;
  $app.addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v); });
  $app.addEventListener('submit', e => {
    e.preventDefault();
    const i = e.target.dataset.form, val = id => document.getElementById(id).value;
    const name = val('gear-name').trim(), type = val('gear-type'), damage = Number(val('gear-dmg'));
    act(() => st.inv[i].gear.push({ id: 'g' + ++st.uid, name: name || TYPES[type], type, damage }));
  });
  $app.addEventListener('toggle', e => {
    const d = e.target.dataset && e.target.dataset.det;
    if (d === undefined) return;
    const key = isNaN(d) ? d : Number(d);
    if (e.target.open && draft.open !== key) { draft.open = key; if (key === 'tiles') render(); }
    else if (!e.target.open && draft.open === key) draft.open = null;
  }, true);
  $app.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.set) { prefs.owned = t.checked ? [...new Set([...prefs.owned, t.dataset.set])] : prefs.owned.filter(x => x !== t.dataset.set); save(); }
    if (t.dataset.fig) { prefs.figures[t.dataset.fig] = Number(t.value); save(); }
    if (t.dataset.who) { const i = Number(t.dataset.who), r = roster(i); r.name = t.value; prefs.roster[i] = r; draft.open = i; save(); render(); }
    if (t.dataset.snd === 'on') { prefs.sound = t.checked; if (!t.checked) voice.pause(); levels(); save(); render(); }
    if (t.dataset.narr) { prefs.voice = t.checked; if (!t.checked) voice.pause(); save(); }
    if (t.dataset.hold) act(() => { st.holder[t.dataset.hold] = Number(t.value); });
    if (t.dataset.move) { remember(); st.monsters.find(m => m.uid === Number(t.dataset.move)).tile = t.value; save(); drawMap(); }
    if (t.dataset.give && t.value !== '') {
      const [i, id] = t.dataset.give.split('|'), to = Number(t.value);
      act(() => { const g = st.inv[i].gear.find(x => x.id === id); st.inv[i].gear = st.inv[i].gear.filter(x => x !== g); st.inv[to].gear.push(g); });
    }
  });

  addEventListener('resize', () => { if (screen === 'game' && document.getElementById('map')) drawMap(); });

  // Draw once the lettering has loaded, so name plates use it.
  const fonts = document.fonts ? Promise.race([document.fonts.load("20px 'IM Fell English'"), new Promise(r => setTimeout(r, 1500))]).catch(() => {}) : null;
  Promise.all([Photos.load(), fonts]).catch(() => {}).then(render);
})();
