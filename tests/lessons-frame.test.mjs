// The scripts the app adds to a lesson inside its frame, run as the browser
// would run them. jsdom has no layout, so words are laid out on a made-up grid:
// one line per text node, 10px a character.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { frameDoc, widgetFile } from '../apps/lessons/lib/frame.js';
import { lessonFile } from './lessons-sample.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const LINE = 40;

async function open(html, options) {
  const sent = [];
  const parent = { postMessage: (m) => sent.push(structuredClone(m)) };
  const dom = new JSDOM(frameDoc(html, options), {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      Object.defineProperty(w, 'parent', { value: parent });
      w.CSS = { highlights: new Map(), escape: (s) => s };
      w.Highlight = class { constructor(...ranges) { this.ranges = ranges; } };
      w.Element.prototype.scrollIntoView = function () { w.scrolledTo = this; };
      w.scrollBy = w.scrollTo = () => {};
      const lines = () => {
        const out = [];
        const walker = w.document.createTreeWalker(w.document.body, w.NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/\S/.test(n.nodeValue) && !n.parentElement.closest('script,style')) out.push(n);
        return out;
      };
      const rect = (line, from, to) => ({ left: from * 10, right: to * 10, top: line * LINE, bottom: line * LINE + 20 });
      w.Range.prototype.getClientRects = function () {
        const all = lines();
        const first = all.indexOf(this.startContainer);
        if (first < 0) return [];
        const last = all.indexOf(this.endContainer);
        if (last === first) return [rect(first, this.startOffset, this.endOffset)];
        return all.slice(first, last + 1).map((n, i) => rect(first + i, i ? 0 : this.startOffset, first + i === last ? this.endOffset : n.length));
      };
      w.Range.prototype.getBoundingClientRect = function () { return this.getClientRects()[0] ?? rect(0, 0, 0); };
    },
  });
  await new Promise((resolve) => (dom.window.document.readyState === 'complete' ? resolve() : dom.window.addEventListener('load', resolve)));
  const w = dom.window;
  const fire = (target, type, x = 0, y = 0) => target.dispatchEvent(new w.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  const tell = async (data) => {
    const event = new w.MessageEvent('message', { data });
    Object.defineProperty(event, 'source', { value: parent });
    w.dispatchEvent(event);
    await sleep(10);
  };
  return { w, sent, fire, tell, picked: () => sent.filter((m) => 'picked' in m).at(-1)?.picked };
}

// Text nodes, in order: 0 "Title", 1 "Alpha beta ", 2 "gamma", 3 " delta.", 4 "More", 5 "Hidden words here."
const PAGE = '<!doctype html><html><body><h2 id="a">Title</h2><section id="s1"><p>Alpha beta <a href="#a">gamma</a> delta.</p><details><summary>More</summary><p>Hidden words here.</p></details></section></body></html>';
const y = (line) => line * LINE + 10;

test('holding a word selects it, and says where it was', async () => {
  const f = await open(PAGE, { marks: true });
  assert.ok(f.sent.some((m) => m.marksReady));
  f.fire(f.w.document.body, 'pointerdown', 75, y(1)); // on "beta"
  await sleep(500);
  f.fire(f.w.document.body, 'pointerup', 75, y(1));
  assert.equal(f.picked().quote, 'beta');
  assert.equal(f.picked().heading, 'Title');
  assert.equal(f.picked().section, 's1');
  assert.equal(f.picked().text, 'beta');
  assert.equal(f.w.document.querySelectorAll('lm-handle:not([hidden])').length, 2);
  await f.tell({ clearSelection: true });
  assert.equal(f.picked(), null);
  assert.equal(f.w.document.querySelectorAll('lm-handle:not([hidden])').length, 0);
});

test('holding and dragging takes a stretch across elements', async () => {
  const f = await open(PAGE, { marks: true });
  f.fire(f.w.document.body, 'pointerdown', 5, y(1)); // "Alpha"
  await sleep(500);
  f.fire(f.w, 'pointermove', 40, y(3)); // down to "delta."
  f.fire(f.w, 'pointerup', 40, y(3));
  assert.equal(f.picked().quote, 'Alpha beta gamma delta.');
  // A tap beyond the selection stretches it; a handle drag shrinks it again.
  const handle = f.w.document.querySelector('lm-handle[data-end=to]');
  f.fire(handle, 'pointerdown', 70, y(3) + 20);
  f.fire(f.w, 'pointermove', 20, y(1) + 20);
  f.fire(f.w, 'pointerup', 20, y(1) + 20);
  assert.equal(f.picked().quote, 'Alpha');
});

test('a finger that moves at once is scrolling, not selecting', async () => {
  const f = await open(PAGE, { marks: true });
  f.fire(f.w.document.body, 'pointerdown', 75, y(1));
  f.fire(f.w, 'pointermove', 75, y(1) + 60);
  await sleep(500);
  assert.equal(f.picked(), undefined);
});

test('saved marks are painted, open folds, and open on a tap but links still work', async () => {
  const f = await open(PAGE, { marks: true });
  await f.tell({ marks: [{ id: 'z', quote: 'Hidden words', prefix: 'More', suffix: ' here.', color: '#f0820a', flag: true }], focus: 'z' });
  assert.equal(f.w.CSS.highlights.get('lm-f0820a-flag').ranges[0].toString(), 'Hidden words');
  assert.equal(f.w.document.querySelector('details').open, true, 'a fold opens to show a mark');
  f.sent.length = 0;
  f.fire(f.w.document.querySelector('a'), 'click', 5, y(2));
  assert.ok(!f.sent.some((m) => m.openMark));
  f.fire(f.w.document.querySelector('details p'), 'click', 5, y(5));
  assert.equal(f.sent.at(-1).openMark, 'z');
});

test('a widget shown on its own hides the rest of the page', async () => {
  const f = await open(lessonFile({ id: 'w', title: 'Widgets', subject: 'S', course: 'C' }), { widget: 'knob' });
  const shown = (el) => f.w.getComputedStyle(el).display !== 'none';
  assert.ok(shown(f.w.document.querySelector('[data-widget=knob]')));
  assert.ok(!shown(f.w.document.querySelector('h1')));
  assert.ok(!shown(f.w.document.querySelector('#intro p')));
  assert.ok(!f.sent.some((m) => m.marksReady), 'only the reader gets marking');
});

test('a mention of another lesson asks the app to open it', async () => {
  const f = await open(lessonFile({ id: 'w', title: 'Links', subject: 'S', course: 'C', body: '<p>See <span data-lesson="other">that one</span></p>' }), {});
  const span = f.w.document.querySelector('[data-lesson]');
  assert.equal(span.getAttribute('role'), 'link');
  f.fire(span, 'click');
  assert.equal(f.sent.at(-1).openLesson, 'other');
});

test('a shared widget file stands alone', () => {
  const file = widgetFile(lessonFile({ id: 'w', title: 'Widgets', subject: 'S', course: 'C' }), 'knob');
  assert.match(file, /From the lesson “Widgets”/);
  assert.doesNotMatch(file, /A model answer|The key fact/);
});

test('the reader says how far you are, and that you reached the end only by scrolling there', async () => {
  const f = await open(PAGE, { track: true, at: 0.5 });
  let top = 0;
  Object.defineProperty(f.w, 'scrollY', { get: () => top });
  Object.defineProperty(f.w.document.documentElement, 'scrollHeight', { get: () => f.w.innerHeight + 1000 });
  const scroll = async (to) => { top = to; f.w.dispatchEvent(new f.w.Event('scroll')); await sleep(300); return f.sent.at(-1).progress; };
  assert.deepEqual(await scroll(950), { at: 0.95, end: false }, 'a jump to a part is not reading to it');
  f.fire(f.w.document.body, 'pointerdown');
  assert.deepEqual(await scroll(400), { at: 0.4, end: false });
  assert.deepEqual(await scroll(900), { at: 0.9, end: true });
});
