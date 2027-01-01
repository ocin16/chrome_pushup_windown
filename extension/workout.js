// The lock screen. Exercise in the day, the evening screens from 21:00.
// Shown over the video when time is up, or in a tab of its own.
import { clean, watched } from './bank.js';
const $ = id => document.getElementById(id), send = (type, extra) => chrome.runtime.sendMessage({ type, ...extra });
const NAMES = { pushup: ['push-up', 'push-ups'], lunge: ['lunge', 'lunges'], squat: ['squat', 'squats'], hipthrust: ['hip thrust', 'hip thrusts'], pullup: ['pull-up', 'pull-ups'],
  row: ['seated band row', 'seated band rows'], plank: ['second of plank', 'seconds of plank', 'plank'] };
const mins = n => `${n} minute${n === 1 ? '' : 's'}`, wait = ms => new Promise(r => setTimeout(r, ms));
const embedded = window.top !== window;
let st = await send('status');
// Another website could put this page in a frame and trick you into starting the camera.
// So in a frame it only works directly on a chosen site, while a set or wind-down is due.
if (embedded) {
  const { sites } = clean((await chrome.storage.local.get('settings')).settings), above = location.ancestorOrigins;
  if (above.length !== 1 || !watched(above[0], sites) || !st?.due) { document.body.replaceChildren(); await new Promise(() => {}); }
}
let extra = 0; // extra: share of a set done when earning ahead
const due = st.due, night = st.phase !== 'day';
let move = st.next, busy = () => false;

// Snow and paper in the colours of the room. In the evening the slope stays quiet.
function confetti() {
  $('snow').replaceChildren(...Array.from({ length: 44 }, (_, i) => {
    const s = document.createElement('i'), r = Math.random;
    s.className = ['flake', 'flake', 'red', 'gold', 'blue'][i % 5];
    s.style.cssText = `left:${r() * 100}%;--d:${(r() * 1.3).toFixed(2)}s;--t:${(1.8 + r() * 1.6).toFixed(2)}s;--x:${Math.round(r() * 160 - 80)}px;--s:${(0.6 + r() * 0.8).toFixed(2)}`;
    return s;
  }));
}
async function win(now) {
  st = now ?? st;
  $('more').textContent = st.phase === 'bed' ? 'Now the websites go to bed' : due ? `${mins(st.minutes).replace(' ', ' more ')}` : `You have ${mins(Math.floor(st.left))}`;
  if (!night) { confetti(); document.dispatchEvent(new Event('won')); }
  $('win').hidden = false; await wait(3400);
  if (st.phase === 'bed') location.reload(); else if (!embedded) send('back');
}

/* ---------- skipping takes effort on purpose: type the sentence, no pasting ---------- */
const same = s => s.trim().toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').replace(/\.$/, '');
function ready() {
  const typed = same($('typed').value) === same($('phrase').textContent);
  $('really').disabled = !typed;
  $('really').textContent = typed ? `Skip my ${night ? 'wind-down' : 'set'}` : 'Type the sentence to skip';
}
function leave() { $('sure').hidden = true; }
function skip() {
  $('phrase').textContent = `I choose to skip my ${night ? 'wind-down' : NAMES[move][2] ?? NAMES[move][1]} today`;
  $('stay').textContent = night ? 'No, I’ll wind down' : 'No, I’ll do my set';
  $('typed').value = ''; ready(); $('sure').hidden = false; $('typed').focus();
}
$('typed').oninput = ready;
for (const t of ['paste', 'drop']) $('typed').addEventListener(t, e => e.preventDefault());
$('stay').onclick = leave;
$('really').onclick = async () => { if ($('really').disabled) return; leave(); await send('skip'); if (!embedded) send('back'); };

/* ---------- the exercise screen ---------- */
async function exercise() {
  const left = () => Math.max(1, Math.ceil((1 - (due ? st.done : extra)) * st.reps[move] - 1e-6));
  function show() {
    const n = left();
    $('title').textContent = `${n} ${NAMES[move][+(n !== 1)].replace('-', '\u2011')} ${due ? 'to keep watching' : `for ${mins(st.minutes)}`}`;
    $('skip').hidden = !st.due || !st.canSkip;
  }
  document.addEventListener('fresh', e => { move = e.detail; $('count').dataset.of = left(); show(); });
  document.body.dataset.ex = move; document.body.dataset.list = st.on.join(' ');
  busy = () => document.body.dataset.mode !== 'demo' || !$('win').hidden;
  show(); if (embedded) send('ready');
  await import('./app.js');

  // The camera needs a tab of its own until it is allowed once, or where the site blocks it.
  $('go').addEventListener('click', async e => {
    if (!embedded || document.body.dataset.mode !== 'demo') return;
    e.stopImmediatePropagation();
    const free = document.featurePolicy?.allowsFeature('camera') ?? true;
    const state = await navigator.permissions.query({ name: 'camera' }).then(p => p.state, () => 'prompt');
    if (free && state === 'granted') $('go').onclick(); else send('workout');
  }, true);

  document.addEventListener('rep', async e => {
    extra += 1 / st.reps[e.detail]; st = await send('rep', { kind: e.detail }); show();
    if (due ? st.due && !st.won : extra < 1 - 1e-6) return;
    if (document.body.dataset.mode === 'live') $('go').onclick(); // camera off
    win();
  });
  $('skip').onclick = () => {
    if (document.body.dataset.mode !== 'demo') $('go').onclick(); // camera off
    skip();
  };
}

/* ---------- day turns to evening, evening to bedtime ---------- */
const shown = st.phase;
let phase = shown;
chrome.storage.onChanged.addListener(c => { phase = c.bank?.newValue?.phase ?? phase; });
setInterval(() => { if (phase !== shown && !busy()) location.reload(); }, 1000); // never in the middle of something

if (night && !due && !embedded) location.replace('settings.html'); // nothing to do here, and no saving up in the evening
else if (night) { busy = (await import('./evening.js')).evening({ st, send, mins, win, skip }); if (embedded) send('ready'); }
else await exercise();
