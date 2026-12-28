// Déroulé d'une séance : objectifs, blocs effort/repos, annonces. Aucun affichage ici.
export const TYPES = ['libre', 'sauts', 'temps', 'intervalles', 'v30', 'v60', 'endurance', 'perso', 'test', 'manuel'];
const LIMITS = { v30: 30000, v60: 60000, test: 120000 };
const MIN_ENDURANCE = 10;

export function clock(ms) {
  const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
export function span(ms) {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60);
  return !m ? `${s} s` : s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
}
export function title(cfg) {
  if (cfg?.label) return cfg.label;
  switch (cfg?.type) {
    case 'sauts': return `Objectif ${cfg.jumps.toLocaleString('fr-FR')} sauts`;
    case 'temps': return `Objectif ${span(cfg.ms)}`;
    case 'intervalles': return `${cfg.rounds} × ${span(cfg.work)} / ${span(cfg.rest)}`;
    case 'v30': return '30 secondes à fond';
    case 'v60': return '1 minute à fond';
    case 'endurance': return 'Endurance sans raté';
    case 'test': return 'Test du mois';
    case 'manuel': return 'Séance ajoutée à la main';
    case 'perso': return 'Séance perso';
    default: return 'Séance libre';
  }
}
export function blocksOf(cfg) {
  let list = [];
  if (cfg.type === 'intervalles') list = Array.from({ length: cfg.rounds }, () => [{ kind: 'effort', ms: cfg.work }, { kind: 'repos', ms: cfg.rest }]).flat();
  if (cfg.type === 'perso') list = Array.from({ length: cfg.rounds || 1 }, () => cfg.blocks).flat();
  list = list.filter(b => b.ms > 0);
  while (list.at(-1)?.kind === 'repos') list.pop();         // finir sur un repos n'a pas de sens
  return list;
}

export class Engine {
  constructor(cfg = { type: 'libre' }, { minutes = true } = {}) {
    this.cfg = cfg; this.minutes = minutes;
    this.blocks = blocksOf(cfg);
    this.limit = cfg.type === 'temps' ? cfg.ms : LIMITS[cfg.type] ?? (this.blocks.length ? this.blocks.reduce((t, b) => t + b.ms, 0) : 0);
    this.t0 = null; this.pausedMs = 0; this.pauseAt = null; this.jumps = 0; this.over = false; this.said = new Set(); this.index = 0;
  }
  // Le chrono part au premier saut, pas à l'appui sur Commencer.
  begin(t) { if (this.t0 === null) this.t0 = t; }
  pause(t) { if (this.pauseAt === null) this.pauseAt = t; }
  resume(t) { if (this.pauseAt !== null) { if (this.t0 !== null) this.pausedMs += t - this.pauseAt; this.pauseAt = null; } }
  elapsed(t) { return this.t0 === null ? 0 : Math.max(0, (this.pauseAt ?? t) - this.t0 - this.pausedMs); }
  block(t) {
    let e = this.elapsed(t);
    for (let i = 0; i < this.blocks.length; i++) { if (e < this.blocks[i].ms) return { ...this.blocks[i], i, left: this.blocks[i].ms - e }; e -= this.blocks[i].ms; }
    return null;
  }
  // Part accomplie, de 0 à 1. Une séance libre n'a pas d'objectif.
  progress(t) {
    if (this.over) return 1;
    if (this.cfg.type === 'sauts') return Math.min(1, this.jumps / this.cfg.jumps);
    return this.limit ? Math.min(1, this.elapsed(t) / this.limit) : 0;
  }
  remaining(t) {
    if (this.cfg.type === 'sauts') return { jumps: Math.max(0, this.cfg.jumps - this.jumps) };
    if (this.blocks.length) return { ms: this.block(t)?.left ?? 0 };
    return this.limit ? { ms: Math.max(0, this.limit - this.elapsed(t)) } : null;
  }
  once(key) { if (this.said.has(key)) return false; this.said.add(key); return true; }

  seriesEnd(n) { if (this.cfg.type === 'endurance') { if (n >= MIN_ENDURANCE) this.over = true; else { this.t0 = null; this.pausedMs = 0; } } }

  // À appeler souvent. Renvoie ce qu'il faut dire ou sonner.
  tick(t) {
    const cues = [];
    if (this.t0 === null || this.pauseAt !== null || this.over) return cues;
    const e = this.elapsed(t);
    if (this.cfg.type === 'sauts') {
      const left = this.cfg.jumps - this.jumps;
      if (left <= 0) { this.over = true; cues.push({ beep: 'fin', say: 'Objectif atteint' }); return cues; }
      const marks = [Math.floor(this.cfg.jumps / 2), 100, 50, 10].filter((m, i) => m > 0 && (i === 0 || m < this.cfg.jumps / 2));
      const due = marks.filter(m => left <= m && !this.said.has(`s${m}`));
      if (due.length) { due.forEach(m => this.said.add(`s${m}`)); cues.push({ say: `Plus que ${left}` }); }
    } else if (this.blocks.length) {
      const b = this.block(t);
      if (!b) { this.over = true; cues.push({ beep: 'fin', say: 'Séance terminée' }); return cues; }
      if (b.i !== this.index) {
        this.index = b.i;
        cues.push(b.kind === 'repos' ? { beep: 'repos', say: `Repos, ${span(b.ms).replace(' s', ' secondes').replace(' min', ' minutes')}` } : { beep: 'effort', say: 'Saute' });
      }
      const s = Math.ceil(b.left / 1000);
      if (s <= 3 && b.ms > 5000 && this.once(`b${b.i}-${s}`)) cues.push({ beep: 'tic' });
    } else if (this.limit) {
      const left = this.limit - e, s = Math.ceil(left / 1000);
      if (left <= 0) { this.over = true; cues.push({ beep: 'fin', say: 'Temps écoulé' }); return cues; }
      if (this.limit > 45000 && left <= this.limit / 2 && this.once('moitie')) cues.push({ say: 'Mi-temps' });
      if (this.limit > 120000 && s <= 60 && this.once('min')) cues.push({ say: 'Plus qu’une minute' });
      if (s <= 10 && this.once('dix')) cues.push({ say: 'Dix secondes' });
      if (s <= 3 && this.once(`t${s}`)) cues.push({ beep: 'tic' });
    }
    const m = Math.floor(e / 60000);
    if (this.minutes && !this.blocks.length && this.cfg.type !== 'v60' && this.cfg.type !== 'test' && m > 0 && this.once(`m${m}`) && !cues.some(c => c.say)) cues.push({ say: `${m} minute${m > 1 ? 's' : ''}` });
    return cues;
  }
}
