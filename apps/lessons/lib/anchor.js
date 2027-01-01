// Finding a passage again after a lesson has been edited. A mark keeps the words
// themselves plus a little of what stood on each side, never a position, so it
// survives changes elsewhere on the page.
//
// `anchors` is also turned into text and run inside lesson frames, so everything
// it needs has to live inside it.

export function anchors() {
  const MAX = 20000; // longest passage kept: a whole lesson, near enough
  const END = 120; // how much of each end finds a long passage that was edited inside
  const AROUND = 32;

  /** Runs of white space as one space, with where each kept character came from. */
  const squash = (full) => {
    let text = '';
    const from = [];
    let space = false;
    for (let i = 0; i < full.length; i++) {
      const white = /\s/.test(full[i]);
      if (white && space) continue;
      space = white;
      text += white ? ' ' : full[i];
      from.push(i);
    }
    return { text, from };
  };
  const flat = (s) => squash(String(s ?? '')).text;

  /** What to remember about full[start, end), or null if it is only space. */
  const describe = (full, start, end) => {
    while (start < end && /\s/.test(full[start])) start++;
    while (end > start && /\s/.test(full[end - 1])) end--;
    if (end <= start) return null;
    end = Math.min(end, start + MAX);
    return {
      quote: flat(full.slice(start, end)),
      prefix: flat(full.slice(Math.max(0, start - AROUND * 2), start)).slice(-AROUND),
      suffix: flat(full.slice(end, end + AROUND * 2)).slice(0, AROUND),
    };
  };

  /** [start, end) of the marked passage in `full`, or null when it is gone. */
  const locate = (full, mark) => {
    const { text, from } = squash(full);
    const quote = flat(mark.quote);
    if (!quote) return null;
    const prefix = flat(mark.prefix);
    const suffix = flat(mark.suffix);
    let best = null;
    for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) {
      let score = 0;
      while (score < prefix.length && text[at - 1 - score] === prefix[prefix.length - 1 - score]) score++;
      let after = 0;
      while (after < suffix.length && text[at + quote.length + after] === suffix[after]) after++;
      if (!best || score + after > best.score) best = { at, score: score + after };
    }
    if (best) return [from[best.at], from[best.at + quote.length - 1] + 1];
    // A long passage that changed somewhere inside: go by how it starts and ends.
    if (quote.length < END * 3) return null;
    const head = text.indexOf(quote.slice(0, END));
    const tail = head < 0 ? -1 : text.indexOf(quote.slice(-END), head);
    if (tail < 0 || tail - head > quote.length * 2) return null;
    return [from[head], from[tail + END - 1] + 1];
  };

  return { squash, describe, locate, MAX };
}

export const { squash, describe, locate, MAX } = anchors();
