// Rep counting from body landmarks (MediaPipe's 33 points), camera in front.
// Pure logic: no camera, no drawing. The numbers in EXERCISES are the ones to tune.
//
// The signal is body height measured in shoulder widths, so it does not change
// when you stand nearer to or further from the camera:
//   push-up:       shoulders above the hands
//   squat, lunge:  hips above the ankles
// full = the share of the start height you lose at a full-depth rep.
export const EXERCISES = {
  pushup: { name: 'Push-ups', full: 0.50, minMs: 600 },
  lunge:  { name: 'Lunges',   full: 0.38, minMs: 700 },
  squat:  { name: 'Squats',   full: 0.42, minMs: 600 },
};
// How much of a full-depth rep is needed before it counts.
const NEED = 0.7;
export const HOLD_MS = 1000; // must stay above the 900 ms that the start height is taken from
const UP = 0.25, LOST_MS = 1200, FLICKER_MS = 300;

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const vis = p => p?.visibility ?? 1;

// seen: every point this exercise needs is visible. ok: seen, and in the right position.
// lm: landmarks with x and y from 0 to 1; aspect: frame width / height.
export function measure(ex, lm, aspect) {
  if (!lm || lm.length < 29) return { ok: false, why: 'Step into the picture' };
  const p = lm.map(q => ({ x: q.x * aspect, y: q.y }));
  const sh = mid(p[11], p[12]), hip = mid(p[23], p[24]);
  const width = Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y);
  if (Math.min(vis(lm[11]), vis(lm[12])) < 0.5 || width < 0.02)
    return { ok: false, why: 'I can’t see both shoulders' };
  const torso = (hip.y - sh.y) / width; // about 1.3 upright, well under 1 in a push-up
  if (ex === 'pushup') {
    if (Math.min(vis(lm[15]), vis(lm[16])) < 0.4) return { ok: false, why: 'I can’t see both hands' };
    const hipsSeen = Math.min(vis(lm[23]), vis(lm[24])) > 0.3;
    if (hipsSeen && torso > 1.1) return { ok: false, seen: true, why: 'Get into push-up position' };
    return { ok: true, seen: true, width, body: sh.y, anchor: mid(p[15], p[16]).y };
  }
  if (Math.min(vis(lm[23]), vis(lm[24]), vis(lm[25]), vis(lm[26])) < 0.4 ||
      Math.max(vis(lm[27]), vis(lm[28])) < 0.4)
    return { ok: false, why: 'Step back so I can see your feet' };
  if (torso < 0.5) return { ok: false, seen: true, why: 'Stand facing the camera' };
  // In a lunge the front knee stays high while the back knee drops to the floor.
  return { ok: true, seen: true, width, body: hip.y, anchor: mid(p[27], p[28]).y,
           front: p[25].y < p[26].y ? 'left' : 'right' };
}

export class RepCounter {
  constructor(ex) { this.ex = ex; this.reset(); }

  reset() {
    Object.assign(this, { phase: 'position', reps: [], hint: '', top: 0, depth: 0, width: 0,
      signal: null, last: null, samples: [], stage: 'up', peak: 0, startedAt: 0, lastSeen: 0, votes: 0, tracked: false, trackedAt: -1e9 });
  }
  get count() { return this.reps.length; }
  get need() { return NEED; }

  // Call once per camera frame. Returns 'ready', 'rep', 'shallow' or null.
  update(lm, aspect, now) {
    const m = measure(this.ex, lm, aspect);
    this.ok = m.ok;
    if (m.seen) this.trackedAt = now;
    this.tracked = now - this.trackedAt < FLICKER_MS; // green at once, red only after a real loss
    if (!m.ok) {
      this.hint = m.why; this.target = null;
      if (now - this.lastSeen > (this.phase === 'counting' ? LOST_MS : 400)) {
        this.samples = []; this.signal = null; this.stage = 'up'; this.peak = 0; this.depth = 0;
      }
      return null;
    }
    const dt = this.last === null ? 33 : Math.min(200, now - this.last);
    this.last = this.lastSeen = now;
    const ease = ms => 1 - Math.exp(-dt / ms);
    if (this.signal === null) this.width = m.width;
    this.width += (m.width - this.width) * ease(400);
    const raw = (m.anchor - m.body) / this.width;
    this.signal = this.signal === null ? raw : this.signal + (raw - this.signal) * ease(70);

    if (this.phase === 'position') return this.#calibrate(now);

    const { full, minMs } = EXERCISES[this.ex];
    if (this.signal > this.top) // stood a little taller than at the start
      this.top = Math.min(this.top0 * 1.15, this.top + (this.signal - this.top) * ease(1500));
    this.depth = (this.top - this.signal) / (this.top * full);
    this.target = m.anchor - this.top * (1 - full * this.need) * this.width;

    if (this.stage === 'up') {
      if (this.depth > UP) {
        if (!this.peak) this.startedAt = now;
        this.peak = Math.max(this.peak, this.depth);
        if (this.depth >= this.need) { this.stage = 'down'; this.votes = 0; this.hint = 'Now up'; }
      } else {
        const shallow = this.peak > 0.4;
        this.peak = 0;
        if (shallow) { this.hint = 'Not counted. Go a little deeper'; return 'shallow'; }
      }
      return null;
    }
    this.peak = Math.max(this.peak, this.depth);
    if (m.front && this.depth >= this.need * 0.8) this.votes += m.front === 'left' ? 1 : -1;
    if (this.depth > UP) return null;
    const ms = now - this.startedAt, peak = this.peak;
    this.stage = 'up'; this.peak = 0;
    if (ms < minMs) { this.hint = 'Too fast to count'; return null; }
    this.reps.push({ ms, depth: peak, ...(this.ex === 'lunge' && { side: this.votes >= 0 ? 'left' : 'right' }) });
    this.hint = 'Good';
    return 'rep';
  }

  // Hold the start position still for a second: that height becomes the top of a rep.
  #calibrate(now) {
    const s = this.samples;
    s.push({ t: now, v: this.signal });
    const tail = s.filter(q => now - q.t < 900).map(q => q.v).sort((a, b) => a - b);
    const median = tail[tail.length >> 1];
    const min = this.ex === 'pushup' ? 0.6 : 1.4;
    if (median < min || tail.at(-1) - tail[0] > median * 0.14) {
      this.samples = [{ t: now, v: this.signal }]; this.left = HOLD_MS;
      this.hint = this.ex === 'pushup' ? 'Arms straight, hold still' : 'Stand tall, hold still';
      return null;
    }
    this.left = HOLD_MS - (now - s[0].t);
    this.hint = 'Hold still';
    if (this.left > 0) return null;
    this.top = this.top0 = median; this.phase = 'counting'; this.hint = 'Go';
    return 'ready';
  }
}

// A drawn athlete for the demo and the tests. d: 0 at the top of a rep, 1 at full depth.
export function demoPose(ex, d, side = 'left', aspect = 0.75) {
  const at = {}, put = (i, x, h) => { at[i] = [x, h]; at[i + 1] = [-x, h]; };
  let scale, floor;
  if (ex === 'pushup') {
    scale = 0.27; floor = 0.76;
    const s = 1.4 * (1 - 0.5 * d);
    put(11, 0.5, s); put(13, 0.62 + 0.38 * d, s * 0.52 + 0.1 * d); put(15, 0.68, 0);
    put(23, 0.3, s - 0.42); put(25, 0.24, (s - 0.42) * 0.62); put(27, 0.2, 0.18);
    at[0] = [0, s + 0.32]; put(7, 0.2, s + 0.42);
  } else {
    scale = 0.195; floor = 0.93;
    const h = 2.3 * (1 - EXERCISES[ex].full * d), s = h + 1.35 - 0.12 * d;
    put(11, 0.5, s); put(13, 0.66, s - 0.68 + 0.3 * d); put(15, 0.6 - 0.42 * d, s - 1.3 + 1.05 * d);
    put(23, 0.29, h);
    if (ex === 'squat') { put(25, 0.36 + 0.36 * d, 1.18 - 0.1 * d); put(27, 0.42, 0); }
    else {
      put(25, 0.3, 1.18); put(27, 0.3, 0);
      const f = side === 'left' ? 25 : 26, b = f === 25 ? 26 : 25;
      at[f][1] = 1.18 - 0.05 * d; at[b][1] = 1.18 - 0.98 * d;
      at[f + 2][1] = -0.22 * d; at[b + 2][1] = 0.3 * d;
    }
    at[0] = [0, s + 0.62]; put(7, 0.2, s + 0.68);
  }
  return Array.from({ length: 33 }, (_, i) => {
    const [x, h] = at[i] ?? [0, 0];
    return { x: 0.5 + x * scale / aspect, y: floor - h * scale, visibility: at[i] ? 0.95 : 0 };
  });
}
