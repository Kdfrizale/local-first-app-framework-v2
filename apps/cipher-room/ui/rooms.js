// The cipher rooms: each one is a short true story, a working machine, and the
// same machine seen from the codebreaker's side.
import { h, button, section, block } from './dom.js';
import { opener } from './opener.js';
import { CIPHERS, encryptLayers } from '../core/ciphers.js';
import { clean } from '../core/letters.js';
import { maker } from './make.js';
import { bench } from './bench.js';
import { twoTimeBench } from './twotime.js';
import { nextUnsolved } from './intercepts.js';

export const PRACTICE = 'THE KEEPER OF THE ARCHIVE FOUND A BUNDLE OF LETTERS BEHIND THE OLD PANELLING OF THE LIBRARY NOBODY HAD TOUCHED THEM FOR A HUNDRED YEARS AND THE RIBBON CAME APART IN HER HANDS EACH PAGE WAS COVERED IN NEAT ROWS OF CAPITALS WITHOUT A SINGLE SPACE SHE SPREAD THEM ON THE LONG TABLE BY THE WINDOW SHARPENED HER PENCIL AND BEGAN PATIENTLY TO COUNT';

export const ROOMS = [
  {
    id: 'caesar', title: 'Caesar shift', when: 'Rome, 1st century BC', line: 'Slide the alphabet along.',
    story: 'Suetonius writes that Julius Caesar protected private messages by putting the fourth letter for the first: D for A, and so on round the alphabet.',
    weakness: 'There are only 25 useful keys. An enemy does not need to be clever, only to try them all. Every cipher after this one had to make that impossible.',
    lesson: 'A secret method is not enough. Count the keys.',
  },
  {
    id: 'affine', title: 'Atbash and affine', when: 'Hebrew scripture, then arithmetic', line: 'Flip the alphabet, or do sums with it.',
    story: 'Atbash swaps the alphabet end for end: the book of Jeremiah writes Babel as Sheshach. Numbering the letters turns that into one case of a sum: multiply, add, keep the remainder.',
    weakness: 'Only 312 keys, and knowing what just two cipher letters stand for gives the whole key by algebra.',
    lesson: 'Structure is a gift to the attacker: two clues fix two unknowns.',
  },
  {
    id: 'substitution', title: 'Mixed alphabet', when: 'Broken by the 9th century', line: 'Any letter for any letter.',
    story: 'Shuffle the whole alphabet and there are about 400,000,000,000,000,000,000,000,000 keys. The scholar al-Kindi, in Baghdad, described how to beat it anyway: count the letters.',
    weakness: 'Each letter always becomes the same letter, so the fingerprint of the language survives. E is still the busiest, THE still repeats, only wearing other letters.',
    lesson: 'A huge number of keys does not make a cipher safe.',
  },
  {
    id: 'vigenere', title: 'Vigenère', when: 'Italy, 1553', line: 'A key word picks a new shift for every letter.',
    story: 'Giovan Battista Bellaso published it; a later century gave it Blaise de Vigenère’s name and called it the indecipherable cipher. Friedrich Kasiski published a general attack in 1863. Charles Babbage had already broken one around 1854 without saying so.',
    weakness: 'The key repeats. Find its length, and the message falls apart into that many plain Caesar shifts.',
    lesson: 'Any rhythm in a key can be heard.',
  },
  {
    id: 'autokey', title: 'Autokey', when: 'France, 1586', line: 'The message becomes its own key.',
    story: 'This is the cipher Vigenère himself published: a short starter word, and after it the key is the message.',
    weakness: 'No more repeating. But the key is now ordinary language, and a wrong starter word makes nonsense at a steady rhythm while the right one unlocks the rest like a zip.',
    lesson: 'Removing one pattern can leave another.',
  },
  {
    id: 'homophonic', title: 'Homophones', when: 'Versailles, 1600s', line: 'Common letters get many disguises.',
    story: 'Give E a dozen different numbers and Z only one, and each number turns up about as often as any other. Louis XIV’s codemakers, the Rossignol family, built a cipher on syllables along these lines that stayed unread until Étienne Bazeries broke it in the 1890s.',
    weakness: 'Counting single numbers shows little, but words still show through. With enough text, a computer can climb to the answer.',
    lesson: 'Hiding frequencies raises the price. It does not remove the pattern.',
  },
  {
    id: 'playfair', title: 'Playfair', when: 'Britain, 1854', line: 'Letters travel in pairs through a square.',
    story: 'Invented by Charles Wheatstone and championed by Lord Playfair. Simple enough to do with a pencil in a trench or on an island, and it was still in use in 1943.',
    weakness: 'There are hundreds of possible pairs instead of 26 letters, so it takes far more text. But a square that is nearly right reads nearly right, and that lets a search walk towards the answer.',
    lesson: 'If close keys give close answers, a computer can feel its way.',
  },
  {
    id: 'rail', title: 'Rail fence', when: 'A schoolroom favourite', line: 'Write in a zigzag, read in rows.',
    story: 'The simplest transposition: no letter changes, they only trade places.',
    weakness: 'The letter counts are exactly English, which announces that the letters were only moved. Then there are just a few rail counts to try.',
    lesson: 'Moving letters and replacing letters leave opposite fingerprints.',
  },
  {
    id: 'columnar', title: 'Columns', when: 'Field armies, well into the 1900s', line: 'Write in rows, send by columns.',
    story: 'A key word sets the order in which the columns go out. Armies and agents used it, often twice over.',
    weakness: 'Put the columns side by side in different orders and watch for common pairs like TH and ER to reappear.',
    lesson: 'Done once, shuffling leaves its seams showing.',
  },
  {
    id: 'polybius', title: 'Square to ADFGX', when: 'Ancient Greece to 1918', line: 'Turn each letter into two.',
    story: 'The Greek historian Polybius described a letter square for torch signals. In 1918 the German army put letters in a square labelled A D F G X, chosen because they sound different in Morse, then scattered the halves with a column key.',
    weakness: 'Alone, each pair is just a letter in disguise. With columns on top it is far harder: Georges Painvin broke it for France in April 1918, and its bigger successor ADFGVX that June.',
    lesson: 'Split letters apart and then move the pieces: the idea modern ciphers are built on.',
  },
  {
    id: 'hill', title: 'Hill matrix', when: 'United States, 1929', line: 'Multiply pairs of letters by a matrix.',
    story: 'Lester Hill brought linear algebra to ciphers: a block of letters becomes a vector, the key is a matrix.',
    weakness: 'It is perfectly linear. A little known text and ordinary algebra give the matrix back.',
    lesson: 'Modern block ciphers add a step that is deliberately not linear, because of this.',
  },
  {
    id: 'otp', title: 'One-time pad', when: 'United States, 1917 onwards', line: 'The only one that cannot be broken.',
    story: 'A key of random letters as long as the message, used once and burned. Claude Shannon later proved that nothing can be learned from such a message except its length.',
    weakness: 'None, if the pad is random, secret and used once. Break the last rule and it falls: subtract one message from the other and the pad vanishes.',
    lesson: 'Perfect secrecy moves the whole problem into delivering keys.',
  },
  {
    id: 'enigma', title: 'Enigma', when: 'Germany, 1920s to 1945', line: 'Wheels that change the alphabet with every key.',
    story: 'Current runs from the key through a plugboard, three turning wheels and a reflector, then back. Marian Rejewski and his Polish colleagues broke it first; at Bletchley Park, Alan Turing and Gordon Welchman built the bombe.',
    weakness: 'The reflector means no letter ever becomes itself. That lets a codebreaker throw out wrong places for a guessed phrase, and the bombe tests every setting against it.',
    lesson: 'One small design convenience can undo an astronomical key space.',
  },
];

function practiceFor(room) {
  const layers = [{ type: room.id, key: CIPHERS[room.id].fresh() }];
  const custom = {
    caesar: { shift: 11 }, affine: { a: 11, b: 6 }, substitution: { alphabet: 'QWMNBVCXZLKJHGFDSAPOIUYTRE' },
    vigenere: { key: 'ARCHIVE' }, autokey: { key: 'PENCIL' }, homophonic: { key: 'SECRET' }, playfair: { key: 'LIBRARY' },
    rail: { rails: 5 }, columnar: { word: 'RIBBON' }, polybius: { key: 'WINDOW' }, hill: { m: [5, 17, 4, 15] },
    enigma: { rotors: ['II', 'I', 'IV'], reflector: 'B', rings: [1, 1, 1], start: 'CAT', plugs: 'AM FI NV PS TU WY' },
  };
  layers[0].key = custom[room.id];
  const tools = { enigma: ['bombe', 'enigma'], polybius: ['pairs', 'board'], rail: ['rail'] }[room.id] ?? [room.id];
  const plain = room.id === 'homophonic' ? `${PRACTICE} ${PRACTICE.slice(0, 180)}` : PRACTICE;
  return { layers, tools, plain, crib: room.id === 'enigma' ? clean(PRACTICE).slice(0, 24) : '' };
}

/** The top of the first screen: something to open right away. */
function stage(ctx) {
  const solved = ctx.intercepts.filter((c) => ctx.store.get('solved', c.id)).length;
  if (!solved) return opener(ctx, ctx.intercepts[0]);
  const next = nextUnsolved(ctx);
  if (!next) return h('section', { class: 'panel opener' }, h('h2', {}, 'Every message is open'), h('p', {}, 'Now try to make one the codebreakers cannot.'), button('Go to the Workshop', () => ctx.go('workshop'), { class: 'primary' }));
  const sent = next.cipher ?? (next.layers ? encryptLayers(next.plain, next.layers) : clean(next.story));
  return h('section', { class: 'panel opener' },
    h('h2', {}, next.title),
    block(sent.slice(0, 60), { class: 'small' }),
    h('p', { class: 'muted' }, `${solved} of ${ctx.intercepts.length} opened. This one is next.`),
    button('Open it', () => ctx.go(`intercept/${next.id}`), { class: 'primary wide' }));
}

export function roomList(ctx) {
  return [
    stage(ctx),
    h('h3', {}, 'The ciphers, simplest first'),
    h('ol', { class: 'cards' }, ...ROOMS.map((r) => h('li', {}, h('button', { type: 'button', class: 'card', onclick: () => ctx.go(`room/${r.id}`) },
      h('span', { class: 'when' }, r.when), h('b', {}, r.title), h('span', {}, r.line))))),
  ];
}

export function roomPage(ctx, id) {
  const index = ROOMS.findIndex((r) => r.id === id);
  const room = ROOMS[index];
  if (!room) return roomList(ctx);
  const following = ROOMS[index + 1];
  const state = ctx.remember(`room:${id}`, () => ({}));
  const practice = h('div');

  // The why comes after you have had a go (or when you ask for it).
  const why = h('div', { class: 'why' });
  const explain = () => {
    state.told = true;
    why.replaceChildren(h('h3', {}, 'Why it breaks'), h('p', {}, room.weakness), h('p', { class: 'lesson' }, room.lesson));
  };
  const tell = button('Just tell me the weakness', explain, { class: 'quiet hint-button' });
  if (state.told) explain();
  else why.append(tell);

  const open = () => {
    state.open = true;
    if (id === 'otp') {
      const two = ctx.intercepts.find((c) => c.kind === 'twotime');
      practice.replaceChildren(twoTimeBench({ challenge: two, state, scorer: ctx.scorer, onSolved: () => {
        explain();
        ctx.toast('You read both messages');
      } }));
      return;
    }
    const p = practiceFor(room);
    const cipher = encryptLayers(p.plain, p.layers);
    const done = h('p', { class: 'win', hidden: true, role: 'status' }, '✓ Broken. You read it.');
    practice.replaceChildren(done, bench({
      cipher, truth: CIPHERS[id].decrypt(cipher, p.layers[0].key), tools: p.tools, crib: p.crib, state,
      signal: ctx.signal, scorer: ctx.scorer, space: ctx.space,
      onSolved: () => {
        done.hidden = false;
        explain();
        ctx.toast('Broken! You read it.');
      },
      onStuck: explain,
    }));
  };
  const start = button(id === 'otp' ? 'Break a pad that was used twice' : 'Try breaking one yourself', () => { open(); start.remove(); }, { class: 'primary wide' });
  if (state.open) open();
  const make = section('Make it', maker(id, { sample: id === 'homophonic' ? 'Meet me at the fountain before the bells ring' : 'Meet me at the old mill at midnight' }));
  const breaks = section('Break it', state.open ? null : start, practice, why);
  const jump = (node) => () => node.scrollIntoView({ block: 'start', behavior: 'smooth' });
  return [
    h('div', { class: 'chips jump' }, button('Make it', jump(make)), button('Break it', jump(breaks))),
    make,
    breaks,
    h('details', { class: 'panel story-box' }, h('summary', {}, `The story: ${room.when}`), h('p', { class: 'story' }, room.story)),
    following ? button(`Next cipher: ${following.title} →`, () => ctx.go(`room/${following.id}`), { class: 'wide' }) : button('On to the challenges →', () => ctx.go('intercepts'), { class: 'wide' }),
  ];
}
