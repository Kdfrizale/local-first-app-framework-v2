// After a miss: the one choice that cost the most, worked out from what the
// player actually did. Returns a sentence, or null when there is none to name.
import { countOrders, learn, knownLighter, inversions } from './knowledge.js';
import { nameOf, liftCost, loopCost } from './jobs.js';

const n = (x) => x.toLocaleString('en-US');

// The most orders a weighing of i against j could leave behind.
function worstLeft(below, i, j) {
  const a = below.slice();
  learn(a, i, j);
  const b = below.slice();
  learn(b, j, i);
  return Math.max(countOrders(a), countOrders(b));
}

// The question that promised least, compared with the best one open at the time.
function weakestQuestion(scale) {
  const below = new Array(scale.n).fill(0);
  let worst = null;
  scale.log.forEach(([light, heavy], k) => {
    const before = countOrders(below);
    const mine = worstLeft(below, light, heavy);
    let best = mine;
    let pair = null;
    for (let i = 0; i < scale.n; i++) {
      for (let j = i + 1; j < scale.n; j++) {
        if (knownLighter(below, i, j) || knownLighter(below, j, i)) continue;
        const left = worstLeft(below, i, j);
        if (left < best) {
          best = left;
          pair = [i, j];
        }
      }
    }
    const loss = mine / best;
    if (pair && loss > 1.05 && (!worst || loss > worst.loss)) worst = { loss, k: k + 1, light, heavy, before, mine, best, pair };
    learn(below, light, heavy);
  });
  return worst;
}

export function why(job, s) {
  if (job.id === 'first' || job.id === 'five') {
    const w = weakestQuestion(s.scale);
    if (!w) return null;
    const [a, b] = [w.light, w.heavy].sort((x, y) => x - y);
    return `Weighing ${w.k}, ${nameOf(a)} against ${nameOf(b)}, could only promise to cut ${n(w.before)} line-ups to ${n(w.mine)}. ${nameOf(w.pair[0])} against ${nameOf(w.pair[1])} promised ${n(w.best)}.`;
  }
  if (job.id === 'rail') {
    const wasted = s.swaps + inversions(s.row.map((i) => s.weights[i])) > s.inv;
    if (wasted) return 'A swap put a lighter container to the right of a heavier one, so another swap had to undo it. Swap only pairs that are the wrong way round.';
    return s.guess === s.inv ? null : `You called ${s.guess}. There were ${s.inv} wrong pairs: a late, light container makes a wrong pair with every heavier one it has to pass, not just one.`;
  }
  if (job.id === 'arrivals') {
    let worst = null;
    for (const [id, asked] of Object.entries(s.asks)) {
      // The newcomer number id joined a line of id containers: id + 1 gaps.
      const enough = Math.ceil(Math.log2(Number(id) + 1));
      if (asked - enough > (worst?.over ?? 0)) worst = { id: Number(id), asked, enough, over: asked - enough };
    }
    return worst && `Placing ${nameOf(worst.id)} took ${worst.asked} weighings. Asking the middle of the lit stretch, ${worst.enough} are always enough.`;
  }
  if (job.id === 'heavy') {
    const tons = s.start.map((i) => s.weights[i]);
    if (s.tons <= liftCost(tons)) return null;
    if (s.tons <= loopCost(tons)) return `Each loop went round its own lightest, which is good. The heavy loop can be done for less: bring in the ${Math.min(...tons)}t container, let it do the carrying, and send it home afterwards.`;
    return 'Some heavy containers were lifted more than once. Make each swap send one to the place it ends up, and let a light one do the moving.';
  }
  if (job.id === 'queues') {
    if (s.stage === 2 && s.scale.count > 4) return `For the late one you asked ${s.scale.count} questions. Weighing the middle of what is still lit needs at most 4.`;
    return null;
  }
  if (job.id === 'mergeyard') {
    const k = s.zips.findIndex((z) => Math.max(z.a, z.b) > Math.min(...z.waiting, Infinity));
    if (k < 0) return null;
    const z = s.zips[k];
    const short = [...z.waiting].sort((x, y) => x - y)[0];
    return `Zip ${k + 1} took a lane of ${Math.max(z.a, z.b)} while a lane of ${short} was waiting. Whatever is zipped early gets weighed again later.`;
  }
  if (job.id === 'marker') {
    const lop = s.splits.filter((x) => x.light + x.heavy > 1).sort((x, y) => Math.abs(y.light - y.heavy) - Math.abs(x.light - x.heavy))[0];
    return lop && Math.abs(lop.light - lop.heavy) > 1 ? `Marker ${nameOf(lop.id)} left ${lop.light} on one side and ${lop.heavy} on the other. The lopsided side has to be worked through almost from scratch.` : null;
  }
  if (job.id === 'podium') {
    const played = s.scale.log.filter((w) => w[1] === s.podium?.[0]).length;
    const even = Math.ceil(Math.log2(s.n));
    return played > even ? `Your winner beat ${played} containers one by one, so second place had ${played} suspects. In an even knockout the winner plays only ${even}.` : 'Second place can only be someone who lost to the winner. Weigh just those against each other.';
  }
  if (job.id === 'dock') return s.fanin === 2 ? 'Zipping two at a time made one stack first, then lifted all of it ashore again. The dock had room for all three tops.' : null;
  if (job.id === 'labels') return s.history[0] === 0 ? 'Reading the first digit first, the later pass shuffled what you had sorted. The last pass decides the order most, so it must be the digit that matters most.' : null;
  return null;
}
