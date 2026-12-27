// The app's frame: the list of jobs, and which screen is showing.
import { JOBS, jobById } from './core/jobs.js';
import { h } from './lib/ui.js';
import { mountJob, starRow } from './ui/job.js';
import { mountRace } from './ui/race.js';
import { mountFree } from './ui/free.js';
import { mountProof } from './ui/proof.js';

const TABS = [['jobs', 'Jobs'], ['race', 'Race'], ['free', 'Free yard'], ['proof', 'Proof']];

export function mountApp({ store, keepStorage }) {
  const main = document.querySelector('#main');
  const back = document.querySelector('#back');
  const title = document.querySelector('#title');
  const tabs = document.querySelector('#tabs');
  // Open straight onto the next job to play, not onto a menu.
  const upNext = () => JOBS.find((j) => !store.get('jobs', j.id)?.stars);
  let screen = upNext() ? `job:${upNext().id}` : 'jobs';

  const progress = (id) => store.get('jobs', id);

  async function record(id, stars, st, { bigger } = {}) {
    const old = progress(id);
    const weighings = JOBS.find((j) => j.id === id).par?.(st).used ?? null;
    const values = { stars: Math.max(stars, old?.stars ?? 0), at: Date.now() };
    // A bigger yard is remembered as its own thing and never counts against the best.
    if (bigger) values.big = Math.max(stars, old?.big ?? 0);
    else if (weighings != null) values.best = Math.min(weighings, old?.best ?? Infinity);
    // The record's id is the job's id, so two devices meet in one record.
    if (store.has('jobs', id)) await store.update('jobs', id, values);
    else await store.insert('jobs', { id, ...values });
    keepStorage?.();
  }

  function home() {
    const done = JOBS.filter((j) => progress(j.id)?.stars).length;
    const next = upNext();
    main.replaceChildren(h('div', { class: 'home' },
      h('p', { class: 'brief' }, done ? `${done} of ${JOBS.length} jobs shipped.${next ? ` Next: ${next.title}.` : ''}` : 'You run a container yard. Find out how to sort it.'),
      h('ol', { class: 'jobs' }, ...JOBS.map((job, k) => {
        const stars = progress(job.id)?.stars ?? 0;
        return h('li', {}, h('button', { type: 'button', class: `job-card ${job === next ? 'next' : ''}`, onclick: () => go(`job:${job.id}`) },
          h('span', { class: `num c${k % 12}` }, String(k + 1)),
          h('span', { class: 'what' }, job === next ? h('em', { class: 'start' }, done ? 'Next' : 'Start here') : null, h('b', {}, job.title), h('small', {}, stars ? `${job.concept} · ${job.reveal.name}` : job.teaser)),
          h('span', { class: 'earned' }, starRow(stars), progress(job.id)?.big === 3 ? h('small', {}, 'bigger too') : null)));
      }))));
  }

  function draw() {
    const job = screen.startsWith('job:') ? jobById(screen.slice(4)) : null;
    title.textContent = job ? job.title : 'Sort Yard';
    back.hidden = !job;
    tabs.hidden = !!job;
    document.body.classList.toggle('in-job', !!job);
    for (const b of tabs.children) b.setAttribute('aria-current', b.dataset.id === screen ? 'page' : 'false');
    if (job) {
      const k = JOBS.indexOf(job);
      mountJob(main, job, {
        seed: k * 7 + 3 + (progress(job.id)?.stars ? 1 : 0),
        best: progress(job.id)?.stars ?? 0,
        onDone: (stars, st, how) => record(job.id, stars, st, how),
        onNext: () => go(JOBS[k + 1] ? `job:${JOBS[k + 1].id}` : 'jobs'),
      });
    } else if (screen === 'race') mountRace(main);
    else if (screen === 'free') mountFree(main);
    else if (screen === 'proof') mountProof(main);
    else home();
    window.scrollTo(0, 0);
  }

  function go(next, push = true) {
    screen = next;
    if (push) {
      try {
        history.pushState({ screen }, '');
      } catch { /* a sandboxed page may not allow it */ }
    }
    draw();
  }

  tabs.replaceChildren(...TABS.map(([id, name]) => h('button', { type: 'button', 'data-id': id, onclick: () => go(id) }, name)));
  back.addEventListener('click', () => go('jobs'));
  window.addEventListener('popstate', (e) => go(e.state?.screen ?? 'jobs', false));
  // Progress can arrive from another device: refresh the list, but never a job in play.
  store.subscribe((change) => {
    if (screen === 'jobs' && change?.source !== 'local') home();
  });
  try {
    history.replaceState({ screen }, '');
  } catch { /* as above */ }
  draw();
}
