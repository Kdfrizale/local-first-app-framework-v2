// Free play: a few starting repositories, including a seeded random tangle.
const file = (path, text) => `> ${path}\n  |${text}`;
const commit = (message) => `git add -A\ngit commit -m "${message}"`;

export function tangle(seed) {
  let s = (seed % 2147483646) + 1;
  const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
  const lines = [file('readme.txt', 'A tangle'), commit('Start')];
  const branches = ['main'];
  const names = ['login', 'search', 'spike', 'hotfix'];
  const subjects = ['Add form', 'Fix typo', 'Tidy up', 'Handle empty list', 'Speed up', 'Rename helper', 'Add logging', 'New colors', 'wip', 'Retry on error'];
  let current = 'main', n = 0;
  for (let i = 0; i < 16; i++) {
    const roll = rnd(10);
    if (roll < 5) {
      n++;
      // Each branch writes its own files, so the random merges never collide.
      lines.push(`echo "change ${n}" >> ${current}-${1 + rnd(2)}.txt`, commit(`${subjects[rnd(subjects.length)]} (${n})`));
    } else if (roll < 7 && branches.length < 4) {
      const name = names[branches.length - 1];
      branches.push(name);
      lines.push(`git switch -c ${name}`);
      current = name;
    } else if (roll < 9) {
      current = branches[rnd(branches.length)];
      lines.push(`git switch ${current}`);
    } else {
      const other = branches[rnd(branches.length)];
      if (other !== current) lines.push(`git merge ${other}`);
    }
  }
  if (rnd(2)) lines.push(`git tag v${1 + rnd(3)}`);
  return lines.join('\n');
}

export const PRESETS = [
  { id: 'empty', title: 'Empty folder', setup: () => file('hello.txt', 'hello') },
  {
    id: 'project', title: 'Small project',
    setup: () => [file('app.js', 'start();'), commit('First version'), file('app.js', 'start({ port: 80 });'), commit('Set the port'),
      'git switch -c feature', file('feature.js', 'export const feature = true;'), commit('Add feature'), 'git switch main',
      file('notes.md', 'todo'), commit('Notes'), file('app.js', 'start({ port: 8080 });')].join('\n'),
  },
  {
    id: 'team', title: 'Team with a server', team: true,
    setup: () => [file('app.js', 'start();'), commit('First version'), '@origin', 'git remote add origin ../origin', 'git push -u origin main', '@clone priya'].join('\n'),
  },
  { id: 'tangle', title: 'Random tangle', setup: tangle },
];

/** One round of a teammate working: update, change, commit, push. */
export const teammate = (n) => [
  'git pull --rebase',
  `echo "idea ${n}" >> priya.txt`,
  'git add priya.txt',
  `git commit -m "Priya: idea ${n}"`,
  'git push',
].map((line) => ({ line, actor: 'priya' }));
