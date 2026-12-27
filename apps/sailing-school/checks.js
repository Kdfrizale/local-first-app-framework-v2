// "Check yourself": no coach, new winds, decide first and then watch the boat
// show whether you were right. Every verdict comes from trials.js.

import { h } from './lib/ui.js';
import { RAD, KNOT } from './physics.js';
import { settle, bestTrim, trimStars, startTrim, trimRounds, tackStars, tackRun, buoyOf, tackRounds } from './trials.js';
import { fit, arrow, drawBoat, labelForces, PALETTE } from './render.js';

export const CHECKS = [
  { id: 'check-trim', after: 'points', name: 'Trim by eye', ask: 'Three new winds. Set the sail once, then see.' },
  { id: 'check-why', after: 'points', name: 'Why upwind?', ask: 'Make a sail drive you toward the wind, and say why it does.' },
  { id: 'check-tack', after: 'irons', name: 'Call the tack', ask: 'Pick where to turn so you fetch the buoy.' },
];

const stars = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(n);

export function mountChecks({ dialog, palette = () => PALETTE.light, finish }) {
  const title = dialog.querySelector('#check-title');
  const prompt = dialog.querySelector('#check-prompt');
  const canvas = dialog.querySelector('#check-canvas');
  const controls = dialog.querySelector('#check-controls');
  const verdict = dialog.querySelector('#check-verdict');
  let draw = () => {};
  let grab = null; // what a drag on the picture does
  let frame = 0;
  let done = () => {};

  const button = (text, onclick, extra = {}) => h('button', { type: 'button', onclick, ...extra }, text);
  const say = (text) => (verdict.textContent = text);

  function sea() {
    const { g, w, h: height } = fit(canvas);
    g.clearRect(0, 0, w, height);
    g.fillStyle = palette().sea;
    g.fillRect(0, 0, w, height);
    return { g, w, h: height };
  }
  const windArrows = (g, cx, cy, from, radius) => {
    const x = Math.sin(from * RAD);
    const y = -Math.cos(from * RAD);
    for (const shift of [-36, 0, 36]) {
      const px = cx + x * radius - y * shift;
      const py = cy + y * radius + x * shift;
      arrow(g, px + x * 28, py + y * 28, px, py, palette().ink, 2);
    }
    label(g, 'wind', cx + x * (radius + 42), cy + y * (radius + 42));
  };
  const label = (g, text, x, y, align = 'center') => {
    g.fillStyle = palette().ink;
    g.font = '600 12px system-ui, sans-serif';
    g.textAlign = align;
    g.textBaseline = 'middle';
    const half = g.measureText(text).width / 2 + 4;
    g.fillText(text, align === 'center' ? Math.max(half, Math.min(canvas.clientWidth - half, x)) : x, Math.max(9, Math.min(canvas.clientHeight - 9, y)));
  };

  // a boat seen from above with its bow up, and one sail at `out` degrees to port
  function helmView(g, cx, cy, from, out, { ghost = null, board = null, slip = 0, forces = null } = {}) {
    const k = forces ? 52 : 34; // bigger when the arrows need room
    // the wind felt aboard at a typical 4 knots; a sail let out past it just flaps
    const felt = Math.atan2(10 * Math.sin(from * RAD), 10 * Math.cos(from * RAD) + 4);
    const angle = Math.min(out * RAD, felt);
    g.save();
    g.translate(cx, cy);
    g.rotate(-Math.PI / 2);
    drawBoat(g, { main: angle, jib: angle, rudder: 0, lean: -0.6, heel: 0, psi: 0 }, { angle: felt, speed: 10 * KNOT }, k, 0, { forces });
    g.restore();
    if (forces) labelForces(g, forces, cx, cy, k, canvas.clientWidth, canvas.clientHeight, palette());
    if (ghost != null) {
      g.setLineDash([6, 5]);
      g.strokeStyle = '#1d8a55';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cx, cy - 0.4 * k);
      g.lineTo(cx - Math.sin(ghost * RAD) * 2.3 * k, cy - 0.4 * k + Math.cos(ghost * RAD) * 2.3 * k);
      g.stroke();
      g.setLineDash([]);
    }
    if (board != null) {
      g.setLineDash([7, 5]);
      arrow(g, cx, cy, cx - Math.sin(slip * RAD) * 132, cy - Math.cos(slip * RAD) * 132, palette().ink, 3);
      g.setLineDash([]);
      label(g, 'where it goes', cx - Math.sin(slip * RAD) * 148, cy - Math.cos(slip * RAD) * 148);
      label(g, board ? 'centreboard down' : 'centreboard up', cx, cy + 2.3 * k + 14);
    }
  }
  const sailAt = (event, cx, cy) => {
    const box = canvas.getBoundingClientRect();
    const x = cx - (event.clientX - box.left); // to port
    const y = event.clientY - box.top - (cy - 0.4 * 34); // aft of the mast
    return Math.round(Math.max(6, Math.min(84, Math.atan2(Math.max(0, x), y) / RAD)));
  };
  const sailSlider = (value, oninput) => {
    const input = h('input', { type: 'range', id: 'check-sail', min: 6, max: 84, value, 'aria-label': 'Sail let out, degrees' });
    input.addEventListener('input', () => oninput(Number(input.value)));
    return { input, row: h('label', { class: 'range', for: 'check-sail' }, h('span', {}, 'Sail let out'), input) };
  };

  // ---- 1. trim a heading you have not been coached on ----
  function trimCheck() {
    let round = 0;
    let total = 0;
    let points = 0;
    const rounds = trimRounds();
    const next = () => {
      const angle = rounds[round];
      const from = angle; // drawn with your bow up, so the wind comes from this bearing
      const best = bestTrim(angle);
      let out = startTrim(best.out);
      let ghost = null;
      prompt.textContent = `Wind ${round + 1} of 3, ${angle}° off your bow. Set the sail for the most speed: drag it, then try it.`;
      say('');
      draw = () => {
        const { g, w, h: height } = sea();
        windArrows(g, w / 2, height / 2, from, Math.min(w, height) / 2 - 34);
        helmView(g, w / 2, height / 2, from, out, { ghost });
      };
      const set = (v) => {
        out = v;
        go.disabled = false;
        draw();
      };
      const slider = sailSlider(out, (v) => { if (ghost == null) set(v); });
      grab = (event) => {
        if (ghost != null) return;
        const box = canvas.getBoundingClientRect();
        const v = sailAt(event, box.width / 2, box.height / 2);
        slider.input.value = String(v);
        set(v);
      };
      const go = button('Try it', () => {
        const mine = settle(angle, out).speed;
        const top = Math.max(best.speed, mine);
        const percent = Math.round((mine / top) * 100);
        total += percent;
        points += trimStars(Math.abs(out - best.out), percent);
        ghost = best.out;
        draw();
        const off = out - best.out;
        const why = Math.abs(off) <= 7 ? 'Spot on.' : off > 0 ? 'You had it too far out: the sail was too near to streaming like a flag.' : 'You had it too tight: the air broke away from the back of the sail.';
        say(`${mine.toFixed(1)} kn of a possible ${top.toFixed(1)} (${percent}%). ${why} The dashed line is the best.`);
        go.remove();
        slider.input.disabled = true;
        round++;
        controls.append(round < rounds.length
          ? button('Next wind', next, { class: 'primary' })
          : button('See score', () => done(Math.round(points / 3), Math.round(total / 3), `You averaged ${Math.round(total / 3)}% of the best speed. The rule: the further the wind is behind you, the further out the sail goes.`), { class: 'primary' }));
      }, { class: 'primary' });
      go.disabled = true;
      controls.replaceChildren(slider.row, go);
      draw();
    };
    next();
  }

  // ---- 2. why a boat can go toward the wind ----
  function whyCheck() {
    let out = 70;
    let mistakes = 0;
    // the right answer is not always in the same place
    const mixed = (answers) => answers.map((a) => [Math.random(), a]).sort((a, b) => a[0] - b[0]).map((a) => a[1]);
    const push = () => {
      // lift and drag at 45° off the bow, the same curves the boat uses
      const down = settle(45, out, { seconds: 8 });
      return down.speed;
    };
    // answers: the right one first, each wrong one with what to say about it
    const ask = (question, right, wrong, then) => {
      prompt.textContent = question;
      say('');
      controls.replaceChildren(...mixed([[right, null], ...wrong]).map(([text, why]) => button(text, () => {
        if (why) {
          mistakes++;
          say(why);
          return;
        }
        say('Yes.');
        controls.replaceChildren(button('Next', then, { class: 'primary' }));
      }, { class: 'wide-choice' })));
    };
    const stepOne = () => {
      prompt.textContent = 'The wind is 45° off your bow. Find a sail angle that drives you forward, toward the wind.';
      say('');
      draw = () => {
        const { g, w, h: height } = sea();
        windArrows(g, w / 2, height / 2, 45, Math.min(w, height) / 2 - 34);
        helmView(g, w / 2, height / 2, 45, out);
      };
      const slider = sailSlider(out, (v) => { out = v; draw(); });
      grab = (event) => {
        const box = canvas.getBoundingClientRect();
        out = sailAt(event, box.width / 2, box.height / 2);
        slider.input.value = String(out);
        draw();
      };
      controls.replaceChildren(slider.row, button('Try it', () => {
        const speed = push();
        if (speed < 2.5) {
          mistakes++;
          say(`Only ${speed.toFixed(1)} kn. ${out > 40 ? 'The wind just blows along the sail and it flaps.' : 'Not quite: change the angle and try again.'}`);
          return;
        }
        say(`${speed.toFixed(1)} kn, forward and toward the wind.`);
        controls.replaceChildren(button('Next', stepTwo, { class: 'primary' }));
      }, { class: 'primary' }));
      draw();
    };
    const stepTwo = () => {
      grab = null;
      let board = true;
      const down = settle(45, out, { board: 1 });
      const up = settle(45, out, { board: 0 });
      let lifted = false;
      // once steady, the water (board, rudder and hull) pushes back as hard as the sails push sideways
      const balanced = ({ forces: f }) => ({ ...f, board: { fx: f.board.fx, fy: -(f.main.fy + f.jib.fy) }, boardName: 'water resists' });
      draw = () => {
        const { g, w, h: height } = sea();
        const now = board ? down : up;
        windArrows(g, w / 2, height / 2, 45, Math.min(w, height) / 2 - 34);
        helmView(g, w / 2, height / 2, 45, out, { board, slip: now.leeway, forces: balanced(now) });
      };
      prompt.textContent = 'The arrows show the push on your sails. Predict: what happens if you lift the centreboard?';
      say('');
      const guesses = mixed(['It slides much more sideways', 'It goes the same way, faster', 'It stops at once']);
      controls.replaceChildren(...guesses.map((text) => button(text, () => {
        if (text !== 'It slides much more sideways') mistakes++;
        say(`You said: ${text.toLowerCase()}. Try it.`);
        controls.replaceChildren(button(lifted ? 'Next' : 'Lift the centreboard', () => {
          if (lifted) return stepThree();
          lifted = true;
          board = false;
          draw();
          say(`It slides: ${up.leeway.toFixed(0)}° of sideways slip with the board up, against ${down.leeway.toFixed(0)}° with it down.`);
          controls.replaceChildren(button('Next', stepThree, { class: 'primary' }));
        }, { class: 'primary' }));
      }, { class: 'wide-choice' })));
      draw();
    };
    const stepThree = () => ask(
      'The sail pushes mostly sideways. So why does the boat go mostly forward?',
      'Water resists it sideways far more than ahead',
      [['The rudder steers the sideways push forward', 'The rudder only turns the boat. It adds drag.'],
        ['The sail only ever pushes straight ahead', 'Look at the arrows: the push has a large sideways part.']],
      stepFour,
    );
    const stepFour = () => ask(
      'Then why can’t it sail straight into the wind?',
      'The sail just flaps, with nothing to push on',
      [['The centreboard holds the boat back', 'The centreboard stops sliding, not going forward.']],
      () => done(Math.max(1, 3 - mistakes), 3 - Math.min(3, mistakes), 'The whole trick: the sail turns a wind from ahead into a push that is partly forward; the centreboard holds off the sideways part. Too close to the wind and the sail has nothing to work with, so you zig-zag.'),
    );
    stepOne();
  }

  // ---- 3. where to tack ----
  function tackCheck() {
    let round = 0;
    let total = 0;
    const rounds = tackRounds();
    const next = () => {
      const course = rounds[round];
      const buoy = buoyOf(course);
      const leg = tackRun(course).path; // the first tack, carried on
      // nearer the start than this there is not yet speed enough to tack
      const first = Math.max(0, leg.findIndex(([x, y]) => Math.hypot(x, y) > 25));
      let pick = first;
      let run = null;
      let shown = 0;
      prompt.textContent = `Wind ${round + 1} of 3. Drag along your track to where you will tack, so the next leg takes you to the buoy.`;
      say('');
      const view = () => {
        const { w, h: height } = fit(canvas);
        const scale = Math.min((w - 40) / 240, (height - 40) / (course.far + 40));
        const mid = { x: buoy.x / 2, y: buoy.y / 2 };
        return { scale, X: (x) => w / 2 + (x - mid.x) * scale, Y: (y) => height / 2 - (y - mid.y) * scale };
      };
      draw = () => {
        const { g, w, h: height } = sea();
        const { X, Y } = view();
        windArrows(g, w / 2, height / 2, course.from, Math.min(w, height) / 2 - 30);
        const line = (points, dash, width, color) => {
          g.setLineDash(dash);
          g.strokeStyle = color;
          g.lineWidth = width;
          g.beginPath();
          points.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
          g.stroke();
          g.setLineDash([]);
        };
        const dot = (x, y, r, color) => {
          g.fillStyle = color;
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
        };
        line(leg, [5, 6], 2, palette().soft);
        dot(X(buoy.x), Y(buoy.y), 9, '#ff6a2b');
        label(g, 'buoy', X(buoy.x), Y(buoy.y) - 18);
        dot(X(0), Y(0), 7, '#f7f4ec');
        label(g, 'start', X(0), Y(0) + 18);
        if (run) {
          const so = run.path.slice(0, shown);
          line(so, [], 3.5, '#f7f4ec');
          const [bx, by] = so.at(-1) ?? [0, 0];
          dot(X(bx), Y(by), 6, '#f5b301');
        }
        const [px, py] = leg[pick];
        dot(X(px), Y(py), 8, '#0b6e8a');
        label(g, 'tack here', X(px) + (course.side > 0 ? 14 : -14), Y(py), course.side > 0 ? 'left' : 'right');
      };
      grab = (event) => {
        if (run) return;
        const box = canvas.getBoundingClientRect();
        const { X, Y } = view();
        let near = Infinity;
        leg.forEach(([x, y], i) => {
          if (i < first) return;
          const d = Math.hypot(X(x) - (event.clientX - box.left), Y(y) - (event.clientY - box.top));
          if (d < near) { near = d; pick = i; }
        });
        go.disabled = pick === first;
        draw();
      };
      const go = button('Sail it', () => {
        const [px, py] = leg[pick];
        const ang = (course.from + course.side * 43) * RAD;
        run = tackRun(course, px * Math.sin(ang) + py * Math.cos(ang));
        go.disabled = true;
        const step = () => {
          shown = Math.min(run.path.length, shown + 3);
          draw();
          if (shown < run.path.length) return (frame = requestAnimationFrame(step));
          const n = tackStars(run.miss);
          total += n;
          say(n === 3 ? `Fetched it, ${Math.round(run.miss)} m off. ${stars(n)}` : `Missed by ${Math.round(run.miss)} m, ${run.side === 'soon' ? 'passing downwind of it: tack later' : 'passing upwind of it: tack sooner'}. ${stars(n)}`);
          go.remove();
          round++;
          controls.append(round < rounds.length
            ? button('Next wind', next, { class: 'primary' })
            : button('See score', () => done(Math.round(total / 3), total, 'The line from which one tack fetches the buoy is the layline. It sits about 45° either side of the wind, plus a little for sideways slip.'), { class: 'primary' }));
        };
        step();
      }, { class: 'primary' });
      go.disabled = true;
      controls.replaceChildren(go);
      draw();
    };
    next();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!grab) return;
    canvas.setPointerCapture(event.pointerId);
    grab(event);
  });
  canvas.addEventListener('pointermove', (event) => canvas.hasPointerCapture(event.pointerId) && grab?.(event));

  function open(check) {
    cancelAnimationFrame(frame);
    title.textContent = check.name;
    grab = null;
    done = (n, score, lesson) => {
      grab = null;
      prompt.textContent = stars(n);
      say(lesson);
      controls.replaceChildren(button('Again', () => open(check)), button('Done', () => dialog.close(), { class: 'primary' }));
      finish(check.id, n, score);
    };
    if (!dialog.open) dialog.showModal();
    if (check.id === 'check-trim') trimCheck();
    else if (check.id === 'check-why') whyCheck();
    else tackCheck();
  }
  dialog.addEventListener('close', () => cancelAnimationFrame(frame));
  return { open };
}
