// Best steady boat speed (knots) found by sailing the simulator itself.
// Rows are true wind speed, columns true wind angle. tests/sailing.test.mjs
// checks a sample against the physics, so a change to the boat shows up.
export const WINDS = [6,10,14,18];
export const ANGLES = [35,40,45,52,60,75,90,105,120,135,150,165,180];
export const SPEEDS = [
  [2.23,2.56,2.82,3.05,3.23,3.46,3.53,3.45,3.36,3.11,2.66,2.38,2.26],
  [3.49,3.95,4.17,4.42,4.65,4.95,5.06,4.97,4.88,4.55,4.07,3.73,3.55],
  [4.49,4.87,5.16,5.53,6.1,7.29,7.59,7.32,7.05,6.19,5.27,4.79,4.58],
  [4.63,4.94,5.27,5.78,6.68,8.18,10.18,10.84,10.28,8.88,7.04,6.07,5.69],
];

/** Best speed for a wind (knots) and true wind angle (degrees), interpolated. */
export function bestSpeed(wind, angle) {
  const a = Math.abs(angle);
  if (a < ANGLES[0]) return SPEEDS_AT(wind, 0) * Math.max(0, (a - 20) / (ANGLES[0] - 20));
  let j = 1;
  while (j < ANGLES.length - 1 && ANGLES[j] < a) j++;
  const k = Math.min(1, (a - ANGLES[j - 1]) / (ANGLES[j] - ANGLES[j - 1]));
  return SPEEDS_AT(wind, j - 1) * (1 - k) + SPEEDS_AT(wind, j) * k;
}

function SPEEDS_AT(wind, column) {
  if (wind <= WINDS[0]) return (SPEEDS[0][column] * Math.max(0, wind)) / WINDS[0];
  let i = 1;
  while (i < WINDS.length - 1 && WINDS[i] < wind) i++;
  const k = Math.min(1, (wind - WINDS[i - 1]) / (WINDS[i] - WINDS[i - 1]));
  return SPEEDS[i - 1][column] * (1 - k) + SPEEDS[i][column] * k;
}
