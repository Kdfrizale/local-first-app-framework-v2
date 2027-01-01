// Where we are in the history, what lies under it, and the ways around: the
// app's back controls, previous and next, and the phone's back gesture.

import { stepsBack, under } from '../lib/trail.js';
import { h } from '../lib/ui.js';

const normal = (hash) => (hash.length > 1 ? hash : '#/');
export let here = { hash: normal(location.hash), trail: history.state?.trail ?? [] };
let carry = null; // the trail for an entry about to be replaced
let wanted = null; // where an "up" move is heading
let returning = false; // the screen on show was gone back to
const places = new Map(); // how far down each page was, for coming back to it

/** The spot to restore on a screen you have come back to; 0 on a new one. */
export const spotOn = (saved) => (returning && saved.get(here.hash)) || 0;
export const restorePlace = () => {
  scrollTo(0, spotOn(places));
  returning = false;
};
/** Move along a sequence without stacking up history, so Back leaves it. */
export const step = (hash) => {
  if (hash === here.hash) return;
  carry = here.trail;
  location.replace(hash);
};
/** Back to the lesson or the home screen, never to whatever came last. */
export function up(hash) {
  if (hash === here.hash) return;
  const steps = stepsBack(here.trail, hash);
  if (!steps) return step(hash);
  wanted = hash;
  history.go(steps);
}
export const upLink = (text, href, cls, label) => h('a', { href, class: cls, 'data-up': true, 'aria-label': label }, text);
// The lesson and reader screens have no header, so they carry their own way out.
export const missingLesson = () => [h('p', {}, 'That lesson is not here.'), upLink('Go to your lessons', '#/')];

/** Follow links and history; `moved` draws the screen now asked for. */
export function startHistory(moved) {
  history.scrollRestoration = 'manual';
  history.replaceState({ trail: here.trail }, '');
  document.querySelector('#back').addEventListener('click', () => up('#/'));
  // Set the hash ourselves, so links also work where the page sits inside a frame
  // with a different base address.
  document.addEventListener('click', (event) => {
    const a = event.target.closest?.('a[href^="#"]');
    if (!a) return;
    event.preventDefault();
    if (a.hasAttribute('data-up')) up(a.getAttribute('href'));
    else location.hash = a.getAttribute('href');
  });
  addEventListener('hashchange', () => {
    // A new entry has no trail yet; one we return to already has its own.
    places.set(here.hash, scrollY);
    returning = !!history.state?.trail;
    if (!history.state?.trail) history.replaceState({ trail: carry ?? under(here.trail, here.hash) }, '');
    carry = null;
    here = { hash: normal(location.hash), trail: history.state.trail };
    if (wanted) {
      const target = wanted;
      wanted = null;
      if (here.hash !== target) return step(target);
    }
    moved();
  });
}
