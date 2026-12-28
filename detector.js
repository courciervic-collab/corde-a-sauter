// Compte les sauts à partir des points du corps donnés par MediaPipe.
// Les distances sont exprimées en « longueurs de buste » : le comptage ne dépend
// donc pas de la distance entre la personne et le téléphone.
export const SENSITIVITY = { faible: 0.11, normale: 0.07, forte: 0.045 };
const MIN_GAP = 180;       // ms entre deux sauts : en dessous, c'est du bruit
const MIN_SERIES = 3;      // une série commence à 3 sauts d'affilée
const vis = p => p?.visibility ?? 1;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export class JumpDetector {
  constructor({ sensitivity = 'normale', stopMs = 1000, onJump, onSeriesEnd } = {}) {
    this.base = SENSITIVITY[sensitivity] ?? SENSITIVITY.normale;
    this.stopMs = stopMs;
    this.onJump = onJump; this.onSeriesEnd = onSeriesEnd;
    this.amps = [];
    this.series = null;
    this.resetMotion();
  }
  get count() { return this.series && this.series.n >= MIN_SERIES ? this.series.n : 0; }

  resetMotion() { this.torso = 0; this.dir = 0; this.lo = this.hi = null; this.cycle = []; this.lastSeen = 0; }

  threshold() {
    if (this.amps.length < 4) return this.base;
    const s = [...this.amps].sort((a, b) => a - b);
    // Le petit rebond entre deux passages de corde est plus bas que le vrai saut.
    return Math.max(this.base, 0.45 * s[Math.floor(s.length * 0.75)]);
  }

  // landmarks : 33 points normalisés, aspect : largeur / hauteur, t : ms
  // Renvoie 'absent', 'partiel' (pieds hors champ) ou 'ok'.
  update(landmarks, aspect, t) {
    this.tick(t);
    const L = landmarks;
    if (!L || Math.min(Math.max(vis(L[11]), vis(L[12])), Math.max(vis(L[23]), vis(L[24]))) < 0.5) {
      if (t - this.lastSeen > 400) this.resetMotion();
      return 'absent';
    }
    const sh = mid(L[11], L[12]), hip = mid(L[23], L[24]);
    const torso = Math.hypot((sh.x - hip.x) * aspect, sh.y - hip.y);
    if (torso < 0.04) return 'absent';
    this.lastSeen = t;
    this.torso = this.torso ? this.torso + (torso - this.torso) * 0.08 : torso;
    const k = this.torso;
    const inFrame = p => vis(p) > 0.5 && p.y < 1.01;
    // De profil, une cheville cache souvent l'autre : une seule suffit.
    const feet = [L[27], L[28]].filter(inFrame);
    const s = {
      t, u: -(sh.y + hip.y) / 2 / k, x: hip.x * aspect / k, torso,
      a: feet.length ? -feet.reduce((m, p) => m + p.y, 0) / feet.length / k : null,
    };
    this.step(s);
    return feet.length ? 'ok' : 'partiel';
  }

  step(s) {
    const thr = this.threshold();
    if (!this.lo) { this.lo = this.hi = s; this.cycle = [s]; return; }
    this.cycle.push(s);
    if (this.dir >= 0) {
      if (s.u >= this.hi.u) this.hi = s;
      if (this.dir === 0 && s.u < this.lo.u) { this.lo = s; }
      if (this.hi.u - s.u > thr) {
        const amp = this.hi.u - this.lo.u;
        if (this.dir === 1) this.peak(this.hi.t, amp);
        this.dir = -1; this.lo = s;
      } else if (this.dir === 0 && s.u - this.lo.u > thr) { this.dir = 1; this.hi = s; }
    } else {
      if (s.u <= this.lo.u) { this.lo = s; }
      if (s.u - this.lo.u > thr) {
        this.cycle = this.cycle.filter(c => c.t >= this.lo.t);
        this.dir = 1; this.hi = s;
      }
    }
    if (this.cycle.length > 120) this.cycle.splice(0, 60);
  }

  peak(t, amp) {
    const c = this.cycle;
    const range = f => { const v = c.map(f).filter(x => x !== null); return v.length > 1 ? Math.max(...v) - Math.min(...v) : null; };
    if (amp > 1.3) return;                                  // la détection a sauté d'un endroit à l'autre
    if (range(s => s.x) > 0.55) return;                     // la personne marche
    if (range(s => s.torso) > 0.35 * this.torso) return;    // elle s'approche ou s'éloigne
    const feet = range(s => s.a);
    if (feet !== null && feet < 0.04) return;               // les pieds n'ont pas quitté le sol
    const cur = this.series;
    if (cur && t - cur.last < MIN_GAP) return;
    this.amps.push(amp); if (this.amps.length > 12) this.amps.shift();
    if (cur) { cur.gap = cur.gap ? cur.gap + (t - cur.last - cur.gap) * 0.3 : t - cur.last; cur.n++; cur.last = t; }
    else this.series = { n: 1, start: t, last: t, first: [] };
    // Une fois l'amplitude connue, on retire les petits rebonds comptés au tout début.
    const q = this.series;
    if (q.first && q.first.push(amp) >= 6) {
      const thr = this.threshold(); q.n = q.first.filter(a => a >= thr).length; q.first = null;
    }
    if (this.series.n >= MIN_SERIES) this.onJump?.(this.series.n);
  }

  tick(t) {
    const s = this.series; if (!s) return;
    // Pour quelqu'un qui saute lentement, la pause doit dépasser son propre rythme.
    const pause = Math.max(this.stopMs, s.n < MIN_SERIES ? 1300 : 1.6 * s.gap);
    if (t - s.last > pause) this.finish();
  }

  finish() {
    const s = this.series; this.series = null; this.amps = [];
    if (s && s.n >= MIN_SERIES) this.onSeriesEnd?.({ n: s.n, ms: Math.round(s.last - s.start) });
  }
}
