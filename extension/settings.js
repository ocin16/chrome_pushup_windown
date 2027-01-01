import { KINDS, MOST, WIND, clean, dayKey, dayStart, host } from './bank.js';
const $ = id => document.getElementById(id), send = type => chrome.runtime.sendMessage({ type });
let days = {}, set = clean();

/* ---------- statistics ---------- */
const week = off => Array.from({ length: 7 }, (_, i) => {
  const d = dayStart(Date.now()); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7 - off * 7 + i);
  const e = days[dayKey(d)] ?? {};
  return { name: d.toLocaleDateString('en-GB', { weekday: 'short' }), today: dayKey(d) === dayKey(Date.now()),
    r: Object.keys(KINDS).reduce((s, k) => s + (k !== 'plank' && Number(e[k]) || 0), 0), p: Number(e.plank) || 0, w: Math.round((Number(e.watched) || 0) / 60) };
});
function draw() {
  const a = week(0), b = week(1);
  const held = a.reduce((s, d) => s + d.p, 0);
  $('p-sum').textContent = held ? `Plank: ${held < 60 ? `${held} seconds` : `${Math.floor(held / 60)} min ${held % 60} s`}` : '';
  for (const k of ['r', 'w']) {
    const sum = x => x.reduce((s, d) => s + d[k], 0), now = sum(a), then = sum(b), max = Math.max(1, ...a.map(d => d[k]));
    $(k + '-sum').textContent = now; $(k + '-cmp').textContent = then ? `Last week: ${then}` : '';
    $(k).innerHTML = a.map(d => `<div><span>${d[k] || ''}</span><i style="height:${d[k] / max * 134}px"></i><b class="${d.today ? 'today' : ''}">${d.name}</b></div>`).join('');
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
  $('rule').textContent = `Every ${set.minutes === 1 ? 'minute' : set.minutes + ' minutes'}: one set. ${set.off.length < Object.keys(KINDS).length - 1 ? 'The exercises take turns.' : 'Always the same exercise.'}`;
  $('wind').textContent = `From 21:00: wind down for ${WIND} minutes, every ${set.minutes === 1 ? 'minute' : set.minutes + ' minutes'}`;
}
$('moves').innerHTML = Object.entries(KINDS).map(([k, name]) => `<div class="line" id="line-${k}"><button type="button" class="switch" role="switch" data-kind="${k}" aria-label="${name.split(',')[0]}"></button><span class="name">${name}</span>
  <span class="step"><button type="button" data-for="${k}" data-by="-${k === 'plank' ? 5 : 1}" aria-label="Less, ${name}">−</button><input id="${k}" type="number" min="1" max="${MOST[k] ?? 100}" aria-label="Reps, ${name}"><button type="button" data-for="${k}" data-by="${k === 'plank' ? 5 : 1}" aria-label="More, ${name}">+</button></span></div>`).join('');
const read = k => k === 'minutes' ? set.minutes : set.reps[k];
function put(k, v) {
  set = clean(k === 'minutes' ? { ...set, minutes: v } : { ...set, reps: { ...set.reps, [k]: v } });
  fill(); save();
}
function fill() {
  for (const k of ['minutes', ...Object.keys(KINDS)]) $(k).value = read(k);
  for (const k in KINDS) {
    const on = !set.off.includes(k), line = $('line-' + k);
    line.classList.toggle('out', !on); line.querySelector('.switch').setAttribute('aria-checked', on);
    line.querySelectorAll('.step *').forEach(e => { e.disabled = !on; });
  }
  $('sites').replaceChildren(...[...new Set([...clean().sites, ...extra, ...set.sites])].map(s => {
    const b = document.createElement('button'), on = set.sites.includes(s);
    b.type = 'button'; b.textContent = s; b.setAttribute('aria-pressed', on);
    b.onclick = () => { extra.add(s); set.sites = on ? set.sites.filter(x => x !== s) : [...set.sites, s]; fill(); save(); };
    return b;
  }));
}
for (const k of ['minutes', ...Object.keys(KINDS)]) $(k).onchange = () => put(k, $(k).value);
$('moves').addEventListener('click', e => {
  const k = e.target.closest('.switch')?.dataset.kind; if (!k) return;
  const off = set.off.includes(k) ? set.off.filter(x => x !== k) : [...set.off, k];
  if (off.length === Object.keys(KINDS).length) return say('Keep at least one exercise on');
  set = clean({ ...set, off }); fill(); save();
});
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
$('off').onclick = async () => { await send('tonight'); refresh(); };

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
// What was written in "Clear your head": shown until the next evening.
function remember(notes, st) {
  const today = dayKey(Date.now()), d = dayStart(Date.now()); d.setDate(d.getDate() - 1);
  const fresh = notes?.day === today || notes?.day === dayKey(d.setHours(12)) && st.phase === 'day' && st.early;
  $('notes').hidden = !fresh; if (!fresh) return;
  $('notes-h').textContent = notes.day === today ? 'For tomorrow' : 'For today';
  $('notes-l').replaceChildren(...notes.lines.map(l => { const li = document.createElement('li'); li.textContent = l; return li; }));
}
let seen = '';
const key = b => `${b?.phase} ${b?.locked} ${b?.day}`;
async function refresh() {
  const st = await send('status'), m = Math.ceil(st.left), night = st.phase !== 'day';
  $('fields').disabled = st.due || night; $('frozen').hidden = !st.due && !night;
  $('frozen').textContent = night ? 'Settings open again at 05:00.' : 'Settings open again when you have done your set.';
  $('left').textContent = st.due ? { day: 'Time to move', evening: 'Time to wind down', bed: 'The websites have gone to bed' }[st.phase] : `${m} minute${m === 1 ? '' : 's'} left to watch`;
  $('earn').hidden = night;
  $('off-text').textContent = st.off ? 'Evening mode is off tonight' : 'Need a late evening?';
  $('off').textContent = st.off ? 'Turn it on again' : 'Not tonight'; $('off').parentElement.hidden = !st.early && !st.off; $('off').hidden = !st.early;
  const { bank, notes } = await chrome.storage.local.get(['bank', 'notes']);
  seen = key(bank); days = bank?.days ?? {}; draw(); remember(notes, st); camera();
}
chrome.storage.onChanged.addListener(c => { if (c.notes || c.bank && key(c.bank.newValue) !== seen) refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
set = clean((await chrome.storage.local.get('settings')).settings); fill(); rule(); await refresh();
