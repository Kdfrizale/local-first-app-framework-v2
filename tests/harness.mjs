// Shared by the end-to-end suites: a built copy of the apps, a static server,
// "devices" (browser contexts) wired to a fake GitHub, and small helpers.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../scripts/serve.mjs';

export const require = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url);
const { chromium, devices } = require('playwright');

export const root = fileURLToPath(new URL('..', import.meta.url));
export const dist = mkdtempSync(join(tmpdir(), 'lf-dist-'));
export const build = () => execFileSync(process.execPath, [join(root, 'scripts/build.mjs'), dist]);
build();
// Short timings so the tests do not sit through real debounce delays.
export const fastTiming = (app = 'lists') => {
  const path = join(dist, app, 'app.config.js');
  writeFileSync(path, readFileSync(path, 'utf8').replace('timing: {}', 'timing: { idle: 700, maxWait: 3000, minGap: 500, poll: 1000, stale: 0 }'));
};
for (const app of ['lists', 'bookshelf', 'habits']) fastTiming(app);

export const server = await serve(dist, 0);
export const origin = `http://localhost:${server.address().port}`;
export const url = `${origin}/lists/`;
export const launch = (extra = []) =>
  chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: [...(process.env.CHROMIUM_ARGS ? JSON.parse(process.env.CHROMIUM_ARGS) : []), ...extra],
  });
export const browser = await launch();

const ALLOWED = ['authorization', 'content-type', 'if-none-match']; // GitHub's CORS allow list
export const problems = [];

export async function device(name, github, { app = 'lists', on = browser, options = {}, prepare } = {}) {
  const context = await on.newContext({ ...devices['Pixel 7'], ...options });
  await prepare?.(context);
  const net = { offline: false, github };
  await context.route('https://api.github.com/**', async (route) => {
    const req = route.request();
    if (net.offline) return route.abort('internetdisconnected');
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': ALLOWED.join(','), 'access-control-allow-methods': 'GET,POST,PATCH,PUT', 'access-control-expose-headers': 'ETag, x-ratelimit-remaining, x-ratelimit-reset' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const headers = await req.allHeaders();
    const res = net.github.handle(req.method(), req.url(), headers, req.postData());
    await route.fulfill({ status: res.status, body: res.body, contentType: 'application/json', headers: { ...cors, ...res.headers } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => /Content Security Policy|Uncaught/.test(m.text()) && problems.push(`${name}: ${m.text()}`));
  await page.goto(`${origin}/${app}/`);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const setOffline = async (value) => {
    net.offline = value;
    await context.setOffline(value);
  };
  return { name, page, context, net, setOffline };
}

export async function connect({ page }, repo = 'me/data', token = 'good-token') {
  await page.click('#sync');
  await page.fill('input[name=repo]', repo);
  await page.fill('input[name=token]', token);
  await page.click('dialog[aria-label=Sync] button[type=submit]');
}
export const closeSheet = ({ page }) => page.click('dialog[aria-label=Sync] header button');
export const pill = ({ page }, text) => page.locator('#sync', { hasText: text }).waitFor({ timeout: 15_000 });
export const add = async ({ page }, title) => {
  await page.fill('#add input', title);
  await page.press('#add input', 'Enter');
  await page.locator('.title', { hasText: title }).waitFor();
};
export const row = ({ page }, title) => page.locator('li', { has: page.locator('.title', { hasText: title }) });
export const titles = ({ page }) => page.locator('#open .title').allTextContents();
export const data = ({ page }) =>
  page.evaluate(async () => {
    const { openStore } = await import('./lib/store.js');
    const config = (await import('./app.config.js')).default;
    const store = await openStore(config);
    const items = store.all('items').map(({ title, done, note }) => ({ title, done, note }));
    store.close();
    return items.sort((a, b) => a.title.localeCompare(b.title));
  });
export async function until(check, what, ms = 15_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out: ${what}`);
}
export const converged = (a, b) => until(async () => JSON.stringify(await data(a)) === JSON.stringify(await data(b)), 'devices to converge');

export const step = async (name, fn) => {
  const started = Date.now();
  await fn();
  console.log(`✓ ${name} (${Date.now() - started} ms)`);
};

