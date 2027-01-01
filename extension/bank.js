// The rules: how points are earned, spent and when sites lock. No browser calls here.
// The balance is watching time, in seconds.
export const DEFAULTS = {
  reps: { pushup: 10, lunge: 10, squat: 15, hipthrust: 15, pullup: 5, row: 15, plank: 30 }, minutes: 10,
  sites: ['youtube.com', 'netflix.com', 'instagram.com', 'facebook.com', 'tiktok.com', 'reddit.com', 'x.com'],
};
export const KINDS = { pushup: 'Push-ups', lunge: 'Lunges', squat: 'Squats', hipthrust: 'Hip thrusts', pullup: 'Pull-ups', row: 'Seated band rows', plank: 'Plank, seconds' };
export const MOST = { plank: 300 }; // the most you can set; 100 for the others
const ORDER = Object.keys(KINDS); // every finished set moves on to the next exercise that is on, then back to the first
const nextUp = (b, set) => { for (let i = 0; i < ORDER.length; i++) { const k = (b.turn + i) % ORDER.length; if (!set.off.includes(ORDER[k])) return k; } return 0; };
const moveOn = (b, set) => { b.turn = (nextUp(b, set) + 1) % ORDER.length; };
const MAX_GAP = 12e3;          // ticks arrive every 5 s; a longer gap means nobody was watching
const CALL_QUIET = 10 * 60e3;  // a meeting room silent for this long is treated as over

const MORNING = 5, EVENING = 21, BED = 22.5; // hours (22.5 is 22:30) on this computer's clock
const EXTRA = 10;              // minutes in the one extension after bedtime
const CALM = ['breathe', 'stretch', 'list']; // the wind-downs take turns, like the exercises
export const WIND = 2;         // minutes per wind-down

// Minutes until the websites go to bed, at 22:30. Below zero after that, until 05:00.
export const toBed = t => { const d = dayStart(t); d.setHours(0, BED * 60, 0, 0); return Math.ceil((d - t) / 60e3); };
// A day runs from 05:00 to 05:00, so watching after midnight belongs to the evening before.
export const dayStart = t => { const d = new Date(t); if (d.getHours() < MORNING) d.setDate(d.getDate() - 1); return d; };
export const dayKey = t => { const d = dayStart(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const clean = s => {
  const num = (v, d, max) => Math.min(max, Math.max(1, Math.round(+v) || d));
  const reps = {};
  for (const k in KINDS) reps[k] = num(s?.reps?.[k], DEFAULTS.reps[k], MOST[k] ?? 100);
  const off = Object.keys(KINDS).filter(k => Array.isArray(s?.off) && s.off.includes(k)); // exercises switched off, never all
  return { reps, off: off.length < ORDER.length ? off : [], minutes: num(s?.minutes, DEFAULTS.minutes, 120), sites: s?.sites ?? DEFAULTS.sites };
};
export const newBank = () => ({ day: '', balance: 0, locked: false, done: 0, turn: 0, ahead: 0, calms: 0, skipped: '', off: '', over: '', extended: '', phase: 'day', wonAt: 0, lastTick: 0, days: {} });

const entry = (b, now) => b.days[dayKey(now)] ??= { watched: 0, skips: 0 };

// day: exercise. evening: wind down. bed: the sites are closed.
export function phase(b, now) {
  const h = new Date(now).getHours(), day = dayKey(now);
  if (b.off === day) return 'day';
  if (toBed(now) <= 0 || b.over === day) return 'bed';
  return h >= EVENING ? 'evening' : 'day';
}
// Brings the bank up to the present: a new day starts afresh, and the evening and bedtime set in.
export function sync(b, set, now) {
  const free = set.minutes * 60;
  if (b.day !== dayKey(now)) Object.assign(b, { day: dayKey(now), balance: free, locked: false, done: 0, phase: 'day' });
  const p = phase(b, now);
  if (p === b.phase) return;
  b.phase = p;
  if (p === 'evening') b.balance = Math.min(b.balance, free);
  if (p === 'bed') { b.balance = 0; b.locked = true; }
}
export function tick(b, set, now, { call = false } = {}) {
  sync(b, set, now);
  const gap = now - b.lastTick; b.lastTick = now;
  if (b.locked || call || gap <= 0 || gap > MAX_GAP) return;
  b.balance -= gap / 1000; entry(b, now).watched += gap / 1000;
  if (b.balance <= 0) { b.balance = 0; b.locked = true; b.done = 0; }
}
export function rep(b, set, now, kind) {
  if (!Object.hasOwn(KINDS, kind)) return;
  sync(b, set, now);
  const e = entry(b, now), share = 1 / set.reps[kind]; e[kind] = (e[kind] ?? 0) + 1;
  // Saving up is for the day. In the evening a set that was already due can still be finished.
  if (b.phase === 'day') b.balance += set.minutes * 60 * share;
  if (!b.locked && (b.ahead += share) > 1 - 1e-6) { b.ahead = 0; moveOn(b, set); }
  // done is the share of a set, so a set can mix exercises
  if (!b.locked || (b.done += share) <= 1 - 1e-6) return;
  b.done = 0; b.wonAt = now;
  if (b.phase === 'evening') b.balance = set.minutes * 60;
  if (b.phase !== 'bed') b.locked = false;
  moveOn(b, set);
}
// A finished wind-down.
export function calm(b, set, now) {
  sync(b, set, now);
  if (b.phase !== 'evening' || !b.locked) return;
  b.locked = false; b.done = 0; b.balance = set.minutes * 60; b.wonAt = now;
  b.calms = (b.calms + 1) % CALM.length;
}
// "Done for tonight": bedtime starts now.
export function finish(b, set, now) {
  sync(b, set, now);
  if (b.phase === 'evening') { b.over = b.day; sync(b, set, now); }
}
// Ten more minutes after bedtime, once a night.
export function extend(b, set, now) {
  sync(b, set, now);
  if (b.phase !== 'bed' || !b.locked || b.extended === b.day) return;
  b.extended = b.day; b.locked = false; b.balance = EXTRA * 60;
}
// "Not tonight" can only be chosen before the evening starts, and never to get out of a set.
const early = now => { const h = new Date(now).getHours(); return h >= MORNING && h < EVENING; };
export function tonight(b, set, now) {
  sync(b, set, now);
  if (early(now) && !b.locked) b.off = b.off === b.day ? '' : b.day;
}
export function skip(b, set, now) {
  sync(b, set, now);
  if (!b.locked || b.phase === 'bed' || b.skipped === b.day) return;
  b.skipped = b.day; b.locked = false; b.done = 0; b.balance = Math.max(b.balance, set.minutes * 60); entry(b, now).skips++;
}
export const status = (b, set, now, call = false) => ({
  locked: b.locked && !call, due: b.locked, left: b.balance / 60, done: b.done, next: ORDER[nextUp(b, set)], calm: CALM[b.calms] ?? CALM[0], on: ORDER.filter(k => !set.off.includes(k)),
  won: now - b.wonAt < 4000,
  reps: set.reps, minutes: set.minutes, canSkip: b.phase !== 'bed' && b.skipped !== dayKey(now), call,
  phase: b.phase, canExtend: b.extended !== dayKey(now), off: b.off === dayKey(now), early: early(now),
  dusk: b.phase === 'bed' ? 1 : b.phase === 'evening' ? 1 - toBed(now) / ((BED - EVENING) * 60) : 0, // how far the lamp has sunk
});

const ROOM = [/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}/, /^https:\/\/([\w-]+\.)*zoom\.us\/wc\//, /^https:\/\/meet\.jit\.si\/./, /^https:\/\/whereby\.com\/./];
const CHAT = /^https:\/\/(teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft|app\.slack\.com|discord\.com|web\.whatsapp\.com|www\.messenger\.com|([\w-]+\.)*webex\.com)\//;
export const callSite = url => ROOM.some(r => r.test(url ?? '')) || CHAT.test(url ?? '');
// Chat apps also make short notification sounds. Only TALK of sound, with pauses
// under two minutes, counts as a call there. A meeting room counts as one at once.
const TALK = 15e3, PAUSE = 2 * 60e3, CHAT_QUIET = 3 * 60e3;
// seen: what is remembered for a call tab { opened, on, off, sum, heard }
export function sound(seen = {}, audible, now) {
  if (audible) return seen.on ? seen : { ...seen, on: now, sum: now - (seen.off ?? 0) < PAUSE ? seen.sum ?? 0 : 0 };
  if (!seen.on) return seen;
  const sum = (seen.sum ?? 0) + now - seen.on;
  return { ...seen, on: 0, off: now, sum, ...(sum >= TALK && { heard: now }) };
}
export function inCall(tab, seen, now) {
  if (!callSite(tab.url)) return false;
  if (CHAT.test(tab.url)) return (tab.audible && !!seen?.on && (seen.sum ?? 0) + now - seen.on >= TALK) || now - (seen?.heard ?? 0) < CHAT_QUIET;
  return !!tab.audible || now - Math.max(seen?.off ?? 0, seen?.opened ?? 0) < CALL_QUIET;
}
export function host(text) {
  try { const h = new URL(/^\w+:\/\//.test(text.trim()) ? text.trim() : 'https://' + text.trim()).hostname.replace(/^www\./, '').replace(/\.$/, ''); return /^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(h) ? h : null; } catch { return null; }
}
export const watched = (url, sites) => { const h = host(url ?? ''); return !!h && sites.some(s => h === s || h.endsWith('.' + s)); };
