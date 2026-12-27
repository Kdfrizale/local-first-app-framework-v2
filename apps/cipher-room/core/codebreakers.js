// Given a design (the list of layers, not the keys), pick how to attack it.
// The attacker always knows the design: a cipher has to survive that.
import { CIPHERS, columnOrder } from './ciphers.js';
import * as attack from './attacks.js';
import { bombe, wheelOrders } from './bombe.js';

const MONO = new Set(['caesar', 'affine', 'substitution']);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const lcm = (a, b) => (a * b) / gcd(a, b);

export const keyBits = (layers, length) => layers.reduce((n, l) => n + CIPHERS[l.type].bits(l.key, length), 0);

/** Returns { how, why, run } where run is a generator, or { how, why } alone if nothing can. */
export function plan(layers, cipher, scorer, { crib = '' } = {}) {
  const types = layers.map((l) => l.type);
  const all = (test) => types.every(test);
  if (types.includes('otp')) {
    return { how: 'Nothing to try', why: 'With a truly random pad used once, every message of this length fits some pad. Guessing a key tells you nothing about which message was sent.' };
  }
  if (types.includes('enigma')) {
    if (layers.length > 1) return { how: 'Beyond this bench', why: 'These codebreakers cannot unpick Enigma wrapped in other layers without being told one of the keys.' };
    if (crib.length < 12) return { how: 'Needs a guessed word', why: 'The bombe works from a crib: at least 12 letters you believe are in the message. Tick "They also know how the message starts" to hand it one.' };
    return { how: 'The bombe', why: 'Every wheel order and start position is tested against the guessed phrase.', run: fromBombe(bombe(cipher, crib, scorer, { orders: wheelOrders(layers[0].key.rotors) })), note: 'To keep it quick it is told which three wheels were used, not their order.' };
  }
  if (types.includes('homophonic')) {
    if (!layers.slice(0, -1).every((l) => MONO.has(l.type))) return { how: 'Beyond this bench', why: 'The number table hides the letter counts, and the layers underneath scramble the word patterns the climb needs.' };
    return { how: 'Climbing with numbers', why: 'Give every number a letter, keep changes that read more like English. It needs a lot of text.', run: one(attack.breakHomophonic(cipher, scorer)) };
  }
  if (all((t) => MONO.has(t))) {
    if (layers.length === 1 && types[0] === 'caesar') return { how: 'Try all 26 shifts', why: 'There are only 26 keys.', run: list(() => attack.rankShifts(cipher, scorer)) };
    if (layers.length === 1 && types[0] === 'affine') return { how: 'Try all 312 keys', why: 'There are only 312 keys.', run: list(() => attack.rankAffine(cipher, scorer)) };
    return {
      how: 'Climb the alphabet',
      why: layers.length > 1 ? 'Stacking swapped alphabets only makes one new swapped alphabet, so the layers add nothing. Letter counts and patterns survive.' : 'Letter counts and patterns survive, so each good swap shows.',
      run: one(attack.breakSubstitution(cipher, scorer)),
    };
  }
  if (all((t) => t === 'vigenere' || t === 'caesar')) {
    const length = layers.reduce((n, l) => (l.type === 'vigenere' ? lcm(n, l.key.key.length || 1) : n), 1);
    const alphabets = layers.filter((l) => l.key.alphabet);
    if (length <= 40 && !alphabets.length) {
      return {
        how: 'Find the period, then each column',
        why: layers.length > 1 ? `Stacked repeating keys are one longer repeating key, here ${length} letters.` : 'The key repeats, so every column is a simple shift.',
        run: one(attack.breakVigenere(cipher, scorer, { maxPeriod: Math.max(20, length) })),
      };
    }
    if (layers.length === 1) return { how: 'Find the period, then each column', why: 'The attacker knows the table, only the key word is secret.', run: one(attack.breakVigenere(cipher, scorer, { alphabet: layers[0].key.alphabet })) };
  }
  if (layers.length === 1) {
    const solo = {
      autokey: ['Climb the starter word', 'Only the first few key letters are secret: the rest is the message itself.', () => attack.breakAutokey(cipher, scorer)],
      columnar: ['Try column orders', 'The letters are all still there, only moved.', () => attack.breakColumnar(cipher, scorer)],
      playfair: ['Reshape the square', 'Change the square a little, thousands of times, keeping what reads better. It needs a couple of hundred letters.', () => attack.breakPlayfair(cipher, scorer)],
      hill: ['Attack one row at a time', 'Each row of the matrix decides every other letter, so it can be judged alone.', () => attack.breakHill(cipher, scorer, { crib })],
      polybius: ['Treat pairs as letters', 'Each pair is one letter in disguise.', () => attack.breakPolybius(cipher, scorer)],
    }[types[0]];
    if (types[0] === 'rail') return { how: 'Try every number of rails', why: 'There are only a handful.', run: list(() => attack.rankRails(cipher, scorer)) };
    if (solo) return { how: solo[0], why: solo[1], run: one(solo[2]()) };
  }
  const n = layers.length;
  if (n >= 2 && types[n - 1] === 'columnar' && types[n - 2] === 'polybius' && types.slice(0, n - 2).every((t) => MONO.has(t)) && columnOrder(layers[n - 1].key).length <= 8) {
    return { how: 'Un-shuffle the pairs, then solve them', why: 'Only the right column order puts the halves of each pair back together, and then the pairs are unevenly common again.', run: one(attack.breakPairsAndColumns(cipher, scorer)) };
  }
  return { how: 'Turn every key at once', why: 'No shortcut known to this bench, so it nudges all the keys together and keeps what reads better.', run: one(attack.breakStack(cipher, layers, scorer)) };
}

const one = (gen) => gen;
function* list(make) {
  const ranked = make();
  return { ...ranked[0], tried: ranked.length };
}
function* fromBombe(gen) {
  let step;
  while (!(step = gen.next()).done) {
    const v = step.value;
    yield { tried: v.checked, progress: v.progress, text: v.best?.text ?? '', score: v.best?.score ?? -Infinity, stops: v.stops };
  }
  const { best, checked, stops } = step.value;
  return { key: best, text: best?.text ?? '', score: best?.score ?? -Infinity, tried: checked, stops };
}
