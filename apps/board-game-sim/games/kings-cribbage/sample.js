// A game half way through, made by scripts/kings-sample.mjs (seed 56): every turn
// is legal when replayed, which tests/boardsim-kings.test.mjs checks.
export const SAMPLE = {
  size: 13,
  rack: [[1,1],[11,1],[0,1],[4,0],[0,1]],
  turns: [
    {"by":"me","points":14,"tiles":[[83,3,0],[84,6,0],[85,6,1]]},
    {"by":"them","points":24,"tiles":[[81,6,1],[82,6,0]]},
    {"by":"me","points":6,"tiles":[[31,4,1],[44,7,0],[57,4,1],[70,3,1]]},
    {"by":"them","points":5,"tiles":[[41,11,0],[42,13,0],[43,12,1],[45,7,1]]},
    {"by":"me","points":4,"tiles":[[28,2,0],[54,3,1],[67,12,1]]},
    {"by":"them","points":11,"tiles":[[58,4,0],[71,3,1],[97,8,0]]},
    {"by":"me","points":10,"tiles":[[56,5,1],[59,10,1],[60,10,0]]},
    {"by":"them","points":14,"tiles":[[98,9,1],[99,7,0],[100,10,1],[101,10,0]]},
    {"by":"me","points":6,"tiles":[[94,1,0],[107,1,1],[120,8,1]]},
    {"by":"them","points":8,"tiles":[[69,9,1]]},
    {"by":"me","points":6,"tiles":[[111,6,0]]},
    {"by":"them","points":22,"tiles":[[49,5,0],[62,13,0],[75,11,0],[88,12,0]]},
    {"by":"me","points":10,"tiles":[[132,12,0],[133,5,0]]},
    {"by":"them","points":22,"tiles":[[122,7,1],[123,8,0],[124,3,0],[125,2,0],[126,13,0]]},
  ],
};

/** The sample game's board after `turns` turns. */
export function boardAfter(turns) {
  const board = new Array(SAMPLE.size * SAMPLE.size).fill(null);
  for (const turn of SAMPLE.turns.slice(0, turns)) for (const [at, v, c] of turn.tiles) board[at] = { v, c };
  return board;
}
