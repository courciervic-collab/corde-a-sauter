// Compte les sauts en trois étapes indépendantes :
//   PoseTracker   points du corps (MediaPipe)          -> échantillon
//   MotionTracker image en gris, si le corps est coupé -> échantillon
//   JumpCounter   échantillons                         -> sauts, séries, ratés
// Un échantillon { t, u, x, k, fl, fr } donne la hauteur du corps (u), sa position de côté (x)
// et la hauteur de chaque pied (fl, fr, ou null). L'unité est k, environ 50 cm dans l'image :
// le comptage ne dépend donc pas de la distance entre la personne et le téléphone.

export const SENSITIVITY = { faible: 0.11, normale: 0.07, forte: 0.045 };
const MIN_GAP = 180;       // ms entre deux sauts : en dessous, c'est du bruit
export const MIN_SERIES = 3;
const RETRY_MS = 8000;     // reprise plus rapide que ça : la corde a accroché

const seen = p => !!p && (p.visibility ?? 1) > 0.5 && p.y > 0 && p.y < 0.995 && p.x > 0 && p.x < 1;

export class PoseTracker {
  constructor() { this.reset(); }
  reset() { this.k = 0; this.set = ''; this.off = 0; this.lastU = null; }
  // L : 33 points normalisés. Renvoie { sample, feet, size, bottom } ou null si personne n'est reconnu.
  update(L, aspect, t) {
    if (!L) return null;
    const dist = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y), y = i => (L[i].y + L[i + 1].y) / 2;
    const either = i => seen(L[i]) || seen(L[i + 1]);
    const shoulders = either(11), hips = either(23), knees = either(25);
    // Le tibia sert d'échelle, car il reste visible quand le haut du corps est coupé.
    const shins = [0, 1].filter(s => seen(L[25 + s]) && seen(L[27 + s])).map(s => dist(L[25 + s], L[27 + s]));
    const torso = shoulders && hips ? Math.hypot((L[11].x + L[12].x - L[23].x - L[24].x) / 2 * aspect, y(11) - y(23)) : 0;
    const size = shins.length ? 1.2 * Math.max(...shins) : torso;
    const set = shoulders && hips ? 'buste' : hips ? 'hanches' : knees ? 'genoux' : '';
    if (!set || size < 0.04) return null;
    this.k = this.k ? this.k + (size - this.k) * 0.08 : size;
    const k = this.k, raw = -(set === 'buste' ? (y(11) + y(23)) / 2 : set === 'hanches' ? y(23) : y(25)) / k;
    // Quand un repère sort du cadre, on raccorde pour ne pas créer un faux saut.
    if (set !== this.set) { this.off = this.lastU === null ? 0 : this.lastU - raw; this.set = set; }
    const u = this.lastU = raw + this.off;
    const foot = s => seen(L[27 + s]) ? -(L[27 + s].y + L[29 + s].y + L[31 + s].y) / 3 / k : null;
    const fl = foot(0), fr = foot(1), c = hips ? 23 : 25;
    return {
      sample: { t, u, x: (L[c].x + L[c + 1].x) / 2 * aspect / k, k: size, fl, fr },
      feet: (fl !== null) + (fr !== null), size, knees,
      bottom: Math.max(...[27, 28, 29, 30, 31, 32].map(i => L[i].y)),
      top: Math.min(...[11, 12, 23, 24, 25, 26].filter(i => seen(L[i])).map(i => L[i].y)),
    };
  }
}

// Sans hanches ni buste, MediaPipe ne reconnaît plus un corps. On suit alors directement
// le mouvement vertical des pixels qui bougent, moitié gauche et moitié droite.
export const MOTION_W = 60, MOTION_H = 80;
const REACH = 9, SIDE = 3;   // déplacements cherchés entre deux images, en pixels
const GATE = 0.85;
export class MotionTracker {
  constructor() { this.reset(); }
  reset() { this.prev = null; this.t = 0; this.l = this.r = 0; this.x = this.mid = 0.5; }
  // g : MOTION_W x MOTION_H niveaux de gris.
  update(g, t, k = 0.35) {
    const W = MOTION_W, H = MOTION_H, p = this.prev, cur = blur(g, W, H), dt = t - this.t;
    this.prev = cur; this.t = t;
    if (!p || dt > 300) { this.l = this.r = 0; return null; }
    // Dans le noir, l'image grésille : il faut un écart plus net pour parler de mouvement.
    const diffs = []; for (let i = W + 1; i < W * H; i += 13) diffs.push(Math.abs(cur[i] - p[i]));
    const min = Math.max(7, 5 * diffs.sort((a, b) => a - b)[diffs.length >> 1]);
    let n = 0, sx = 0;
    const moving = new Uint8Array(W * H);
    for (let y = 3; y < H - 3; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (Math.abs(cur[i] - p[i]) > min) { moving[i] = 1; n++; sx += x; }
    }
    const amount = n / (W * H);
    const leak = Math.exp(-dt / 900);
    this.l *= leak; this.r *= leak;
    if (n > 50) {
      this.x += (sx / n / W - this.x) * 0.3;
      this.mid += (sx / n / W - this.mid) * 0.04;     // milieu entre les deux jambes, lent exprès
      const cut = Math.round(this.mid * W);
      this.l += shift(p, cur, moving, W, H, 1, cut); this.r += shift(p, cur, moving, W, H, cut, W - 1);
    }
    const s = 1 / H / k;
    return { sample: { t, u: (this.l + this.r) / 2 * s, x: this.x * 0.75 / k, k, fl: this.l * s, fr: this.r * s, motion: true }, amount };
  }
}
function blur(g, W, H) {
  const o = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    o[i] = (4 * g[i] + 2 * (g[i - 1] + g[i + 1] + g[i - W] + g[i + W]) + g[i - W - 1] + g[i - W + 1] + g[i + W - 1] + g[i + W + 1]) / 16;
  }
  return o;
}
// Décalage vertical (en pixels, vers le haut positif) qui superpose le mieux les deux images.
// On essaie aussi quelques décalages de côté, car les jambes bougent rarement tout droit.
function shift(a, b, mask, W, H, x0, x1) {
  const px = [];
  for (let y = 3; y < H - 3; y++) for (let x = x0; x < x1; x++) if (mask[y * W + x]) px.push(y * W + x);
  if (px.length < 10) return 0;
  const step = px.length > 500 ? 2 : 1, cost = [];
  for (let d = -REACH; d <= REACH; d++) {
    let best = Infinity;
    for (let e = -SIDE; e <= SIDE; e++) {
      let c = 0, n = 0;
      for (let k = 0; k < px.length; k += step) { const j = px[k] + d * W + e; if (j >= W && j < a.length - W) { c += Math.abs(b[px[k]] - a[j]); n++; } }
      if (n * step > 0.6 * px.length) best = Math.min(best, c / n);
    }
    cost.push(best);
  }
  let m = REACH; cost.forEach((c, i) => { if (c < cost[m]) m = i; });
  if (cost[m] > GATE * cost[REACH]) return 0;         // aucun décalage n'explique vraiment le mouvement
  let d = m - REACH;
  if (m > 0 && m < 2 * REACH) { const q = cost[m - 1] - 2 * cost[m] + cost[m + 1]; if (q > 0 && q < Infinity) d += (cost[m - 1] - cost[m + 1]) / 2 / q; }
  return d;
}

export class JumpCounter {
  // base : hauteur minimale d'un saut. onSeriesEnd reçoit { n, ms, end } avec end = 'arret', 'perdu' ou 'fin'.
  constructor({ base = SENSITIVITY.normale, stopMs = 1000, onJump, onSeriesEnd } = {}) {
    Object.assign(this, { base, stopMs, onJump, onSeriesEnd });
    this.amps = []; this.series = null; this.lastSample = -1e9; this.resetMotion();
  }
  get count() { return this.series && this.series.n >= MIN_SERIES ? this.series.n : 0; }
  resetMotion() { this.dir = 0; this.lo = this.hi = null; this.cycle = []; this.path = []; }

  threshold() {
    if (this.amps.length < 4) return this.base;
    const s = [...this.amps].sort((a, b) => a - b);
    // Le petit rebond entre deux passages de corde est plus bas que le vrai saut.
    return Math.max(this.base, 0.45 * s[Math.floor(s.length * 0.75)]);
  }

  push(s) {
    this.tick(s.t);
    if (s.t - this.lastSample > 400 || !!s.motion !== !!this.motion) this.resetMotion();
    this.lastSample = s.t; this.motion = s.motion;
    this.path.push(s); while (this.path[0].t < s.t - 1500) this.path.shift();
    const thr = this.threshold();
    if (!this.lo) { this.lo = this.hi = s; this.cycle = [s]; return; }
    this.cycle.push(s);
    if (this.dir >= 0) {
      if (s.u >= this.hi.u) this.hi = s;
      if (this.dir === 0 && s.u < this.lo.u) this.lo = s;
      if (this.hi.u - s.u > thr) {
        if (this.dir === 1) this.peak(this.hi.t, this.hi.u - this.lo.u);
        this.dir = -1; this.lo = s;
      } else if (this.dir === 0 && s.u - this.lo.u > thr) { this.dir = 1; this.hi = s; }
    } else {
      if (s.u <= this.lo.u) this.lo = s;
      if (s.u - this.lo.u > thr) {
        this.cycle = this.cycle.filter(c => c.t >= this.lo.t);
        this.dir = 1; this.hi = s;
      }
    }
    if (this.cycle.length > 120) this.cycle.splice(0, 60);
  }

  peak(t, amp) {
    const range = key => {
      const v = this.cycle.map(c => c[key]).filter(x => x !== null);
      // Un pied vu sur quelques images seulement ne prouve rien, ni dans un sens ni dans l'autre.
      return v.length > 1 && v.length >= 0.7 * this.cycle.length ? Math.max(...v) - Math.min(...v) : null;
    };
    if (amp > 1.3) return;                                        // la détection a changé de personne ou d'endroit
    if (range('x') > 0.55) return;                                // marche, ou quelqu'un traverse
    if (range('k') > 0.35 * this.hi.k) return;                    // s'approche ou s'éloigne
    const xs = this.path.map(p => p.x);
    if (this.motion && Math.max(...xs) - Math.min(...xs) > 0.42) return;   // traverse lentement
    // Pour sauter, les deux pieds quittent le sol. En marchant sur place, l'un des deux reste posé.
    const feet = [range('fl'), range('fr')].filter(f => f !== null);
    if (Math.min(...feet) < Math.max(this.motion ? 0.35 * amp : 0.04, 0.25 * Math.max(...feet))) return;
    const cur = this.series;
    if (cur && t - cur.last < MIN_GAP) return;
    this.amps.push(amp); if (this.amps.length > 12) this.amps.shift();
    if (cur) { cur.gap = cur.gap ? cur.gap + (t - cur.last - cur.gap) * 0.3 : t - cur.last; cur.n++; cur.last = t; cur.times.push(t); }
    else this.series = { n: 1, start: t, last: t, first: [], times: [t] };
    // Une fois l'amplitude connue, on retire les petits rebonds comptés au tout début.
    const q = this.series;
    if (q.first && q.first.push({ t, amp }) >= 4) {
      const thr = this.threshold(), real = q.first.filter(j => j.amp >= thr);
      q.n = real.length; q.times = real.map(j => j.t); q.start = q.times[0]; q.first = null;
      if (real.length > 1) q.gap = (real.at(-1).t - q.start) / (real.length - 1);
    }
    if (q.n >= MIN_SERIES) this.onJump?.(q.n);
  }

  // À appeler même sans échantillon, pour que la série se termine à l'heure.
  tick(t) {
    const s = this.series; if (!s) return;
    // Pour quelqu'un qui saute lentement, la pause doit dépasser son propre rythme.
    const pause = Math.max(this.stopMs, s.n < 5 ? 1300 : 0, 1.6 * (s.gap ?? 0));
    if (t - s.last > pause) this.finish(t - this.lastSample > 600 ? 'perdu' : 'arret');
  }

  finish(end = 'fin') {
    const s = this.series; this.series = null; this.amps = [];
    if (s && s.n >= MIN_SERIES) this.onSeriesEnd?.({ n: s.n, ms: Math.round(s.last - s.start), start: s.start, last: s.last, end, times: s.times });
  }
}

// Fait tourner les deux façons de compter en parallèle et choisit la plus fiable du moment.
export class JumpDetector {
  constructor({ base = {}, stopMs = 1000, onJump, onSeriesEnd } = {}) {
    this.pose = new PoseTracker(); this.motion = new MotionTracker();
    this.onJump = onJump; this.onSeriesEnd = onSeriesEnd;
    const make = src => new JumpCounter({
      base: base[src] ?? SENSITIVITY.normale, stopMs,
      onJump: () => { if (this.source === src) this.onJump?.(this.count); },
      onSeriesEnd: s => { if (this.source === src) this.ended(s, src); },
    });
    this.counters = { corps: make('corps'), mouvement: make('mouvement') };
    this.source = 'corps'; this.carry = 0; this.past = []; this.slow = false; this.good = []; this.info = null; this.amount = 0;
  }
  get count() { const n = this.counters[this.source].count; return n ? n + this.carry : 0; }

  ended(s, src) {
    const n = s.n + this.carry, other = src === 'corps' ? 'mouvement' : 'corps', o = this.counters[other].series;
    const times = [...this.past.filter(t => t < s.times[0]), ...s.times];
    this.carry = 0; this.past = [];
    // Cette façon de compter a décroché, mais l'autre voit encore sauter : elle prend la suite.
    if (o && o.n >= MIN_SERIES && o.start < s.last && o.last > s.last && this.trust < 0.95) {
      this.source = other; this.past = times; this.carry = n + o.times.filter(t => t > s.last + MIN_GAP).length - o.n;
      return;
    }
    if (o && o.start <= s.last) this.counters[other].series = null;      // la même série, vue des deux côtés
    this.onSeriesEnd?.({ ...s, n, times, source: src });
  }

  // Instants des sauts de la série en cours, y compris ceux comptés avant un relais.
  get times() { const s = this.counters[this.source].series; return s ? [...this.past.filter(t => t < s.times[0]), ...s.times] : []; }

  // Une image. Renvoie les échantillons produits, pour pouvoir recompter plus tard.
  // landmarks : points du corps, null si personne n'est reconnu, undefined si on n'a pas cherché.
  update(landmarks, aspect, gray, t) {
    const p = this.pose.update(landmarks, aspect, t), m = this.motion.update(gray, t, 0.35);
    this.amount = m?.amount ?? 0;
    if (landmarks !== undefined) {
      this.info = p; this.good.push({ t, ok: !!p && p.feet > 0 && p.sample.k < 1.6 * this.pose.k });
    }
    while (this.good.length && this.good[0].t < t - 1500) this.good.shift();
    this.choose();
    const { corps, mouvement } = this.counters;
    if (p) corps.push(p.sample); else corps.tick(t);
    if (m) mouvement.push(m.sample); else mouvement.tick(t);
    return { corps: p?.sample, mouvement: m?.sample };
  }
  // Part des images de la dernière seconde et demie où les pieds sont reconnus.
  get trust() { return this.good.length ? this.good.filter(g => g.ok).length / this.good.length : 0; }

  // Chercher le corps coûte cher. Quand on suit les jambes par l'image, une fois sur quatre suffit,
  // et le téléphone garde sa vitesse pour ne rater aucun saut.
  // slow : le téléphone rame, on passe à la méthode légère.
  wantsPose(frame) { return this.slow ? frame % 6 === 0 : this.source === 'corps' || this.trust > 0.5 || frame % 4 === 0; }

  choose() {
    const want = this.trust >= 0.85 && !this.slow ? 'corps' : 'mouvement';
    if (want === this.source) return;
    const shown = this.count;
    if (shown && want === 'corps') return;        // en pleine série, on ne revient pas en arrière
    const next = this.counters[want];
    if (shown && !next.count) return;             // le relais n'a rien compté : on garde ce qu'on a
    this.past = shown ? this.times : [];
    this.source = want; this.carry = shown ? shown - next.count : 0;
  }
  tick(t) { this.counters.corps.tick(t); this.counters.mouvement.tick(t); }
  finish() { const o = this.source === 'corps' ? 'mouvement' : 'corps'; this.counters[o].finish(); this.counters[this.source].finish(); }
  // Oublie tout ce qui précède : fin du compte à rebours, changement de caméra.
  restart() {
    this.pose.reset(); this.motion.reset(); this.carry = 0; this.past = []; this.good = [];
    for (const c of Object.values(this.counters)) { c.series = null; c.amps = []; c.resetMotion(); }
  }
}

// Conseil de placement pour une image. light : luminosité moyenne, de 0 à 255.
export function placement({ info, light, amount, trust = 1 }) {
  if (light < 38) return 'sombre';
  if (!info) return amount > 0.01 ? 'jambes' : 'incline';
  if (info.bottom > 0.97 || !info.feet || info.size > 0.42) return 'recule';
  if (info.size < 0.085) return 'avance';
  return trust >= 0.85 ? 'ok' : 'jambes';
}

// La caméra ne voit pas la corde. Un arrêt suivi d'une reprise rapide est noté « raté »,
// un arrêt plus long « pause ».
export const stopKind = (end, restMs) => end !== 'arret' ? end : restMs <= RETRY_MS ? 'rate' : 'pause';

export function recount(samples, base, stopMs) {
  let total = 0;
  const c = new JumpCounter({ base, stopMs, onSeriesEnd: s => { total += s.n; } });
  for (const s of samples) c.push(s);
  c.finish(); return total;
}
// Cherche la hauteur minimale qui redonne le nombre de sauts annoncé.
export function calibrate(samples, target, stopMs, current) {
  const before = recount(samples, current, stopMs), tries = [];
  for (let b = 0.02; b <= 0.1501; b += 0.005) { const n = recount(samples, b, stopMs); tries.push({ b, n, gap: Math.abs(n - target) }); }
  if (before === target) return { base: current, before, after: before };
  const best = Math.min(...tries.map(x => x.gap));
  // On garde le milieu de la plus large plage qui marche : c'est le réglage le plus sûr.
  let run = [], widest = [];
  for (const x of tries) { run = x.gap === best ? [...run, x] : []; if (run.length > widest.length) widest = run; }
  const pick = widest[(widest.length - 1) >> 1];
  return { base: +pick.b.toFixed(3), before, after: pick.n };
}
