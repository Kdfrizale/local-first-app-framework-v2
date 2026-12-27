// Orders for the bread, sugar and soup benches: a goal that takes a decision, a
// call to make before each run, and a cause read from the run itself.

const pct = (x) => `${Math.round(x * 100)}%`;
const baked = (b) => b.corePeak >= 93;

const bread = {
  recipe: {},
  orders: [
    {
      id: 'cold', title: 'The cold kitchen', ask: 'Your kitchen is 62 °F today. Get a well proofed loaf anyway.',
      start: { riseTemp: 62 }, controls: ['rise', 'proof', 'yeast'],
      checks: [
        ['Well proofed', (b) => b.proofWords === 'Well proofed', (b) => (b.proofWords.startsWith('Over') ? 'over-proofed' : 'under-proofed')],
        ['Not burnt', (b) => b.color < 0.9, () => 'crust burnt'],
      ],
      call: { label: 'This loaf will be…', of: (b) => b.volume, same: 0.08, words: ['Smaller', 'Bigger'] },
      tell: (b) => [`The dough reached ${b.proofed.toFixed(1)}× its size before the oven. Cold yeast is slow, so it needs more time or more yeast to make the same gas.`, b.color >= 0.9 ? 'A very airy loaf has thin walls that color fast.' : null],
      hint: 'Yeast makes gas by the hour, and slower when cold.',
      why: 'Temperature, time and yeast all buy the same thing: gas. Bakers trade one for another, and a cold, slow rise is a choice, not a failure.',
    },
    {
      id: 'dense', title: 'The brick', ask: 'This loaf came out dense. Rescue it.',
      start: { knead: 1, water: 55, proof: 20 }, controls: ['water', 'knead', 'proof'],
      checks: [
        ['Risen at least 2.2×', (b) => b.volume >= 2.2, (b) => `${(2.2 - b.volume).toFixed(1)}× short`],
        ['Baked through', baked, () => 'middle not baked'],
      ],
      call: { label: 'This loaf will be…', of: (b) => b.volume, same: 0.08, words: ['Smaller', 'Bigger'] },
      tell: (b) => [`Gluten strength ${pct(b.gluten)}: that is the net that holds gas. Proofed to ${b.proofed.toFixed(1)}×: that is the gas there was to hold.`],
      hint: 'A loaf needs both gas and something to hold it.',
      why: 'Rise is gas times the net that keeps it. Water and kneading build the net; time fills it.',
    },
    {
      id: 'crust', title: 'Pale and gummy', ask: 'The crumb is gummy and the crust pale. Fix both without burning it.',
      start: { oven: 375, minutes: 22 }, controls: ['oven', 'minutes', 'steam'],
      checks: [
        ['Baked through', baked, (b) => `middle ${Math.round((93 - b.corePeak) * 1.8)} °F short`],
        ['Well browned', (b) => b.color >= 0.45, () => 'too pale'],
        ['Not burnt', (b) => b.color < 0.85, () => 'too dark'],
      ],
      call: { label: 'This crust will be…', of: (b) => b.color, same: 0.04, words: ['Paler', 'Darker'] },
      tell: (b) => [`The middle peaked at ${Math.round(b.corePeak * 1.8 + 32)} °F and the crust is ${b.colorWords.toLowerCase()}. The middle warms on the clock; the crust colors by heat.`],
      hint: 'Heat colors the outside. Time cooks the inside.',
      why: 'The inside and outside run on different clocks. A moderate oven and more time cooks the middle before the crust goes too far.',
    },
  ],
};

const sugar = {
  recipe: {},
  orders: [
    {
      id: 'soft', title: 'Fudge night', ask: 'Fudge needs soft ball: 235 to 245 °F. The pan keeps heating after you take it off.',
      start: { pull: 245 }, controls: ['pull', 'watts'],
      checks: [['Peaks at soft ball', (s) => s.stage?.name === 'Soft ball', (s) => `peaked at ${s.stage ? s.stage.name.toLowerCase() : 'thin syrup'}`]],
      call: { label: 'The syrup will peak…', of: (s) => s.peakF, same: 0.5, words: ['Lower', 'Higher'] },
      tell: (s, r) => [`Taken off at ${r.pull} °F, it climbed ${Math.round(s.peakF - r.pull)}° more, to ${Math.round(s.peakF)} °F.`],
      hint: 'Stop early by as much as it will climb.',
      why: 'Carryover: the pan base is hotter than the syrup and keeps feeding it. Pull before your target.',
    },
    {
      id: 'crack', title: 'Lollipops in a hurry', ask: 'Lollipops need hard crack, 300 to 320 °F, in under 5 minutes. No caramel.',
      start: { pull: 318, watts: 2000 }, controls: ['pull', 'watts', 'water'],
      checks: [
        ['Peaks at hard crack', (s) => s.stage?.name === 'Hard crack', (s) => `peaked at ${s.stage ? s.stage.name.toLowerCase() : 'thin syrup'}`],
        ['Under 5 minutes', (s) => s.seconds < 300, (s) => `took ${(s.seconds / 60).toFixed(1)} min`],
      ],
      call: { label: 'The syrup will peak…', of: (s) => s.peakF, same: 0.5, words: ['Lower', 'Higher'] },
      tell: (s) => [`A hard burner climbed ${Math.round(s.carryF)}° after you pulled it, and took ${(s.seconds / 60).toFixed(1)} minutes. Less water gets to the climb sooner; a gentle burner overshoots less but is slow.`],
      hint: 'The overshoot grows with the burner. The wait grows with the water.',
      why: 'Speed and control pull against each other. Confectioners add only as much water as dissolves the sugar.',
    },
    {
      id: 'mountain', title: 'Cabin fudge', ask: 'At 10,000 ft, make the same soft-ball fudge.',
      start: { altitude: 3048, pull: 240 }, controls: ['pull'],
      checks: [['Behaves like soft ball', (s) => s.stage?.name === 'Soft ball', (s) => `set like ${s.stage ? s.stage.name.toLowerCase() : 'thin syrup'}`]],
      call: { label: 'The syrup will peak…', of: (s) => s.peakF, same: 0.5, words: ['Lower', 'Higher'] },
      tell: () => ['Water boils near 194 °F up here. The thermometer is really measuring how much water is left, and every amount of water now reads about 18° lower.'],
      hint: 'How much lower does water itself boil up there?',
      why: 'Recipe temperatures are written for sea level. Subtract what your boiling water reads short of 212 °F.',
    },
  ],
};

const soup = {
  recipe: {},
  orders: [
    {
      id: 'reduce', title: 'Too salty, too thin', ask: 'Boil off about a third (30 to 40%) and end at 10 g of salt per liter or less.',
      start: { salt: 30, hours: 1 }, controls: ['hours', 'watts', 'lid', 'salt'],
      checks: [
        ['A third boiled off', (o) => o.reduced >= 0.3 && o.reduced <= 0.4, (o) => (o.reduced < 0.3 ? `only ${pct(o.reduced)} gone` : `${pct(o.reduced)} gone`)],
        ['Salt 10 g per liter or less', (o) => o.saltPerLiter <= 10, (o) => `${o.saltPerLiter.toFixed(1)} g per liter`],
      ],
      call: { label: 'More or less will boil off…', of: (o) => o.reduced, same: 0.015, words: ['Less', 'More'] },
      tell: (o) => [`${pct(o.reduced)} left as steam. Salt stayed behind: ${o.saltPerLiter.toFixed(1)} g in every liter.`],
      hint: 'Salt never leaves. Decide how much liquid you end with first.',
      why: 'Reducing concentrates everything that does not boil. Season after, or salt for the final volume.',
    },
    {
      id: 'tender', title: 'Sunday stew', ask: 'Make tough meat tender (75% of its collagen) and keep at least 2 liters.',
      start: { hours: 1 }, controls: ['hours', 'watts', 'lid'],
      checks: [
        ['Collagen 75% or more', (o) => o.collagen >= 0.75, (o) => `only ${pct(o.collagen)}`],
        ['At least 2 liters left', (o) => o.liters >= 2, (o) => `${o.liters.toFixed(1)} L left`],
      ],
      call: { label: 'The meat will be…', of: (o) => o.collagen, same: 0.03, words: ['Tougher', 'More tender'] },
      tell: (o) => [`The pot ${o.boiledAt != null ? 'reached the boil' : `peaked at ${Math.round(o.finalTemp * 1.8 + 32)} °F`}. ${pct(o.collagen)} of the collagen turned to gelatin, and ${o.liters.toFixed(1)} L of liquid remains.`],
      hint: 'Collagen needs heat held over time. Liquid needs the steam kept in.',
      why: 'A lid gives you temperature without losing water, so time can do its work on the collagen.',
    },
    {
      id: 'long', title: 'Six-hour stock', ask: 'Six hours unattended: keep 1.5 liters or more and take the meat apart (80%).',
      start: { hours: 6, watts: 900 }, controls: ['watts', 'lid', 'liters'],
      checks: [
        ['At least 1.5 liters left', (o) => o.liters >= 1.5, (o) => (o.liters < 0.3 ? 'boiled dry' : `${o.liters.toFixed(1)} L left`)],
        ['Collagen 80% or more', (o) => o.collagen >= 0.8, (o) => `only ${pct(o.collagen)}`],
      ],
      call: { label: 'You will end with…', of: (o) => o.liters, same: 0.08, words: ['Less liquid', 'More liquid'] },
      tell: (o) => [`${o.liters.toFixed(1)} L left after six hours. ${o.rolling ? 'A rolling boil gets no hotter than a simmer; the extra heat only makes steam.' : 'Collagen kept converting the whole time it was hot.'}`],
      hint: 'A boiling pot is not hotter with more flame, only emptier.',
      why: 'Low heat with a lid is what makes unattended stock safe to leave and good to drink.',
    },
  ],
};

export const KITCHEN = { bread, sugar, soup };
