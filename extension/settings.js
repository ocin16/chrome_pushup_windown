import { KINDS, clean, dayKey, host } from './bank.js';
const $ = id => document.getElementById(id), send = type => chrome.runtime.sendMessage({ type });
let days = {}, set = clean();

/* ---------- statistics ---------- */
const week = off => Array.from({ length: 7 }, (_, i) => {
  const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7 - off * 7 + i);
  const e = days[dayKey(d)] ?? {};
  return { name: d.toLocaleDateString('en-GB', { weekday: 'short' }), today: dayKey(d) === dayKey(Date.now()),
    r: Object.keys(KINDS).reduce((s, k) => s + (e[k] ?? 0), 0), w: Math.round((e.watched ?? 0) / 60) };
});
function draw() {
  const a = week(0), b = week(1);
  for (const k of ['r', 'w']) {
    const sum = x => x.reduce((s, d) => s + d[k], 0), now = sum(a), then = sum(b), max = Math.max(1, ...a.map(d => d[k]));
    $(k + '-sum').textContent = now; $(k + '-cmp').textContent = then ? `Last week: ${then}` : '';
    $(k).innerHTML = a.map(d => `<div><span>${d[k] || ''}</span><i style="height:${d[k] / max * 100}%"></i><b class="${d.today ? 'today' : ''}">${d.name}</b></div>`).join('');
  }
}

/* ---------- settings: saved as you change them ---------- */
let timer, applying;
const extra = new Set(); // sites switched off during this visit stay in view
function say(text) { $('saved').textContent = text; clearTimeout(timer); timer = setTimeout(() => { $('saved').textContent = ''; }, 4000); }
async function save() {
  rule(); await chrome.storage.local.set({ settings: set });
  clearTimeout(applying); applying = setTimeout(async () => { await send('settings'); say('Saved'); }, 300);
}
function rule() {
  const a = Object.entries(KINDS).map(([k, v]) => `${set.reps[k]} ${set.reps[k] === 1 ? v.toLowerCase().slice(0, -1) : v.toLowerCase()}`);
  $('rule').textContent = `Every ${set.minutes === 1 ? 'minute' : set.minutes + ' minutes'}: ${a[0]}, ${a[1]} or ${a[2]}`;
}
$('moves').innerHTML = Object.entries(KINDS).map(([k, name]) => `<div class="line"><span class="name">${name}</span>
  <span class="step"><button type="button" data-for="${k}" data-by="-1" aria-label="One less, ${name}">−</button><input id="${k}" type="number" min="1" max="100" aria-label="Reps, ${name}"><button type="button" data-for="${k}" data-by="1" aria-label="One more, ${name}">+</button></span></div>`).join('');
const read = k => k === 'minutes' ? set.minutes : set.reps[k];
function put(k, v) {
  set = clean(k === 'minutes' ? { ...set, minutes: v } : { ...set, reps: { ...set.reps, [k]: v } });
  fill(); save();
}
function fill() {
  for (const k of ['minutes', ...Object.keys(KINDS)]) $(k).value = read(k);
  $('sites').replaceChildren(...[...new Set([...clean().sites, ...extra, ...set.sites])].map(s => {
    const b = document.createElement('button'), on = set.sites.includes(s);
    b.type = 'button'; b.textContent = s; b.setAttribute('aria-pressed', on);
    b.onclick = () => { extra.add(s); set.sites = on ? set.sites.filter(x => x !== s) : [...set.sites, s]; fill(); save(); };
    return b;
  }));
}
for (const k of ['minutes', ...Object.keys(KINDS)]) $(k).onchange = () => put(k, $(k).value);
// Plus and minus: one click is one step, holding keeps going.
let hold;
const step = b => { const by = +b.dataset.by, now = read(b.dataset.for); put(b.dataset.for, Math.max(1, by === 1 || by === -1 ? now + by : by > 0 ? (Math.floor(now / by) + 1) * by : (Math.ceil(now / -by) - 1) * -by)); };
const release = () => { clearTimeout(hold); clearInterval(hold); };
document.addEventListener('pointerdown', e => {
  const b = e.target.closest?.('[data-by]'); if (!b || b.matches(':disabled')) return;
  release(); hold = setTimeout(() => { b.dataset.held = 1; hold = setInterval(() => step(b), 110); }, 450);
});
for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, release);
document.addEventListener('click', e => { const b = e.target.closest?.('[data-by]'); if (!b) return; if (b.dataset.held) delete b.dataset.held; else step(b); });
$('add').onclick = async () => {
  const h = host($('site').value);
  if (!h) return say('Write the address like twitch.tv');
  if (set.sites.includes(h)) return say(`${h} is already on`);
  if (!await chrome.permissions.request({ origins: [`*://*.${h}/*`] })) return say(`${h} was not added, because access was not allowed`);
  set.sites = [...set.sites, h]; $('site').value = ''; fill(); save();
};
$('settings').onsubmit = e => { e.preventDefault(); if (document.activeElement === $('site')) $('add').click(); };
$('earn').onclick = () => send('workout');

/* ---------- camera and status ---------- */
async function camera() {
  const state = await navigator.permissions.query({ name: 'camera' }).then(p => p.state, () => 'granted');
  $('camera').hidden = state === 'granted';
}
$('allow').onclick = async () => {
  try { (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach(t => t.stop()); }
  catch { say('The camera is blocked. Allow it from the icon in the address bar.'); }
  camera();
};
async function refresh() {
  const st = await send('status'), m = Math.ceil(st.left); $('fields').disabled = st.due; $('frozen').hidden = !st.due;
  $('left').textContent = st.due ? 'Time to move' : `${m} minute${m === 1 ? '' : 's'} left to watch`;
  days = (await chrome.storage.local.get('bank')).bank?.days ?? {}; draw(); camera();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
set = clean((await chrome.storage.local.get('settings')).settings); fill(); rule(); await refresh();
