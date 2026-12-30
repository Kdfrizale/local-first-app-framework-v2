// Every byte between two places goes through here. Today a message waits for the sender's uplink and
// then takes a fixed delay. Phase 1 (links, handshakes, send windows, loss) replaces this file.

export const WAN_HALF_US = 25_000; // client <-> data centre, one way
export const DC_PROP_US = 250; // switch and wire inside the data centre

export class Network {
  // `count.bytes` adds up what nodes send.
  constructor(loop, count) { this.loop = loop; this.count = count; }

  /**
   * Send from a node to a node; null is a client. `then` runs when the last byte arrives.
   * Returns a handle for remove().
   */
  send(from, to, bytes, then) {
    const prop = from && to ? DC_PROP_US : WAN_HALF_US;
    const m = { item: null, ev: null, from };
    const travel = () => { m.item = null; m.ev = this.loop.after(prop, then); };
    if (from) { // a node's uplink is shared by everything it sends
      this.count.bytes += bytes;
      m.item = from.nic.add(Math.round((bytes * 8) / from.cfg.netMbps), travel); // bits / (bits per µs)
    } else travel();
    return m;
  }

  /** Drop a message that has not arrived yet. */
  remove(m) {
    if (m.item) m.from.nic.remove(m.item);
    else this.loop.cancel(m.ev);
  }
}
