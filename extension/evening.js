// The evening screens: a two-minute wind-down that earns minutes, and bedtime.
import { WIND, toBed } from './bank.js';
const IN = 4, OUT = 6; // one breath takes ten seconds; the out-breath is the longer one
const LENGTH = WIND * 60, calmer = matchMedia('(prefers-reduced-motion: reduce)');
const wave = x => (1 - Math.cos(x * 2 * Math.PI)) / 2; // 0 to 1 and back

/* ---------- the lamp sinks and fades from 21:00 to 22:00 ---------- */
const STOPS = [ // wall, floor, glow, inner glow, brightness of the lamp, length of the cord
  ['#7d918c', '#a88560', '#f6d596', '#fce9bd', .86, 300], ['#51635f', '#6f5842', '#d9a05c', '#edbd7c', .68, 560], ['#2b3635', '#3a3029', '#46545c', '#46545c', .5, 820]];
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), hex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const between = (a, b, f) => typeof a === 'number' ? a + (b - a) * f : hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * f));
export function light(dusk) {
  const i = dusk < .5 ? 0 : 1, f = Math.min(1, dusk * 2 - i);
  const [wall, floor, glow, inner, dim, cord] = STOPS[i].map((v, k) => between(v, STOPS[i + 1][k], f));
  const c = h => hex(rgb(h).map(v => v * dim)), top = 430 - cord;
  const P = 'M238 846C330 806 430 736 548 714Q788 706 1028 714C1146 736 1246 806 1338 846Q788 864 238 846Z';
  const Q = 'M612 850C584 880 565 925 558 970Q788 984 1018 970C1011 925 992 880 964 850Z';
  const C = 'M714 446Q714 433 728 433H848Q862 433 862 446L864 560Q866 580 872 594H704Q710 580 712 560Z';
  return { wall, floor, lamp: `<svg class="lamp" viewBox="228 ${top} 1120 ${600 + cord}" aria-hidden="true"><defs><clipPath id="la"><path d="${P}"/></clipPath><clipPath id="lb"><path d="${Q}"/></clipPath><clipPath id="lc"><path d="${C}"/></clipPath></defs>
<path d="M788 ${top}V436" stroke="${dusk < 1 ? '#26302f' : '#8b9794'}" stroke-width="9"/><path d="M640 640V716M936 640V716" stroke="${c('#a5794a')}" stroke-width="9"/>
<path d="M458 594H1118C1012 604 960 642 914 718H662C616 642 564 604 458 594Z" fill="${glow}"/><path d="M700 598H876Q864 634 788 634T700 598Z" fill="${inner}"/>
<path d="M713 604L709 716M1004 618Q1022 650 1022 718M572 618Q554 650 554 718" fill="none" stroke="${c('#a5794a')}" stroke-width="9"/><path d="M456 592Q788 584 1120 592Q788 606 456 592Z" fill="${c('#41668a')}"/>
<g clip-path="url(#lc)"><path d="M700 430H880V600H700Z" fill="${c('#2b4864')}"/><path d="M800 430H880V600H800Z" fill="${c('#213a52')}"/></g><path d="M660 966H916L908 1016Q788 1026 668 1016Z" fill="${glow}"/>
<g clip-path="url(#lb)"><path d="M550 840H1030V990H550Z" fill="${c('#6b8fae')}"/><path d="M850 840Q900 900 900 990H1030V840Z" fill="${c('#587c9b')}"/></g>
<g clip-path="url(#la)"><path d="M230 700H1346V870H230Z" fill="${c('#41668a')}"/><path d="M860 700Q1010 770 1050 870H1346V700Z" fill="${c('#365877')}"/></g></svg>` };
}

/* ---------- breathing ---------- */
function breathe(t, on) {
  const at = t % (IN + OUT), inhale = at < IN, part = inhale ? at / IN : (at - IN) / OUT;
  const size = calmer.matches ? .5 : inhale ? wave(part / 2) : 1 - wave(part / 2);
  const words = on ? `<text x="375" y="294" font-size="32">${inhale ? 'Breathe in' : 'Breathe out'}</text><text x="375" y="350" font-size="50">${Math.ceil((inhale ? IN : IN + OUT) - at)}</text>` : `<text x="375" y="311" font-size="30">In ${IN}, out ${OUT}</text>`;
  return `<circle cx="375" cy="300" r="${115 + 135 * size}" fill="#0d1211"/>${words}`;
}

/* ---------- three gentle moves, a third of the time each ---------- */
const MOVES = [['Lean slowly from side to side', 10], ['Rise onto your toes, and down', 6], ['Lift one knee, then the other', 10]]; // seconds per round
const third = t => Math.min(2, Math.floor(t / (LENGTH / 3)));
function stretch(t) {
  const move = third(t), x = calmer.matches ? .25 : t / MOVES[move][1] % 1;
  const p = { sl: [305, 330], sr: [445, 330], hl: [337, 560], hr: [413, 560], kl: [335, 720], kr: [415, 720], al: [333, 880], ar: [417, 880], tl: [306, 905], tr: [444, 905], head: [375, 238] };
  if (move === 0) {
    Object.assign(p, { el: [282, 215], er: [468, 215], wl: [345, 110], wr: [405, 110] });
    const a = Math.sin(x * 2 * Math.PI) * 14 * Math.PI / 180;
    for (const k of ['sl', 'sr', 'el', 'er', 'wl', 'wr', 'head']) { const [u, v] = [p[k][0] - 375, p[k][1] - 560]; p[k] = [375 + u * Math.cos(a) - v * Math.sin(a), 560 + u * Math.sin(a) + v * Math.cos(a)]; }
  } else Object.assign(p, { el: [262, 445], er: [488, 445], wl: [330, 545], wr: [420, 545] });
  if (move === 1) for (const k in p) if (k !== 'tl' && k !== 'tr') p[k] = [p[k][0], p[k][1] - 50 * wave(x)];
  if (move === 2) {
    const s = x < .5 ? 'l' : 'r', up = wave(x * 2 % 1), out = s === 'l' ? -1 : 1;
    p['k' + s] = [p['k' + s][0] + out * 25 * up, 720 - 130 * up]; p['a' + s] = [p['a' + s][0] + out * 12 * up, 880 - 150 * up]; p['t' + s] = [p['t' + s][0] + out * 6 * up, 905 - 135 * up];
  }
  const line = ks => 'M' + ks.split(' ').map(k => p[k].map(v => v.toFixed(1)).join(' ')).join('L');
  const dots = 'sl sr el er wl wr hl hr kl kr al ar'.split(' ').map(k => `${line(k)}h.01`).join('');
  return `<path d="${['wl el sl sr er wr', 'sl hl hr sr', 'hl kl al tl', 'hr kr ar tr'].map(line).join('')}" fill="none" stroke="#f5f5f1" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${p.head[0]}" cy="${p.head[1]}" r="50" fill="#f5f5f1"/><path d="${dots}" stroke="#c1272d" stroke-width="25" stroke-linecap="round"/>`;
}

/* ---------- the screens ---------- */
const LABEL = { breathe: ['Breathe', 'A circle that grows for four seconds as you breathe in and shrinks for six seconds as you breathe out'], stretch: ['Stretch', 'A stick figure that shows the move'], list: ['Clear your head'] };
export function evening({ st, send, mins, win, skip }) {
  const root = document.createElement('main'); root.id = 'night'; document.body.classList.add('night'); document.body.prepend(root);
  const { wall, floor, lamp } = light(st.dusk);
  const clock = () => { // the time left until bed, on every evening screen
    const n = toBed(Date.now()), closed = st.phase === 'bed', p = root.querySelector('#tobed'), say = n > 0 ? `${mins(n)} until bedtime at 22:30` : closed ? '' : 'It’s past 22:30. Time for bed';
    if (p.textContent !== say) p.textContent = say;
    if (closed) { const h = n > 0 ? 'Get ready for bed' : 'It’s bedtime', h1 = root.querySelector('h1'); if (h1.textContent !== h) h1.textContent = document.title = h; }
  };
  setInterval(() => clock(), 1000);
  if (st.phase === 'bed') {
    root.innerHTML = `<section id="bed">${lamp.replace('class="lamp" ', '')}<h1></h1><p id="tobed"></p><p>Your sites open again at 05:00</p><p>Leave your phone outside the bedroom.</p>${st.canExtend ? '<button class="link" id="extend">10 more minutes, once tonight</button>' : ''}</section>`;
    clock();
    root.querySelector('#extend')?.addEventListener('click', () => send('extend').then(() => { if (window.top === window) send('back'); }));
    return () => false;
  }
  document.title = 'Time to wind down';
  root.innerHTML = `<header><div><h1></h1><p id="tobed"></p></div><div id="kinds" role="group" aria-label="Wind-down">${Object.entries(LABEL).map(([k, [n]]) => `<button data-kind="${k}">${n}</button>`).join('')}</div></header>
<section id="scene" style="background:linear-gradient(${wall} 72%,${floor} 72%)">${lamp}<svg class="figure" role="img"></svg><p id="caption" role="status"></p>
<form id="list" hidden><div><p>What do you need to remember tomorrow?</p>${[1, 2, 3].map(n => `<input aria-label="Line ${n}" maxlength="200" autocomplete="off"${n === 1 ? ' placeholder="For example: call the dentist at 9"' : ''}>`).join('')}</div></form></section>
<footer><button class="oak" id="finish">Done for tonight</button><button class="line2" id="wind"></button><button class="link" id="pass">Skip once today</button></footer>`;
  const $ = q => root.querySelector(q), figure = $('.figure'), inputs = [...root.querySelectorAll('input')];
  let kind = st.calm, on = false, t = 0, last = 0, over = false, awake = null;
  const written = () => inputs.map(i => i.value.trim()).filter(Boolean);
  function show() {
    for (const b of $('#kinds').children) { b.setAttribute('aria-pressed', b.dataset.kind === kind); b.disabled = on && b.dataset.kind !== kind; }
    const list = kind === 'list', more = mins(st.minutes).replace(' ', ' more ');
    $('#list').hidden = !list; figure.style.display = list ? 'none' : ''; figure.setAttribute('viewBox', kind === 'stretch' ? '0 0 750 960' : '0 0 750 600'); figure.setAttribute('aria-label', LABEL[kind][1] ?? '');
    $('#finish').hidden = on; $('#pass').hidden = on || !st.canSkip;
    $('#wind').textContent = on ? 'Stop' : list ? `Save, for ${more}` : `Start, for ${more}`; $('#wind').disabled = list && !written().length;
    if (!on) $('h1').textContent = list ? 'Clear your head' : `${mins(WIND)} to wind down`;
    draw();
  }
  function text(el, s) { if (el.textContent !== s) el.textContent = s; }
  function draw() {
    if (kind !== 'list') figure.innerHTML = kind === 'breathe' ? breathe(t, on) : stretch(t);
    text($('#caption'), kind === 'stretch' ? MOVES[third(t)][0] : '');
    const left = Math.ceil(LENGTH - t); if (on) text($('h1'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
  }
  async function reward() { over = true; on = false; awake?.release().catch(() => {}); awake = null; const now = await send('calm'); await win(now); kind = now?.calm ?? kind; over = false; t = 0; inputs.forEach(i => { i.value = ''; }); show(); }
  function frame(now) {
    // Frames stop while the tab is hidden, and a long gap counts as a pause.
    const step = Math.min(.25, Math.max(0, (now - last) / 1000)); last = now;
    if (!over && kind !== 'list') { t += step; if (t >= LENGTH) { t = 0; if (on) { reward(); } } else draw(); }
    requestAnimationFrame(frame);
  }
  $('#kinds').onclick = e => { const k = e.target.dataset.kind; if (!k || k === kind) return; kind = k; t = 0; show(); if (k === 'list') inputs[0].focus(); };
  $('#list').oninput = show;
  $('#list').onsubmit = e => e.preventDefault();
  inputs.forEach((i, n) => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); (inputs[n + 1] ?? $('#wind')).focus(); } }));
  $('#wind').onclick = async () => {
    if (over) return;
    if (kind === 'list') { over = true; if (await send('note', { lines: written() })) await reward(); over = false; return; }
    on = !on; t = 0; show();
    if (on) awake = await navigator.wakeLock?.request('screen').catch(() => null); else { awake?.release().catch(() => {}); awake = null; }
  };
  $('#finish').onclick = () => send('finish');
  $('#pass').onclick = skip;
  clock(); show(); requestAnimationFrame(now => { last = now; frame(now); });
  return () => on || over || written().length > 0; // busy: bedtime waits for this
}
