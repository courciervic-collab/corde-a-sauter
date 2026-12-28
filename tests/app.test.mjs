// Déroulé des séances, statistiques, coach et sauvegardes. Lancer : node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'corde-'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
for (const f of ['modes', 'store', 'stats', 'coach']) cpSync(new URL(`../${f}.js`, import.meta.url), join(dir, `${f}.js`));
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const get = f => import(pathToFileURL(join(dir, `${f}.js`)));
const modes = await get('modes'), store = await get('store'), st = await get('stats'), coach = await get('coach');
const { Engine } = modes;
const NOW = new Date(2026, 11, 30, 18).getTime(), ago = (d, x = {}) => ({ id: NOW - d * st.DAY, start: NOW - d * st.DAY, ms: 600000, series: [{ n: 100, ms: 50000, end: 'rate' }, { n: 50, ms: 25000, end: 'fin' }], ...x });
const play = (e, from, to, step = 100) => { const out = []; for (let t = from; t <= to; t += step) out.push(...e.tick(t).map(c => ({ ...c, t }))); return out; };

test('le chrono part au premier saut et les pauses ne comptent pas', () => {
  const e = new Engine({ type: 'temps', ms: 60000 });
  assert.equal(e.elapsed(9000), 0); e.begin(10000); assert.equal(e.elapsed(15000), 5000);
  e.pause(15000); assert.equal(e.elapsed(40000), 5000); e.resume(40000); assert.equal(e.elapsed(45000), 10000);
  play(e, 45000, 94900); assert.equal(e.over, false); play(e, 95000, 95100); assert.equal(e.over, true);
});
test('objectif sauts : annonce le restant une fois puis termine', () => {
  const e = new Engine({ type: 'sauts', jumps: 250 }); e.begin(0); const said = [];
  for (let n = 1; n <= 250; n++) { e.jumps = n; said.push(...e.tick(n * 400).filter(c => c.say).map(c => c.say)); }
  assert.deepEqual(said.filter(s => s.startsWith('Plus')), ['Plus que 125', 'Plus que 100', 'Plus que 50', 'Plus que 10']);
  assert.equal(said.at(-1), 'Objectif atteint'); assert.equal(e.over, true);
});
test('Tabata : 8 efforts, 7 repos, tics avant chaque changement', () => {
  const e = new Engine({ type: 'intervalles', rounds: 8, work: 20000, rest: 10000 }); e.begin(0); const c = play(e, 0, 240000);
  assert.equal(c.filter(x => x.beep === 'repos').length, 7); assert.equal(c.filter(x => x.beep === 'effort').length, 7);
  assert.equal(c.filter(x => x.beep === 'tic').length, 45); const fin = c.find(x => x.beep === 'fin'); assert.equal(fin.t, 230000);
});
test('endurance : un raté court repart de zéro, un vrai raté termine', () => {
  const e = new Engine({ type: 'endurance' }); e.begin(0); e.seriesEnd(4); assert.equal(e.over, false); assert.equal(e.t0, null);
  e.begin(9000); e.seriesEnd(60); assert.equal(e.over, true);
});
test('la séance libre ne se termine jamais seule', () => { const e = new Engine(); e.begin(0); play(e, 0, 7200000, 1000); assert.equal(e.over, false); });

test('une séance de la première version est relue sans rien perdre', () => {
  const old = { id: 5, start: 1700000000000, ms: 9000, series: [{ n: 12, ms: 5000 }] };
  assert.deepEqual(store.clean(old), old);
});
test('les nouveaux champs survivent à une sauvegarde, les valeurs folles non', () => {
  const s = store.clean({ id: 9, start: 9, ms: 1, mode: 'v30', done: true, rpe: 99, pain: ['tendon', 'x'], note: 'ok', series: [{ n: 3, ms: 2, end: 'rate', at: 4, cv: 6 }, { n: 0 }, null] });
  assert.deepEqual(store.clean(JSON.parse(JSON.stringify(s))), s); assert.equal(s.rpe, 10); assert.deepEqual(s.pain, ['tendon']); assert.equal(s.series.length, 1);
  for (const bad of [null, {}, { series: [] }, { start: 'x', series: [{ n: 1 }] }]) assert.equal(store.clean(bad), null);
});
test('une séance interrompue est récupérée une seule fois', () => {
  store.save([]); store.saveDraft(ago(1)); store.recoverDraft(); store.recoverDraft(); assert.equal(store.load().length, 1);
});
test('les réglages de la version précédente sont gardés', () => {
  mem['corde.options'] = '{"sensitivity":"forte","stopMs":1500}'; const o = store.options(); assert.equal(o.stopMs, 1500); assert.equal(o.sensitivity, 'forte'); assert.equal(o.every, 50);
});

test('statistiques d’une séance', () => {
  const x = st.sessionStats(ago(0)); assert.equal(x.total, 150); assert.equal(x.best, 100); assert.equal(x.avg, 75); assert.equal(x.misses, 1); assert.equal(Math.round(x.rate), Math.round(148 / 75 * 60));
  assert.equal(st.sessionStats({ ms: 1, series: [{ n: 5, ms: 1 }] }).misses, null);
});
test('régularité : un rythme stable vaut mieux', () => {
  const even = Array.from({ length: 30 }, (_, i) => i * 450), shaky = even.map((t, i) => t + (i % 2) * 120);
  assert.ok(st.regularity(st.variation(even)) === 100); assert.ok(st.regularity(st.variation(shaky)) < 40);
});
test('cadence par tranche de 5 secondes', () => assert.deepEqual(st.cadence([0, 1000, 5200, 9000, 10001], 0, 12000), [2, 2, 1]));
test('une séance ajoutée à la main ne crée pas de record de série', () => {
  const l = [ago(2), ago(1, { mode: 'manuel', series: [{ n: 5000, ms: 1 }] })]; assert.equal(st.records(l).series.v, 100); assert.equal(st.globalStats(l, NOW).best, 100); assert.equal(st.globalStats(l, NOW).total, 5150);
});
test('les jours de repos prévus ne cassent pas la suite', () => {
  assert.equal(st.streak([ago(7), ago(4), ago(1)], 2, NOW), 3); assert.equal(st.streak([ago(7), ago(4), ago(1)], 1, NOW), 1); assert.equal(st.streak([ago(5)], 2, NOW), 0);
});
test('le défi reste à portée', () => {
  for (let k = 0; k < 6; k++) { const now = NOW + k * 7 * st.DAY, l = [9, 11, 16, 18].map(d => ({ ...ago(0), start: now - d * st.DAY })); const c = st.challenge(l, now); assert.ok(c.want >= 2 && c.want <= 330, JSON.stringify(c)); }
});
test('le tableur ne peut pas exécuter une note', () => {
  const t = st.csv([ago(0, { note: '=1+1;"a"' })], modes.title, () => ''); assert.ok(t.includes(`"'=1+1;""a"""`)); assert.equal(t.split('\r\n').length, 2);
});

test('chaque étape de chaque programme donne une séance valable', () => {
  for (const [id, p] of Object.entries(coach.PROGRAMS)) for (const level of [0.6, 1, 1.2]) p.steps.forEach((_, step) => { const s = coach.stepConfig({ id, step, level }); assert.ok(modes.TYPES.includes(s.cfg.type)); const e = new Engine(s.cfg); assert.ok(e.limit >= 10000 && e.limit <= 45 * 60000, `${id} ${step}`); });
  assert.equal(coach.stepConfig({ id: 'debutant', step: 999 }), null); assert.equal(coach.stepConfig({ id: 'inconnu', step: 0 }), null);
});
test('le programme s’allège, se durcit, ou se répète', () => {
  const p = { id: 'debutant', step: 2, level: 1 }, r = x => coach.adapt(p, ago(0, x));
  assert.ok(r({ rpe: 10 }).level < 1); assert.ok(r({ rpe: 3 }).level > 1); assert.equal(r({ pain: ['genoux'] }).step, 2); assert.equal(r({}).step, 3);
});
test('la douleur qui revient demande d’arrêter', () => {
  assert.equal(coach.caution([ago(5, { pain: ['tendon'] }), ago(3, { pain: ['tendon'] })], NOW).stop, true); assert.equal(coach.caution([ago(5), ago(3)], NOW), null);
  assert.equal(coach.today([ago(0)], null, NOW).rest, true); assert.ok(coach.today([], null, NOW).cfg); assert.ok(coach.today([ago(2)], { id: 'debutant', step: 0, level: 1 }, NOW).cfg.prog);
});
test('longueur de corde', () => { for (const h of [150, 175, 195]) { const c = coach.ropeLength(h, 'debut'); assert.ok(c > h + 50 && c < h + 110, `${h} ${c}`); assert.ok(coach.ropeLength(h, 'vite') < c); } });
