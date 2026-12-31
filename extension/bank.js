// The rules: how points are earned, spent and when sites lock. No browser calls here.
// The balance is watching time, in seconds.
export const DEFAULTS = {
  reps: { pushup: 10, lunge: 10, squat: 15 }, minutes: 10,
  sites: ['youtube.com', 'netflix.com', 'instagram.com', 'facebook.com', 'tiktok.com', 'reddit.com', 'x.com'],
};
export const KINDS = { pushup: 'Push-ups', lunge: 'Lunges', squat: 'Squats' };
const MAX_GAP = 12e3;          // ticks arrive every 5 s; a longer gap means nobody was watching
const CALL_QUIET = 10 * 60e3;  // a meeting room silent for this long is treated as over

export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const clean = s => {
  const num = (v, d, max) => Math.min(max, Math.max(1, Math.round(+v) || d));
  const reps = {};
  for (const k in KINDS) reps[k] = num(s?.reps?.[k], DEFAULTS.reps[k], 100);
  return { reps, minutes: num(s?.minutes, DEFAULTS.minutes, 120), sites: s?.sites ?? DEFAULTS.sites };
};
export const newBank = () => ({ day: '', balance: 0, locked: false, done: 0, last: 'pushup', skipped: '', wonAt: 0, lastTick: 0, days: {} });

const entry = (b, now) => b.days[dayKey(now)] ??= { pushup: 0, lunge: 0, squat: 0, watched: 0, skips: 0 };

// Every new day starts with one free round of minutes; saved points carry over.
export function rollover(b, set, now) {
  if (b.day === dayKey(now)) return;
  b.day = dayKey(now); b.balance = Math.max(b.balance, set.minutes * 60); b.locked = false; b.done = 0;
}
export function tick(b, set, now, { call = false } = {}) {
  rollover(b, set, now);
  const gap = now - b.lastTick; b.lastTick = now;
  if (b.locked || call || gap <= 0 || gap > MAX_GAP) return;
  b.balance -= gap / 1000; entry(b, now).watched += gap / 1000;
  if (b.balance <= 0) { b.balance = 0; b.locked = true; b.done = 0; }
}
export function rep(b, set, now, kind) {
  if (!KINDS[kind]) return;
  rollover(b, set, now);
  entry(b, now)[kind]++; b.balance += set.minutes * 60 / set.reps[kind];
  b.last = kind;
  // done is the share of a set, so a set can mix exercises
  if (b.locked && (b.done += 1 / set.reps[kind]) > 1 - 1e-6) { b.locked = false; b.done = 0; b.wonAt = now; }
}
export function skip(b, set, now) {
  rollover(b, set, now);
  if (!b.locked || b.skipped === b.day) return;
  b.skipped = b.day; b.locked = false; b.done = 0; b.balance = Math.max(b.balance, set.minutes * 60); entry(b, now).skips++;
}
export const status = (b, set, now, call = false) => ({
  locked: b.locked && !call, due: b.locked, left: b.balance / 60, done: b.done, last: b.last,
  won: now - b.wonAt < 4000,
  reps: set.reps, minutes: set.minutes, canSkip: b.skipped !== dayKey(now), call,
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
  try { const h = new URL(/^\w+:\/\//.test(text.trim()) ? text.trim() : 'https://' + text.trim()).hostname.replace(/^www\./, ''); return /^([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(h) ? h : null; } catch { return null; }
}
export const watched = (url, sites) => { const h = host(url ?? ''); return !!h && sites.some(s => h === s || h.endsWith('.' + s)); };
