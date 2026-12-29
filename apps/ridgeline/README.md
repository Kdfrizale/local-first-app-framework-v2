# Ridgeline

Learn to read topographic maps, in eight chapters.

- `terrain.js`, `analyze.js`, `nav.js`: math with no DOM, tested by `tests/ridgeline*.test.mjs`
- `ch1.js` to `ch8.js`: one chapter each; `common.js` has the several-rounds step
- `draw.js`, `symbols.js`: map, solid view, side view, map symbols
- `main.js`: screen wiring
- `places.js`: real heights and declination, rebuilt by `scripts/ridgeline-terrain.mjs`

Test: `node --test --test-reporter=dot tests/ridgeline*.test.mjs`
