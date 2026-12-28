// Les séances et les réglages restent sur le téléphone (localStorage).
import { TYPES } from './modes.js';
const KEY = 'corde.v1', DRAFT = 'corde.draft', OPT = 'corde.options';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const int = v => Number.isFinite(+v) && +v >= 0 ? Math.round(+v) : 0;
const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
// Comment une série s'est terminée. Absent dans les séances des premières versions.
export const ENDS = ['rate', 'pause', 'perdu', 'fin'];
export const PAINS = ['mollets', 'genoux', 'tendon'];
const some = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== 0 && v !== false && !(Array.isArray(v) && !v.length)));

// Remet au propre une séance, d'où qu'elle vienne. Les champs absents des anciennes séances restent absents.
export function clean(s) {
  if (!s || !Array.isArray(s.series) || !int(s.start)) return null;
  const series = s.series.map(x => ({ n: int(x?.n), ms: int(x?.ms), ...some({ end: ENDS.includes(x?.end) ? x.end : '', at: int(x?.at), cv: Math.min(99, int(x?.cv)) }) })).filter(x => x.n > 0);
  if (!series.length) return null;
  return {
    id: int(s.id) || int(s.start), start: int(s.start), ms: int(s.ms), series,
    ...some({
      mode: TYPES.includes(s.mode) && s.mode !== 'libre' ? s.mode : '', label: text(s.label, 60), done: s.done === true, off: int(s.off),
      cad: Array.isArray(s.cad) ? s.cad.slice(0, 4000).map(int) : [], rope: int(s.rope), rpe: Math.min(10, int(s.rpe)),
      pain: Array.isArray(s.pain) ? PAINS.filter(p => s.pain.includes(p)) : [], note: text(s.note, 1000), du: int(s.du),
      asked: s.asked === true, prog: text(s.prog, 20),
    }),
  };
}
export const load = () => { const v = read(KEY, []); return (Array.isArray(v) ? v : []).map(clean).filter(Boolean).sort((a, b) => a.start - b.start); };
export const save = list => write(KEY, list);
export const saveDraft = s => write(DRAFT, s);
export const clearDraft = () => { try { localStorage.removeItem(DRAFT); } catch {} };
export function recoverDraft() {            // l'appli a été fermée en pleine séance
  const d = clean(read(DRAFT, null)); clearDraft();
  if (d) { const l = load(); if (!l.some(s => s.id === d.id)) save([...l, d]); }
}

export const DEFAULTS = {
  sensitivity: 'normale', stopMs: 1000, voice: true, tick: false, facing: 'user', calib: null, placed: false,
  every: 50, minutes: true, rate: 1.1, volume: 1, metro: 0, sun: false, warm: false,
  goal: { type: 'seances', n: 3 }, restGap: 2, height: 0, weight: 0,
  ropes: [{ id: 1, name: 'Ma corde', kind: 'vitesse' }], rope: 1, customs: [], program: null, backupAt: 0, backupCount: 0,
};
export const options = () => { const o = read(OPT, {}); return { ...DEFAULTS, ...(o && typeof o === 'object' ? o : {}) }; };
export const saveOptions = o => write(OPT, o);

const cleanBlock = b => ({ kind: b?.kind === 'repos' ? 'repos' : 'effort', ms: Math.min(3600000, int(b?.ms)) });
// Ce qu'une sauvegarde peut ramener en plus des séances.
export function restoreExtras(x, cur) {
  const out = {};
  if (Array.isArray(x?.customs)) {
    const names = new Set(cur.customs.map(c => c.name));
    out.customs = [...cur.customs, ...x.customs.map(c => ({ name: text(c?.name, 40), rounds: Math.max(1, Math.min(50, int(c?.rounds))), blocks: (Array.isArray(c?.blocks) ? c.blocks : []).slice(0, 40).map(cleanBlock).filter(b => b.ms) })).filter(c => c.name && c.blocks.length && !names.has(c.name))];
  }
  if (Array.isArray(x?.ropes)) {
    const ids = new Set(cur.ropes.map(r => r.id));
    out.ropes = [...cur.ropes, ...x.ropes.map(r => ({ id: int(r?.id), name: text(r?.name, 30), kind: text(r?.kind, 12) })).filter(r => r.id && r.name && !ids.has(r.id))];
  }
  if (!cur.program && x?.program && typeof x.program.id === 'string') out.program = { id: text(x.program.id, 20), step: int(x.program.step), level: Math.max(0.6, Math.min(1.3, +x.program.level || 1)), why: text(x.program.why, 200) };
  return out;
}
