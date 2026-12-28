# Notes for agents working in this repository

This repository is **public**. Code only: never commit tokens, synced data, saved
games, personal notes or messages.

## Every app goes in the library

`home/` is Cabinet, the library people use to find and install apps.
`apps.json` is the one list it is built from. **Adding a game or app is not done
until it is listed there**; `npm run build` and `npm test` fail if a folder in
`apps/` (or a page folder in `site/`) is missing from it.

To add one:

1. Put it in `apps/<id>/` with `index.html`, `manifest.webmanifest` and
   `icons/icon-192.png`, `icon-512.png`, `maskable-512.png`.
   - With `app.config.js` it gets the framework (`apps/lists` is the smallest).
   - Without it, it is a plain page: the build adds an offline service worker.
     If the page links `./base.css`, the build also adds the shared `base.css`
     and `lib/ui.js`. Never copy those into the app (the build and tests fail on
     an exact copy); put only your own styles and helpers in its folder.
2. Manifest: `"start_url": "./"`, `"scope": "./"`, and **no `"id"`**. An id of
   `"./"` resolves to the site's root and gives every app the same identity.
3. Add its entry to `apps.json`: `id` (the folder name), `section`, `added`
   (today), `color`, `hook` (a few words), `about` (two sentences), `tags`.
4. Optional cover art: `home/covers/<id>.svg`, 400x400, original artwork, with
   anything that matters inside x 60–340, y 60–320. Without one, the card shows
   the app's icon on its color.

**Every app offers sync** to the user's own private repository, with the token
entered in the app and kept on the device; the build and tests fail without it.
Framework apps call `mountSyncUI`. An app that saves to `localStorage` adds a
`sync.config.js` instead: `slot` (the element its sync button goes in) and
`saves` (which keys are progress; kinds are in `framework/device/bridge.js`),
plus `connect-src https://api.github.com` in its CSP. Leave device settings
(sound, units) out of `saves`. `tests/device.e2e.mjs` runs every such app.

Plain apps (no `app.config.js`) get their offline worker from the build, through
`offline.js`. Keep the storage key and the folder name once someone has progress.

The `name` shown comes from the manifest's `short_name`. Do not rename an `id`
once someone has data: the app would start empty.

## Keep installs separate

The library lives in `home/`, not at the site's root, so that no app is inside
its scope. If it were, Android Chrome would treat every app as part of the
installed library and stop offering to install them. The same goes for any app
nested inside another app's folder.

## Checks

    npm test                      # includes the library's rules
    npm run build                 # dist/
    node tests/library.e2e.mjs    # needs Playwright's Chromium
