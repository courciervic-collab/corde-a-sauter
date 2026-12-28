import * as store from './store.js';
import * as st from './stats.js';
import * as coach from './coach.js';
import { title, clock, span } from './modes.js';
import { SENSITIVITY, calibrate, recount } from './detector.js';
import { start, isLive, runGuide } from './live.js';
import { $, nf, nf1, jumps, day, shortDay, hour, el, btn, seg, stepper, field, check, tiles, sheet, closeSheet, toast, svg, lineChart, setSound, say } from './ui.js';

store.recoverDraft();
let sessions = store.load(), opts = store.options(), metric = 'best', range = 30, month = 0;
setSound(opts);
const setOpt = o => { opts = { ...opts, ...o }; store.saveOptions(opts); setSound(opts); };
const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter(Boolean));
const plural = (n, w) => `${nf.format(n)} ${w}${n > 1 ? 's' : ''}`;
const ropeName = id => opts.ropes.find(r => r.id === id)?.name ?? '';
const NAMED = ['sauts', 'temps', 'intervalles'];
const modeName = s => title({ type: !s.label && NAMED.includes(s.mode) ? 'perso' : s.mode, label: s.label });

function commit(list) {
  sessions = list;
  if (!store.save(list)) toast("Le téléphone refuse d'enregistrer. Libère de la place ou quitte la navigation privée.");
  render();
}
const edit = (id, change) => commit(sessions.map(s => s.id === id ? store.clean({ ...s, ...change }) ?? s : s));

/* ---------- Pages ---------- */
const PAGES = ['sauter', 'progres', 'coach', 'reglages'];
function route() {
  const page = PAGES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'sauter';
  for (const p of PAGES) $(`p-${p}`).hidden = p !== page;
  for (const a of document.querySelectorAll('nav a')) a.toggleAttribute('aria-current', a.hash === `#${page}`);
  scrollTo(0, 0); render();
}
addEventListener('hashchange', () => { closeSheet(); route(); });
function render() {
  if (isLive()) return;
  renderHome();
  if (!$('p-progres').hidden) renderProgress();
  if (!$('p-coach').hidden) renderCoach();
  if (!$('p-reglages').hidden) renderSettings();
}

/* ---------- Accueil ---------- */
const bar = (have, want) => { const b = el('i'); b.style.width = `${Math.min(100, have / want * 100)}%`; return el('div', { className: 'bar2', role: 'img', 'aria-label': `${nf.format(have)} sur ${nf.format(want)}` }, b); };
function renderHome() {
  const g = st.globalStats(sessions), has = sessions.length > 0;
  $('homeBest').textContent = nf.format(g.best); $('homeBest').parentElement.classList.toggle('long', g.best > 999);
  $('homeBestLabel').textContent = g.best ? "sauts sans t'arrêter, ton record" : "ton record t'attend";
  $('howto').open = !opts.placed;
  $('backup').hidden = !(sessions.length - opts.backupCount >= 10 && Date.now() - opts.backupAt > 14 * st.DAY);
  const t = coach.today(sessions, opts.program);
  fill($('today'), el('div', { className: `card${t.rest ? ' calm' : ''}` }, el('p', { className: 'over', text: "Aujourd'hui" }), el('h2', { text: t.title }), el('p', { text: t.why }),
    t.cfg && btn(t.rest ? 'La faire quand même' : 'Lancer cette séance', () => launch(t.cfg), t.rest ? 'outline' : 'solid')));
  const goal = opts.goal, have = goal.type === 'sauts' ? g.week : g.weekSessions, c = st.challenge(sessions), run = st.streak(sessions, opts.restGap);
  fill($('week'), el('h2', { text: 'Ta semaine' }),
    el('div', { className: 'meter' }, el('p', {}, el('b', { text: `${nf.format(have)} sur ${nf.format(goal.n)} ` }), goal.type === 'sauts' ? 'sauts' : 'séances', have >= goal.n ? ', objectif atteint' : ''), bar(have, goal.n)),
    has && el('div', { className: 'meter' }, el('p', {}, el('b', { text: 'Défi : ' }), `${c.text}${c.have >= c.want ? ', réussi' : ''}`), bar(c.have, c.want)),
    run > 1 && el('p', { className: 'soft', text: `${run} jours d'entraînement qui s'enchaînent, repos prévus compris.` }));
}
const MODES = [
  ['Objectif sauts', '100, 250, 500, 1 000 ou plus', pickJumps], ['Objectif temps', 'De 1 minute à 1 heure', pickTime], ['Intervalles', 'Effort et repos en alternance', pickIntervals],
  ['30 secondes', 'Le plus de sauts possible', () => pick({ type: 'v30' }, 'Le chrono part à ton premier saut et tout s’arrête à 30 secondes.')],
  ['1 minute', 'Le plus de sauts possible', () => pick({ type: 'v60' }, 'Le chrono part à ton premier saut et tout s’arrête à une minute.')],
  ['Endurance', 'Tenir le plus longtemps sans raté', () => pick({ type: 'endurance' }, 'La séance se termine à ton premier raté. En dessous de 10 sauts, tu repars de zéro.')],
  ['Mes séances', 'Crée et retrouve tes enchaînements', pickCustom],
];
$('modes').append(...MODES.map(([name, sub, go]) => el('button', { type: 'button', on: { click: go } }, el('b', { text: name }), el('span', { text: sub }))));

const startRow = getCfg => [check('Échauffement guidé avant (2 min 20)', opts.warm, v => setOpt({ warm: v })), el('div', { className: 'row' }, btn('Fermer', closeSheet, 'outline'), btn('Commencer', () => launch(getCfg()), 'solid'))];
function pick(cfg, text) {
  const r = st.records(sessions)[cfg.type];
  sheet(title(cfg), el('p', { text }), r && el('p', { className: 'soft', text: `Ton record : ${cfg.type === 'endurance' ? span(r.v) : jumps(r.v)}, le ${day(r.start)}.` }), startRow(() => cfg));
}
function pickJumps() {
  let n = 250; const box = el('div'), free = () => stepper(n, { min: 10, max: 20000, step: v => v >= 1000 ? 100 : v >= 100 ? 50 : 10, label: 'Sauts' }, v => { n = v; paint(); });
  const choice = seg([[100, '100'], [250, '250'], [500, '500'], [1000, '1 000']], n, v => { n = v; box.replaceChildren(free()); }, 'Objectif'), paint = () => { for (const b of choice.children) b.setAttribute('aria-pressed', +b.value === n); };
  box.append(free()); sheet('Objectif sauts', choice, box, el('p', { className: 'soft', text: 'La voix annonce ce qu’il reste, et la séance se termine toute seule.' }), startRow(() => ({ type: 'sauts', jumps: n })));
}
function pickTime() {
  let m = 5; const box = el('div'), free = () => stepper(m, { min: 1, max: 60, fmt: v => `${v} min`, label: 'Minutes' }, v => { m = v; for (const b of choice.children) b.setAttribute('aria-pressed', +b.value === m); });
  const choice = seg([[1, '1 min'], [5, '5 min'], [10, '10 min'], [20, '20 min']], m, v => { m = v; box.replaceChildren(free()); }, 'Durée');
  box.append(free()); sheet('Objectif temps', choice, box, el('p', { className: 'soft', text: 'Le chrono part à ton premier saut.' }), startRow(() => ({ type: 'temps', ms: m * 60000 })));
}
const secs = v => span(v * 1000), secStep = v => v >= 120 ? 30 : v >= 60 ? 15 : 5;
function pickIntervals() {
  const c = { work: 30, rest: 30, rounds: 10 }, box = el('div'), total = el('p', { className: 'soft' });
  const paint = () => { total.textContent = `Durée : ${span((c.rounds * (c.work + c.rest) - c.rest) * 1000)}.`; };
  const free = () => { box.replaceChildren(field('Effort', stepper(c.work, { min: 5, max: 600, step: secStep, fmt: secs, label: 'Effort' }, v => { c.work = v; paint(); })), field('Repos', stepper(c.rest, { min: 5, max: 600, step: secStep, fmt: secs, label: 'Repos' }, v => { c.rest = v; paint(); })), field('Répétitions', stepper(c.rounds, { min: 1, max: 60, label: 'Répétitions' }, v => { c.rounds = v; paint(); }))); paint(); };
  const set = v => { [c.work, c.rest, c.rounds] = v.split('-').map(Number); free(); };
  free(); sheet('Intervalles', seg([['30-30-10', '30 / 30'], ['40-20-10', '40 / 20'], ['20-10-8', 'Tabata']], '30-30-10', set, 'Préréglages'), box, total, startRow(() => ({ type: 'intervalles', work: c.work * 1000, rest: c.rest * 1000, rounds: c.rounds })));
}
const customCfg = c => ({ type: 'perso', blocks: c.blocks, rounds: c.rounds, label: c.name });
function pickCustom() {
  sheet('Mes séances', opts.customs.length ? el('ul', { className: 'rows' }, opts.customs.map((c, i) => el('li', {}, el('div', {}, el('b', { text: c.name }), el('span', { text: `${plural(c.blocks.length, 'bloc')}, ${c.rounds} fois` })), btn('Modifier', () => editCustom(i)), btn('Lancer', () => launch(customCfg(c)), 'solid'))))
    : el('p', { text: 'Enchaîne des blocs d’effort et de repos, donne un nom, et retrouve ta séance ici.' }),
  el('div', { className: 'row' }, btn('Fermer', closeSheet, 'outline'), btn('Créer une séance', () => editCustom(-1), 'solid')));
}
function editCustom(i) {
  const c = structuredClone(opts.customs[i] ?? { name: '', rounds: 1, blocks: [{ kind: 'effort', ms: 60000 }, { kind: 'repos', ms: 30000 }] });
  const list = el('ul', { className: 'rows blocks' }), name = el('input', { id: 'customName', type: 'text', maxLength: 40, value: c.name, placeholder: 'Par exemple Pyramide' });
  const paint = () => list.replaceChildren(...c.blocks.map((b, k) => el('li', { className: b.kind }, el('b', { text: b.kind === 'repos' ? 'Repos' : 'Effort' }), stepper(b.ms / 1000, { min: 5, max: 3600, step: secStep, fmt: secs, label: 'Durée' }, v => { b.ms = v * 1000; }), btn('Retirer', () => { c.blocks.splice(k, 1); paint(); }))));
  const add = kind => () => { if (c.blocks.length < 40) c.blocks.push({ kind, ms: kind === 'repos' ? 30000 : 60000 }); paint(); };
  paint();
  sheet(i < 0 ? 'Nouvelle séance' : 'Modifier la séance', el('label', { className: 'field', for: 'customName' }, el('h3', { text: 'Nom' }), name), field('Blocs', list, el('div', { className: 'row' }, btn('Ajouter effort', add('effort'), 'outline'), btn('Ajouter repos', add('repos'), 'outline'))),
    field('Répéter le tout', stepper(c.rounds, { min: 1, max: 50, fmt: v => `${v} fois`, label: 'Répétitions' }, v => { c.rounds = v; })),
    el('div', { className: 'row' }, i >= 0 && btn('Supprimer', () => { setOpt({ customs: opts.customs.filter((_, k) => k !== i) }); pickCustom(); }, 'danger'), btn('Enregistrer', () => {
      if (!c.blocks.some(b => b.kind === 'effort')) { toast('Ajoute au moins un bloc d’effort'); return; }
      c.name = name.value.trim() || 'Ma séance'; setOpt({ customs: i < 0 ? [...opts.customs, c] : opts.customs.map((x, k) => k === i ? c : x) }); pickCustom();
    }, 'solid')));
}

/* ---------- Lancer, puis enregistrer ---------- */
function launch(cfg = { type: 'libre' }, warm = opts.warm && cfg.type !== 'libre') {
  closeSheet();
  if (NAMED.includes(cfg.type) && !cfg.label) cfg = { ...cfg, label: title(cfg) };   // pour retrouver l'objectif dans l'historique
  const go = () => start(cfg, { ...opts, setFacing: facing => setOpt({ facing }) }, { best: st.globalStats(sessions).best, onDone: finished });
  if (warm) runGuide(coach.WARMUP, ok => ok ? go() : render()); else go();
}
$('start').addEventListener('click', () => launch());
function finished({ session: s, progress, cfg, calib, started }) {
  if (calib) { askCalibration(calib); return; }
  scrollTo(0, 0);
  if (!s) { render(); if (started) toast("Aucune série comptée, rien n'est enregistré"); return; }
  const before = st.records(sessions), had = st.badges(sessions).filter(b => b.at).map(b => b.name);
  setOpt({ placed: true }); commit([...sessions, s]); navigator.storage?.persist?.().catch(() => {});
  const after = st.records(sessions), won = Object.keys(after).filter(k => before[k] && after[k]?.id === s.id && after[k].v > before[k].v);
  const fresh = st.badges(sessions).filter(b => b.at && !had.includes(b.name)).map(b => b.name);
  const news = [won.length && `Record battu : ${won.map(k => RECORDS[k][0].toLowerCase()).join(', ')}.`, fresh.length && `Nouvelle étape : ${fresh.join(', ')}.`].filter(Boolean);
  // Le programme avance tout de suite, puis se recale à la fermeture de la fiche selon l'effort et la douleur notés.
  if (cfg.prog && opts.program?.id === cfg.prog && progress >= 0.6) {
    const was = opts.program; setOpt({ program: coach.adapt(was, sessions.find(x => x.id === s.id)) });
    $('sheet').addEventListener('close', function next() {
      if (isLive()) return; $('sheet').removeEventListener('close', next);
      const now = sessions.find(x => x.id === s.id); if (now && opts.program?.id === cfg.prog) { setOpt({ program: coach.adapt(was, now) }); render(); toast(opts.program.why); }
    });
  }
  openDetail(s.id, { fresh: true, news, title: won.length ? 'Nouveau record !' : 'Séance enregistrée', partial: cfg.prog && progress < 0.6 });
}

/* ---------- Fiche d'une séance ---------- */
const END = { rate: 'raté', pause: 'pause', perdu: 'pieds perdus', fin: 'fin' };
const PAIN = { mollets: 'Mollets', genoux: 'Genoux', tendon: 'Tendon d’Achille' };
function openDetail(id, extra = {}) {
  const s = sessions.find(x => x.id === id); if (!s) { closeSheet(); return; }
  const x = st.sessionStats(s), manual = s.mode === 'manuel', prev = st.previousSame(sessions, s), kcal = st.calories(s, opts.weight), again = () => openDetail(id, extra);
  const diff = prev && x.total - st.sessionStats(prev).total;
  const chart = el('div', { className: 'chart low' }), curve = !manual && s.cad?.length > 2;
  const rpe = seg(Array.from({ length: 10 }, (_, i) => [i + 1, i + 1]), s.rpe ?? 0, v => edit(id, { rpe: v }), 'Effort ressenti'); rpe.classList.add('ten');
  const pains = el('div', { className: 'chips' }, store.PAINS.map(p => { const b = btn(PAIN[p], () => { const cur = sessions.find(q => q.id === id).pain ?? []; const on = !cur.includes(p); edit(id, { pain: on ? [...cur, p] : cur.filter(q => q !== p) }); b.setAttribute('aria-pressed', on); }); b.setAttribute('aria-pressed', !!s.pain?.includes(p)); return b; }));
  const note = el('textarea', { id: 'note', rows: 2, maxLength: 1000, value: s.note ?? '', placeholder: 'Le micro de ton clavier permet aussi de dicter', on: { change: e => edit(id, { note: e.target.value }) } });
  sheet(extra.title || day(s.start),
    el('p', { className: 'soft', text: `${modeName(s)}, ${extra.fresh ? '' : `${hour(s.start)}, `}${clock(s.ms)}${ropeName(s.rope) && opts.ropes.length > 1 ? `, ${ropeName(s.rope)}` : ''}` }),
    (extra.news ?? []).map(t => el('p', { className: 'news', text: t })), extra.partial && el('p', { text: 'Séance arrêtée avant la fin : le programme te la reproposera.' }),
    tiles(el('dl', { className: 'tiles' }), [['Total', nf.format(x.total), 'sauts'], !manual && ['Plus longue série', nf.format(x.best), 'sauts'], !manual && ['Moyenne par série', nf1.format(x.avg), 'sauts'], !manual && ['Cadence', nf.format(Math.round(x.rate)), 'par minute'],
      x.misses !== null && ['Ratés', nf.format(x.misses)], !manual && ['Temps actif', clock(x.active)], !manual && ['Temps de pause', clock(x.rest + (s.off ?? 0))], x.regular !== null && ['Régularité', x.regular, 'sur 100'], kcal > 0 && ['Calories, estimation', kcal, 'kcal'], s.du && ['Double unders notés', s.du]]),
    x.regular !== null && el('p', { className: 'soft', text: 'Régularité : 100 veut dire que tes sauts tombent tous au même rythme.' }),
    diff !== undefined && diff !== 0 && el('p', { text: `${jumps(Math.abs(diff))} de ${diff > 0 ? 'plus' : 'moins'} que le ${day(prev.start)}, dans le même mode.` }),
    s.prog === 'double' && field('Combien de double unders réussis ?', stepper(s.du ?? 0, { min: 0, max: 2000, label: 'Double unders' }, v => edit(id, { du: v })), el('p', { className: 'soft', text: 'La caméra ne sait pas les compter, c’est toi qui notes.' })),
    curve && field('Cadence pendant la séance', chart),
    field('Effort ressenti', rpe, el('p', { className: 'soft', text: '1 : très facile. 10 : impossible d’en faire plus.' })), field('Une douleur ?', pains), el('label', { className: 'field', for: 'note' }, el('h3', { text: 'Note' }), note),
    !manual && field('Séries', el('ul', { className: 'series' }, s.series.map((q, i) => { const b = el('i'); b.style.width = `${Math.max(2, q.n / x.best * 100)}%`; return el('li', {}, el('b', { text: nf.format(q.n) }), el('div', {}, b), el('span', { text: END[q.end] ?? '' }), btn('Corriger', () => fixSeries(id, i, extra))); }))),
    el('div', { className: 'row' }, btn('Partager', () => share(s), 'outline'), extra.fresh && btn('Étirements', () => { closeSheet(); runGuide(coach.STRETCH, render); }, 'outline')),
    el('div', { className: 'row' }, btn('Supprimer', () => { const old = sessions; closeSheet(); commit(sessions.filter(q => q.id !== id)); toast('Séance supprimée', () => commit(old)); }, 'danger'), btn('Fermer', closeSheet, 'solid')));
  if (curve) lineChart(chart, s.cad.map((n, i) => ({ v: n * 12, x: clock(i * 5000) })), { label: 'Cadence par tranche de 5 secondes', unit: 'par minute', dots: false });
}
function fixSeries(id, i, extra) {
  const s = sessions.find(x => x.id === id), q = { ...s.series[i] }, old = sessions, back = () => openDetail(id, extra);
  sheet('Corriger la série', el('p', { className: 'soft', text: `L'appli a compté ${jumps(q.n)}.` }), stepper(q.n, { min: 1, max: 20000, label: 'Sauts' }, v => { q.n = v; }),
    field('Elle s’est terminée par', seg([['rate', 'Raté'], ['pause', 'Pause'], ['fin', 'Fin']], q.end ?? '', v => { q.end = v; }, 'Fin de série')),
    el('div', { className: 'row' }, btn('Retirer la série', () => { const series = s.series.filter((_, k) => k !== i); if (series.length) { edit(id, { series }); back(); } else { closeSheet(); commit(sessions.filter(x => x.id !== id)); } toast('Série retirée', () => commit(old)); }, 'danger'), btn('Enregistrer', () => { edit(id, { series: s.series.map((z, k) => k === i ? q : z) }); back(); }, 'solid')),
    el('div', { className: 'row' }, btn('Annuler', back, 'outline')));
}
$('manual').addEventListener('click', () => {
  let n = 500, m = 10; const pad = v => String(v).padStart(2, '0'), d = new Date(), today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const when = el('input', { id: 'when', type: 'date', value: today, max: today });
  sheet('Ajouter une séance', el('label', { className: 'field', for: 'when' }, el('h3', { text: 'Jour' }), when), field('Sauts', stepper(n, { min: 10, max: 50000, step: v => v >= 1000 ? 100 : 10, label: 'Sauts' }, v => { n = v; })), field('Durée', stepper(m, { min: 1, max: 240, fmt: v => `${v} min`, label: 'Durée' }, v => { m = v; })),
    el('p', { className: 'soft', text: 'Elle compte dans les totaux et le calendrier, pas dans le record de série.' }),
    el('div', { className: 'row' }, btn('Annuler', closeSheet, 'outline'), btn('Ajouter', () => {
      const t = new Date(`${when.value}T12:00`).getTime(); if (!(t > 0) || when.value > today) { toast('Choisis un jour valable'); return; }
      const now = Date.now(), at = Math.min(t, now); let id = at; while (sessions.some(s => s.id === id)) id++;
      closeSheet(); commit([...sessions, store.clean({ id, start: at, ms: m * 60000, mode: 'manuel', rope: opts.rope, series: [{ n, ms: m * 60000 }] })].sort((a, b) => a.start - b.start));
    }, 'solid')));
});

/* Carte à partager, dessinée sur le téléphone */
function share(s) {
  const x = st.sessionStats(s), c = el('canvas', { width: 1080, height: 1350 }), g = c.getContext('2d'), F = 'Archivo, sans-serif';
  g.fillStyle = '#b8341d'; g.fillRect(0, 0, 1080, 1350);
  g.strokeStyle = 'rgb(255 255 255 / .3)'; g.lineWidth = 8; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(1350, 1650, 700 + i * 190, 0, 7); g.stroke(); }
  g.strokeStyle = '#fff'; g.lineWidth = 22; g.lineCap = 'round'; g.beginPath(); g.moveTo(170, 330); g.bezierCurveTo(120, 1060, 960, 1060, 910, 330); g.stroke();
  g.fillStyle = '#14233f'; for (const px of [142, 882]) { g.beginPath(); g.roundRect(px, 170, 56, 180, 28); g.fill(); }
  g.fillStyle = '#fff'; g.textAlign = 'center';
  g.font = `850 ${x.total > 9999 ? 210 : 270}px ${F}`; g.fillText(nf.format(x.total), 540, 560); g.font = `650 54px ${F}`; g.fillText('sauts', 540, 650);
  [['Plus longue série', s.mode === 'manuel' ? '' : nf.format(x.best)], ['Cadence', x.rate ? `${Math.round(x.rate)} / min` : ''], ['Durée', clock(s.ms)]].filter(r => r[1]).forEach(([k, v], i, a) => { const px = 1080 * (i + 0.5) / a.length; g.font = `800 80px ${F}`; g.fillText(v, px, 1120); g.font = `500 36px ${F}`; g.fillText(k, px, 1180); });
  g.font = `600 38px ${F}`; g.fillText(day(s.start), 540, 1285);
  c.toBlob(async blob => {
    const file = new File([blob], 'corde-a-sauter.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    download(file.name, blob); toast('Image téléchargée');
  }, 'image/png');
}
function download(name, blob) { const href = URL.createObjectURL(blob); el('a', { href, download: name }).click(); setTimeout(() => URL.revokeObjectURL(href), 10000); }

/* ---------- Progrès ---------- */
const RECORDS = { series: ['Plus longue série', jumps], v30: ['En 30 secondes', jumps], v60: ['En 1 minute', jumps], endurance: ['Endurance sans raté', span], big: ['Plus grosse séance', jumps], long: ['Plus longue séance', clock] };
const NOTES = { best: 'Ta plus longue série sans arrêt, séance par séance.', avg: 'Nombre moyen de sauts par série, séance par séance.', total: 'Nombre total de sauts, séance par séance.' };
const press = (id, v) => { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset.v === String(v)); };
function drawProgress() {
  const list = (metric === 'total' ? sessions : sessions.filter(s => s.mode !== 'manuel')).slice(range ? -range : 0);
  if (list.length) lineChart($('chart'), list.map(s => ({ v: st.sessionStats(s)[metric], x: shortDay(s.start) })), { label: `${NOTES[metric]} Le détail est dans la liste des séances.`, unit: 'sauts' });
  else $('chart').replaceChildren(el('p', { className: 'soft', text: 'Cette courbe commence à ta première séance comptée par l’appli.' }));
}
function renderProgress() {
  const has = sessions.length > 0, g = st.globalStats(sessions); $('none').hidden = has; $('full').hidden = !has; if (!has) return;
  press('metric', metric); press('range', range); $('range').hidden = sessions.length <= 30; $('chartNote').textContent = NOTES[metric]; drawProgress();
  tiles($('tiles'), [['Moyenne par série', nf1.format(g.avgSeries), 'sauts'], ['Moyenne par séance', nf.format(Math.round(g.avgSession)), 'sauts'], ['Cadence', nf.format(Math.round(g.rate)), 'par minute'],
    ['Cette semaine', nf.format(g.week), 'sauts'], ['Ce mois-ci', nf.format(g.month), 'sauts'], ['Cette année', nf.format(g.year), 'sauts'], ['Depuis le début', nf.format(g.total), 'sauts'], ['Séances', nf.format(g.sessions)]]);
  const r = st.records(sessions);
  $('records').replaceChildren(...Object.entries(RECORDS).map(([k, [name, fmt]]) => el('li', {}, el('div', {}, el('b', { text: name }), el('span', { text: r[k] ? shortDay(r[k].start) : 'Pas encore tenté' })), el('strong', { text: r[k] ? fmt(r[k].v) : '–' }))));
  renderCalendar();
  $('badges').replaceChildren(...st.badges(sessions).map(b => el('li', { className: b.at ? 'got' : '' }, el('b', { text: b.name }), el('span', { text: b.at ? shortDay(b.at) : 'À venir' }))));
  $('history').replaceChildren(...[...sessions].reverse().slice(0, range === 0 ? undefined : 60).map(s => {
    const x = st.sessionStats(s);
    return el('li', {}, el('button', { type: 'button', on: { click: () => openDetail(s.id) } }, el('b', { text: `${day(s.start)}, ${hour(s.start)}` }), el('span', { text: `${modeName(s)}, ${jumps(x.total)}` }), el('span', { className: 'n', text: s.mode === 'manuel' ? '–' : nf.format(x.best), title: 'Plus longue série' })));
  }));
}
function renderCalendar() {
  const now = new Date(), d = new Date(now.getFullYear(), now.getMonth() + month, 1), y = d.getFullYear(), m = d.getMonth(), totals = {};
  for (const s of sessions) { const k = st.midnight(s.start); totals[k] = (totals[k] ?? 0) + st.sessionStats(s).total; }
  const cells = Array((d.getDay() + 6) % 7).fill(null).map(() => el('span')); let sum = 0, days = 0;
  for (let i = 1; i <= new Date(y, m + 1, 0).getDate(); i++) { const t = new Date(y, m, i).getTime(), n = totals[t]; if (n) { sum += n; days++; } cells.push(el('span', { text: i, className: `${n ? 'on' : ''}${t === st.midnight(now) ? ' now' : ''}`, ...(n && { title: jumps(n), 'aria-label': `${i}, ${jumps(n)}` }) })); }
  const next = btn('Suivant', () => { month++; renderCalendar(); }); next.disabled = month >= 0;
  $('calendar').replaceChildren(el('div', { className: 'calHead' }, btn('Précédent', () => { month--; renderCalendar(); }), el('b', { text: d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) }), next),
    el('div', { className: 'cal' }, ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(t => el('em', { text: t })), cells), el('p', { className: 'soft', text: days ? `${plural(days, 'jour')} d’entraînement, ${jumps(sum)}.` : 'Aucune séance ce mois-là.' }));
}
$('metric').addEventListener('click', e => { if (e.target.dataset.v) { metric = e.target.dataset.v; renderProgress(); } });
$('range').addEventListener('click', e => { if (e.target.dataset.v) { range = +e.target.dataset.v; renderProgress(); } });
new ResizeObserver(() => { if (sessions.length && !$('p-progres').hidden) drawProgress(); }).observe($('chart'));

/* ---------- Coach ---------- */
let ropeLevel = 'debut';
function renderCoach() {
  const care = coach.caution(sessions); $('care').replaceChildren(...(care ? [el('div', { className: 'note' }, el('p', { text: care.text }))] : []));
  const p = opts.program, def = p && coach.PROGRAMS[p.id], step = p && coach.stepConfig(p);
  $('program').replaceChildren(el('h2', { text: 'Programme' }), ...(def ? [
    el('div', { className: 'card' }, el('p', { className: 'over', text: def.name }), el('h2', { text: step ? `Semaine ${step.week}, séance ${step.day}` : 'Programme terminé, bravo' }), step && el('p', { text: `${title({ ...step.cfg, label: '' })}. ${step.tip ?? ''}` }), p.why && el('p', { className: 'soft', text: p.why }),
      bar(p.step, def.steps.length), el('div', { className: 'row' }, btn('Changer', chooseProgram, 'outline'), step && btn('Lancer', () => launch(step.cfg), 'solid')))]
    : [el('p', { text: 'Des séances toutes prêtes, qui s’allègent ou se durcissent selon tes ratés, ton effort et tes douleurs.' }), btn('Choisir un programme', chooseProgram, 'solid wide')]));
  const tests = sessions.filter(s => s.mode === 'test' && s.done), now = new Date(), doneNow = tests.some(s => { const d = new Date(s.start); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });
  fill($('monthly'), el('h2', { text: 'Test du mois' }), el('p', { text: 'Deux minutes, toujours pareil : autant de sauts que possible. Fais-le une fois par mois, reposé, au même endroit.' }),
    tests.length > 0 && el('ul', { className: 'rows' }, tests.slice(-6).reverse().map(s => el('li', {}, el('div', {}, el('b', { text: new Date(s.start).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) }), el('span', { text: plural(st.sessionStats(s).misses ?? 0, 'raté') })), el('strong', { text: jumps(st.sessionStats(s).total) })))),
    btn(doneNow ? 'Refaire le test' : 'Faire le test', () => pick({ type: 'test' }, 'Le chrono part à ton premier saut et s’arrête à deux minutes.'), doneNow ? 'outline wide' : 'solid wide'));
  if (!$('moves').children.length) $('moves').append(...coach.MOVES.map(m => el('button', { type: 'button', on: { click: () => openMove(m) } }, el('b', { text: m.name }), el('span', { text: `Avant : ${m.before[0].toLowerCase()}${m.before.slice(1)}` }))));
  renderLength();
}
function chooseProgram() {
  sheet('Choisir un programme', el('div', { className: 'list' }, Object.entries(coach.PROGRAMS).map(([id, p]) => el('button', { type: 'button', on: { click: () => { const old = opts.program; closeSheet(); setOpt({ program: { id, step: 0, level: 1, why: '' } }); render(); if (old) toast(`${p.name} commencé`, () => { setOpt({ program: old }); render(); }); } } }, el('b', { text: p.name }), el('span', { text: p.text })))),
    el('p', { className: 'soft', text: 'Deux ou trois séances par semaine, avec un jour de repos entre chaque. Si tu as mal, arrête. En cas de doute sur ta santé, demande à un médecin avant de commencer.' }),
    el('div', { className: 'row' }, opts.program && btn('Arrêter le programme', () => { const old = opts.program; closeSheet(); setOpt({ program: null }); render(); toast('Programme arrêté', () => { setOpt({ program: old }); render(); }); }, 'danger'), btn('Fermer', closeSheet, 'outline')));
}
function figure(p) {
  const { y, hl, hr, kl, fl, kr, fr } = p, at = ([a, b]) => `${a} ${b + y}`, L = d => svg('path', { d, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const rope = p.side ? `M${at(p.side < 0 ? hl : hr)}C${50 + p.side * 62} ${20} ${50 + p.side * 62} ${128} ${50 + p.side * 26} 118` : p.up ? `M${at(hl)}C${hl[0] - 24} -26 ${hr[0] + 24} -26 ${at(hr)}` : `M${at(hl)}C${hl[0] - (p.cross ? -14 : 14)} 142 ${hr[0] + (p.cross ? -14 : 14)} 142 ${at(hr)}`;
  return svg('g', {}, svg('path', { d: rope, fill: 'none', stroke: 'var(--mark)', 'stroke-width': 2.5 }), svg('circle', { cx: 50, cy: 18 + y, r: 8, fill: 'var(--ink)' }), L(`M50 ${28 + y}V${64 + y}`),
    L(`M50 ${34 + y}L${(50 + hl[0]) / 2 - (p.cross ? -6 : 6)} ${52 + y}L${at(hl)}`), L(`M50 ${34 + y}L${(50 + hr[0]) / 2 + (p.cross ? -6 : 6)} ${52 + y}L${at(hr)}`), L(`M50 ${64 + y}L${at(kl)}L${at(fl)}`), L(`M50 ${64 + y}L${at(kr)}L${at(fr)}`));
}
function openMove(m) {
  const pic = svg('svg', { viewBox: '-10 -14 120 146', class: 'move', role: 'img', 'aria-label': `Dessin : ${m.name}` }, svg('path', { d: 'M-4 124H104', stroke: 'var(--line)', 'stroke-width': 3 }), ...m.frames.map(figure));
  sheet(m.name, pic, field('Comment faire', el('p', { text: m.how })), field('Erreurs classiques', el('p', { text: m.errors })), field('À savoir faire avant', el('p', { text: m.before })), el('div', { className: 'row' }, btn('Fermer', closeSheet, 'solid')));
}
function renderLength() {
  const h = opts.height || 175, out = el('p', { className: 'big' }), paint = () => { out.textContent = `${coach.ropeLength(opts.height || 175, ropeLevel)} cm`; };
  $('length').replaceChildren(field('Ta taille', stepper(h, { min: 100, max: 230, fmt: v => `${v} cm`, label: 'Taille' }, v => { setOpt({ height: v }); paint(); })), field('Ton niveau', seg([['debut', 'Débutant'], ['normal', 'À l’aise'], ['vite', 'Vitesse']], ropeLevel, v => { ropeLevel = v; paint(); }, 'Niveau')), out,
    el('p', { className: 'soft', text: 'Longueur totale, poignées comprises. Pour vérifier : un pied au milieu de la corde, les poignées arrivent sous les aisselles, un peu plus bas quand tu es à l’aise. Raccourcis de 2 ou 3 cm à la fois : si la corde tape loin devant toi, elle est trop longue.' }));
  paint();
}

/* ---------- Réglages ---------- */
const KINDS = { vitesse: 'Vitesse', lestee: 'Lestée', perles: 'À perles', autre: 'Autre' }, WEAR = 50000;
const ropeTotal = id => sessions.filter(s => (s.rope ?? 1) === id).reduce((t, s) => t + st.sessionStats(s).total, 0);
function renderSettings() {
  const c = opts.calib, sens = seg([['faible', 'Faible'], ['normale', 'Normale'], ['forte', 'Forte']], c ? '' : opts.sensitivity, v => { setOpt({ sensitivity: v, calib: null }); renderSettings(); }, 'Sensibilité');
  const goalStep = () => opts.goal.type === 'sauts' ? stepper(opts.goal.n, { min: 100, max: 100000, step: v => v >= 5000 ? 500 : 100, label: 'Sauts' }, n => setOpt({ goal: { ...opts.goal, n } })) : stepper(opts.goal.n, { min: 1, max: 14, fmt: v => plural(v, 'séance'), label: 'Séances' }, n => setOpt({ goal: { ...opts.goal, n } }));
  const goalBox = el('div', {}, goalStep());
  const group = (name, ...kids) => el('section', {}, el('h2', { text: name }), ...kids);
  $('settings').replaceChildren(
    group('Comptage', el('p', { className: 'soft', text: c ? `Réglé sur ${c.target} sauts : l'appli en comptait ${c.before}, puis ${c.after} après réglage. Choisir une sensibilité l'annule.` : "Fais 20 sauts en les comptant : l'appli compare avec son compte et se règle toute seule." }), btn('Calibrer sur 20 sauts', calibration, 'outline wide'),
      field('Sensibilité', sens, el('p', { className: 'soft', text: 'Des sauts oubliés : choisis Forte. Des sauts en trop : choisis Faible.' })), field('Arrêt qui termine la série', seg([[1000, '1 s'], [1500, '1,5 s'], [2000, '2 s']], opts.stopMs, v => setOpt({ stopMs: v }), 'Arrêt'))),
    group('Voix et sons', check('Parler : placement, séries, records', opts.voice, v => setOpt({ voice: v })), check('Annoncer chaque minute', opts.minutes, v => setOpt({ minutes: v })), check('Un petit son à chaque saut', opts.tick, v => setOpt({ tick: v })),
      field('Annoncer le compte tous les', seg([[25, '25'], [50, '50'], [100, '100'], [0, 'Jamais']], opts.every, v => setOpt({ every: v }), 'Annonces')), field('Vitesse de la voix', seg([[0.9, 'Lente'], [1.1, 'Normale'], [1.35, 'Rapide']], opts.rate, v => { setOpt({ rate: v }); say('Cinquante sauts'); }, 'Vitesse')),
      field('Volume de la voix', seg([[0.4, 'Bas'], [0.7, 'Moyen'], [1, 'Fort']], opts.volume, v => { setOpt({ volume: v }); say('Cinquante sauts'); }, 'Volume')),
      field('Métronome', seg([[0, 'Non'], [100, 'Débutant'], [125, 'À l’aise'], [150, 'Rapide']], [0, 100, 125, 150].includes(opts.metro) ? opts.metro : '', v => { setOpt({ metro: v }); renderSettings(); }, 'Métronome'), opts.metro > 0 && stepper(opts.metro, { min: 60, max: 240, step: 5, fmt: v => `${v} / min`, label: 'Tempo' }, v => setOpt({ metro: v })))),
    group('Affichage', check('Plein soleil : séance en noir sur blanc', opts.sun, v => setOpt({ sun: v }))),
    group('Objectif de la semaine', seg([['seances', 'Séances'], ['sauts', 'Sauts']], opts.goal.type, v => { setOpt({ goal: { type: v, n: v === 'sauts' ? 2000 : 3 } }); goalBox.replaceChildren(goalStep()); }, 'Objectif'), goalBox,
      field('Jours de repos prévus entre deux séances', seg([[1, '1'], [2, '2'], [3, '3']], opts.restGap, v => setOpt({ restGap: v }), 'Repos'), el('p', { className: 'soft', text: 'Ces jours-là ne cassent pas ta suite de jours d’entraînement.' }))),
    group('Tes cordes', el('ul', { className: 'rows' }, opts.ropes.map(r => { const n = ropeTotal(r.id); return el('li', {}, el('div', {}, el('b', { text: r.name }), el('span', { text: `${KINDS[r.kind] ?? 'Autre'}, ${jumps(n)}${n >= WEAR ? '. Regarde si le câble est usé.' : ''}` })), btn('Modifier', () => editRope(r)), btn(opts.rope === r.id ? 'Utilisée' : 'Utiliser', () => { setOpt({ rope: r.id }); renderSettings(); }, opts.rope === r.id ? 'solid' : 'outline')); })), btn('Ajouter une corde', () => editRope(null), 'outline wide')),
    group('Calories', el('p', { className: 'soft', text: 'Facultatif. Avec ton poids, l’appli estime les calories. C’est une estimation, pas une mesure.' }), stepper(opts.weight, { min: 0, max: 250, fmt: v => v ? `${v} kg` : 'Non réglé', label: 'Poids' }, v => { const odd = v > 0 && v < 30; setOpt({ weight: odd ? (opts.weight ? 0 : 70) : v }); if (odd) renderSettings(); })),
    group('Sauvegarde', el('p', { className: 'soft', text: "Tes séances ne sont que sur ce téléphone. Télécharge une copie de temps en temps, et avant d'en changer." }), el('div', { className: 'row' }, btn('Télécharger', backup, 'outline'), btn('Restaurer', () => $('file').click(), 'outline')), el('div', { className: 'row' }, btn('Exporter pour un tableur (CSV)', exportCsv, 'outline'))),
    group('Ce que l’appli ne sait pas faire', el('ul', { className: 'plain' }, ['Voir la corde : les ratés sont devinés d’après tes arrêts.', 'Compter les double unders et les figures rapides au saut près.', 'Juger la position de tes bras ou de ton dos : la caméra au sol voit surtout tes jambes.', 'Mesurer ton cœur pendant que tu sautes.', 'Bien compter dans la pénombre ou quand tes pieds sortent de l’image. Elle te prévient.', 'Te rappeler de t’entraîner : sans serveur, les rappels ne sont pas fiables sur Android. Mets plutôt une alarme sur ton téléphone.'].map(t => el('li', { text: t }))), el('p', { className: 'soft', text: 'Aucune image ni séance ne quitte ton téléphone.' })));
}
function editRope(r) {
  const name = el('input', { id: 'ropeName', type: 'text', maxLength: 30, value: r?.name ?? '' }); let kind = r?.kind ?? 'vitesse';
  sheet(r ? 'Modifier la corde' : 'Nouvelle corde', el('label', { className: 'field', for: 'ropeName' }, el('h3', { text: 'Nom' }), name), field('Type', seg(Object.entries(KINDS), kind, v => { kind = v; }, 'Type')),
    el('div', { className: 'row' }, r && opts.ropes.length > 1 ? btn('Supprimer', () => { const ropes = opts.ropes.filter(x => x.id !== r.id); setOpt({ ropes, rope: opts.rope === r.id ? ropes[0].id : opts.rope }); closeSheet(); render(); }, 'danger') : btn('Annuler', closeSheet, 'outline'),
      btn('Enregistrer', () => { const n = name.value.trim() || KINDS[kind]; if (r) setOpt({ ropes: opts.ropes.map(x => x.id === r.id ? { ...x, name: n, kind } : x) }); else { const id = Math.max(0, ...opts.ropes.map(x => x.id), ...sessions.map(s => s.rope ?? 0)) + 1; setOpt({ ropes: [...opts.ropes, { id, name: n, kind }], rope: id }); } closeSheet(); render(); }, 'solid')));
}
function backup() {
  download('corde-a-sauter.json', new Blob([JSON.stringify({ app: 'corde', version: 2, sessions, customs: opts.customs, ropes: opts.ropes, program: opts.program })], { type: 'application/json' }));
  setOpt({ backupAt: Date.now(), backupCount: sessions.length }); render();
}
const exportCsv = () => sessions.length ? download('corde-a-sauter.csv', new Blob([st.csv(sessions, modeName, ropeName)], { type: 'text/csv' })) : toast('Aucune séance à exporter');
$('backupGo').addEventListener('click', backup);
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text()), got = data.sessions.map(store.clean).filter(Boolean), known = new Set(sessions.map(s => s.id)), add = got.filter(s => !known.has(s.id) && known.add(s.id));
    setOpt(store.restoreExtras(data, opts)); commit([...sessions, ...add].sort((a, b) => a.start - b.start));
    toast(add.length ? `${plural(add.length, 'séance')} ajoutée${add.length > 1 ? 's' : ''}` : 'Toutes ces séances sont déjà là');
  } catch { toast("Ce fichier n'est pas une sauvegarde de l'appli"); }
});

/* ---------- Calibration ---------- */
let calibRun = null;
const calibration = () => start({ type: 'libre' }, { ...opts, setFacing: facing => setOpt({ facing }) }, { calib: true, onDone: finished });
function askCalibration({ source, samples }) {
  const base = opts.calib?.base?.[source] ?? SENSITIVITY[opts.sensitivity]; render();
  if (samples.length < 50) { toast('Calibration annulée, pas assez de sauts vus'); return; }
  calibRun = { source, samples, base, target: 20 };
  $('cTitle').textContent = 'Combien de sauts as-tu faits ?'; $('cText').textContent = `L'appli en a compté ${recount(samples, base, opts.stopMs)}.`;
  $('cN').textContent = 20; $('cAsk').hidden = false; $('cDone').hidden = true; $('calib').showModal();
}
const bump = by => { calibRun.target = Math.max(5, Math.min(200, calibRun.target + by)); $('cN').textContent = calibRun.target; };
$('cMinus').addEventListener('click', () => bump(-1)); $('cPlus').addEventListener('click', () => bump(1));
$('cOk').addEventListener('click', () => {
  const { source, samples, base, target } = calibRun, c = calibrate(samples, target, opts.stopMs, base);
  $('cAsk').hidden = true; $('cDone').hidden = false;
  if (Math.abs(c.after - target) > 2) { $('cTitle').textContent = "Je n'arrive pas à me régler"; $('cText').textContent = `Au mieux, je compte ${c.after} sauts au lieu de ${target}. Rien n'est changé. Vérifie que tes pieds restent dans le cadre et qu'il y a assez de lumière, puis recommence.`; return; }
  setOpt({ calib: { base: { ...opts.calib?.base, [source]: c.base }, target, before: c.before, after: c.after } }); render();
  $('cTitle').textContent = c.before === c.after ? 'Le réglage était déjà bon' : 'Réglage terminé'; $('cText').textContent = `Tu as fait ${target} sauts. L'appli en comptait ${c.before} avant, ${c.after} maintenant.`;
});
$('cCancel').addEventListener('click', () => $('calib').close()); $('cClose').addEventListener('click', () => $('calib').close());
$('cAgain').addEventListener('click', () => { $('calib').close(); calibration(); });

/* ---------- Installation ---------- */
let installEvent;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
addEventListener('appinstalled', () => { $('install').hidden = true; });
$('install').addEventListener('click', async () => { await installEvent?.prompt(); installEvent = null; $('install').hidden = true; });
if ('serviceWorker' in navigator) {
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // Une nouvelle version vient d'arriver : on la charge, sauf en pleine séance.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating && !isLive() && $('guide').hidden && !document.querySelector('dialog[open]')) location.reload(); });
}
route();
