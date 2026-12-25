// The app's back controls and the phone's back gesture share one history. Each
// entry remembers what lies under it, so a control that goes "up" can walk back
// to a screen already there instead of piling another one on top.

const screenOf = (hash) => hash.replace(/^#\/?/, '').split('/')[0].replace('library', '');

/**
 * How many entries to step back to reach `target`, given the hashes under the
 * current one (oldest first). 0 means there is nothing suitable to return to,
 * so the current entry should be replaced. A negative result may land on a
 * screen of the same kind (another lesson), which the caller then replaces.
 */
export function stepsBack(trail, target) {
  let i = trail.lastIndexOf(target);
  if (i < 0) i = trail.findLastIndex((hash) => screenOf(hash) === screenOf(target));
  return i < 0 ? 0 : i - trail.length;
}
