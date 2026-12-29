# Board game simulator

A plain app: `main.js` keeps saves in `localStorage`, `view.js` draws the game list.

## Where things are

- `games/<name>/`: rules in `engine.js` or `rules.js`, screens in `ui.js`.
- `games/index.js` and the `GAMES` list in `view.js`: add a new game to both.
- `games/shared/`: lessons, levels, cards and dice.
- `sim/`: seeded random numbers and the workers that run many games.

## Tests

    node --test tests/boardsim*.test.mjs
    npm run test:odds    # slower full counts

## Open

- Wingspan's food and egg amounts per row need checking against a player mat.
- Not yet tried on a real phone.
