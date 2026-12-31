import test from 'node:test';
import assert from 'node:assert/strict';
import * as k from './extension/bank.js';
const T = new Date(2026, 11, 30, 10).getTime(), set = k.clean({ reps: { pushup: 10, lunge: 20, squat: 15 }, minutes: 10 });
const watch = (b, sec, from, o) => { let t = from; for (let i = 0; i <= sec; i += 5, t += 5000) k.tick(b, set, t, o); return t; };
test('locks after ten minutes of watching and not before', () => {
  const b = k.newBank(); let t = watch(b, 595, T); assert.equal(b.locked, false); k.tick(b, set, t); assert.equal(b.locked, true);
});
test('needs the whole set to unlock, then gives ten minutes', () => {
  const b = k.newBank(), t = watch(b, 700, T);
  for (let i = 0; i < 9; i++) k.rep(b, set, t, 'pushup'); assert.equal(k.status(b, set, t).locked, true);
  k.rep(b, set, t, 'pushup'); const s = k.status(b, set, t); assert.equal(s.locked, false); assert.equal(s.left, 10); assert.ok(s.won);
});
test('points can be saved up before watching', () => {
  const b = k.newBank(); for (let i = 0; i < 20; i++) k.rep(b, set, T, 'pushup');
  assert.equal(b.balance, 1800); const t = watch(b, 1790, T); assert.equal(b.locked, false); watch(b, 15, t); assert.equal(b.locked, true);
});
test('a call neither locks nor spends', () => {
  const b = k.newBank(); watch(b, 1200, T, { call: true }); assert.equal(b.balance, 600);
  const t = watch(b, 700, T + 9e6); assert.equal(b.locked, true);
  assert.equal(k.status(b, set, t, true).locked, false);
});
test('time away is not counted', () => { const b = k.newBank(); k.tick(b, set, T); k.tick(b, set, T + 3e6); assert.equal(b.balance, 600); });
test('one skip a day', () => {
  const b = k.newBank(); let t = watch(b, 700, T); k.skip(b, set, t); assert.equal(b.locked, false);
  t = watch(b, 700, t); k.skip(b, set, t); assert.equal(b.locked, true);
});
test('a new day unlocks, tops up to the free minutes and keeps savings', () => {
  const b = k.newBank(); watch(b, 700, T); k.tick(b, set, T + 864e5); assert.equal(b.locked, false); assert.equal(b.balance, 600);
  b.balance = 5000; k.rollover(b, set, T + 2 * 864e5); assert.equal(b.balance, 5000);
});
test('call detection', () => {
  const meet = { url: 'https://meet.google.com/abc-defg-hij' }, teams = { url: 'https://teams.microsoft.com/v2/' };
  assert.ok(k.inCall(meet, { opened: T }, T + 1000)); assert.ok(!k.inCall(meet, { opened: T }, T + 7e5));
  assert.ok(k.inCall({ ...meet, audible: true }, undefined, T)); assert.ok(!k.inCall({ url: 'https://meet.google.com/landing', audible: true }, undefined, T));
  assert.ok(!k.inCall(teams, { opened: T }, T + 1000)); 
  assert.ok(!k.inCall({ url: 'https://www.youtube.com/', audible: true }, undefined, T));
});
test('site matching', () => {
  assert.equal(k.host('https://www.Twitch.tv/x'), 'twitch.tv'); assert.equal(k.host('hello'), null);
  assert.ok(k.watched('https://m.youtube.com/a', ['youtube.com'])); assert.ok(!k.watched('https://netflix.com.evil.io', ['netflix.com'])); assert.ok(!k.watched('https://max.com', ['x.com']));
});
test('each exercise has its own number of reps, and a set can mix them', () => {
  const fresh = () => { const b = k.newBank(); k.tick(b, set, T); b.balance = 0; b.locked = true; return b; };
  for (const [kind, n] of [['pushup', 10], ['lunge', 20], ['squat', 15]]) {
    const b = fresh(); for (let i = 1; i < n; i++) k.rep(b, set, T, kind); assert.equal(b.locked, true, kind);
    k.rep(b, set, T, kind); assert.equal(b.locked, false, kind); assert.ok(Math.abs(b.balance - 600) < 1e-6);
  }
  const b = fresh(); for (let i = 0; i < 5; i++) k.rep(b, set, T, 'pushup'); for (let i = 0; i < 9; i++) k.rep(b, set, T, 'lunge');
  assert.equal(b.locked, true); k.rep(b, set, T, 'lunge'); assert.equal(b.locked, false);
  assert.deepEqual(k.clean({ reps: { squat: 500 } }).reps, { pushup: 10, lunge: 10, squat: 100 });
});
test('a notification sound is not a call, talking is', () => {
  const chat = { url: 'https://app.slack.com/client' }, on = { ...chat, audible: true };
  let s = k.sound({}, true, T); assert.ok(!k.inCall(on, s, T + 2000)); s = k.sound(s, false, T + 3000); assert.ok(!k.inCall(chat, s, T + 4000));
  for (let i = 1; i < 6; i++) { s = k.sound(s, true, T + i * 18e4); s = k.sound(s, false, T + i * 18e4 + 3000); } // a ping every three minutes
  assert.ok(!k.inCall(chat, s, T + 91e4));
  let c = {}; for (let i = 0; i < 4; i++) { c = k.sound(c, true, T + i * 9000); c = k.sound(c, false, T + i * 9000 + 5000); } // talk with pauses
  assert.ok(k.inCall(chat, c, T + 4e4)); assert.ok(k.inCall(chat, c, T + 15e4)); assert.ok(!k.inCall(chat, c, T + 3e5));
  assert.ok(k.inCall(on, k.sound({}, true, T), T + 16e3));
  const meet = { url: 'https://meet.google.com/abc-defg-hij' }; assert.ok(k.inCall(meet, { off: T }, T + 5e5)); assert.ok(!k.inCall(meet, { off: T }, T + 7e5));
});
