# The Lamplighter's Table, offline

A folder for the local-first app template. It installs on a phone, works with no
connection, and can sync between your devices. **The scenario files are spoilers:
copy the folder, do not read `scenarios/`.**

## Publish with your other apps (GitHub Pages)

1. Copy the `lamplighter` folder into the template's `apps/` folder.
2. Commit and push to `main`. Your workflow builds and publishes it.
3. On your phone, open `<your site>/lamplighter/`. Wait for **Ready to play offline**
   on the front screen, then Share → Add to Home Screen (iPhone) or menu → Install app.
4. Optional: tap the sync pill and use the same data repository and token as your other apps.

A public repository and site mean anyone can read the stories, their endings and
their secrets.

## Keep it private (home server)

Run `npm run build` in the template and serve `dist/lamplighter/` over **HTTPS**
(a browser will not install or cache it over plain HTTP, so a bare LAN address
like http://192.168.x.x will not work).

## Before game night

Open it once online, then turn on airplane mode and check that a story starts and
the narrator speaks.

## What stays on the device

Tile photos, sound settings, and any game in progress that holds secret roles or
secret goals. Progress made in the claude.ai version does not carry over.
