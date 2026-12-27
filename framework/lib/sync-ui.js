// Status pill and sync settings sheet, shared by every app built on the template.

import { isInstalled, isIOS, keepStorage, watchInstallPrompt } from './pwa.js';
import { h } from './ui.js';

const ago = (ms) => {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
};

function describe({ state, pending }) {
  if (state === 'local') return ['local', 'On this device'];
  if (state === 'syncing') return ['busy', 'Syncing'];
  if (state === 'attention') return ['bad', 'Needs attention'];
  if (state === 'offline') return ['warn', pending ? 'Offline · saved' : 'Offline'];
  if (state === 'waiting') return ['warn', 'Retrying soon'];
  if (pending) return ['warn', 'Saved · will sync'];
  return state === 'synced' ? ['ok', 'Synced'] : ['local', 'Saved'];
}

// `root` is where the sheet goes. `backup: false` drops the export/import buttons
// for apps whose own saves are not the framework store (see device/start.js).
export function mountSyncUI({ store, engine, scheduler, pill, root = document.body, backup = true }) {
  const { config } = store;
  const dot = h('span', { class: 'dot', 'aria-hidden': 'true' });
  const label = h('span', {});
  pill.append(dot, label);

  const statusLine = h('p', { class: 'muted', role: 'status' });
  const error = h('p', { class: 'error', role: 'alert' });
  const repo = h('input', { name: 'repo', placeholder: 'owner/name or its github.com address', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', required: true });
  const token = h('input', { name: 'token', type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', required: true });
  const connectButton = h('button', { class: 'primary', type: 'submit' }, 'Connect');

  const newRepo = 'https://github.com/new?name=my-app-data&visibility=private'; // one repo can serve every app
  const newToken = `https://github.com/settings/personal-access-tokens/new?name=${encodeURIComponent(`${config.name} sync`)}&contents=write&expires_in=366`;
  const external = (href, text) => h('a', { href, target: '_blank', rel: 'noreferrer' }, text);

  const form = h('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      connectButton.disabled = true;
      try {
        await engine.connect({ token: token.value, repo: repo.value });
        token.value = '';
        await keepStorage();
        await render();
        await scheduler.now();
      } catch (e) {
        error.textContent = e.message;
      } finally {
        connectButton.disabled = false;
      }
    },
  },
    h('ol', { class: 'steps' },
      h('li', {}, external(newRepo, 'Create a private data repository'), ' on GitHub, or reuse the one another app syncs to.'),
      h('li', {}, external(newToken, 'Create a token'), '. Choose “Only select repositories”, pick that one repository, and keep just “Contents: Read and write”.'),
      h('li', {}, 'Paste both here.')),
    h('label', {}, 'Repository', repo),
    h('label', {}, 'Token', token),
    connectButton,
    h('p', { class: 'muted' }, 'The token stays on this device and is only sent to api.github.com.'));

  const connected = h('div', {});
  const file = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async () => {
    error.textContent = '';
    try {
      const count = await store.importData(JSON.parse(await file.files[0].text()));
      statusLine.textContent = `Imported ${count} changed item${count === 1 ? '' : 's'}.`;
      scheduler.now();
    } catch (e) {
      error.textContent = e.message;
    }
    file.value = '';
  } });

  async function exportBackup() {
    const blob = new Blob([JSON.stringify(await store.exportData())], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `${config.id}-backup-${new Date().toISOString().slice(0, 10)}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const installHint = h('p', { class: 'hint', hidden: true });
  if (!isInstalled() && isIOS()) {
    installHint.hidden = false;
    installHint.textContent = 'On iPhone or iPad, first use Share → Add to Home Screen, then connect inside the installed app. It keeps its own storage, and Safari may clear data for sites left unused for a week.';
  }
  watchInstallPrompt((prompt) => {
    installHint.hidden = false;
    installHint.replaceChildren('Install this app for a full-screen, offline experience. ', h('button', { type: 'button', onclick: prompt }, 'Install'));
  });

  const sheet = h('dialog', { class: 'sheet', 'aria-label': 'Sync' },
    h('header', {}, h('h2', {}, 'Sync'), h('button', { type: 'button', class: 'quiet', onclick: () => sheet.close() }, 'Close')),
    statusLine, error, installHint, form, connected,
    backup && h('footer', {},
      h('button', { type: 'button', onclick: exportBackup }, 'Export backup'),
      h('button', { type: 'button', onclick: () => file.click() }, 'Import backup'),
      file));
  root.append(sheet);

  async function render() {
    const settings = await store.getMeta('settings');
    form.hidden = !!settings;
    connected.hidden = !settings;
    if (!settings) return connected.replaceChildren();
    connected.replaceChildren(
      h('p', {}, 'Connected to ', h('strong', {}, settings.repo)),
      h('button', { type: 'button', class: 'primary', onclick: () => scheduler.now() }, 'Sync now'),
      h('button', { type: 'button', onclick: () => {
        repo.value = settings.repo;
        form.hidden = false;
        token.focus();
      } }, 'Replace token'),
      h('button', { type: 'button', class: 'quiet', onclick: async () => {
        await engine.disconnect();
        await render();
        scheduler.now();
      } }, 'Disconnect (keeps data here)'));
  }

  scheduler.subscribe((status) => {
    const [tone, text] = describe(status);
    pill.dataset.tone = tone;
    label.textContent = text;
    statusLine.textContent = status.lastSync ? `Last synced ${ago(status.lastSync)}.` : 'Everything is saved on this device.';
    // "Offline" while the device says it is online needs its reason shown.
    const explainable = status.state === 'attention' || status.state === 'waiting' || (status.state === 'offline' && navigator.onLine);
    error.textContent = explainable ? status.message : '';
  });

  pill.addEventListener('click', async () => {
    await render();
    sheet.showModal();
  });
}
