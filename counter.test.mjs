import test from 'node:test';
import assert from 'node:assert/strict';
import { RepCounter, demoPose } from './counter.js';

// Plays seconds of video at 30 fps with a little tracking noise.
let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
function player(ex) {
  const c = new RepCounter(ex); let t = 1000; const events = [];
  const play = (sec, f, change = x => x) => {
    for (let i = 0; i < sec * 30; i++, t += 1000 / 30) {
      const lm = change(f(i / 30)?.map(p => ({ ...p, x: p.x + rnd() * 0.006, y: p.y + rnd() * 0.006 })));
      const e = c.update(lm, 0.75, t); if (e) events.push(e);
    }
  };
  const reps = (n, max = 1, sec = 2, side = () => 'left') => { for (let k = 0; k < n; k++)
    play(sec, s => demoPose(ex, max * (1 - Math.cos(s / sec * 2 * Math.PI)) / 2, side(k))); };
  const still = sec => play(sec, () => demoPose(ex, 0));
  return { c, play, reps, still, events };
}
for (const ex of ['pushup', 'squat', 'lunge', 'hipthrust', 'pullup', 'row']) {
  test(`${ex}: ten reps count as ten`, () => {
    const p = player(ex); p.still(4); assert.equal(p.c.phase, 'counting');
    p.reps(10); p.still(1); assert.equal(p.c.count, 10);
  });
  test(`${ex}: shallow reps do not count, and say so`, () => {
    const p = player(ex); p.still(4); p.reps(3, ex === 'hipthrust' ? 0.35 : 0.55); p.still(1);
    assert.equal(p.c.count, 0); assert.ok(p.events.includes('shallow'));
  });
  test(`${ex}: standing still counts nothing`, () => {
    const p = player(ex); p.still(30); assert.equal(p.c.count, 0);
  });
  test(`${ex}: moving closer to the camera counts nothing`, () => {
    const p = player(ex); p.still(4);
    p.play(4, s => demoPose(ex, 0).map(q => ({ ...q, x: .5 + (q.x - .5) * (1 + s / 12), y: .5 + (q.y - .5) * (1 + s / 12) })));
    assert.equal(p.c.count, 0);
  });
}
test('lunge: tells left from right', () => {
  const p = player('lunge'); p.still(4); p.reps(6, 1, 2, k => k % 2 ? 'right' : 'left'); p.still(1);
  assert.deepEqual(p.c.reps.map(r => r.side), ['left', 'right', 'left', 'right', 'left', 'right']);
});
test('push-up: standing up does not calibrate or count', () => {
  const p = player('pushup'); p.play(5, () => demoPose('squat', 0)); assert.equal(p.c.phase, 'position');
  p.still(4); p.reps(3); p.play(3, () => demoPose('squat', 0)); assert.equal(p.c.count, 3);
});
test('a short tracking dropout keeps the count', () => {
  const p = player('squat'); p.still(4); p.reps(2); p.play(2, () => undefined); p.still(1); p.reps(2); p.still(1);
  assert.equal(p.c.count, 4);
});
test('tracked: true once every needed point is seen, whatever the position, and steady through flicker', () => {
  const hide = (lm, ...ids) => lm.map((p, i) => ids.includes(i) ? { ...p, visibility: 0.1 } : p);
  for (const [ex, need, spare] of [['pushup', [11, 12, 15, 16], [25, 26, 27, 28]], ['squat', [11, 12, 23, 24, 25, 26], [15, 16]], ['lunge', [11, 12, 23, 24, 25, 26], [15, 16]], ['pullup', [11, 12, 15, 16], [23, 24, 25, 26, 27, 28]]]) {
    const see = (lm, t = 1000) => { const c = new RepCounter(ex); c.update(lm, 0.75, t); return c.tracked; };
    assert.equal(see(demoPose(ex, 0)), true, ex); assert.equal(see(hide(demoPose(ex, 0), ...spare)), true, ex); assert.equal(see(undefined), false);
    for (const i of need) assert.equal(see(hide(demoPose(ex, 0), i)), false, `${ex} ${i}`);
  }
  const c = new RepCounter('pushup'); c.update(demoPose('squat', 0), 0.75, 1000); assert.equal(c.ok, false); assert.equal(c.tracked, true);
  c.update(undefined, 0.75, 1200); assert.equal(c.tracked, true); c.update(undefined, 0.75, 1400); assert.equal(c.tracked, false);
  c.update(demoPose('pushup', 0), 0.75, 1433); assert.equal(c.tracked, true);
});
test('holding still for one second starts the set, and a short stop on the way into position does no harm', () => {
  for (const ex of ['pushup', 'squat', 'lunge', 'hipthrust', 'pullup', 'row']) {
    const p = player(ex); p.still(0.8); assert.equal(p.c.phase, 'position', ex); p.still(0.4); assert.equal(p.c.phase, 'counting', ex);
    const q = player(ex); q.play(1.2, () => demoPose(ex, 0.35)); q.play(0.6, s => demoPose(ex, 0.35 * (1 - s / 0.6))); q.still(1.5); q.reps(10); q.still(1);
    assert.equal(q.c.count, 10, ex);
  }
});
const shift = (lm, ids, dy) => lm.map((p, i) => ids.includes(i) ? { ...p, y: p.y + dy } : p), wave = s => (1 - Math.cos(s * Math.PI)) / 2;
test('pull-up: raising only the hands, standing or jumping does not count', () => {
  const p = player('pullup'); p.still(4); p.play(12, s => shift(demoPose('pullup', 0), [13, 14, 15, 16], 0.24 * wave(s))); assert.equal(p.c.count, 0);
  const q = player('pullup'); q.play(5, () => demoPose('squat', 0)); assert.equal(q.c.phase, 'position'); assert.equal(q.c.hint, 'Take hold of the bar');
  const r = player('pullup'); r.still(4); r.play(12, s => demoPose('pullup', 0).map(l => ({ ...l, y: l.y - 0.1 * wave(s) }))); assert.equal(r.c.count, 0);
});
test('pull-up: letting go of the bar for a rest keeps the count', () => {
  const p = player('pullup'); p.still(2); p.reps(3); p.play(4, () => demoPose('squat', 0)); p.still(2); p.reps(2); p.still(1); assert.equal(p.c.count, 5);
});
test('hip thrust: works from both sides and with the far side hidden; standing or sitting does not count', () => {
  for (const flip of [false, true]) {
    const p = player('hipthrust'), view = lm => lm.map((l, i) => ({ ...l, x: flip ? 1 - l.x : l.x, visibility: i % 2 ? l.visibility : 0.1 }));
    p.play(2, () => view(demoPose('hipthrust', 0))); for (let k = 0; k < 10; k++) p.play(2, s => view(demoPose('hipthrust', wave(s)))); p.play(1, () => view(demoPose('hipthrust', 0))); assert.equal(p.c.count, 10);
  }
  const q = player('hipthrust'); q.play(3, () => demoPose('squat', 0)); for (let k = 0; k < 5; k++) q.play(2, s => demoPose('squat', wave(s))); assert.equal(q.c.count, 0); assert.equal(q.c.phase, 'position');
});
test('pull-up: hands hidden behind the head at the top still count', () => {
  const p = player('pullup'); p.still(2); for (let k = 0; k < 5; k++) p.play(3, s => { const d = (1 - Math.cos(s / 3 * 2 * Math.PI)) / 2; return demoPose('pullup', d).map((l, i) => d > 0.5 && (i === 15 || i === 16) ? { ...l, visibility: 0.2 } : l); });
  p.still(1); assert.equal(p.c.count, 5);
});
const flip = lm => lm.map(p => ({ ...p, x: 1 - p.x }));
test('band row: works facing either way; standing does not count', () => {
  const p = player('row'); p.play(2, () => flip(demoPose('row', 0))); for (let k = 0; k < 10; k++) p.play(2, s => flip(demoPose('row', wave(s)))); p.play(1, () => flip(demoPose('row', 0))); assert.equal(p.c.count, 10);
  const q = player('row'); q.play(3, () => demoPose('squat', 0)); assert.equal(q.c.phase, 'position'); assert.equal(q.c.hint, 'Sit with your side to the camera');
});
test('plank: every second held counts, from either side and at any frame rate', () => {
  for (const turn of [x => x, flip]) { const p = player('plank'); p.play(31.3, () => turn(demoPose('plank', 0))); assert.equal(p.c.count, 30); }
  const c = new RepCounter('plank'); for (let t = 0; t <= 11400; t += 300) c.update(demoPose('plank', 0), 0.75, t); assert.equal(c.count, 10);
});
test('plank: hips too low or too high, lying flat and standing do not count; a rest pauses the time', () => {
  const hips = dy => demoPose('plank', 0).map((l, i) => i === 23 || i === 24 ? { ...l, y: l.y + dy } : l), flat = demoPose('plank', 0).map((l, i) => i < 25 ? { ...l, y: 0.73 } : l);
  for (const [pose, hint] of [[hips(0.13), 'Lift your hips'], [hips(-0.1), 'Lower your hips'], [flat, 'Get into a plank'], [demoPose('squat', 0), 'Get into a plank']]) {
    const p = player('plank'); p.play(5, () => pose); assert.equal(p.c.count, 0, hint); assert.equal(p.c.hint, hint);
  }
  const p = player('plank'); p.play(6.2, () => demoPose('plank', 0)); p.play(10, () => hips(0.13)); p.play(5.2, () => demoPose('plank', 0)); assert.equal(p.c.count, 10);
});
