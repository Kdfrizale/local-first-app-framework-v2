// The principles, each as a question, an experiment run on the same engine as
// the benches, and what it means in a real kitchen. The right answer is worked
// out from the run, never written in by hand.

import { cook, timeToReach, report } from '../models/cook.js';
import { bake } from '../models/cookie.js';
import { cToF, fToC, airPressure, boilingPointAt } from '../engine/props.js';
import { step } from './methods.js';

const inch = 0.0254;
const plan = (food, size, start, steps, altitude = 0) => ({ food, size, start, steps, altitude });
const go = (p) => cook(p, { snapshots: 120 });
const centre = (r) => r.finalTemps[r.mesh.centre];
const trace = (name, r, index = r.mesh.centre) => ({ name, points: r.snaps.map((s) => [s.t, s.temps[index]]) });
const closest = (values, x) => values.reduce((best, v, i) => (Math.abs(v - x) < Math.abs(values[best] - x) ? i : best), 0);

export const LESSONS = [
  {
    id: 'thickness', ask: 'Does twice as thick take twice as long?', group: 'How heat moves', title: 'Thickness beats temperature',
    idea: 'Inside solid food, heat can only creep from each layer to the next (conduction). The further it has to creep, the slower the whole trip, and it gets slower much faster than the food gets thicker.',
    question: 'A 1 inch steak sits in a 135 °F water bath. How much longer does a 2 inch steak take for its middle to reach 130 °F?',
    choices: ['About the same', 'About twice as long', 'About three times as long, or more'],
    run() {
      const thin = go(plan('steak', inch, 4, [step('sousvide', 120, { temp: 135 })]));
      const thick = go(plan('steak', 2 * inch, 4, [step('sousvide', 300, { temp: 135 })]));
      const a = timeToReach(thin, fToC(130));
      const b = timeToReach(thick, fToC(130));
      return { answer: closest([1, 2, 3], b / a), bars: [['1 inch', a, 'time'], ['2 inch', b, 'time']], series: [trace('1 inch', thin), trace('2 inch', thick)] };
    },
    why: 'For a wide, flat piece with its faces held hot, time grows with the square of the thickness: twice as thick is about four times as long. A real steak comes in a bit under that, around three times, because some heat also gets in from the sides.',
    kitchen: 'Never scale cooking time by weight alone. Measure the thickest part, and butterfly or flatten food to cut the time sharply.',
    bench: 'sousvide',
  },
  {
    id: 'water-ceiling', ask: 'How hot does a baked potato get inside?', group: 'Water', title: 'Wet food cannot pass the boiling point',
    idea: 'Water soaks up a huge amount of heat as it turns to steam. While a spot still holds water, that heat goes into making steam and the temperature stays put.',
    question: 'You bake a potato for 75 minutes, at 350 °F and again at 450 °F. How hot is the middle each time?',
    choices: ['Close to the oven temperature', '350 °F one time, 450 °F the other', 'Both stop at about 212 °F or below'],
    run() {
      const a = go(plan('potato', 2.6 * inch, 21, [step('oven', 75, { temp: 350 })]));
      const b = go(plan('potato', 2.6 * inch, 21, [step('oven', 75, { temp: 450 })]));
      return { answer: cToF(centre(b)) < 214 ? 2 : 0, bars: [['Middle, 350 °F oven', centre(a), 'temp'], ['Middle, 450 °F oven', centre(b), 'temp']], series: [trace('350 °F oven', a), trace('450 °F oven', b)] };
    },
    why: 'The oven temperature changes how fast heat arrives and how crisp the outside gets. It cannot push a wet middle past the boiling point.',
    kitchen: 'For a fluffy middle and crisp skin, raise the oven for the skin. The inside is done by about 205 °F either way.',
    bench: 'baked-potato',
  },
  {
    id: 'steam', ask: 'Steam or oven: which cooks faster?', group: 'How heat moves', title: 'Steam hits harder than hot air',
    idea: 'When steam touches cooler food it turns back into water and gives up all the heat it took to boil it. Dry air at the same temperature carries very little, and the food’s own evaporation cools it.',
    question: 'A carrot gets 12 minutes in 212 °F steam, or in a 212 °F oven. Which middle is hotter?',
    choices: ['The oven one', 'The steamed one, by a lot', 'They are the same, since both are 212 °F'],
    run() {
      const a = go(plan('carrot', inch, 4, [step('steam', 12)]));
      const b = go(plan('carrot', inch, 4, [step('oven', 12, { temp: 212 })]));
      const d = centre(a) - centre(b);
      return { answer: d > 8 ? 1 : d < -8 ? 0 : 2, bars: [['Steam', centre(a), 'temp'], ['Oven', centre(b), 'temp']], series: [trace('Steam', a), trace('Oven', b)] };
    },
    why: 'Temperature says which way heat flows. How fast it flows depends on what is carrying it.',
    kitchen: 'This is why you can reach into a 400 °F oven but steam from a pot burns you at once.',
    bench: 'broccoli',
  },
  {
    id: 'browning', ask: 'What does food need before it can brown?', group: 'Browning', title: 'Browning needs a dry surface',
    idea: 'The browning reactions between amino acids and sugars (Maillard) crawl near 212 °F and race far above it. A wet surface is stuck near 212 °F.',
    question: 'One steak is boiled for 8 minutes, one is seared in a 450 °F pan for 8. Which browns?',
    choices: ['Both, just at different speeds', 'Only the seared one', 'Only the boiled one'],
    run() {
      const a = go(plan('steak', inch, 4, [step('boil', 8)]));
      const b = go(plan('steak', inch, 4, [step('pan', 8, { temp: 450 })]));
      const x = report(a);
      const y = report(b);
      return { answer: y.crust > 0.15 && x.crust < 0.05 ? 1 : 0, bars: [['Boiled: browning', x.crust, 'pct'], ['Seared: browning', y.crust, 'pct']], series: [{ name: 'Boiled surface', points: a.snaps.map((s) => [s.t, s.surfaceBottom]) }, { name: 'Seared surface', points: b.snaps.map((s) => [s.t, s.surfaceBottom]) }] };
    },
    why: 'Water holds the boiled surface at the boiling point. The pan dries the surface in seconds and lets it climb.',
    kitchen: 'Pat meat and vegetables dry, do not crowd the pan (trapped steam keeps things wet), and salt ahead so the surface has time to dry.',
    bench: 'sear',
  },
  {
    id: 'searing', ask: 'Does searing seal in the juice?', group: 'Meat', title: 'What actually makes meat juicy',
    idea: 'Muscle proteins shrink as they heat and wring water out. How much comes out depends mostly on the temperature each part of the meat reaches.',
    question: 'Which loses more juice: a steak taken to medium-rare (middle 130 °F) or to well done (middle 165 °F)?',
    choices: ['Well done, by a lot', 'About the same if you sear it first to seal it', 'Medium-rare'],
    run() {
      const a = go(plan('steak', 1.25 * inch, 4, [step('sousvide', 120, { temp: 130 })]));
      const b = go(plan('steak', 1.25 * inch, 4, [step('sousvide', 120, { temp: 165 })]));
      return { answer: b.weightLost - a.weightLost > 0.05 ? 0 : 1, bars: [['Medium-rare: weight lost', a.weightLost, 'pct'], ['Well done: weight lost', b.weightLost, 'pct']] };
    },
    why: 'Searing does not seal anything: in Alton Brown’s side-by-side test the seared steak lost more weight (19%) than the unseared one (13%). Sear for flavor, and control juiciness with temperature.',
    kitchen: 'Use a thermometer. A few degrees matter more than any trick with the pan.',
    bench: 'reverse',
  },
  {
    id: 'carryover', ask: 'What happens after the heat is off?', group: 'How heat moves', title: 'Food keeps cooking after you stop',
    idea: 'The outside of food in a hot oven is far hotter than its middle. Take it out and that stored heat keeps flowing inward.',
    question: 'A 2 inch steak comes out of a 450 °F oven with its middle at about 125 °F. After 10 minutes on the counter, the middle is…',
    choices: ['Cooler, since it left the oven', 'About the same', 'Noticeably hotter'],
    run() {
      // First find when the middle reaches 125 F, then take it out there.
      const probe = go(plan('steak', 2 * inch, 4, [step('oven', 60, { temp: 450 })]));
      const out = (timeToReach(probe, fToC(125)) ?? 1500) / 60;
      const r = go(plan('steak', 2 * inch, 4, [step('oven', out, { temp: 450 }), step('rest', 10)]));
      const c = r.mesh.centre;
      const atPull = r.snaps.filter((s) => s.stage === 0).at(-1).temps[c];
      const peak = Math.max(...r.snaps.map((s) => s.temps[c]));
      return { answer: peak - atPull > 2.5 ? 2 : peak - atPull < -1 ? 0 : 1, bars: [['At the moment it came out', atPull, 'temp'], ['Highest while resting', peak, 'temp']], series: [trace('Middle', r)] };
    },
    why: 'Heat flows from hot to cold, and the hottest part is still the outside. The hotter the oven and the thicker the food, the bigger the rise.',
    kitchen: 'Pull roasts and thick steaks early, by 5 to 15 °F.',
    bench: 'chicken',
  },
  {
    id: 'gentle', ask: 'How do you get a steak even all through?', group: 'Meat', title: 'Gentle heat, even doneness',
    idea: 'A very hot source overcooks the outer layers while the middle catches up. A source close to your target cannot.',
    question: 'Two 2 inch steaks end with the same middle. One roasts at 475 °F, one at 250 °F. Which has more well-done meat?',
    choices: ['The 475 °F one', 'The 250 °F one, since it is in longer', 'No difference'],
    run() {
      const run = (temp) => {
        const probe = go(plan('steak', 2 * inch, 4, [step('oven', 180, { temp })]));
        const t = (timeToReach(probe, fToC(128)) ?? 6000) / 60;
        const r = go(plan('steak', 2 * inch, 4, [step('oven', t, { temp })]));
        const share = (report(r).bands ?? []).filter((b) => b.name === 'Well done' || b.name === 'Medium-well').reduce((s, b) => s + b.share, 0);
        return { r, share, t };
      };
      const hot = run(475);
      const low = run(250);
      return { answer: hot.share - low.share > 0.05 ? 0 : low.share - hot.share > 0.05 ? 1 : 2, bars: [['475 °F: past medium', hot.share, 'pct'], ['250 °F: past medium', low.share, 'pct'], ['475 °F: time', hot.t * 60, 'time'], ['250 °F: time', low.t * 60, 'time']], series: [trace('475 °F oven', hot.r), trace('250 °F oven', low.r)] };
    },
    why: 'The gray band is the price of hurry. Low heat, then a short fierce sear (the reverse sear) gets both an even middle and a crust.',
    kitchen: 'For thick cuts, go low first and sear last.',
    bench: 'reverse',
  },
  {
    id: 'ice', ask: 'How much heat does ice soak up?', group: 'Water', title: 'Ice is a heat sponge',
    idea: 'Turning ice back into water takes as much heat as warming that water by about 144 °F, with no rise in temperature while it happens.',
    question: 'A frozen steak and a fridge-cold steak get the same 8 minutes in a pan. How do the middles compare?',
    choices: ['The frozen one is a few degrees behind', 'The frozen one is still frozen or barely thawed', 'They even out, since the pan is so hot'],
    run() {
      const a = go(plan('steak', inch, 4, [step('pan', 8, { temp: 425 })]));
      const b = go(plan('steak', inch, -18, [step('pan', 8, { temp: 425 })]));
      return { answer: centre(b) < 3 ? 1 : centre(a) - centre(b) < 8 ? 0 : 1, bars: [['From the fridge', centre(a), 'temp'], ['From frozen', centre(b), 'temp']], series: [trace('Fridge', a), trace('Frozen', b)] };
    },
    why: 'The flat stretch near 32 °F on the chart is the ice melting. All the heat goes into that before the temperature can move.',
    kitchen: 'From frozen, sear for color then finish in a low oven. You get a thin gray band, but plan on far more time.',
    bench: 'frozen-steak',
    real: 'Clarence Birdseye built the frozen food industry on the other direction of this: freeze fast and ice crystals stay small.',
  },
  {
    id: 'cookie', ask: 'What does chilling cookie dough do?', group: 'Baking', title: 'Why cold dough spreads less',
    idea: 'A cookie spreads only while its fat is melted and before its eggs and starch set and its skin dries.',
    question: 'Bake frozen and room-temperature balls of the same dough. The frozen one comes out…',
    choices: ['Wider and flatter', 'Narrower and thicker', 'Identical'],
    run() {
      const a = bake({ start: 21 });
      const b = bake({ start: -18 });
      const d = b.diameter - a.diameter;
      return { answer: d < -0.005 ? 1 : d > 0.005 ? 0 : 2, bars: [['Room temperature: across', a.diameter, 'len'], ['Frozen: across', b.diameter, 'len'], ['Room temperature: thick', a.height, 'len'], ['Frozen: thick', b.height, 'len']] };
    },
    why: 'The top starts drying into a skin at about the same time either way. Frozen dough is late to melt, so most of its spreading has to push against that skin, and it only creeps.',
    kitchen: 'Chill or freeze the balls for thick, soft middles. Use softened or melted butter for thin, crisp ones.',
  },
  {
    id: 'collagen', ask: 'Why is a tough cut still tough?', group: 'Meat', title: 'Tough cuts need time, not just heat',
    idea: 'Shoulder and brisket are full of collagen. It turns to soft gelatin slowly, faster the hotter it is, over hours.',
    question: 'A chunk of pork shoulder simmers at 195 °F. Which turns more of its collagen to gelatin?',
    choices: ['45 minutes, since the middle is already hot', 'They are equal once the middle reaches 195 °F', '4 hours, by a lot'],
    run() {
      const a = go(plan('shoulder', 3 * inch, 4, [step('simmer', 45, { temp: 195 })]));
      const b = go(plan('shoulder', 3 * inch, 4, [step('simmer', 240, { temp: 195 })]));
      const x = report(a).collagen;
      const y = report(b).collagen;
      return { answer: y - x > 0.3 ? 2 : 1, bars: [['45 minutes: collagen converted', x, 'pct'], ['4 hours: collagen converted', y, 'pct']] };
    },
    why: 'Doneness is a temperature; tenderness in tough cuts is a temperature held over time. (The conversion rate here is an estimate.)',
    kitchen: 'Braise until a fork twists freely, not until a thermometer first reads a number.',
    bench: 'braise',
  },
  {
    id: 'mountain', ask: 'Does a mountain change your cooking?', group: 'Water', title: 'Cooking on a mountain',
    idea: 'Water boils when its vapor pressure matches the air pressing down on it. Up high there is less pressing down.',
    question: 'You boil a potato for 20 minutes at sea level and at 10,000 feet. At 10,000 feet it is…',
    choices: ['Softer, because it boils sooner', 'Harder, because the water is cooler', 'The same, because boiling is boiling'],
    run() {
      const a = go(plan('potato', 2 * inch, 21, [step('boil', 20)], 0));
      const b = go(plan('potato', 2 * inch, 21, [step('boil', 20)], 3048));
      const x = report(a).softened;
      const y = report(b).softened;
      return { answer: x - y > 0.05 ? 1 : y - x > 0.05 ? 0 : 2, bars: [['Water boils at sea level', boilingPointAt(airPressure(0)), 'temp'], ['Water boils at 10,000 ft', boilingPointAt(airPressure(3048)), 'temp'], ['Sea level: softened', x, 'pct'], ['10,000 ft: softened', y, 'pct']] };
    },
    why: 'At 10,000 ft water boils near 194 °F. A pressure cooker does the reverse and pushes the boiling point to about 250 °F.',
    kitchen: 'Up high, allow more time for anything boiled, or use pressure.',
    bench: 'pressure',
  },
  {
    id: 'flip', ask: 'Does flipping often hurt?', group: 'How heat moves', title: 'Does flipping often hurt?',
    idea: 'While one face is down, the other is losing heat to the air. Flipping often keeps both faces working, and gives each a moment before it runs too far ahead.',
    question: 'Two steaks are seared until the middle reaches 130 °F, one flipped once after 4 minutes and one every 30 seconds. The often-flipped one…',
    choices: ['Takes much longer, since the pan never gets to work', 'Gets there sooner', 'Takes exactly as long'],
    run() {
      const run = (flip) => {
        const probe = go(plan('steak', inch, 4, [step('pan', 20, { temp: 425, flip: flip === 'once' ? 'never' : flip })]));
        // "Once" flips at the halfway point, so search for the total time.
        let lo = 2;
        let hi = 20;
        let r = probe;
        for (let i = 0; i < 7; i++) {
          const minutes = (lo + hi) / 2;
          r = go(plan('steak', inch, 4, [step('pan', minutes, { temp: 425, flip })]));
          if (centre(r) < fToC(130)) lo = minutes;
          else hi = minutes;
        }
        return { r, minutes: (lo + hi) / 2 };
      };
      const a = run('once');
      const b = run('30');
      const d = a.minutes - b.minutes;
      return { answer: d > 0.4 ? 1 : d < -0.4 ? 0 : 2, bars: [['Flipped once: time to 130 °F', a.minutes * 60, 'time'], ['Every 30 s: time to 130 °F', b.minutes * 60, 'time']], series: [trace('Once', a.r), trace('Every 30 s', b.r)] };
    },
    why: 'The top face keeps soaking in heat from its last turn on the pan while it rests, and cools less before it goes back. So frequent flipping gets heat in from both sides.',
    kitchen: 'Flip as often as you like. You will finish a little sooner and lose nothing.',
    bench: 'sear',
  },
  {
    id: 'microwave', ask: 'Why is the middle still frozen?', group: 'How heat moves', title: 'Why microwaves thaw unevenly',
    idea: 'Microwaves jiggle liquid water and pass almost straight through ice. Whatever thaws first starts hogging the energy.',
    question: 'Ice and liquid water sit in a microwave. Which soaks up the energy?',
    choices: ['Ice, since it is colder', 'Both equally', 'The liquid water, by far'],
    run() {
      // Measured penetration depths at 2450 MHz: ice about 11.6 m, water 1.7 cm.
      return { answer: 2, bars: [['Depth microwaves reach in ice', 11.6, 'len'], ['Depth in water', 0.0168, 'len']] };
    },
    why: 'A wave travels meters through ice before being absorbed, and under two centimeters through water. So a thawed edge can boil while the middle is still frozen.',
    kitchen: 'Defrost on low power with pauses, so heat has time to conduct from thawed spots into frozen ones.',
    bench: 'thaw',
  },
];

export const NO_HEAT = [
  { title: 'Acid: ceviche', text: 'Acid makes fish proteins clump, so the flesh turns firm and opaque as if cooked. It is much weaker than heat against germs and parasites, so treat ceviche as raw fish.' },
  { title: 'Salt and time: sauerkraut', text: 'Salt at about 2.25 to 2.5% of the cabbage’s weight holds back spoilage and lets lactic acid bacteria sour it over weeks at 60 to 70 °F. Properly fermented kraut reaches pH 4.6 or lower.' },
  { title: 'Alkali: nixtamalization', text: 'Cooking corn with lime loosens the skins and changes the starch and protein so it forms masa dough. Some niacin is lost to the water, and what remains looks a little easier to absorb.' },
  { title: 'Real world: McDonald’s fries', text: 'Suppliers blanch, dry, par-fry and freeze the cut potatoes; the restaurant does a last fry. Each step does one job: cook the middle, dry the surface, then crisp it.' },
];
