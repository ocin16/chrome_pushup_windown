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
const at = (h, m = 0, d = 30) => new Date(2026, 11, d, h, m).getTime(), full = (b, t, n = 10) => { for (let i = 0; i < n; i++) k.rep(b, set, t, 'pushup'); };
const see = (b, t) => { k.sync(b, set, t); return k.status(b, set, t); };
test('the day starts at 05:00 with fresh minutes and a new skip; savings are cleared', () => {
  const b = k.newBank(); watch(b, 700, T); k.skip(b, set, T + 8e5); full(b, T + 9e5, 50); assert.ok(b.balance > 3000);
  b.off = b.day; // no evening mode, to see midnight alone
  assert.ok(see(b, at(0, 30, 31)).left > 50); assert.ok(see(b, at(4, 59, 31)).left > 50); assert.equal(see(b, at(4, 59, 31)).canSkip, false);
  const s = see(b, at(5, 0, 31)); assert.equal(s.left, 10); assert.equal(s.canSkip, true); assert.equal(s.off, false);
  assert.equal(k.dayKey(at(4, 59, 31)), '2026-12-30'); assert.equal(k.dayKey(at(5, 0, 31)), '2026-12-31'); assert.equal(k.dayKey(new Date(2027, 0, 1, 2)), '2026-12-31');
});
test('21:00 cuts savings to the setting, and only a wind-down earns minutes', () => {
  const b = k.newBank(); full(b, at(20), 40); assert.equal(see(b, at(20, 59)).left, 50);
  assert.equal(see(b, at(21)).left, 10); full(b, at(21, 1), 20); assert.equal(b.balance, 600); assert.equal(b.days['2026-12-30'].pushup, 60);
  k.calm(b, set, at(21, 1)); assert.equal(b.balance, 600); // nothing due, nothing earned
  const t = watch(b, 600, at(21, 2)); assert.equal(b.locked, true); k.calm(b, set, t); assert.equal(b.locked, false); assert.equal(b.balance, 600); assert.ok(k.status(b, set, t).won);
  const small = k.newBank(); see(small, at(20)); small.balance = 60; assert.equal(see(small, at(21)).left, 1); // less than the setting stays as it is
});
test('a set due at 21:00 can be finished, for the usual minutes', () => {
  const b = k.newBank(); const t = watch(b, 700, at(20, 40)); full(b, t, 9); full(b, at(21, 0), 1);
  assert.equal(b.locked, false); assert.equal(b.balance, 600);
});
test('the skip works in the evening but not after bedtime', () => {
  const b = k.newBank(); let t = watch(b, 700, at(21)); k.skip(b, set, t); assert.equal(b.balance, 600); assert.equal(b.locked, false);
  const c = k.newBank(); assert.equal(see(c, at(22, 30)).canSkip, false); k.skip(c, set, at(22, 30)); assert.equal(c.locked, true);
});
test('sites close at 22:30 until 05:00, with one extension', () => {
  const b = k.newBank(); assert.equal(see(b, at(22, 29)).locked, false); let s = see(b, at(22, 30)); assert.equal(s.locked, true); assert.equal(s.phase, 'bed'); assert.equal(s.dusk, 1);
  full(b, at(22, 31), 30); k.calm(b, set, at(22, 31)); assert.equal(b.locked, true); // nothing else opens them
  k.extend(b, set, at(22, 32)); assert.equal(b.locked, false); assert.equal(see(b, at(22, 33)).left, 10);
  const t = watch(b, 600, at(22, 34)); assert.equal(b.locked, true); k.extend(b, set, t); assert.equal(b.locked, true); assert.equal(k.status(b, set, t).canExtend, false);
  assert.equal(see(b, at(0, 30, 31)).locked, true); assert.equal(see(b, at(4, 59, 31)).locked, true);
  s = see(b, at(5, 0, 31)); assert.equal(s.locked, false); assert.equal(s.left, 10); assert.equal(see(b, at(22, 30, 31)).canExtend, true);
});
test('a computer that wakes late goes straight to bedtime, also after midnight', () => {
  for (const t of [at(23, 30), at(1, 0, 31)]) { const b = k.newBank(); see(b, at(15)); assert.equal(see(b, t).locked, true); }
  const fresh = k.newBank(); assert.equal(see(fresh, at(23)).locked, true);
  const old = { ...k.newBank(), day: '2026-12-30', balance: 3000 }; delete old.phase; delete old.off; delete old.over; delete old.extended; // saved by 1.0.2
  assert.equal(see(old, at(21, 5)).left, 10); assert.equal(see(old, at(22, 30)).locked, true);
});
test('a call at 22:30 is left alone until it ends', () => {
  const b = k.newBank(); see(b, at(21, 50)); k.tick(b, set, at(22, 31), { call: true });
  assert.equal(k.status(b, set, at(22, 31), true).locked, false); assert.equal(k.status(b, set, at(22, 32), false).locked, true);
});
test('done for tonight closes the sites early; in the day it does nothing', () => {
  const b = k.newBank(); k.finish(b, set, at(15)); assert.equal(b.phase, 'day'); k.finish(b, set, at(21, 10));
  assert.equal(b.locked, true); assert.equal(see(b, at(21, 11)).phase, 'bed'); assert.equal(see(b, at(5, 0, 31)).phase, 'day'); assert.equal(see(b, at(21, 0, 31)).phase, 'evening');
});
test('not tonight: only before 21:00, not during a set, and only for one evening', () => {
  const b = k.newBank(); k.tonight(b, set, at(18)); assert.equal(see(b, at(21, 30)).phase, 'day'); assert.equal(see(b, at(23)).locked, false); assert.equal(see(b, at(2, 0, 31)).phase, 'day');
  assert.equal(see(b, at(21, 0, 31)).phase, 'evening');
  const late = k.newBank(); k.tonight(late, set, at(21, 1)); assert.equal(see(late, at(21, 2)).phase, 'evening');
  const twice = k.newBank(); k.tonight(twice, set, at(18)); k.tonight(twice, set, at(18)); assert.equal(see(twice, at(21)).phase, 'evening');
  const due = k.newBank(), t = watch(due, 700, at(18)); k.tonight(due, set, t); assert.equal(due.off, '');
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
  assert.deepEqual(k.clean({ reps: { squat: 500 } }).reps, { pushup: 10, lunge: 10, squat: 100, hipthrust: 15, pullup: 5, row: 15, plank: 30 });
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
test('an extra dot in the address is still the same site', () => {
  assert.ok(k.watched('https://www.youtube.com./watch', ['youtube.com'])); assert.ok(!k.watched('https://youtube.com.evil.io./', ['youtube.com']));
});
test('unknown exercises are ignored', () => {
  for (const kind of ['__proto__', 'constructor', 'toString', 'swim', null]) { const b = k.newBank(); k.rep(b, set, T, kind); assert.equal(b.balance, 0); assert.deepEqual(b.days, {}); }
});
test('every unlock moves on to the next exercise, then starts again with the first', () => {
  const b = k.newBank(), next = () => k.status(b, set, T).next, lock = () => { b.balance = 0; b.locked = true; b.done = 0; };
  k.sync(b, set, T); const seen = [];
  for (let i = 0; i < 8; i++) { lock(); const kind = next(); seen.push(kind); for (let n = 1; n < set.reps[kind]; n++) k.rep(b, set, T, kind); assert.equal(next(), kind); k.rep(b, set, T, kind); assert.equal(b.locked, false); }
  assert.deepEqual(seen, ['pushup', 'lunge', 'squat', 'hipthrust', 'pullup', 'row', 'plank', 'pushup']); assert.equal(next(), 'lunge');
  lock(); full(b, T); assert.equal(next(), 'squat'); // another exercise was chosen: the list still moves one step
  lock(); k.skip(b, set, T); assert.equal(next(), 'squat'); // skipped: it comes back
  for (let i = 0; i < 15; i++) k.rep(b, set, T, 'squat'); assert.equal(next(), 'hipthrust'); // a set in advance counts too
  assert.equal(see(b, at(5, 0, 31)).next, 'hipthrust'); // a new day goes on where the last one stopped
});
test('statistics saved by an older version keep working', () => {
  const b = { ...k.newBank(), day: '2026-12-30', balance: 600, last: 'squat', days: { '2026-12-30': { pushup: 3, lunge: 0, squat: 0, watched: 5, skips: 0 } } }; delete b.turn; delete b.ahead;
  const c = { ...k.newBank(), ...b }; k.rep(c, set, T, 'pullup'); k.rep(c, set, T, 'pullup'); assert.equal(c.days['2026-12-30'].pullup, 2); assert.equal(k.status(c, set, T).next, 'pushup');
});
test('exercises that are off are left out, and at least one stays on', () => {
  const some = k.clean({ off: ['lunge', 'plank', 'pushup', 'swim'] }), b = k.newBank(), seen = []; k.sync(b, some, T);
  for (let i = 0; i < 5; i++) { b.balance = 0; b.locked = true; const kind = k.status(b, some, T).next; seen.push(kind); for (let n = 0; n < some.reps[kind]; n++) k.rep(b, some, T, kind); }
  assert.deepEqual(seen, ['squat', 'hipthrust', 'pullup', 'row', 'squat']); assert.deepEqual(k.status(b, some, T).on, ['squat', 'hipthrust', 'pullup', 'row']);
  assert.deepEqual(k.clean({ off: Object.keys(k.KINDS) }).off, []); assert.deepEqual(k.clean({ off: '<img>' }).off, []); assert.deepEqual(k.clean().off, []);
  assert.equal(k.clean({ reps: { plank: 999 } }).reps.plank, 300);
});
test('minutes until bed at 22:30, also after midnight', () => {
  assert.equal(k.toBed(at(21)), 90); assert.equal(k.toBed(at(22, 29)), 1); assert.equal(k.toBed(at(22, 30)), 0); assert.ok(k.toBed(at(1, 0, 31)) < 0);
});
test('the wind-downs take turns, also from one evening to the next; a skip does not move them', () => {
  const b = k.newBank(), due = t => { see(b, t); b.balance = 0; b.locked = true; return k.status(b, set, t).calm; }, seen = [];
  for (let i = 0; i < 4; i++) { seen.push(due(at(21, i))); k.calm(b, set, at(21, i)); }
  assert.deepEqual(seen, ['breathe', 'stretch', 'list', 'breathe']);
  assert.equal(due(at(21, 10)), 'stretch'); k.skip(b, set, at(21, 10)); assert.equal(due(at(21, 20)), 'stretch');
  assert.equal(due(at(21, 0, 31)), 'stretch');
});
