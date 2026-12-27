// Kings Cribbage as the simulator sees it. Everything here is counted exactly, so
// there are no sampled simulations.
import { plays, openSquares } from './moves.js';
import { replyOdds } from './odds.js';

export default {
  id: 'kings-cribbage',
  sims: {},
  exact: {
    plays: ({ board, size, hand }) => plays(board, size, hand),
    replies: ({ board, size, left }) => replyOdds(board, size, left),
    squares: ({ board, size, left, pending }) => openSquares(board, size, left, pending),
  },
};
