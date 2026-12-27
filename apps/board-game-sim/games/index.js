// Every game the simulator can run. A new game is a module with the same shape
// as cribbage/engine.js, added here and to the list in view.js.
// See ADDING-A-GAME.md.
import cribbage from './cribbage/engine.js';
import kingsCribbage from './kings-cribbage/engine.js';
import holdem from './holdem/engine.js';
import tripoly from './tripoly/engine.js';

export const GAMES = { cribbage, 'kings-cribbage': kingsCribbage, holdem, tripoly };
