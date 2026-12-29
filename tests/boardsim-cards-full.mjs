// The poker, hold'em and Tripoly checks at full length (npm run test:odds).
process.env.CARDS_FULL = '1';
await import('./boardsim-cards.test.mjs');
