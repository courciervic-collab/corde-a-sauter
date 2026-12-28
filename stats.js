// Calculs sur les séances enregistrées. Aucun affichage ici.
const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0);
export const DAY = 864e5;
export const midnight = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
export const addDays = (t, n) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime(); };
export const daysBetween = (a, b) => Math.round((midnight(b) - midnight(a)) / DAY);
export const monday = t => addDays(t, -((new Date(t).getDay() + 6) % 7));

export function sessionStats(s) {
  const total = sum(s.series, x => x.n), active = sum(s.series, x => x.ms);
  const steps = sum(s.series, x => x.n - 1);               // entre n sauts il y a n - 1 intervalles
  const timed = s.series.filter(x => x.cv && x.n >= 8), known = s.series.some(x => x.end);
  return {
    total, best: Math.max(...s.series.map(x => x.n)), avg: total / s.series.length, active, steps,
    rate: active && s.mode !== 'manuel' ? steps / active * 60000 : 0, rest: Math.max(0, s.ms - active),
    misses: known ? s.series.filter(x => x.end === 'rate').length : null, pauses: known ? s.series.filter(x => x.end === 'pause').length : null,
    regular: timed.length ? regularity(sum(timed, x => x.cv * x.n) / sum(timed, x => x.n)) : null,
  };
}
// cv : écart moyen entre deux sauts, en % du rythme. Environ 4 % viennent de la caméra elle-même.
export const regularity = cv => Math.round(Math.max(0, Math.min(100, 100 - 5 * (cv - 4))));
export function variation(times) {
  if (times.length < 8) return 0;
  const gaps = times.slice(1).map((t, i) => t - times[i]), m = sum(gaps) / gaps.length;
  return Math.max(1, Math.round(Math.sqrt(sum(gaps, g => (g - m) ** 2) / gaps.length) / m * 100));
}
// Nombre de sauts par tranche de 5 secondes.
export function cadence(times, t0, ms) {
  const out = Array(Math.max(1, Math.ceil(ms / 5000))).fill(0);
  for (const t of times) { const i = Math.floor((t - t0) / 5000); if (i >= 0 && i < out.length) out[i]++; }
  return out;
}

export function globalStats(list, now = Date.now()) {
  const measured = list.filter(s => s.mode !== 'manuel'), st = measured.map(sessionStats), all = list.map(sessionStats);
  const nSeries = sum(measured, s => s.series.length), active = sum(st, x => x.active), d = new Date(now);
  const since = t => sum(list, s => s.start >= t ? sum(s.series, x => x.n) : 0);
  return {
    total: sum(all, x => x.total), sessions: list.length, best: Math.max(0, ...st.map(x => x.best)),
    avgSeries: nSeries ? sum(st, x => x.total) / nSeries : 0, avgSession: list.length ? sum(all, x => x.total) / list.length : 0,
    rate: active ? sum(st, x => x.steps) / active * 60000 : 0,
    week: since(monday(now)), month: since(new Date(d.getFullYear(), d.getMonth(), 1).getTime()), year: since(new Date(d.getFullYear(), 0, 1).getTime()),
    weekSessions: list.filter(s => s.start >= monday(now)).length,
  };
}
export function records(list) {
  const m = list.filter(s => s.mode !== 'manuel'), top = (a, f) => a.reduce((b, s) => { const v = f(s); return v > (b?.v ?? 0) ? { v, start: s.start, id: s.id } : b; }, null);
  const total = s => sum(s.series, x => x.n), only = type => m.filter(s => s.mode === type && s.done);
  return {
    series: top(m, s => Math.max(...s.series.map(x => x.n))), v30: top(only('v30'), total), v60: top(only('v60'), total),
    endurance: top(only('endurance'), s => Math.max(...s.series.map(x => x.ms))), big: top(list, total), long: top(list, s => s.ms),
  };
}
export const activeDays = list => [...new Set(list.map(s => midnight(s.start)))].sort((a, b) => a - b);
// Jours actifs qui s'enchaînent. Les jours de repos prévus (gap) ne cassent pas la suite.
export function streak(list, gap, now = Date.now()) {
  const days = activeDays(list); if (!days.length || daysBetween(days.at(-1), now) > gap + 1) return 0;
  let n = 1; for (let i = days.length - 1; i > 0 && daysBetween(days[i - 1], days[i]) <= gap + 1; i--) n++;
  return n;
}
export function previousSame(list, s) {
  return list.filter(x => x.start < s.start && (x.mode || 'libre') === (s.mode || 'libre') && (x.label || '') === (s.label || '')).at(-1);
}
// Dépense d'une corde à sauter selon la cadence (valeurs MET du Compendium of Physical Activities).
export function calories(s, weight) {
  const x = sessionStats(s); if (!weight || !x.active) return 0;
  const met = x.rate < 100 ? 8.8 : x.rate < 120 ? 11.8 : 12.3;
  return Math.round(met * 3.5 * weight / 200 * x.active / 60000);
}

const cumul = target => list => { let t = 0; for (const s of list) { t += sum(s.series, x => x.n); if (t >= target) return s.start; } };
const first = f => list => list.find(f)?.start;
const inSeries = f => first(s => s.mode !== 'manuel' && s.series.some(f));
export const BADGES = [
  ['100 sauts d’affilée', inSeries(x => x.n >= 100)], ['300 sauts d’affilée', inSeries(x => x.n >= 300)], ['Une minute sans raté', inSeries(x => x.ms >= 60000)],
  ['Cinq minutes sans raté', inSeries(x => x.ms >= 300000)], ['1 000 sauts en tout', cumul(1000)], ['10 000 sauts en tout', cumul(10000)], ['100 000 sauts en tout', cumul(100000)],
  ['10 séances', l => l[9]?.start], ['50 séances', l => l[49]?.start], ['1 000 sauts en une séance', first(s => sum(s.series, x => x.n) >= 1000)],
];
export const badges = list => BADGES.map(([name, f]) => ({ name, at: f(list) || 0 }));

// Défi de la semaine : un peu au-dessus des quatre dernières semaines, donc toujours à portée.
export function challenge(list, now = Date.now()) {
  const w0 = monday(now), past = list.filter(s => s.start < w0 && s.start >= addDays(w0, -28)), week = list.filter(s => s.start >= w0);
  const weeks = new Set(past.map(s => monday(s.start))).size, total = l => sum(l, s => sum(s.series, x => x.n));
  const best = l => Math.max(0, ...l.filter(s => s.mode !== 'manuel').flatMap(s => s.series.map(x => x.n)));
  if (past.length < 2) return { text: 'Faire 2 séances cette semaine', have: week.length, want: 2 };
  const round = v => { const p = v >= 1000 ? 100 : v >= 100 ? 10 : 5; return Math.ceil(v / p) * p; };
  const kind = Math.round(w0 / (7 * DAY)) % 3;
  if (kind === 0) { const want = round(total(past) / weeks * 1.05); return { text: `Faire ${want.toLocaleString('fr-FR')} sauts cette semaine`, have: total(week), want }; }
  if (kind === 1 && best(past)) { const want = Math.max(10, round(best(past) * 0.9)); return { text: `Tenir une série de ${want} sauts`, have: best(week), want }; }
  const want = Math.max(2, Math.min(5, Math.round(past.length / weeks))); return { text: `Faire ${want} séances cette semaine`, have: week.length, want };
}

export function csv(list, modeName, ropeName) {
  // Un tableur prendrait pour une formule un texte qui commence par = + - ou @.
  const cell = v => { let t = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`; return /[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  const p = n => String(n).padStart(2, '0'), num = (v, d = 1) => v ? v.toFixed(d).replace('.', ',') : '';
  const rows = [['Date', 'Heure', 'Séance', 'Sauts', 'Séries', 'Plus longue série', 'Moyenne par série', 'Durée (min)', 'Temps actif (min)', 'Cadence (sauts/min)', 'Régularité', 'Ratés', 'Effort ressenti', 'Douleur', 'Double unders', 'Corde', 'Note']];
  for (const s of list) {
    const x = sessionStats(s), d = new Date(s.start);
    rows.push([`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, `${p(d.getHours())}:${p(d.getMinutes())}`, modeName(s), x.total, s.mode === 'manuel' ? '' : s.series.length, s.mode === 'manuel' ? '' : x.best, s.mode === 'manuel' ? '' : num(x.avg), num(s.ms / 60000), num(x.active / 60000), num(x.rate, 0), x.regular ?? '', x.misses ?? '', s.rpe ?? '', (s.pain || []).join(', '), s.du ?? '', ropeName(s.rope), s.note ?? '']);
  }
  return '\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
