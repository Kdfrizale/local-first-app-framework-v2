// A challenge as one line of text to send someone. The message inside is only
// scrambled enough that a glance does not give it away: it is a game.
import { clean } from '../core/letters.js';
import { CIPHERS, decryptLayers } from '../core/ciphers.js';

const scramble = (bytes) => bytes.map((b, i) => b ^ (73 + ((i * 31) % 151)));
const toBase64 = (text) => btoa(String.fromCharCode(...scramble([...new TextEncoder().encode(text)])));
const fromBase64 = (code) => new TextDecoder().decode(Uint8Array.from(scramble([...atob(code)].map((c) => c.charCodeAt(0)))));

export function makeCode(layers, cipher) {
  return `CR1.${toBase64(JSON.stringify({ l: layers, c: cipher }))}`;
}

export function openCode(code) {
  const body = String(code).trim().replace(/\s+/g, '');
  if (!body.startsWith('CR1.')) throw new Error('not a code');
  const { l: layers, c: cipher } = JSON.parse(fromBase64(body.slice(4)));
  if (!Array.isArray(layers) || !layers.length || !layers.every((x) => CIPHERS[x.type]) || typeof cipher !== 'string' || cipher.length > 20000) throw new Error('not a code');
  if (!clean(decryptLayers(cipher, layers))) throw new Error('empty');
  const names = layers.map((x) => CIPHERS[x.type].name);
  return {
    title: 'From a friend', level: '?', layers, cipher, plain: null,
    tools: layers.map((x) => x.type),
    story: `Someone locked this for you. It has ${layers.length === 1 ? 'one lock' : `${layers.length} locks`}.`,
    hints: [`The last lock was: ${names.at(-1)}.`, `The locks, in order: ${names.join(', then ')}.`, `The keys: ${layers.map((x) => CIPHERS[x.type].describe(x.key)).join('; ')}.`],
  };
}
