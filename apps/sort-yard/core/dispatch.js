// The dispatcher's five jobs. Nothing here says which answer is right: every
// crane is run on the job's containers, measured, and the cheapest one that
// obeys the job's rules wins.
import { SORTS, runSort, makeShape, killerFor } from './sorts.js';

export const CRANES = ['insertion', 'cycle', 'merge', 'quickFirst', 'heap', 'intro', 'tim', 'radix'];

// What can be scarce. The player names it before choosing a crane.
export const SCARCE = { work: 'Order already there', room: 'Spare room', moves: 'Moves', keys: 'Kinds of weight', worst: 'The worst day' };
// Cranes an attacker can aim at: their splits depend on the weights.
const ATTACKABLE = ['quickFirst', 'intro'];

export const ORDERS = [
  {
    id: 'late', offer: ['insertion', 'merge', 'tim', 'quickFirst'], scarce: 'work', real: 'In real software: adding today’s few records to a list already sorted. Java says its Timsort needs about n comparisons when the input is nearly sorted.', title: 'The late truck', text: '4,000 containers in order, except ten that arrived late. Containers of equal weight must keep their places in line.',
    n: 4000, shapes: ['late'], price: { weigh: 1, move: 1 }, stable: true,
    why: 'Almost everything is already in order. A method that notices long sorted stretches does very little work.',
  },
  {
    id: 'memory', offer: ['insertion', 'cycle', 'merge', 'intro'], scarce: 'room', real: 'In real software: C++ std::sort is introsort and sorts where the data lies.', title: 'No room on the quay', text: '8,000 shuffled containers and no room to set more than a handful aside.',
    n: 8000, shapes: ['random'], price: { weigh: 1, move: 1 }, spare: 32,
    why: 'Merge, Timsort and radix need thousands of spare spots. Of the in-place cranes, introsort does least: a marker chosen from three containers, and short stretches finished by insertion.',
  },
  {
    id: 'fragile', offer: ['insertion', 'cycle', 'merge', 'heap'], scarce: 'moves', real: 'In real software this matters where writing costs far more than reading.', title: 'Fragile cargo', text: 'Moving a container costs as much as 1,000 weighings. 500 shuffled containers.',
    n: 500, shapes: ['random'], price: { weigh: 1, move: 1000 },
    why: 'When moves dominate, asking more questions to move less is the right trade. Cycle sort sets each container down once.',
  },
  {
    id: 'codes', offer: ['insertion', 'merge', 'intro', 'radix'], scarce: 'keys', real: 'In real software: rows sorted on a small code such as a status. NVIDIA’s CUB library offers a stable radix sort.', title: 'Four ports', text: '8,000 containers bound for ports 1 to 4. Same port must keep arrival order.',
    n: 8000, shapes: ['few'], price: { weigh: 1, move: 1 }, stable: true,
    why: 'The keys are one digit long, so one pass of lanes does it. These comparing cranes would still cost around n log n.',
  },
  {
    id: 'hostile', offer: ['merge', 'quickFirst', 'heap', 'intro'], scarce: 'worst', real: 'In real software: sorting input a stranger controls. C++’s introsort and Go’s pattern-defeating quicksort both keep heapsort in reserve for this.', title: 'A difficult customer', text: '8,000 containers, no spare spots, and a customer who chooses the order to hurt: shuffled, backwards, sorted, or rigged against your very crane. Judged on the worst day.',
    n: 8000, shapes: ['random', 'reversed', 'sorted'], price: { weigh: 1, move: 1 }, spare: 32,
    why: 'Someone who knows a quicksort’s rules can build the row that hurts it most. Introsort survives by switching to heapsort, but pays for the bad splits first. Heapsort’s cost hardly moves whatever the order. Libraries still choose introsort, because on ordinary days it is quicker than heapsort and its worst day stays capped.',
  },
];

// Worst measured cost of one crane on one order, or why it may not be sent.
export function measure(order, id) {
  let cost = 0;
  let weighings = 0;
  let moves = 0;
  let spare = 0;
  let fellBack = 0;
  const rows = order.shapes.map((shape) => makeShape(shape, order.n, 3));
  if (order.scarce === 'worst' && ATTACKABLE.includes(id)) rows.push(killerFor((y) => SORTS[id].run(y), order.n));
  for (const row of rows) {
    const y = runSort(id, row);
    fellBack += y.fellBack ?? 0;
    const c = (y.compares + y.reads) * order.price.weigh + y.writes * order.price.move;
    if (c >= cost) {
      cost = c;
      weighings = y.compares + y.reads;
      moves = y.writes;
    }
    spare = Math.max(spare, y.peak);
  }
  let banned = null;
  if (order.stable && !SORTS[id].stable) banned = 'can reorder equal containers';
  else if (order.spare != null && spare > order.spare) banned = `needs ${spare.toLocaleString('en-US')} spare spots`;
  return { id, cost, weighings, moves, spare, banned, fellBack };
}

export function judge(order) {
  const rows = CRANES.map((id) => measure(order, id)).sort((a, b) => !!a.banned - !!b.banned || a.cost - b.cost);
  // Anything within a tenth of the best counts as a right answer.
  const right = rows.filter((r) => !r.banned && r.cost <= rows[0].cost * 1.1).map((r) => r.id);
  return { rows, right };
}
