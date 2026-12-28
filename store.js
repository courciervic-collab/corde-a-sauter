// Les séances restent sur le téléphone (localStorage).
const KEY = 'corde.v1', DRAFT = 'corde.draft', OPT = 'corde.options';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const int = v => Number.isFinite(+v) && +v >= 0 ? Math.round(+v) : 0;
// Comment une série s'est terminée. Absent dans les séances d'avant cette version.
export const ENDS = ['rate', 'pause', 'perdu', 'fin'];
export function clean(s) {
  if (!s || !Array.isArray(s.series) || !int(s.start)) return null;
  const series = s.series.map(x => ({ n: int(x?.n), ms: int(x?.ms), ...(ENDS.includes(x?.end) && { end: x.end }), ...(int(x?.at) && { at: int(x.at) }) })).filter(x => x.n > 0);
  return series.length ? { id: int(s.id) || int(s.start), start: int(s.start), ms: int(s.ms), series } : null;
}
export const load = () => { const v = read(KEY, []); return (Array.isArray(v) ? v : []).map(clean).filter(Boolean).sort((a, b) => a.start - b.start); };
export const save = list => write(KEY, list);
export const saveDraft = s => write(DRAFT, s);
export const clearDraft = () => { try { localStorage.removeItem(DRAFT); } catch {} };
export function recoverDraft() {            // l'appli a été fermée en pleine séance
  const d = clean(read(DRAFT, null)); clearDraft();
  if (d) { const l = load(); if (!l.some(s => s.id === d.id)) save([...l, d]); }
}
export const options = () => ({ sensitivity: 'normale', stopMs: 1000, voice: true, tick: false, facing: 'user', calib: null, ...read(OPT, {}) });
export const saveOptions = o => write(OPT, o);

const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
export function sessionStats(s) {
  const total = sum(s.series, x => x.n), ms = sum(s.series, x => x.ms);
  // Entre n sauts il y a n - 1 intervalles.
  const steps = sum(s.series, x => x.n - 1);
  return { total, best: Math.max(...s.series.map(x => x.n)), misses: s.series.some(x => x.end) ? s.series.filter(x => x.end === 'rate').length : null, avg: total / s.series.length, rate: ms ? steps / ms * 60000 : 0, steps, ms };
}
export function globalStats(list, now = new Date()) {
  const st = list.map(sessionStats), total = sum(st, x => x.total), nSeries = sum(list, s => s.series.length);
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getDay() + 6) % 7).getTime();
  const ms = sum(st, x => x.ms);
  return {
    total, sessions: list.length, best: Math.max(0, ...st.map(x => x.best)),
    avgSeries: nSeries ? total / nSeries : 0, avgSession: list.length ? total / list.length : 0,
    rate: ms ? sum(st, x => x.steps) / ms * 60000 : 0,
    week: sum(st.filter((_, i) => list[i].start >= monday), x => x.total),
  };
}
