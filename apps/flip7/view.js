// The whole interface. It needs only a store (see app.js), so it can also run
// against a stand-in for a try-out page.

import { h, toast, onChange } from './lib/ui.js';
import {
  NUMBERS, PLUS, FLIP, DEFAULT_TARGET, MAX_TOTAL,
  scoreOf, breakdown, isFlip7, scoreId, tally,
} from './model.js';

export function mountApp({ store, keepStorage = () => {} }) {
  const $ = (sel) => document.querySelector(sel);
  const uid = () => crypto.randomUUID().slice(0, 8);

  // ---- data ----
  const games = () => [...store.all('games')].sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
  const rowsOf = (gameId) => store.all('scores').filter((r) => r.game === gameId);
  const savedPlayers = () => [...store.all('players')].sort((a, b) => (a.created ?? 0) - (b.created ?? 0) || a.id.localeCompare(b.id));
  // Seats keep the name they started with; a later rename of a saved player shows everywhere.
  const gameById = (id) => {
    const game = store.get('games', id);
    return game && named(game);
  };
  const named = (game) => ({
    ...game,
    seats: (game.seats ?? []).map((s) => ({ ...s, name: store.get('players', s.id)?.name ?? s.name })),
  });
  const points = (n) => `${n} point${n === 1 ? '' : 's'}`;
  const when = (ms) => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });

  // ---- which screen: the address holds the open game, so Back returns home ----
  let openId = null;
  const fromHash = () => (location.hash.startsWith('#game=') ? location.hash.slice(6) : null);
  function open(id) {
    openId = id;
    try {
      // Going from one game to the next replaces it, so Back still means "all games".
      if (history.state?.inApp) history.replaceState({ inApp: true }, '', `#game=${id}`);
      else history.pushState({ inApp: true }, '', `#game=${id}`);
    } catch { /* a sandboxed try-out page has no history */ }
    render();
    scrollTo(0, 0);
  }
  function goHome() {
    if (history.state?.inApp) return history.back();
    openId = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch { /* as above */ }
    render();
  }
  addEventListener('popstate', () => {
    openId = fromHash();
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    render();
  });

  // ---- home ----
  function gameCard(saved) {
    const game = named(saved);
    const state = tally(game, rowsOf(game.id));
    const standings = [...game.seats].sort((a, b) => state.totals.get(b.id) - state.totals.get(a.id));
    const status = state.winner
      ? `${state.winner.name} won with ${state.best}`
      : state.last ? `Round ${state.current} · not finished` : 'Not started';
    return h('li', { 'data-id': game.id },
      h('button', { type: 'button', class: 'body', onclick: () => open(game.id) },
        h('span', { class: 'title' }, status),
        h('span', { class: 'note' }, `${when(game.created)} · ${standings.map((s) => `${s.name} ${state.totals.get(s.id)}`).join(', ')}`)));
  }

  function renderHome() {
    const list = games();
    $('#games').replaceChildren(...list.map(gameCard));
    $('#empty').hidden = list.length > 0;
    $('#subtitle').textContent = 'Score tracker';
  }

  // ---- the game ----
  function playerCard(game, state, seat) {
    const total = state.totals.get(seat.id);
    const row = state.rounds.get(state.current)?.get(seat.id);
    const out = seat.left || (seat.from ?? 1) > state.current;
    const leading = state.leaders.some((s) => s.id === seat.id);
    const bar = h('progress', { max: state.target, value: Math.min(total, state.target), 'aria-hidden': 'true' });
    let now;
    if (seat.left) now = h('span', { class: 'now' }, 'Left');
    else if (row) {
      const flip = isFlip7(row.entry);
      now = h('span', { class: `now done${row.entry.kind === 'bust' ? ' bust' : ''}${flip ? ' flip' : ''}` },
        row.entry.kind === 'bust' ? 'Bust' : `+${scoreOf(row.entry)}`);
    } else if (state.winner || out) now = h('span', { class: 'now' });
    else now = h('span', { class: 'now add' }, 'Enter');
    const tags = [
      state.winner?.id === seat.id ? h('span', { class: 'tag win' }, 'Winner') : leading ? h('span', { class: 'tag lead' }, 'Lead') : null,
      state.dealer?.id === seat.id ? h('span', { class: 'tag' }, 'Deals') : null,
    ];
    return h('li', { class: seat.left ? 'player left' : 'player', 'data-seat': seat.id },
      h('button', {
        type: 'button',
        disabled: (!row && (out || !!state.winner)),
        'aria-label': `${seat.name}, ${points(total)}. ${row ? 'Change' : 'Enter'} round ${state.current}`,
        onclick: () => openEntry(game.id, state.current, seat.id),
      },
        h('span', { class: 'who' }, h('span', { class: 'name' }, seat.name), ...tags),
        h('span', { class: 'total' }, String(total)),
        now,
        bar));
  }

  function roundsTable(game, state) {
    if (!state.last) return [];
    const seats = game.seats ?? [];
    const head = h('tr', {}, h('th', { scope: 'col' }, 'Round'), ...seats.map((s) => h('th', { scope: 'col' }, s.name)));
    const body = [];
    for (let round = state.last; round >= 1; round--) {
      body.push(h('tr', {}, h('th', { scope: 'row' }, String(round)), ...seats.map((seat) => {
        const row = state.rounds.get(round)?.get(seat.id);
        const clash = store.conflicts('scores', scoreId(game.id, round, seat.id)).entry;
        const kind = !row ? 'none' : row.entry.kind === 'bust' ? 'bust' : isFlip7(row.entry) ? 'flip' : '';
        const text = !row ? '–' : row.entry.kind === 'bust' ? 'Bust' : String(scoreOf(row.entry));
        return h('td', {}, h('button', {
          type: 'button',
          class: `${kind}${clash ? ' clash' : ''}`,
          'data-cell': `${round}.${seat.id}`,
          'aria-label': `${seat.name}, round ${round}: ${text}. Change`,
          onclick: () => openEntry(game.id, round, seat.id),
        }, text));
      })));
    }
    const foot = h('tr', {}, h('th', { scope: 'row' }, 'Total'), ...seats.map((s) => h('td', {}, String(state.totals.get(s.id)))));
    return [h('thead', {}, head), h('tbody', {}, ...body), h('tfoot', {}, foot)];
  }

  function renderGame(game) {
    const state = tally(game, rowsOf(game.id));
    $('#subtitle').textContent = state.winner ? `Finished · to ${state.target}` : `Round ${state.current} · to ${state.target}`;

    const banner = $('#banner');
    if (state.winner) {
      banner.hidden = false;
      banner.className = 'banner won';
      banner.replaceChildren(
        h('p', {}, h('strong', {}, `${state.winner.name} wins`), ` with ${points(state.best)}`),
        h('button', { type: 'button', class: 'primary', id: 'again', onclick: () => playAgain(game) }, 'Play again'));
    } else if (state.tiedAtTarget) {
      banner.hidden = false;
      banner.className = 'banner';
      banner.replaceChildren(h('p', {}, h('strong', {}, `Tie at ${state.best}.`), ' Play another round.'));
    } else banner.hidden = true;

    $('#players').replaceChildren(...(game.seats ?? []).map((seat) => playerCard(game, state, seat)));
    const table = $('#rounds');
    table.replaceChildren(...roundsTable(game, state));
    $('#history').hidden = !state.last;
  }

  function render() {
    const game = openId ? gameById(openId) : null;
    if (openId && !game) openId = null;
    $('#home').hidden = !!game;
    $('#game').hidden = !game;
    $('#back').hidden = !game;
    if (game) renderGame(game);
    else renderHome();
  }

  // ---- entering one hand ----
  const entry = $('#entry');
  let target = null; // { gameId, round, seatId }
  let draft; // { numbers: Set, plus: Set, x2 }
  let mode = 'total';

  const numberButtons = NUMBERS.map((n) => h('button', { type: 'button', 'data-number': n, onclick: () => {
    if (draft.numbers.has(n)) draft.numbers.delete(n);
    else if (draft.numbers.size < FLIP) draft.numbers.add(n);
    else return toast('Seven number cards is the most. The round ends at Flip 7.');
    navigator.vibrate?.(draft.numbers.size === FLIP ? [30, 40, 60] : 10);
    renderDraft();
  } }, String(n)));
  const plusButtons = PLUS.map((n) => h('button', { type: 'button', 'data-plus': n, onclick: () => {
    if (!draft.plus.delete(n)) draft.plus.add(n);
    renderDraft();
  } }, `+${n}`));
  const x2Button = h('button', { type: 'button', 'data-x2': true, onclick: () => {
    draft.x2 = !draft.x2;
    renderDraft();
  } }, '×2');
  $('#numbers').append(...numberButtons);
  $('#mods').append(...plusButtons, x2Button);
  const totalBox = $('#typed');

  const cardsEntry = () => ({ kind: 'cards', numbers: [...draft.numbers].sort((a, b) => a - b), plus: [...draft.plus].sort((a, b) => a - b), x2: draft.x2 });

  function renderDraft() {
    numberButtons.forEach((b, n) => b.setAttribute('aria-pressed', draft.numbers.has(n)));
    plusButtons.forEach((b, i) => b.setAttribute('aria-pressed', draft.plus.has(PLUS[i])));
    x2Button.setAttribute('aria-pressed', draft.x2);
    const now = cardsEntry();
    const cards = mode === 'cards';
    $('#by-cards').hidden = !cards;
    $('#by-total').hidden = cards;
    $('#tab-cards').setAttribute('aria-pressed', cards);
    $('#tab-total').setAttribute('aria-pressed', !cards);
    const empty = !now.numbers.length && !now.plus.length && !now.x2;
    $('#sum').textContent = String(scoreOf(now));
    $('#formula').textContent = empty ? 'Tap the cards in front of them' : breakdown(now) || '×2 with no number cards';
    $('#sum-box').classList.toggle('flip', isFlip7(now));
    $('#save').textContent = cards ? `Save ${scoreOf(now)}` : 'Save';
    // Frozen before drawing a number is a real 0, so an empty hand can be saved.
    $('#save').disabled = !cards && totalBox.value.trim() === '';
  }

  function openEntry(gameId, round, seatId) {
    const game = gameById(gameId);
    const seat = game?.seats?.find((s) => s.id === seatId);
    if (!seat) return;
    target = { gameId, round, seatId };
    const id = scoreId(gameId, round, seatId);
    const saved = store.get('scores', id)?.entry;
    draft = {
      numbers: new Set(saved?.kind === 'cards' ? saved.numbers : []),
      plus: new Set(saved?.kind === 'cards' ? saved.plus : []),
      x2: saved?.kind === 'cards' && !!saved.x2,
    };
    // A hand starts as a typed total; one saved from its cards opens on the cards.
    mode = saved?.kind === 'cards' ? 'cards' : 'total';
    totalBox.value = saved?.kind === 'total' ? String(saved.points) : '';
    $('#entry-title').textContent = seat.name;
    $('#entry-round').textContent = `Round ${round}`;
    $('#clear').hidden = !saved;

    const others = store.conflicts('scores', id).entry ?? [];
    const box = $('#conflict');
    box.hidden = !others.length;
    box.replaceChildren(...(others.length ? [
      h('p', {}, 'Two devices entered this hand differently. Which is right?'),
      ...[saved, ...others].map((value) => h('button', { type: 'button', onclick: () => save(value) },
        value.kind === 'bust' ? 'Bust' : `${scoreOf(value)} (${breakdown(value)})`)),
    ] : []));

    renderDraft();
    if (!entry.open) entry.showModal();
    if (mode === 'total') {
      totalBox.focus();
      totalBox.select(); // typing replaces a score being changed
    }
    else $('#entry-title').focus();
  }

  async function save(value) {
    const { gameId, round, seatId } = target;
    const game = gameById(gameId);
    if (!game) return entry.close();
    const id = scoreId(gameId, round, seatId);
    const before = store.get('scores', id)?.entry;
    const write = (next) => store.insert('scores', { id, game: gameId, round, seat: seatId, entry: next, _deleted: false });
    target = null; // a second tap while this saves does nothing
    if (value) await write(value);
    else await store.remove('scores', id);
    keepStorage();

    const state = tally(game, rowsOf(gameId));
    const name = game.seats.find((s) => s.id === seatId).name;
    // Filling in a round goes on to the next player around the table.
    let next = null;
    if (!before && value && !state.winner) {
      const seats = game.seats;
      const at = seats.findIndex((s) => s.id === seatId);
      const around = [...seats.slice(at + 1), ...seats.slice(0, at)];
      next = around.find((s) => state.waiting.some((w) => w.id === s.id) && round === state.current);
    }
    if (next) openEntry(gameId, round, next.id);
    else entry.close();
    const said = !value ? 'cleared' : value.kind === 'bust' ? 'bust' : points(scoreOf(value));
    toast(`${name}: ${said}`, 'Undo', () => {
      if (entry.open) entry.close();
      return before ? write(before) : store.remove('scores', id);
    });
  }

  const on = (sel, type, fn) => $(sel).addEventListener(type, fn);
  on('#tab-cards', 'click', () => { mode = 'cards'; renderDraft(); });
  on('#tab-total', 'click', () => { mode = 'total'; renderDraft(); totalBox.focus(); });
  totalBox.addEventListener('input', () => {
    totalBox.value = totalBox.value.replace(/\D/g, '').slice(0, String(MAX_TOTAL).length);
    renderDraft();
  });
  on('#entry-form', 'submit', (event) => {
    event.preventDefault();
    if (!target || $('#save').disabled) return;
    save(mode === 'cards' ? cardsEntry() : { kind: 'total', points: Number(totalBox.value) });
  });
  on('#bust', 'click', () => target && save({ kind: 'bust' }));
  on('#clear', 'click', () => target && save(null));
  on('#entry-close', 'click', () => entry.close());
  entry.addEventListener('close', () => (target = null));

  // ---- starting a game ----
  const setup = $('#setup');
  let picked = []; // saved player ids, in seating order
  let managing = false;

  function renderSetup() {
    const players = savedPlayers();
    picked = picked.filter((id) => players.some((p) => p.id === id));
    $('#manage').hidden = !players.length;
    $('#manage').textContent = managing ? 'Done editing' : 'Edit saved names';
    const chips = $('#chips');
    chips.classList.toggle('managing', managing);
    chips.replaceChildren(...players.map((player) => {
      if (managing) {
        const box = h('input', { value: player.name, 'aria-label': `Name of ${player.name}`, maxlength: 24 });
        box.addEventListener('change', () => box.value.trim() && store.update('players', player.id, { name: box.value.trim() }));
        return h('div', { class: 'row' }, box, h('button', { type: 'button', class: 'danger', onclick: async () => {
          await store.remove('players', player.id);
          toast(`Removed ${player.name}`, 'Undo', () => store.restore('players', player.id));
        } }, 'Remove'));
      }
      const at = picked.indexOf(player.id);
      return h('button', { type: 'button', class: 'chip', 'aria-pressed': at >= 0 ? 'true' : 'false', onclick: () => {
        if (at >= 0) picked.splice(at, 1);
        else picked.push(player.id);
        renderSetup();
      } }, at >= 0 ? h('b', {}, String(at + 1)) : null, player.name);
    }));
    $('#start').disabled = picked.length < 2;
    $('#start').textContent = picked.length < 2 ? 'Pick at least 2 players' : `Start with ${picked.length} players`;
  }

  function openSetup() {
    const previous = games()[0];
    const players = savedPlayers();
    // Start from last game's table.
    picked = (previous?.seats ?? []).filter((s) => !s.left && players.some((p) => p.id === s.id)).map((s) => s.id);
    managing = false;
    $('#target').value = String(previous?.target || DEFAULT_TARGET);
    $('#new-name').value = '';
    renderSetup();
    setup.showModal();
  }

  async function savedPlayer(name) {
    const known = savedPlayers().find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (known) return known.id;
    const id = uid();
    await store.insert('players', { id, name, created: Date.now() });
    return id;
  }

  async function createGame(seats, goal) {
    const id = uid();
    await store.insert('games', { id, created: Date.now(), target: goal, seats });
    keepStorage();
    return id;
  }

  async function playAgain(game) {
    const seats = game.seats.filter((s) => !s.left).map((s) => ({ id: s.id, name: s.name }));
    // The deal moves on: whoever sat second deals first this time.
    seats.push(seats.shift());
    open(await createGame(seats, game.target));
  }

  on('#new-game', 'click', openSetup);
  on('#setup-close', 'click', () => setup.close());
  on('#manage', 'click', () => {
    document.activeElement?.blur();
    managing = !managing;
    renderSetup();
  });
  on('#add-player', 'submit', async (event) => {
    event.preventDefault();
    const box = $('#new-name');
    const name = box.value.trim();
    if (!name) return;
    box.value = '';
    managing = false;
    const id = await savedPlayer(name);
    if (!picked.includes(id)) picked.push(id);
    renderSetup();
    box.focus();
  });
  on('#setup-form', 'submit', async (event) => {
    event.preventDefault();
    const names = new Map(savedPlayers().map((p) => [p.id, p.name]));
    const seats = picked.filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id) }));
    if (seats.length < 2) return;
    const goal = Math.min(MAX_TOTAL, Math.max(1, Math.round(Number($('#target').value)) || DEFAULT_TARGET));
    setup.close();
    open(await createGame(seats, goal));
  });

  // ---- changing the table, or deleting a game ----
  const table = $('#table');
  const seatsNow = () => store.get('games', openId)?.seats ?? [];
  const setSeats = (seats) => store.update('games', openId, { seats });

  function renderTable() {
    const game = openId && gameById(openId);
    if (!game) return table.open && table.close();
    $('#seats').replaceChildren(...game.seats.map((seat) => h('li', {},
      h('span', { class: seat.left ? 'title gone' : 'title' }, seat.name),
      h('button', { type: 'button', onclick: async () => {
        await setSeats(seatsNow().map((s) => (s.id === seat.id ? { ...s, left: !s.left } : s)));
        renderTable();
      } }, seat.left ? 'Back in' : 'Left the game'))));
  }

  on('#edit-table', 'click', () => {
    $('#late-name').value = '';
    renderTable();
    table.showModal();
  });
  on('#table-close', 'click', () => table.close());
  on('#late', 'submit', async (event) => {
    event.preventDefault();
    const box = $('#late-name');
    const name = box.value.trim();
    const game = store.get('games', openId);
    if (!name || !game) return;
    box.value = '';
    const id = await savedPlayer(name);
    if (game.seats.some((s) => s.id === id)) return toast(`${name} is already in this game`);
    const state = tally(game, rowsOf(game.id));
    await setSeats([...seatsNow(), { id, name, from: state.winner ? state.last + 1 : state.current }]);
    renderTable();
  });
  on('#delete-game', 'click', async () => {
    const id = openId;
    table.close();
    await store.remove('games', id);
    goHome();
    toast('Game deleted', 'Undo', () => store.restore('games', id));
  });
  on('#back', 'click', goHome);

  onChange(store, () => {
    render();
    if (setup.open && !document.activeElement?.matches('#chips input')) renderSetup();
  });

  // Open straight into an unfinished game from the last half day.
  openId = fromHash();
  if (!openId) {
    const latest = games()[0];
    if (latest && Date.now() - latest.created < 12 * 3600_000 && !tally(latest, rowsOf(latest.id)).winner) return open(latest.id);
  }
  render();
}
