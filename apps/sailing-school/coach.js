// What a good instructor would say right now. One thing at a time, most urgent
// first. Pure, so it can be tested.

import { RAD, KNOT, wrap, trueWind } from './physics.js';
import { bearingTo, target, groundSpeed, groundVelocity } from './game.js';

const say = (tone, text, fix) => ({ tone, text, fix });

/** Angle between a sail and the wind it feels, in degrees. */
export const attackOf = (sail, apparent) => Math.abs(wrap(apparent.angle - sail)) / RAD;

/** What the two ribbons on a sail are doing: 'flap', 'lifting', 'streaming', 'stalled' or 'idle'. */
export function telltale(sail, apparent) {
  const attack = attackOf(sail, apparent);
  if (attack < 7) return 'flap';
  if (Math.abs(apparent.angle) > 130 * RAD) return 'idle';
  if (attack < 16) return 'lifting';
  return attack > 27 ? 'stalled' : 'streaming';
}

/**
 * The one thing most worth saying. Danger comes first, then getting to the goal,
 * then trim. For trim, `text` is what there is to see and `fix` is what to do,
 * so the screen can hold the answer back until it is asked for.
 */
export function advice(game) {
  const { boat, controls, apparent, course } = game;
  if (!apparent) return say('info', course.brief ?? 'Cast off when ready.');
  if (boat.capsized) return say('bad', 'Capsized. Righting the boat.');
  if (game.aground) return say('bad', 'Aground. Turn away from the island.');
  const twa = trueWind(boat, game.wind).angle / RAD;
  const awa = apparent.angle;
  const heel = Math.abs(boat.heel) / RAD;
  const manualJib = !controls.autoJib;
  const manualLean = !controls.autoCrew;
  const windwardHeel = (boat.heel * (awa >= 0 ? 1 : -1)) / RAD < -15;
  const relief = manualLean && controls.lean < 0.9 ? 'Lean out and let the mainsheet out.' : 'Let the mainsheet out.';

  if (windwardHeel && manualLean) return say('warn', 'Rolling to windward. Move your weight in.');
  if (heel > 33) return say('bad', `Heeling ${Math.round(heel)}°. ${relief}`);
  if (controls.backJib && Math.abs(twa) > 55) return say('warn', 'You are round. Let the backed jib go.');
  if (boat.u < 0.35 && Math.abs(twa) < 38 && !game.tooFast && !(target(game)?.stop && bearingTo(game, target(game)).distance < 15)) {
    return say('warn', course.controls?.includes('back') ?? true ? 'Stuck head to wind (in irons). Back the jib and ease the main.' : 'Stuck head to wind (in irons). Ease the main and hold the helm over.');
  }
  const turning = Math.abs(boat.r ?? 0) > 0.15;
  if (turning && boat.u > 0.35 && Math.abs(twa) < 40 && !controls.locked) return say('info', 'Through the wind. Keep her turning.');
  if (heel > 25) return say('warn', `Heeling ${Math.round(heel)}°. ${relief}`);
  if (course.rules?.noCrashGybe && Math.abs(twa) > 150 && controls.main > 0.3) {
    return say('bad', 'Your stern is close to the wind. If it crosses now, how far will the boom fly?', 'Haul the mainsheet right in, turn, then let it out.');
  }
  if (Math.abs(awa) > 164 * RAD && controls.main > 0.3) return say('warn', 'By the lee. Haul the main in before the boom swings.');

  const mark = target(game);
  // in a lesson where a slam ends it, speak up before the stern gets to the wind
  // the water carries the boat somewhere other than where it points
  if (mark && (course.weather?.current?.speed ?? 0) > 0.5) {
    const v = groundVelocity(game);
    const b = bearingTo(game, mark);
    if (Math.hypot(v.x, v.y) > 0.6 && Math.abs(b.off) < 35 * RAD) {
      const track = Math.atan2(v.x, v.y) / RAD;
      const miss = wrap((track - b.compass) * RAD) / RAD;
      if (Math.abs(miss) > 10) return say('warn', 'Watch your track, not your bow: the water is carrying you past the buoy.', 'Point further up-stream, until the dotted line heads for the buoy.');
    }
  }
  if (mark && controls.locked) {
    const off = bearingTo(game, mark).off / RAD;
    if (Math.abs(off) > 6) {
      const upwind = Math.sign(off) === (awa >= 0 ? -1 : 1);
      return say('info', upwind ? 'You need to turn toward the wind.' : 'You need to turn away from the wind.', upwind ? 'Main in, jib out, lean in.' : 'Main out, jib in, lean out.');
    }
    return say('good', 'On course. Small changes only.');
  }
  if (mark) {
    const b = bearingTo(game, mark);
    if (game.tooFast) return say('warn', `Too fast: ${groundSpeed(game).toFixed(1)} kn, needs under 1. Come round again.`);
    if (mark.stop && b.distance < 30 && groundSpeed(game) > 1) return say('info', 'Close now, and still moving.', 'Head up into the wind and let both sheets go.');
    const toMark = Math.abs(wrap((b.compass - game.wind.from) * RAD)) / RAD;
    if (toMark < 45 && b.distance > 15) {
      // the buoy is upwind: what matters is ground gained toward the wind
      if (Math.abs(b.off) > 92 * RAD && Math.abs(twa) < 60) return say('warn', 'The buoy is on your other side now.', 'Tack: turn through the wind.');
      if (Math.abs(twa) > 100) return say('warn', 'You are sailing away from the buoy.', 'Turn back toward the wind, then zig-zag up to it.');
      if (Math.abs(twa) > 68) return say('warn', `You are ${Math.round(Math.abs(twa))}° off the wind: fast, but hardly getting upwind.`, 'Turn toward the wind until about 45° off it.');
      if (Math.abs(twa) < 34) return say('warn', `Only ${Math.round(Math.abs(twa))}° off the wind, and slowing.`, 'Bear away to about 45°.');
    } else if (Math.abs(b.off) > 70 * RAD && b.distance > 15 && game.t > 3) {
      return say('warn', 'You are sailing away from the buoy.', `Turn ${b.off > 0 ? 'left' : 'right'}.`);
    }
  }

  const main = telltale(boat.main, apparent);
  const jib = telltale(boat.jib, apparent);
  if (main === 'flap' && Math.abs(twa) > 38) return say('warn', 'The mainsail is flapping like a flag.', 'Pull the mainsheet in.');
  if (manualJib && jib === 'flap' && Math.abs(twa) > 38 && !controls.backJib) return say('warn', 'The jib is flapping.', 'Pull the jib sheet in.');
  if ((main === 'stalled' && controls.main > 0.95) || (manualJib && jib === 'stalled' && controls.jib > 0.95)) return say('good', 'Sails right out. Running like this, they just catch the wind.');
  if (main === 'stalled') return say('info', 'Main: the green ribbon has dropped.', 'The sail is stalled. Let the mainsheet out a little.');
  if (manualJib && jib === 'stalled') return say('info', 'Jib: the green ribbon has dropped.', 'Let the jib sheet out a little.');
  if (game.forces?.backwinded > 0.3 && Math.abs(awa) < 100 * RAD) return say('info', 'The front of the mainsail is bubbling.', 'The jib is too tight: ease it.');
  if (main === 'lifting') return say('info', 'Main: the red ribbon is lifting.', 'Pull in a touch.');
  if (manualJib && jib === 'lifting') return say('info', 'Jib: the red ribbon is lifting.', 'Pull in a touch.');
  if (manualJib && Math.abs(awa) > 150 * RAD && !controls.backJib) return say('info', 'The jib is hanging limp behind the main.', 'Back the jib to goose-wing.');
  if (course.goal?.type === 'speed') return say('good', boat.u / KNOT >= course.goal.knots ? 'That is it. Hold it there.' : 'Both ribbons streaming. Let the speed build.');
  if (main === 'idle') {
    return controls.main < 0.75
      ? say('info', 'Running before the wind: the ribbons can’t help you here.', 'Let the sail well out so it faces the wind.')
      : say('good', 'Running before the wind. The sails just catch it, so keep them out.');
  }
  return say('good', manualJib ? 'Ribbons streaming.' : 'Mainsail ribbons streaming.');
}
