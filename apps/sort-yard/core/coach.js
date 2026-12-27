// The one next step, in words, and which control to light up. Pure: it reads the
// job's state and what is selected. It names the move to make, never the answer.
import { knownLighter } from './knowledge.js';
import { openGaps, nameOf, CARGO } from './jobs.js';

// What is new in each job and why it is there. Shown until the first move.
export const INTROS = {
  first: 'You run a container yard. Weights are hidden. Your one tool is a balance that says which of two is lighter, which is all a computer’s comparison can say.',
  rail: 'New: weights are painted on, but the night crane only swaps neighbours. Simple machines move like this, so it pays to know the cost first.',
  arrivals: 'New: containers arrive one at a time. A good weighing rules out many places at once, as when you open a dictionary in the middle.',
  heavy: 'New: moving now costs fuel, by weight. When moves are expensive, choosing which ones to make is the whole job.',
  queues: 'New: two lanes that are already sorted. That saves work, because only the two fronts can be next.',
  mergeyard: 'New: several sorted lanes of different lengths. A container is weighed again each time its lane is zipped.',
  marker: 'New: the marker. Everything is weighed against one container, which lands in its final place and splits the job in two.',
  podium: 'New: only first and second place matter. Each weighing tells you something about the loser, too.',
  dock: 'New: only four containers fit ashore. Real databases meet this when a sort is bigger than memory.',
  labels: 'New: no balance. Each container has a two-digit code, and you sort by one digit at a time.',
  five: 'The hard one, with no new tools. The balance is unlucky: each answer leaves as much open as it can.',
  dispatch: 'Now pick the method. Each customer cares about something different.',
  own: 'New: build a crane that splits piles around a marker, the quicksort idea. An attacker can read your rules, but cannot guess your dice.',
};

const step = (text, act = null) => ({ text, act });

function yard(job, s, sel) {
  const order = () => s.row.map((id) => s.weights[id]);
  const sorted = () => order().every((w, k, a) => !k || a[k - 1] < w);
  if (s.guess === null) {
    // One wrong pair shown, so the words mean something before the count.
    const w = order();
    const i = w.findIndex((v, k) => w.slice(k + 1).some((x) => x < v));
    const j = w.findLastIndex((x) => x < w[i]);
    return step(`${nameOf(s.row[i])} (${w[i]}t) left of ${nameOf(s.row[j])} (${w[j]}t) is one wrong pair. Count them all, near or far, and tap the number.`, 'call');
  }
  if (s.visible) {
    if (sorted()) return step('Light to heavy. Press Ship it.', 'ship');
    if (sel.length === 1) return step(s.neighbours ? 'Now tap a neighbour to swap with.' : 'Now tap the one to swap it with.', 'stage');
    if (job.heavy && !s.swaps) return step('A swap costs both weights added together. Tap two to swap them, lightest belongs on the left.', 'stage');
    return step(s.neighbours ? 'Tap a container, then its neighbour, to swap them. Heavier goes right.' : 'Tap two containers to swap them. Lighter goes left.', 'stage');
  }
  const wrong = s.row.some((id, k) => k && knownLighter(s.scale.below, id, s.row[k - 1]));
  const settled = s.scale.orders() === 1;
  // Once everything is proven, only arranging and shipping are left.
  if (settled && !wrong) return step('All proven: every neighbour has a ✓. Press Ship it.', 'ship');
  const [i, j] = [...sel].sort((a, b) => a - b);
  if (sel.length === 2) {
    const x = s.row[i];
    const y = s.row[j];
    if (knownLighter(s.scale.below, y, x)) return step(`${nameOf(y)} is lighter but sits to the right. Press Swap.`, 'swap');
    if (knownLighter(s.scale.below, x, y)) return step('Those two are already in order. Tap another pair.', 'stage');
    return step('Press Weigh to see which is lighter.', 'weigh');
  }
  if (sel.length === 1) return step('Now tap a second container.', 'stage');
  if (!s.scale.count) return step('Tap any two containers.', 'stage');
  if (settled) return step('You know the whole order now. Tap a pair marked ✗ and swap it.', 'stage');
  if (wrong) return step('✗ marks two that are the wrong way round. Tap both to swap them, or weigh another pair.', 'stage');
  return step(`${s.scale.orders().toLocaleString('en-US')} possible line-ups still fit. Weigh two you have not compared yet.`, 'stage');
}

export function coach(job, s, { sel = [], naming = null } = {}) {
  if (s.done) return null;
  if (s.mode === 'yard') return yard(job, s, sel);
  if (s.mode === 'arrivals') {
    if (openGaps(s).length === 1) return step('Only one gap is still lit. Tap it.', 'gap');
    return step(s.stage === 2 ? 'Tap a container in the lane to weigh the late one against it. Which rules out half?' : `Tap a container in the line to weigh ${nameOf(s.next)} against it.`, 'stage');
  }
  if (s.mode === 'merge') {
    const m = s.merging;
    const [x, y] = [s.lanes[m.a][0], s.lanes[m.b][0]];
    const known = knownLighter(s.scale.below, x, y) || knownLighter(s.scale.below, y, x);
    return known ? step('Tap the lighter of the two front containers to ship it.', 'stage') : step('Press Weigh the fronts.', 'weigh-fronts');
  }
  if (s.mode === 'order') {
    return sel.length === 2 ? step('Press Zip.', 'zip') : step(sel.length ? 'Now tap a second lane.' : 'Tap two lanes to zip into one. Which two first?', 'stage');
  }
  if (s.mode === 'partition') {
    return step(s.splits.length ? 'Each group of two or more still needs its own marker. Pick one with as many lighter as heavier.'
      : 'Tap one container. The others are weighed against it: lighter go left, heavier right. Which would split them evenly?', 'stage');
  }
  if (s.mode === 'podium') {
    if (naming) return step(naming.length ? 'Now tap the second heaviest.' : 'Tap the heaviest.', 'stage');
    if (sel.length === 2) return step('Press Weigh.', 'weigh');
    const proven = Array.from({ length: s.n }, (_, a) => a).some((a) => s.scale.provesHeaviest(a)
      && Array.from({ length: s.n }, (_, b) => b).some((b) => b !== a && s.scale.provesSecond(a, b)));
    if (proven) return step('You can prove both places. Press Fill the podium.', 'fill');
    return step(sel.length ? 'Now tap a second container.' : 'Tap two containers to weigh. Who still could be first or second?', 'stage');
  }
  if (s.mode === 'dock') {
    if (s.phase === 'runs') return step('Tap the lightest container on the dock to send it back first.', 'stage');
    if (s.phase === 'choose') return step('Zipping merges sorted stacks into one. Two at a time, or all three? Which lifts less?', 'controls');
    return step('Tap the lightest of the top containers.', 'stage');
  }
  if (s.mode === 'radix') {
    if (s.digit === null) return step('Choose which digit to deal by.', 'controls');
    return step('Tap the lane that matches the lit digit of the front container.', 'bays');
  }
  if (s.mode === 'build') {
    if (s.call !== null) return step('Press Test it.', 'test');
    const last = s.tries.at(-1);
    // After a miss in this round, point at the part worth changing.
    if (last && last.round === s.round && !last.passed) {
      const [text, part] = [
        ['Change the Marker, then guess and test again.', 'pivot'],
        ['Change the way out, then guess and test again.', 'fallback'],
        ['Try other Markers and Short stretches, then guess and test.', 'cutoff'],
      ][s.round];
      return step(text, part);
    }
    return step(`Guess first: which of the ${CARGO.length} cargoes will cost this crane most? A saboteur is a row built to break it.`, 'call');
  }
  return null;
}
