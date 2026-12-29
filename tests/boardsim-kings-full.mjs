// The Kings Cribbage checks again, over many more positions (npm run test:odds).
process.env.KINGS_ROUNDS ||= '5';
await import('./boardsim-kings.test.mjs');
