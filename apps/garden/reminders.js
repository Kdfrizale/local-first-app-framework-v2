// Reminders that reach a closed phone, with no server of our own: a small
// workflow in the person's private data repository, and calendar entries.

import { addDays } from './model.js';

/** The workflow they add to their data repository. `appUrl` is where this app is published. */
export function workflow({ appUrl, hour, timeZone }) {
  const files = ['remind.mjs', 'model.js', 'crops.js', 'weather.js', 'lib/merge.js', 'lib/crdt.js', 'lib/vendor/yjs.js'];
  return `name: Garden reminders
# Each morning: if the garden needs you, opens an issue assigned to you.
# The code it runs is your own published app (${appUrl}).
on:
  schedule:
    - cron: '7 ${hour} * * *'
      timezone: '${timeZone}'
  workflow_dispatch:
permissions:
  contents: read
  issues: write
jobs:
  remind:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          path: data
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Get the reminder script from the app
        run: |
          mkdir -p app/lib/vendor
          echo '{"type":"module"}' > app/package.json
          for f in ${files.join(' ')}; do
            curl -fsSL "${appUrl}$f" -o "app/$f"
          done
      - run: node app/remind.mjs data/garden
        env:
          GH_TOKEN: \${{ github.token }}
`;
}

/** GitHub's "new file" page with the workflow already filled in. */
export const workflowLink = (repo, branch, yaml) =>
  `https://github.com/${repo}/new/${encodeURIComponent(branch)}?filename=${encodeURIComponent('.github/workflows/garden-reminders.yml')}&value=${encodeURIComponent(yaml)}`;

const compact = (day) => day.replaceAll('-', '');

/** Opens Google Calendar with one all-day event filled in. */
export function calendarLink({ title, day, details = '', every = 0 }) {
  const params = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${compact(day)}/${compact(addDays(day, 1))}`, details });
  if (every) params.set('recur', `RRULE:FREQ=DAILY;INTERVAL=${every}`);
  return `https://calendar.google.com/calendar/render?${params}`;
}

const esc = (s) => String(s).replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');

/** An .ics file of dated garden jobs, for any calendar. */
export function ics(events) {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//garden//local-first//EN'];
  for (const e of events) {
    out.push('BEGIN:VEVENT', `UID:${e.key}@garden`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.due)}`, `DTEND;VALUE=DATE:${compact(addDays(e.due, 1))}`,
      `SUMMARY:${esc(e.title)}`, ...(e.every ? [`RRULE:FREQ=DAILY;INTERVAL=${e.every}`] : []),
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'TRIGGER:PT8H', 'END:VALARM', 'END:VEVENT');
  }
  out.push('END:VCALENDAR', '');
  return out.join('\r\n');
}
