// Binary heap ordered by (key, seq). Items carry their own position, so any item can be removed.
export class Heap {
  items = [];
  get size() { return this.items.length; }
  peek() { return this.items[0]; }
  push(it) { it.pos = this.items.length; this.items.push(it); this.up(it.pos); return it; }
  pop() { const top = this.items[0]; if (top) this.remove(top); return top; }
  remove(it) {
    const i = it.pos;
    if (i < 0 || this.items[i] !== it) return false;
    const last = this.items.pop();
    it.pos = -1;
    if (last !== it) this.fill(i, last);
    return true;
  }
  /** Put an item back in order after its key changed. */
  update(it) { this.up(it.pos); this.down(it.pos); }
  /**
   * Put the last item into the hole at i: walk the hole down to a leaf along the earlier child, then lift
   * the item from there. It almost always belongs near the bottom, so this compares about half as often.
   */
  fill(i, it) {
    const a = this.items, n = a.length;
    for (let c = 2 * i + 1; c < n; c = 2 * i + 1) {
      if (c + 1 < n && before(a[c + 1], a[c])) c++;
      a[i] = a[c]; a[i].pos = i; i = c;
    }
    a[i] = it; it.pos = i;
    this.up(i);
  }
  up(i) {
    const a = this.items, it = a[i];
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!before(it, a[p])) break;
      a[i] = a[p]; a[i].pos = i; i = p;
    }
    a[i] = it; it.pos = i;
  }
  down(i) {
    const a = this.items, it = a[i], n = a.length;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && before(a[c + 1], a[c])) c++;
      if (!before(a[c], it)) break;
      a[i] = a[c]; a[i].pos = i; i = c;
    }
    a[i] = it; it.pos = i;
  }
}
const before = (a, b) => a.key < b.key || (a.key === b.key && a.seq < b.seq);
