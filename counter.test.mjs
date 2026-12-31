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
for (const ex of ['pushup', 'squat', 'lunge']) {
  test(`${ex}: ten reps count as ten`, () => {
    const p = player(ex); p.still(4); assert.equal(p.c.phase, 'counting');
    p.reps(10); p.still(1); assert.equal(p.c.count, 10);
  });
  test(`${ex}: shallow reps do not count, and say so`, () => {
    const p = player(ex); p.still(4); p.reps(3, 0.55); p.still(1);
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
