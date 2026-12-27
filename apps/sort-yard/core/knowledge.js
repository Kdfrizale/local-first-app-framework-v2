// What the weighings so far actually prove, and the scales that answer them.
// below[i] is a bit set of the containers known to be lighter than container i.

export const knownLighter = (below, i, j) => ((below[j] >> i) & 1) === 1;

export function learn(below, light, heavy) {
  const add = below[light] | (1 << light);
  for (let x = 0; x < below.length; x++) {
    if (x === heavy || (below[x] >> heavy) & 1) below[x] |= add;
  }
}

// How many lightest-to-heaviest orders still agree with everything weighed.
// Dynamic programming over sets of containers: exact for up to 16.
export function countOrders(below) {
  const n = below.length;
  const full = 1 << n;
  const ways = new Float64Array(full);
  ways[0] = 1;
  for (let set = 0; set < full; set++) {
    if (!ways[set]) continue;
    // `set` holds the lightest ones placed so far; i may come next if all below it are in.
    for (let i = 0; i < n; i++) {
      if (set & (1 << i)) continue;
      if ((below[i] & set) === below[i]) ways[set | (1 << i)] += ways[set];
    }
  }
  return ways[full - 1];
}

// One order that fits, lightest first.
export function someOrder(below) {
  const n = below.length;
  const out = [];
  let placed = 0;
  while (out.length < n) {
    for (let i = 0; i < n; i++) {
      if (placed & (1 << i) || (below[i] & placed) !== below[i]) continue;
      out.push(i);
      placed |= 1 << i;
      break;
    }
  }
  return out;
}

export const factorial = (n) => (n <= 1 ? 1 : n * factorial(n - 1));
// No method can promise to sort n containers in fewer weighings than this.
export const fewestPossible = (n) => Math.ceil(Math.log2(factorial(n)) - 1e-9);

// kind 'fixed':    the weights were set before you started.
// kind 'unlucky':  nothing is set; each answer is the one that leaves the most orders open.
// kind 'champion': nothing is set; the answer favours whoever has beaten more, which is
//                  the hardest case for finding the heaviest and second heaviest.
export function createScale(kind, n, weights = null) {
  const below = new Array(n).fill(0);
  const beaten = new Array(n).fill(1);
  const scale = {
    kind,
    n,
    below,
    weights,
    count: 0,
    log: [], // [lighter, heavier]
    // Returns the lighter of i and j.
    weigh(i, j) {
      if (i === j) throw new Error('A container cannot be weighed against itself');
      scale.count++;
      let light;
      if (knownLighter(below, i, j)) light = i;
      else if (knownLighter(below, j, i)) light = j;
      else if (kind === 'fixed') light = weights[i] < weights[j] ? i : j;
      else if (kind === 'champion') light = beaten[i] < beaten[j] ? i : j;
      else {
        const trial = below.slice();
        learn(trial, i, j);
        const iLight = countOrders(trial);
        light = iLight * 2 >= countOrders(below) ? i : j;
      }
      const heavy = light === i ? j : i;
      if (!knownLighter(below, light, heavy)) {
        beaten[heavy] += beaten[light];
        beaten[light] = 0;
        learn(below, light, heavy);
      }
      scale.log.push([light, heavy]);
      return light;
    },
    orders: () => countOrders(below),
    // Is this left-to-right row (lightest first) proven by the weighings?
    proves(row) {
      for (let k = 1; k < row.length; k++) if (!knownLighter(below, row[k - 1], row[k])) return false;
      return true;
    },
    provesHeaviest(i) {
      return below[i] === ((1 << n) - 1) - (1 << i);
    },
    provesSecond(first, second) {
      return scale.provesHeaviest(first) && below[second] === ((1 << n) - 1) - (1 << first) - (1 << second);
    },
  };
  return scale;
}

// Exact facts used for par scores.
export function inversions(values) {
  let count = 0;
  for (let i = 0; i < values.length; i++) for (let j = i + 1; j < values.length; j++) if (values[i] > values[j]) count++;
  return count;
}

// Fewest swaps of any two that sort distinct values: n minus the number of loops.
export function fewestSwaps(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const home = new Map(sorted.map((v, i) => [v, i]));
  const seen = new Array(values.length).fill(false);
  let loops = 0;
  for (let i = 0; i < values.length; i++) {
    if (seen[i]) continue;
    loops++;
    for (let j = i; !seen[j]; j = home.get(values[j])) seen[j] = true;
  }
  return values.length - loops;
}
