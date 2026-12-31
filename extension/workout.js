// The push-up screen. Shown over the video when time is up, or in a tab of its own.
const $ = id => document.getElementById(id), send = (type, extra) => chrome.runtime.sendMessage({ type, ...extra });
const NAMES = { pushup: ['push-up', 'push-ups'], lunge: ['lunge', 'lunges'], squat: ['squat', 'squats'] };
const embedded = window.top !== window;
let st = await send('status'), extra = 0; // extra: share of a set done when earning ahead
const due = st.due;
let move = st.last;

const left = () => Math.max(1, Math.ceil((1 - (due ? st.done : extra)) * st.reps[move] - 1e-6));
function show() {
  const n = left();
  $('title').textContent = `${n} ${NAMES[move][+(n !== 1)].replace('-', '\u2011')} ${due ? 'to keep watching' : `for ${st.minutes} minutes`}`;
  $('skip').hidden = !st.due || !st.canSkip;
}
document.addEventListener('fresh', e => { move = e.detail; $('count').dataset.of = left(); show(); });
document.body.dataset.ex = move;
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
  if (due ? st.due : extra < 1 - 1e-6) return;
  if (document.body.dataset.mode === 'live') $('go').onclick(); // camera off
  $('more').textContent = due ? `${st.minutes} more minutes` : `You have ${Math.floor(st.left)} minutes`;
  $('win').hidden = false;
  if (!embedded) setTimeout(() => send('back'), 2800);
});

/* ---------- skipping takes effort on purpose: type the sentence, no pasting ---------- */
const same = s => s.trim().toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').replace(/\.$/, '');
function ready() {
  const typed = same($('typed').value) === same($('phrase').textContent);
  $('really').disabled = !typed;
  $('really').textContent = typed ? 'Skip my set' : 'Type the sentence to skip';
}
function leave() { $('sure').hidden = true; }
$('skip').onclick = () => {
  if (document.body.dataset.mode !== 'demo') $('go').onclick(); // camera off
  $('phrase').textContent = `I choose to skip my ${NAMES[move][1]} today`;
  $('typed').value = ''; ready(); $('sure').hidden = false; $('typed').focus();
};
$('typed').oninput = ready;
for (const t of ['paste', 'drop']) $('typed').addEventListener(t, e => e.preventDefault());
$('stay').onclick = leave;
$('really').onclick = async () => { if ($('really').disabled) return; leave(); await send('skip'); if (!embedded) send('back'); };
