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
  // Only the current branch, from the last visit home: older entries belong to
  // another journey, and the browser may no longer hold them.
  const branch = trail.slice(Math.max(0, trail.lastIndexOf('#/')));
  let i = branch.lastIndexOf(target);
  if (i < 0) i = branch.findLastIndex((hash) => screenOf(hash) === screenOf(target));
  return i < 0 ? 0 : i - branch.length;
}

/** What lies under a new entry. Browsers keep about 50, so no more is worth holding. */
export const under = (trail, hash) => [...trail, hash].slice(-40);
