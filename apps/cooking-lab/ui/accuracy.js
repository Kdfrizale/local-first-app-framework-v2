// How far to trust this, with checks that run here and now.

import { h, units, card } from './kit.js';
import { exactChecks, sidewaysChecks, frontChecks, panCheck, crustChecks, boilingChecks, burgerCheck, fatLevelChecks, frozenChecks, roastChecks } from '../models/checks.js';
import { SOURCES } from '../data/sources.js';

const TRUST = [
  ['Proven against exact answers', 'Heat moving up, down and sideways; where the drying front reaches; the energy and weight bookkeeping. These are checked below and again every time the code is tested.'],
  ['Checked against measurements', 'Bread crust thickness, boiling points up high, how much longer frozen food takes, burgers against two studies and oven roasts against the official chart.'],
  ['Taken from published measurements', 'Food compositions and property equations, doneness and protein temperatures, juice lost from beef, how much fat ground beef and bacon give up, egg yolk gelling, vegetable softening rates, bread crust browning, candy stages, USDA and FDA safety advice.'],
  ['Estimates, not yet proven', 'How fast fat renders and juice drains, how shrinking splits between across and through, pan and burner strength, oven lag, frying oil and pot losses, collagen turning to gelatin, cookie spread and puff, bread rising and crumb, browning on foods other than bread, fading of green color.'],
  ['Known to be off', 'Oven roasts take longer here than the official chart, up to about half as long again. Burger weight loss falls between two studies. After a quick sear, a frozen 1 inch steak takes about 44 minutes in a 275 °F oven here, where one meat seller’s guide says 18 to 20. Trust a thermometer over the clock.'],
  ['Left out', 'Meat curling, uneven shrinking, frying oil soaking in, gas moving through pores, hot and cold spots in real ovens and microwaves. Nothing here has been compared with a thermometer in your own kitchen. Nobody has tested whether this app teaches.'],
];

const table = (head, rows) => h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((x) => h('td', {}, x))))));

export function mountAccuracy({ root }) {
  const out = h('div', { class: 'results' });
  root.classList.add('read');
  root.append(
    card('How accurate is this?',
      h('p', {}, 'Good for learning which way a choice pushes and roughly how far. Not a replacement for a thermometer: your oven, pan and ingredients differ.'),
      h('dl', { class: 'trust' }, ...TRUST.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))),
    out,
    card('Sources', ...SOURCES.map(([group, links]) => h('div', {}, h('h3', {}, group), h('ul', {}, ...links.map(([name, href]) => h('li', {}, h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, name))))))));

  // One check at a time, so the screen keeps responding between them.
  const mm = (v) => `${v.toFixed(1)} mm`;
  const deg = (v) => (units.metric ? `${v.toFixed(2)} °C` : `${(v * 1.8 + 32).toFixed(2)} °F`);
  const delta = (v) => (units.metric ? `${v.toFixed(2)} °C` : `${(v * 1.8).toFixed(2)} °F`);
  const min = (v) => `${v.toFixed(0)} min`;
  const range = ([a, b]) => (a === b ? `about ${a} min` : `${a} to ${b} min`);
  const checks = [
    ['textbook answers', () => {
      const exact = exactChecks();
      const worst = Math.max(...exact.map((c) => Math.abs(c.engine - c.exact)));
      return [h('p', {}, `For slabs and balls in hot fluid there are exact formulas. The engine’s middle temperature is off by at most ${delta(worst)} here.`),
        table(['Case', 'Exact', 'Engine'], exact.map((c) => [c.name, deg(c.exact), deg(c.engine)]))];
    }],
    ['sideways heat', () => [h('p', {}, 'Short cylinders heated from every side also have an exact answer. Every cell is compared, corners included.'),
      table(['Case', 'Cells', 'Worst miss'], sidewaysChecks().map((c) => [c.name, String(c.cells), delta(c.worst)]))]],
    ['how fast a crust front moves', () => [h('p', {}, 'A wet solid at the boiling point with a hotter surface dries from the outside in. The depth has a known solution (Stefan’s problem).'),
      table(['Surface', 'Minutes', 'Exact', 'Engine'], frontChecks().map((c) => [units.temp(c.surface), String(c.minutes), mm(c.exact), mm(c.engine)]))]],
    ['the pan’s heat adds up', () => {
      const pan = panCheck();
      return [h('p', {}, `Over ten minutes the burner gave ${Math.round(pan.burner / 1000)} kJ. The food took ${Math.round(pan.food / 1000)}, the kitchen ${Math.round(pan.lost / 1000)}, and the pan’s own store changed by ${Math.round(pan.stored / 1000)}. Unaccounted for: ${Math.abs(pan.missing).toFixed(3)} J.`)];
    }],
    ['measured bread crust', () => {
      const crust = crustChecks();
      const miss = crust.reduce((s, c) => s + Math.abs(c.engine - c.measured), 0) / crust.length;
      return [h('p', {}, `Researchers baked rolls and measured the crust with calipers. Using their water content and loaf size, the engine averages ${mm(miss)} away, mostly on the thick side. Nothing was fitted to these numbers, though how fast the roll expands is our assumption.`),
        table(['Oven', 'Minutes', 'Measured', 'Engine'], crust.map((c) => [`${c.temp} °C`, String(c.minutes), mm(c.measured), mm(c.engine)]))];
    }],
    ['frozen against thawed', () => [h('p', {}, 'USDA advises that cooking from frozen takes about 50% longer. The engine was given no such rule.'),
      table(['Food and oven', 'Thawed', 'Frozen', 'Longer by'], frozenChecks().map((c) => [c.name, min(c.thawed), min(c.frozen), `${Math.round((c.ratio - 1) * 100)}%`]))]],
    ['burgers, first study', () => {
      const burger = burgerCheck();
      return [h('p', {}, 'Patties on a 350 °F griddle. Time and shrinking come out close or a little low; weight lost comes out well under this study.'),
        table(['', 'Study', 'Engine'], [
          ['Time to 165 °F in the middle', '7.8 to 10.2 min', `${(burger.seconds / 60).toFixed(1)} min`],
          ['Narrower by', '14 to 22%', `${burger.narrower.toFixed(0)}%`],
          ['Weight lost', 'about 42%', `${burger.lost.toFixed(0)}%`],
        ])];
    }],
    ['burgers by fat level, second study', () => [h('p', {}, 'A second study, on a hotter pan, measured weight and fat lost. Here the engine loses 6 or 7 points more weight than measured, so it sits between the two studies and was not adjusted toward either.'),
      table(['Fat in the beef', 'Weight lost: study', 'Engine', 'Fat run out: study', 'Engine'], fatLevelChecks().map((c) => [`${c.fat}%`, `${c.study.lost.toFixed(0)}%`, `${c.engine.lost.toFixed(0)}%`, `${c.study.fatLost.toFixed(1)}%`, `${c.engine.fatLost.toFixed(1)}%`]))]],
    ['oven roasts against the official chart', () => [h('p', {}, 'The chart gives rough kitchen times and no shapes, so the widths are our guess. The engine runs longer. Start checking with a thermometer at the chart’s time.'),
      table(['Roast', 'Chart', 'Engine'], roastChecks().map((c) => [c.name, range(c.chart), min(c.engine)]))]],
    ['boiling up high', () => [table(['Altitude', 'USDA says', 'Engine'], boilingChecks().map((c) => [`${c.feet.toLocaleString('en-US')} ft`, `${c.published} °F`, `${c.engine.toFixed(1)} °F`]))]],
  ];
  out.replaceChildren();
  let next = 0;
  let gone = false;
  const step = () => {
    if (gone || next >= checks.length) return;
    const [name, run] = checks[next];
    const waiting = card(`Check ${next + 1}: ${name}`, h('p', { class: 'muted' }, `Running… (${next + 1} of ${checks.length})`));
    out.append(waiting);
    requestAnimationFrame(() => setTimeout(() => {
      if (!waiting.isConnected) return;
      waiting.replaceChildren(h('h2', {}, `Check ${next + 1}: ${name}`), ...run());
      next++;
      step();
    }, 0));
  };
  step();
  return () => (gone = true);
}
