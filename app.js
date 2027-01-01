import { EXERCISES, HOLD_MS, RepCounter, demoPose, measure } from './counter.js';

const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('reps.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('reps.' + k, JSON.stringify(v)); } catch {} },
};
const BONES = [[11,12],[11,23],[12,24],[23,24],[11,13],[13,15],[12,14],[14,16],[23,25],[25,27],[24,26],[26,28]];
const JOINTS = [11,12,13,14,15,16,23,24,25,26,27,28];

const video = $('video'), canvas = $('view'), ctx = canvas.getContext('2d');
const only = document.body.dataset.ex; // set by the extension: the exercise to start with
const list = document.body.dataset.list?.split(' ') ?? Object.keys(EXERCISES); // the exercises switched on
const amount = n => `${n} ${EXERCISES[ex].hold ? 'seconds of plank' : EXERCISES[ex].name.toLowerCase()}`;
let ex = only || store.get('ex', 'pushup'), sets = store.get('sets', []);
if (!EXERCISES[ex]) ex = 'pushup';
let mode = 'demo';            // demo | loading | live
let message = EXERCISES[ex].tip ?? '', mirrored = true, stream = null, landmarker = null, landmarks = null, lastFrame = -1, run = 0;
let counter, demoStart, lastTick = 0, lock = null, audio;

/* ---------- controls: three exercises and one button ---------- */
$('tabs').innerHTML = list.map(k => `<button data-ex="${k}">${EXERCISES[k].name}</button>`).join('');
$('tabs').onclick = e => {
  const k = e.target.dataset.ex; if (!k || k === ex) return;
  saveSet(); ex = k; store.set('ex', k); if (mode === 'demo') message = EXERCISES[k].tip ?? ''; fresh();
};
$('go').onclick = () => {
  if (mode === 'demo') return start();
  const n = saveSet(); halt();
  message = n ? `Well done. ${amount(n)}.` : '';
  fresh();
};
function fresh() {
  counter = new RepCounter(ex); demoStart = performance.now(); lastTick = 0;
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.ex === ex);
  $('go').textContent = mode === 'demo' ? 'Start' : mode === 'loading' ? 'Cancel' : only ? 'Stop' : 'Done';
  document.body.dataset.mode = mode;
  $('stage').className = mode === 'live' ? 'live' : '';
  document.dispatchEvent(new CustomEvent('fresh', { detail: ex }));
  $('count').textContent = only && mode !== 'live' ? '' : 0;
}

/* ---------- today's total ---------- */
function saveSet() {
  const n = mode === 'live' ? counter.count : 0;
  if (n) {
    sets.push({ t: Date.now(), ex, n, ms: Math.round(counter.reps.reduce((s, r) => s + r.ms, 0) / n) });
    store.set('sets', sets); counter.reps = []; today();
  }
  return n;
}
function today() {
  if (!$('today')) return; // the extension shows points instead
  const day = new Date().toDateString(), sum = {};
  for (const s of sets) if (new Date(s.t).toDateString() === day) sum[s.ex] = (sum[s.ex] || 0) + s.n;
  const parts = Object.keys(EXERCISES).filter(k => sum[k]).map(k => `${sum[k]} ${EXERCISES[k].hold ? 'seconds of plank' : EXERCISES[k].name.toLowerCase()}`);
  $('today').textContent = parts.length ? `Today: ${parts.join(', ')}` : 'Your video stays on this device.';
}
addEventListener('pagehide', saveSet);

/* ---------- sound ---------- */
function beep(freq, ms = 110, delay = 0) {
  if (!audio) return;
  const t = audio.currentTime + delay, o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = freq; o.connect(g).connect(audio.destination);
  g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
  o.start(t); o.stop(t + ms / 1000);
}

document.addEventListener('won', () => [523, 659, 784, 1047].forEach((f, i) => beep(f, i === 3 ? 500 : 140, 0.15 + i * 0.13)));

/* ---------- camera and body tracking ---------- */
async function loadTracker(report) {
  if (landmarker) return;
  const url = f => new URL('vendor/' + f, import.meta.url).href;
  const res = await fetch(url('pose_landmarker_lite.task'));
  if (!res.ok) throw new Error('model ' + res.status);
  const parts = []; let got = 0;
  for (const r = res.body.getReader();;) {
    const { done, value } = await r.read(); if (done) break;
    parts.push(value); got += value.length; report(`Loading, ${(got / 1e6).toFixed(1)} of 5.8 MB`);
  }
  const model = new Uint8Array(await new Blob(parts).arrayBuffer());
  report('Almost ready');
  const { PoseLandmarker } = await import('./vendor/vision_bundle.js');
  const files = { wasmLoaderPath: url('vision_wasm_internal.js'), wasmBinaryPath: url('vision_wasm_internal.wasm') };
  const make = delegate => PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetBuffer: model.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1,
  });
  try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }
}
async function start() {
  const id = ++run;
  try { audio ??= new AudioContext(); audio.resume().catch(() => {}); } catch {}
  mode = 'loading'; message = 'Allow the camera to begin'; fresh();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotAllowedError');
    const s = await navigator.mediaDevices.getUserMedia({ audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (id !== run) return s.getTracks().forEach(t => t.stop()); // cancelled while asking
    stream = s; video.srcObject = s;
    const track = s.getVideoTracks()[0];
    mirrored = track.getSettings().facingMode !== 'environment';
    track.onended = () => { if (stream === s) { saveSet(); halt(); message = 'The camera stopped. Press Start to continue.'; fresh(); } };
    await loadTracker(t => { if (id === run) message = t; });
    if (id !== run) return;
    mode = 'live'; lastFrame = -1; landmarks = null; fresh(); awake();
    await video.play();
  } catch (e) {
    if (id !== run) return;
    console.error(e); halt();
    message = { NotAllowedError: 'The camera is blocked. If you just allowed it, press Start again. Otherwise open this page in Chrome or Safari and allow the camera.',
      NotFoundError: 'No camera found on this device.',
      NotReadableError: 'Another app is using the camera. Close it and press Start again.',
    }[e.name] ?? 'Body tracking could not start. Reload the page and try again.';
    fresh();
  }
}
function halt() {
  run++; stream?.getTracks().forEach(t => t.stop()); stream = null;
  video.pause(); video.srcObject = null; landmarks = null; mode = 'demo';
  lock?.release().catch(() => {}); lock = null;
}
async function awake() { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && mode === 'live') awake(); });

/* ---------- drawing ---------- */
const INK = '#26302f', WHITE = '#ffffff', RED = '#ff5a52', GREEN = '#2fbf6b';
function draw(aspect, mirror) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  const live = mode === 'live', h = Math.min(H, W / aspect), w = h * aspect, x0 = (W - w) / 2, y0 = (H - h) / 2;
  if (live && video.readyState > 1) {
    ctx.save(); if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, x0, y0, w, h); ctx.restore();
  }
  if (!landmarks) return;
  const px = p => [x0 + (mirror ? 1 - p.x : p.x) * w, y0 + p.y * h], seen = p => (p.visibility ?? 1) > 0.4;
  const main = !live ? INK : counter.tracked ? WHITE : RED, size = Math.max(3, h / (live ? 100 : 60));
  const line = (a, b, wd, c, al) => { ctx.globalAlpha = al; ctx.strokeStyle = c; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.globalAlpha = 1; };
  ctx.lineCap = 'round';
  if (!live && ex === 'pullup') { const y = px(landmarks[15])[1]; line([x0 + w * 0.2, y], [x0 + w * 0.8, y], size * 1.2, '#a5794a', 1); }
  if (!live && ex === 'row') line(px(landmarks[15]), px(landmarks[27]), size * 0.8, '#c1272d', 1); // the band
  if (!live && ex === 'hipthrust') { const [x, y] = px(landmarks[11]), u = h * 0.27; ctx.fillStyle = '#41668a'; ctx.beginPath(); ctx.roundRect(x - u * 0.3, y + size, u * 0.5, u * 0.14, size); ctx.fill(); // the bench
    for (const at of [-0.22, 0.12]) line([x + u * at, y + size + u * 0.14], [x + u * at, y + u * 0.8], size * 0.8, '#a5794a', 1); }
  if (counter.phase === 'counting' && counter.target) { // height to reach for the rep to count
    const y = y0 + counter.target * h, x = px({ x: counter.target, y: 0 })[0]; ctx.setLineDash([2, 12]);
    const ends = counter.across ? [[x, y0 + h * 0.2], [x, y0 + h * 0.85]] : [[x0 + 12, y], [x0 + w - 12, y]];
    if (live) line(...ends, 7, INK, 0.5);
    line(...ends, 4, WHITE, 1); ctx.setLineDash([]);
  }
  for (const back of live ? [true, false] : [false]) for (const [a, b] of BONES) {
    const A = landmarks[a], B = landmarks[b], ok = seen(A) && seen(B);
    line(px(A), px(B), back ? size + 5 : size, back ? INK : main, ok ? (back ? 0.6 : 1) : 0.2);
  }
  const head = px(landmarks[0]), e1 = px(landmarks[7]), e2 = px(landmarks[8]);
  ctx.beginPath(); ctx.arc((e1[0] + e2[0]) / 2, head[1], Math.max(size * 3, Math.hypot(e1[0] - e2[0], e1[1] - e2[1]) * 0.75), 0, 7);
  if (live) { ctx.strokeStyle = main; ctx.lineWidth = size; ctx.stroke(); } else { ctx.fillStyle = INK; ctx.fill(); }
  for (const i of JOINTS) if (seen(landmarks[i])) {
    ctx.beginPath(); ctx.arc(...px(landmarks[i]), size * (live ? 1.3 : 0.75), 0, 7);
    ctx.fillStyle = !live ? WHITE : counter.tracked ? GREEN : '#c1272d'; ctx.fill();
    if (live) { ctx.lineWidth = 2; ctx.strokeStyle = WHITE; ctx.stroke(); }
  }
}

/* ---------- main loop ---------- */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function frame(now) {
  requestAnimationFrame(frame);
  let aspect = 0.75, mirror = false, text = message;
  if (mode !== 'live') {
    const t = Math.max(0, now - demoStart - 500), T = 2600;
    const d = calm.matches ? 0.5 : (1 - Math.cos(t / T * 2 * Math.PI)) / 2;
    if (counter.phase === 'position') { const m = measure(ex, demoPose(ex, 0, 'left', aspect), aspect); counter.phase = 'counting'; counter.top = counter.top0 = (m.anchor - m.body) / m.width; counter.grip = m.grip; }
    if (counter.count >= 10) fresh();
    landmarks = demoPose(ex, d, Math.floor(t / T) % 2 ? 'right' : 'left', aspect);
    if (counter.update(landmarks, aspect, now) === 'rep' && !only) $('count').textContent = counter.count;
  } else {
    if (video.videoWidth) {
      aspect = video.videoWidth / video.videoHeight; mirror = mirrored;
      if (video.currentTime !== lastFrame) {
        lastFrame = video.currentTime;
        try { landmarks = landmarker.detectForVideo(video, now).landmarks[0] ?? null; } catch (e) { console.error(e); landmarks = null; }
        const event = counter.update(landmarks, aspect, now);
        if (event === 'rep') { $('count').textContent = counter.count; if (!EXERCISES[ex].hold || counter.count % 10 === 0) beep(880); document.dispatchEvent(new CustomEvent('rep', { detail: ex })); }
        else if (event === 'ready') { beep(660); beep(990, 220, 0.16); }
        else if (event === 'shallow') beep(220, 180);
      }
    }
    text = counter.hint;
    if (counter.phase === 'position' && counter.ok && counter.left < HOLD_MS) {
      const s = Math.ceil(counter.left / 1000); text = `Hold still: ${s}`;
      if (s < 3 && s > 0 && s !== lastTick) beep(440, 70);
      lastTick = s;
    }
  }
  draw(aspect, mirror);
  if ($('hint').textContent !== text) $('hint').textContent = text;
}
fresh(); today(); requestAnimationFrame(frame);
