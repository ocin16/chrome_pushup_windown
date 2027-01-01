// Rep counting from body landmarks (MediaPipe's 33 points), camera in front.
// Pure logic: no camera, no drawing. The numbers in EXERCISES are the ones to tune.
//
// The signal is body height measured in shoulder widths, so it does not change
// when you stand nearer to or further from the camera:
//   push-up:       shoulders above the hands
//   squat, lunge:  hips above the ankles
// In two exercises the body goes up instead, and the signal shrinks on the way:
//   pull-up:       shoulders below the hands, which stay on the bar
//   hip thrust:    hips below the line from shoulders to knees, seen from the side, in torso lengths
//   band row:      hands in front of the chest, seen from the side, in torso lengths
// A plank has no reps: every second in position counts as one.
// full = the share of the start height you lose at a full-depth rep. min = the least start height.
export const EXERCISES = {
  pushup: { name: 'Push-ups', full: 0.50, minMs: 600, min: 0.6, start: 'Arms straight, hold still' },
  lunge:  { name: 'Lunges',   full: 0.38, minMs: 700, min: 1.4, start: 'Stand tall, hold still' },
  squat:  { name: 'Squats',   full: 0.42, minMs: 600, min: 1.4, start: 'Stand tall, hold still' },
  hipthrust: { name: 'Hip thrusts', side: true, full: 0.62, minMs: 600, min: 0.2, up: true, start: 'Hips down, hold still',
    tip: 'Turn your side to the camera. Shoulders, hips and knees must be in the picture.' },
  pullup: { name: 'Pull-ups', full: 0.8, minMs: 700, min: 0.8, up: true, start: 'Hang with straight arms, hold still',
    tip: 'Face the camera. Your hands on the bar must be in the picture.' },
  row: { name: 'Band rows', side: true, full: 0.75, minMs: 600, min: 0.6, up: true, start: 'Arms straight, hold still', back: 'Now forward', more: 'Pull a little further',
    tip: 'Sit with your side to the camera, the band around your feet. Show shoulders, hands and knees.' },
  plank: { name: 'Plank', side: true, hold: true, tip: 'Turn your side to the camera. Your whole body must be in the picture.' },
};
// How much of a full-depth rep is needed before it counts.
const NEED = 0.7;
export const HOLD_MS = 1000; // must stay above the 900 ms that the start height is taken from
const UP = 0.25, LOST_MS = 1200, FLICKER_MS = 300;
const GRIP = 0.5; // shoulder widths the hands may move on the bar

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const vis = p => p?.visibility ?? 1;

// seen: every point this exercise needs is visible. ok: seen, and in the right position.
// lm: landmarks with x and y from 0 to 1; aspect: frame width / height.
export function measure(ex, lm, aspect) {
  if (!lm || lm.length < 29) return { ok: false, why: 'Step into the picture' };
  const p = lm.map(q => ({ x: q.x * aspect, y: q.y }));
  if (EXERCISES[ex].side) return sideways(ex, p, lm);
  const sh = mid(p[11], p[12]), hip = mid(p[23], p[24]);
  const width = Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y);
  if (Math.min(vis(lm[11]), vis(lm[12])) < 0.5 || width < 0.02)
    return { ok: false, why: 'I can’t see both shoulders' };
  if (ex === 'pullup') {
    if (Math.min(vis(lm[15]), vis(lm[16])) < 0.4) return { ok: false, why: 'I can’t see both hands', behind: { width, anchor: sh.y } };
    const hands = mid(p[15], p[16]).y;
    if (Math.max(p[15].y, p[16].y) > sh.y) return { ok: false, seen: true, why: 'Take hold of the bar' };
    return { ok: true, seen: true, width, body: hands, anchor: sh.y, grip: hands };
  }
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

// From the side one half of the body hides the other, so each joint is taken from the half that is seen best.
function sideways(ex, p, lm) {
  const joint = l => { const a = vis(lm[l]), b = vis(lm[l + 1]), f = a ** 4 / (a ** 4 + b ** 4 || 1);
    return { x: p[l].x * f + p[l + 1].x * (1 - f), y: p[l].y * f + p[l + 1].y * (1 - f), seen: Math.max(a, b) }; };
  const sh = joint(11), hip = joint(23), knee = joint(25), hand = joint(15), elbow = joint(13), foot = joint(27), width = Math.hypot(sh.x - hip.x, sh.y - hip.y);
  if (Math.min(sh.seen, hip.seen, knee.seen) < 0.5 || width < 0.04) return { ok: false, why: 'Show your shoulders, hips and knees' };
  if (ex === 'row') {
    if (hand.seen < 0.4) return { ok: false, why: 'I can’t see your hands' };
    const way = Math.sign(knee.x - hip.x); // the side the legs point to
    if (hip.y - sh.y < width * 0.7 || knee.y - hip.y > width * 0.6 || Math.abs(knee.x - hip.x) < width * 0.35)
      return { ok: false, seen: true, why: 'Sit with your side to the camera' };
    const chest = sh.x + (hip.x - sh.x) * (hand.y - sh.y) / (hip.y - sh.y);
    return { ok: true, seen: true, width, body: way * chest, anchor: way * hand.x, way };
  }
  if (ex === 'plank') {
    if (Math.max(elbow.seen, hand.seen) < 0.4 || foot.seen < 0.4) return { ok: false, why: 'Show your arms and feet' };
    const long = foot.x - sh.x, sag = (hip.y - sh.y - (foot.y - sh.y) * (hip.x - sh.x) / (long || 1)) / width;
    const high = (elbow.seen < 0.4 ? (hand.y - sh.y) / 2 : elbow.y - sh.y) / width; // shoulders carried by the arms, not lying down
    if (Math.abs(long) < width * 1.6 || Math.abs(foot.y - sh.y) > Math.abs(long) * 0.55 || high < 0.3) return { ok: false, seen: true, why: 'Get into a plank' };
    if (Math.abs(sag) > 0.28) return { ok: false, seen: true, why: sag > 0 ? 'Lift your hips' : 'Lower your hips' };
    return { ok: true, seen: true };
  }
  const span = knee.x - sh.x, along = (hip.x - sh.x) / (span || 1);
  if (hip.y - sh.y > width * 0.75 || Math.abs(span) < width * 0.8 || along < 0.2 || along > 0.95)
    return { ok: false, seen: true, why: 'Lie down with your side to the camera' };
  return { ok: true, seen: true, width, body: sh.y + (knee.y - sh.y) * along, anchor: hip.y };
}

export class RepCounter {
  constructor(ex) { this.ex = ex; this.reset(); }

  reset() {
    Object.assign(this, { phase: 'position', reps: [], hint: '', top: 0, depth: 0, width: 0,
      signal: null, last: null, samples: [], stage: 'up', peak: 0, startedAt: 0, lastSeen: 0, votes: 0, tracked: false, trackedAt: -1e9, grip: null, held: 0, good: null });
  }
  get count() { return this.reps.length; }
  get need() { return NEED; }

  // Call once per camera frame. Returns 'ready', 'rep', 'shallow' or null.
  update(lm, aspect, now) {
    const m = measure(this.ex, lm, aspect);
    // At the top of a pull-up the head can hide the hands. The bar has not moved, so its height is remembered.
    if (m.behind && this.phase === 'counting') Object.assign(m, m.behind, { ok: true, seen: true, body: this.grip });
    this.ok = m.ok;
    if (m.seen) this.trackedAt = now;
    this.tracked = now - this.trackedAt < FLICKER_MS; // green at once, red only after a real loss
    if (m.ok && this.phase === 'counting' && m.grip !== undefined && Math.abs(m.grip - this.grip) > GRIP * this.width)
      Object.assign(m, { ok: false, why: 'Keep your hands on the bar' }); // moving only the hands is no pull-up
    if (EXERCISES[this.ex].hold) return this.#hold(m, now);
    if (!m.ok) {
      this.hint = m.why; this.target = null;
      if (now - this.lastSeen > (this.phase === 'counting' ? LOST_MS : 400)) {
        this.samples = []; this.signal = null; this.stage = 'up'; this.peak = 0; this.depth = 0;
        if (this.ex === 'pullup') this.phase = 'position'; // back on the bar: hang still again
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

    if (this.phase === 'position') return this.#calibrate(now, m.grip);

    const { full, minMs, up, back = up ? 'Now down' : 'Now up', more = `Go a little ${up ? 'higher' : 'deeper'}` } = EXERCISES[this.ex];
    if (this.signal > this.top) // stood a little taller than at the start
      this.top = Math.min(this.top0 * 1.15, this.top + (this.signal - this.top) * ease(1500));
    this.depth = (this.top - this.signal) / (this.top * full);
    const left = this.top * (1 - full * this.need) * this.width;
    this.target = up ? m.body + left : m.anchor - left;
    this.across = !!m.way; if (m.way) this.target *= m.way / aspect; // a row goes sideways: the line to reach is upright

    if (this.stage === 'up') {
      if (this.depth > UP) {
        if (!this.peak) this.startedAt = now;
        this.peak = Math.max(this.peak, this.depth);
        if (this.depth >= this.need) { this.stage = 'down'; this.votes = 0; this.hint = back; }
      } else {
        const shallow = this.peak > 0.4;
        this.peak = 0;
        if (shallow) { this.hint = `Not counted. ${more}`; return 'shallow'; }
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

  // Plank: get into position for a second, then every full second held counts as one.
  #hold(m, now) {
    const dt = this.good === null ? 0 : Math.min(500, now - this.good);
    this.good = m.ok ? now : null; this.target = null;
    if (!m.ok) { this.hint = m.why; if (this.phase === 'position') this.held = 0; return null; }
    this.held += dt;
    if (this.phase === 'position') {
      this.left = HOLD_MS - this.held; this.hint = 'Hold still';
      if (this.left > 0) return null;
      this.phase = 'counting'; this.held = 0; this.hint = 'Hold it'; return 'ready';
    }
    this.hint = 'Hold it';
    if (this.held < 1000) return null;
    this.held -= 1000; this.reps.push({ ms: 1000, depth: 1 }); return 'rep';
  }

  // Hold the start position still for a second: that height becomes the top of a rep.
  #calibrate(now, grip) {
    const s = this.samples, { min, start } = EXERCISES[this.ex];
    s.push({ t: now, v: this.signal });
    const tail = s.filter(q => now - q.t < 900).map(q => q.v).sort((a, b) => a - b);
    const median = tail[tail.length >> 1];
    if (median < min || tail.at(-1) - tail[0] > Math.max(median * 0.14, 0.08)) {
      this.samples = [{ t: now, v: this.signal }]; this.left = HOLD_MS;
      this.hint = start;
      return null;
    }
    this.left = HOLD_MS - (now - s[0].t);
    this.hint = 'Hold still';
    if (this.left > 0) return null;
    this.top = this.top0 = median; this.phase = 'counting'; this.hint = 'Go'; this.grip = grip;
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
  } else if (ex === 'pullup') {
    scale = 0.17; floor = 0.93;
    const bar = 4.95, s = bar - 1.8 * (1 - EXERCISES.pullup.full * d);
    put(11, 0.5, s); put(13, 0.72 + 0.3 * d, s + 0.9 - 1.15 * d); put(15, 0.78, bar);
    put(23, 0.29, s - 1.35); put(25, 0.3, s - 2.4); put(27, 0.27, s - 3.1);
    at[0] = [0, s + 0.55]; put(7, 0.2, s + 0.6);
  } else if (ex === 'row') { // from the side, on the floor with the legs forward
    scale = 0.27; floor = 0.72;
    const pair = (i, x, h) => { at[i] = [x, h]; at[i + 1] = [x + 0.03, h]; };
    const sh = [-0.62, 1.2], hand = [0.3 - 0.83 * d, 0.78 - 0.18 * d], dx = hand[0] - sh[0], dy = hand[1] - sh[1], len = Math.hypot(dx, dy), k = Math.sqrt(Math.max(0, 0.2704 - len * len / 4)) / len;
    pair(11, ...sh); pair(23, -0.68, 0.2); pair(25, 0.12, 0.42); pair(27, 0.88, 0.1);
    pair(13, (sh[0] + hand[0]) / 2 + dy * k, (sh[1] + hand[1]) / 2 - dx * k); pair(15, ...hand);
    at[0] = [-0.54, 1.56]; pair(7, -0.57, 1.56);
  } else if (ex === 'plank') { // on the forearms; d is only breathing
    scale = 0.27; floor = 0.76;
    const pair = (i, x, h) => { at[i] = [x, h]; at[i + 1] = [x + 0.03, h]; }, b = 0.015 * d;
    pair(11, -0.85, 0.62 + b); pair(13, -0.85, 0.06); pair(15, -1.25, 0.05); pair(23, 0.12, 0.43 + b); pair(25, 0.66, 0.3); pair(27, 1.15, 0.16);
    at[0] = [-1.16, 0.8 + b]; pair(7, -1.16, 0.8 + b);
  } else if (ex === 'hipthrust') { // from the side: shoulders on a bench, feet on the floor
    scale = 0.27; floor = 0.76;
    const a = (32 * d - 30) * Math.PI / 180, sh = [-0.95, 0.8], hip = [sh[0] + Math.cos(a), sh[1] + Math.sin(a)], foot = [0.95, 0];
    const dx = foot[0] - hip[0], dy = foot[1] - hip[1], len = Math.hypot(dx, dy), k = Math.sqrt(Math.max(0, 0.81 - len * len / 4)) / len;
    const pair = (i, x, h) => { at[i] = [x, h]; at[i + 1] = [x + 0.03, h]; };
    pair(11, ...sh); pair(23, ...hip); pair(25, (hip[0] + foot[0]) / 2 - dy * k, (hip[1] + foot[1]) / 2 + dx * k); pair(27, ...foot);
    pair(13, -0.6, 0.62 + 0.1 * d); pair(15, hip[0] - 0.08, hip[1] + 0.14);
    at[0] = [-1.22, 1.02]; pair(7, -1.24, 1.02);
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
