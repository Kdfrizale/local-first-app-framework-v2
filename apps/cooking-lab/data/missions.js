// Goals for the bench. Each check answers from a finished cook's report and, when
// it is missed, says how far out it is and in which direction.


/** The middle should peak inside a band of °C. `say` writes a difference of temperatures. */
const middle = (from, to) => (r, say) => {
  if (r.centrePeak < from) return `middle ${say(from - r.centrePeak)} too cool`;
  if (r.centrePeak >= to) return `middle ${say(r.centrePeak - to)} too hot`;
  return null;
};
const crust = (least) => (r) => (r.crust >= least ? null : 'needs a browner crust');

export const MISSIONS = [
  {
    id: 'chicken', name: 'Safe, juicy chicken', preset: 'chicken',
    hint: 'Dry oven air pulls water out as it heats. Which method cooks without drying?',
    wetHint: 'You are already cooking wet. The loss now comes from going hotter or longer than the middle needs.',
    note: 'Oven times here can run up to half as long again as published roasting times. In a real kitchen, start checking with a thermometer early.',
    checks: [
      ['Safe all through', (r, say) => (r.safe?.ok ? null : `coolest spot ${say(((r.safe?.need ?? 165) - r.safe.got) / 1.8)} short of safe`)],
      ['Loses 25% or less', (r) => (r.weightLost <= 0.25 ? null : `lost ${Math.round(r.weightLost * 100)}% of its weight, aim for 25%`)],
    ],
  },
  {
    id: 'steak', name: 'Medium-rare steak', preset: 'sear',
    hint: 'The middle follows time in the pan. The crust follows heat.',
    note: 'USDA’s safe minimum for whole cuts of beef is 145 °F, and medium-rare sits below it.',
    checks: [['Middle medium-rare', middle(54.5, 60)], ['Brown crust', crust(0.45)]],
  },
];
