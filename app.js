import { JumpDetector, SENSITIVITY, MOTION_W, MOTION_H, placement, stopKind, calibrate, recount } from './detector.js';
import * as store from './store.js';

const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('fr-FR'), nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const jumps = n => `${nf.format(n)} saut${n > 1 ? 's' : ''}`;
const day = t => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const hour = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const mins = ms => ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

store.recoverDraft();
let sessions = store.load(), opts = store.options();
$('howto').open = !opts.placed;     // ouvert jusqu'à la première séance réussie
let metric = 'best', range = 30;

/* ---------- Accueil et progression ---------- */
const NOTES = {
  best: 'Ta plus longue série sans arrêt, séance par séance.',
  avg: 'Nombre moyen de sauts par série, séance par séance.',
  total: 'Nombre total de sauts, séance par séance.',
};
function tiles(target, rows) {
  target.replaceChildren(...rows.map(([k, v, unit]) =>
    el('div', {}, el('dt', { textContent: k }), el('dd', {}, v, ...(unit ? [' ', el('small', { textContent: unit })] : [])))));
}
function render() {
  const g = store.globalStats(sessions), has = sessions.length > 0;
  $('homeBest').textContent = nf.format(g.best);
  $('homeBest').parentElement.classList.toggle('long', g.best > 999);
  $('homeBestLabel').textContent = has ? "sauts sans t'arrêter, ton record" : "ton record t'attend";
  $('full').hidden = !has;
  if (!has) return;
  tiles($('tiles'), [
    ['Moyenne par série', nf1.format(g.avgSeries), 'sauts'], ['Moyenne par séance', nf.format(Math.round(g.avgSession)), 'sauts'],
    ['Cette semaine', nf.format(g.week), 'sauts'], ['Depuis le début', nf.format(g.total), 'sauts'],
    ['Cadence', nf.format(Math.round(g.rate)), 'par minute'], ['Séances', nf.format(g.sessions)],
  ]);
  $('history').replaceChildren(...[...sessions].reverse().map(s => {
    const x = store.sessionStats(s);
    const b = el('button', {}, el('b', { textContent: `${day(s.start)}, ${hour(s.start)}` }),
      el('span', { textContent: `${jumps(x.total)} en ${s.series.length} série${s.series.length > 1 ? 's' : ''}` }),
      el('span', { className: 'n', textContent: nf.format(x.best), title: 'Plus longue série' }));
    b.addEventListener('click', () => openDetail(s.id));
    return el('li', {}, b);
  }));
  press('metric', 'm', metric); press('range', 'r', String(range));
  $('range').hidden = sessions.length <= 30;
  $('chartNote').textContent = NOTES[metric];
  drawChart();
}
function press(id, key, val) { for (const b of $(id).children) b.setAttribute('aria-pressed', b.dataset[key] === val); }

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, a, text) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e; };
function niceStep(max) { const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)); return Math.max(1, [1, 2, 5, 10].find(k => k * p >= raw) * p); }
function drawChart() {
  const box = $('chart'), W = box.clientWidth, H = box.clientHeight;
  if (!W) return;
  const list = range ? sessions.slice(-range) : sessions;
  const pts = list.map(s => ({ s, v: store.sessionStats(s)[metric] }));
  const step = niceStep(Math.max(3, ...pts.map(p => p.v))), top = Math.ceil(Math.max(3, ...pts.map(p => p.v)) / step) * step;
  const l = 10 + nf.format(top).length * 8, r = W - 22, t = 26, b = H - 28;
  const X = i => pts.length === 1 ? (l + r) / 2 : l + 10 + (r - l - 10) * i / (pts.length - 1), Y = v => b - (b - t) * v / top;
  const root = svg('svg', { role: 'img', 'aria-label': `${NOTES[metric]} Dernière valeur : ${nf1.format(pts.at(-1).v)}. Le détail est dans la liste des séances.` });
  for (let v = 0; v <= top; v += step) {
    root.append(svg('line', { x1: l, x2: r + 12, y1: Y(v), y2: Y(v), stroke: 'var(--line)' }), svg('text', { x: l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, nf.format(v)));
  }
  root.append(svg('polyline', { points: pts.map((p, i) => `${X(i)},${Y(p.v)}`).join(' '), fill: 'none', stroke: 'var(--mark)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  const spaced = pts.length < 2 || X(1) - X(0) > 16;
  pts.forEach((p, i) => { if (spaced || i === pts.length - 1) root.append(svg('circle', { cx: X(i), cy: Y(p.v), r: 5, fill: 'var(--mark)', stroke: 'var(--bg)', 'stroke-width': 2 })); });
  const n = pts.length - 1;
  root.append(svg('text', { x: Math.min(X(n), r + 8), y: Y(pts[n].v) + (n && pts[n - 1].v > pts[n].v && Y(pts[n].v) < b - 30 ? 24 : -12), 'text-anchor': pts.length > 1 ? 'end' : 'middle', class: 'end' }, nf1.format(pts[n].v)));
  if (n) root.append(svg('text', { x: X(0) - 10, y: H - 6 }, shortDay(pts[0].s.start)));
  root.append(svg('text', { x: n ? r + 12 : X(0), y: H - 6, 'text-anchor': n ? 'end' : 'middle' }, shortDay(pts[n].s.start)));
  const cursor = svg('line', { y1: t, y2: b, stroke: 'var(--soft)', visibility: 'hidden' }); root.append(cursor);
  const tip = el('div', { className: 'tip', hidden: true });
  box.replaceChildren(root, tip);
  const hide = () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); };
  box.onpointermove = box.onpointerdown = e => {
    const x = e.clientX - box.getBoundingClientRect().left;
    let i = 0; pts.forEach((_, k) => { if (Math.abs(X(k) - x) < Math.abs(X(i) - x)) i = k; });
    cursor.setAttribute('x1', X(i)); cursor.setAttribute('x2', X(i)); cursor.setAttribute('visibility', 'visible');
    tip.replaceChildren(el('b', { textContent: `${nf1.format(pts[i].v)} sauts` }), shortDay(pts[i].s.start));
    tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, X(i) - tip.offsetWidth / 2))}px`;
  };
  box.onpointerleave = hide;
}
new ResizeObserver(() => { if (sessions.length) drawChart(); }).observe($('chart'));
$('metric').addEventListener('click', e => { if (e.target.dataset.m) { metric = e.target.dataset.m; render(); } });
$('range').addEventListener('click', e => { if (e.target.dataset.r) { range = +e.target.dataset.r; render(); } });

/* ---------- Détail d'une séance ---------- */
const END = { rate: 'raté', pause: 'pause', perdu: 'pieds perdus', fin: 'fin' };
let openId = null;
function openDetail(id, title) {
  const s = sessions.find(x => x.id === id); if (!s) return;
  openId = id;
  const x = store.sessionStats(s);
  $('dTitle').textContent = title || `${day(s.start)}`;
  $('dSub').textContent = `${hour(s.start)}, séance de ${mins(s.ms)}`;
  tiles($('dTiles'), [['Plus longue série', nf.format(x.best), 'sauts'], ['Total', nf.format(x.total), 'sauts'],
    ['Moyenne par série', nf1.format(x.avg), 'sauts'], ['Cadence', nf.format(Math.round(x.rate)), 'par minute'],
    ...(x.misses === null ? [] : [['Ratés', nf.format(x.misses)]])]);
  $('dSeries').replaceChildren(...s.series.map((q, i) => {
    const bar = el('i'); bar.style.width = `${Math.max(2, q.n / x.best * 100)}%`;
    const rm = el('button', { textContent: 'Retirer', ariaLabel: `Retirer la série de ${q.n} sauts` });
    rm.addEventListener('click', () => {
      const before = sessions;
      const series = s.series.filter((_, k) => k !== i);
      commit(series.length ? sessions.map(z => z.id === id ? { ...z, series } : z) : sessions.filter(z => z.id !== id));
      if (series.length) openDetail(id, title); else $('detail').close();
      toast('Série retirée', () => commit(before));
    });
    const end = q.end === 'rate' || q.end === 'pause' ? el('button', { className: 'end', textContent: END[q.end] }) : el('span', { className: 'soft', textContent: END[q.end] || '' });
    if (end.className === 'end') end.addEventListener('click', () => {
      const series = s.series.map((z, k) => k === i ? { ...z, end: q.end === 'rate' ? 'pause' : 'rate' } : z);
      commit(sessions.map(z => z.id === id ? { ...z, series } : z)); openDetail(id, title);
    });
    return el('li', {}, el('b', { textContent: nf.format(q.n) }), bar, end, rm);
  }));
  if (!$('detail').open) $('detail').showModal();
}
function commit(list) {
  sessions = list;
  if (!store.save(list)) toast("Le téléphone refuse d'enregistrer. Libère de la place ou quitte la navigation privée.");
  render();
}
$('dClose').addEventListener('click', () => $('detail').close());
$('dDelete').addEventListener('click', () => {
  const before = sessions; $('detail').close();
  commit(sessions.filter(s => s.id !== openId));
  toast('Séance supprimée', () => commit(before));
});
let toastTimer;
function toast(text, undo) {
  const t = $('toast'), b = t.lastElementChild;
  // Une fenêtre ouverte passe devant toute la page : le message doit être dedans.
  (document.querySelector('dialog[open]') || document.body).append(t);
  t.firstElementChild.textContent = text; b.hidden = !undo;
  b.onclick = () => { t.hidden = true; if ($('detail').open) $('detail').close(); undo(); };
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}

/* ---------- Réglages ---------- */
function renderOpts() {
  press('oSens', 'v', opts.sensitivity); press('oStop', 'v', String(opts.stopMs));
  const c = opts.calib;
  if (c) for (const b of $('oSens').children) b.setAttribute('aria-pressed', 'false');
  $('oCalib').textContent = c ? `Réglée sur ${c.target} sauts : l'appli en comptait ${c.before}, puis ${c.after} après réglage. Choisir une sensibilité l'annule.`
    : "Fais 20 sauts en les comptant : l'appli compare avec son compte et se règle toute seule.";
  $('oVoice').checked = opts.voice; $('oTick').checked = opts.tick;
}
const setOpt = o => { opts = { ...opts, ...o }; store.saveOptions(opts); renderOpts(); };
$('openSettings').addEventListener('click', () => { renderOpts(); $('settings').showModal(); });
$('sClose').addEventListener('click', () => $('settings').close());
$('oSens').addEventListener('click', e => e.target.dataset.v && setOpt({ sensitivity: e.target.dataset.v, calib: null }));
$('oStop').addEventListener('click', e => e.target.dataset.v && setOpt({ stopMs: +e.target.dataset.v }));
$('oVoice').addEventListener('change', e => setOpt({ voice: e.target.checked }));
$('oTick').addEventListener('change', e => setOpt({ tick: e.target.checked }));
$('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'corde', sessions })], { type: 'application/json' }));
  el('a', { href: url, download: 'corde-a-sauter.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
});
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const got = JSON.parse(await f.text()).sessions.map(store.clean).filter(Boolean);
    const known = new Set(sessions.map(s => s.id)), add = got.filter(s => !known.has(s.id));
    commit([...sessions, ...add].sort((a, b) => a.start - b.start));
    toast(add.length ? `${add.length} séance${add.length > 1 ? 's' : ''} ajoutée${add.length > 1 ? 's' : ''}` : 'Toutes ces séances sont déjà là');
  } catch { toast("Ce fichier n'est pas une sauvegarde de l'appli"); }
});

/* ---------- Installation ---------- */
let installEvent;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
addEventListener('appinstalled', () => { $('install').hidden = true; });
$('install').addEventListener('click', async () => { await installEvent?.prompt(); installEvent = null; $('install').hidden = true; });
if ('serviceWorker' in navigator) {
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // Une nouvelle version vient d'arriver : on la charge, sauf en pleine séance.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating && !live && !document.querySelector('dialog[open]')) location.reload(); });
}

/* ---------- Séance en direct ---------- */
const video = $('video'), overlay = $('overlay'), ctx = overlay.getContext('2d');
let landmarkerPromise, live = null, audio;

function loadVision() {
  return landmarkerPromise ??= (async () => {
    const { PoseLandmarker } = await import('./vendor/vision_bundle.mjs');
    const url = p => new URL(p, import.meta.url).href;
    const files = { wasmLoaderPath: url('vendor/vision_wasm_internal.js'), wasmBinaryPath: url('vendor/vision_wasm_internal.wasm') };
    const make = delegate => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: url('vendor/pose_landmarker_lite.task'), delegate }, runningMode: 'VIDEO', numPoses: 1,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })().catch(e => { landmarkerPromise = null; throw e; });
}
function say(text) {
  if (!opts.voice || !('speechSynthesis' in window)) return;
  // Seulement une voix installée sur l'appareil : certaines autres passent par un serveur.
  const all = speechSynthesis.getVoices(), voice = all.find(v => v.localService && v.lang.startsWith('fr'));
  if (all.length && !voice) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = 1.1; if (voice) u.voice = voice;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
function beep(freq = 880, ms = 60) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = freq; g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + ms / 1000 + 0.01);
}
function status(text, kind = '') { const s = $('status'); if (s.textContent !== text) s.textContent = text; s.className = kind; }
const snapshot = () => ({ id: live.start, start: live.start, ms: live.first ? Date.now() - live.first : 0, series: live.series });

function showCount(n) {
  const c = $('count'), box = c.parentElement, record = live.oldBest > 0 && n > live.oldBest && !live.calib;
  c.textContent = n; box.className = `liveCount${n > 999 ? ' long' : ''}${record ? ' pr' : ''}`;
  $('countLabel').textContent = record ? 'nouveau record, continue !' : "sauts d'affilée";
  if (n) { void box.offsetWidth; box.classList.add('hop'); }
  $('lBest').textContent = nf.format(Math.max(live.oldBest, live.best, n));
  $('lTotal').textContent = nf.format(live.total + n);
}
async function openCamera() {
  live?.stream?.getTracks().forEach(t => t.stop());
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: opts.facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  });
  if (!live) { stream.getTracks().forEach(t => t.stop()); return; }
  live.stream = stream;
  stream.getVideoTracks()[0].addEventListener('ended', () => live && status("La caméra s'est coupée. Termine la séance et relance.", 'warn'));
  video.srcObject = stream;
  for (const e of [video, overlay]) e.classList.toggle('mirror', opts.facing === 'user');
  await video.play();
  $('view').style.setProperty('--ar', video.videoWidth / video.videoHeight);
}
async function keepAwake() { try { if (live) live.lock = await navigator.wakeLock?.request('screen'); } catch {} }

function endSeries(s) {
  if (live.phase !== 'saute') return;
  if (live.calib) { live.total += s.n; live.calibEnd = performance.now(); showCount(0); $('lLast').textContent = nf.format(s.n); return; }
  const top = Math.max(live.oldBest, live.best), prev = live.series.at(-1);
  // On ne sait si l'arrêt précédent était un raté qu'au moment où la série suivante commence.
  if (prev?.end === 'arret') prev.end = stopKind('arret', s.start - live.lastStop);
  live.lastStop = s.last;
  live.t0 ??= s.start;
  live.series.push({ n: s.n, ms: s.ms, at: Math.round(s.start - live.t0), end: s.end }); live.total += s.n; live.best = Math.max(live.best, s.n);
  store.saveDraft(snapshot());
  const lost = s.end === 'perdu' ? 'Je ne te vois plus. ' : '';
  say(lost + (top && s.n > top ? `Nouveau record, ${s.n} sauts` : `${s.n} sauts`));
  live.oldBest = Math.max(live.oldBest, s.n);
  $('lLast').textContent = nf.format(s.n); showCount(0);
}
async function start(calib = false) {
  if (live) return;
  const oldBest = store.globalStats(sessions).best;
  live = { start: Date.now(), first: 0, series: [], best: 0, total: 0, oldBest, calib, samples: { corps: [], mouvement: [] }, phase: 'placement', advice: {}, spoken: {} };
  const me = live;
  const base = opts.calib?.base ?? {}, preset = SENSITIVITY[opts.sensitivity];
  live.detector = new JumpDetector({
    base: { corps: base.corps ?? preset, mouvement: base.mouvement ?? preset }, stopMs: opts.stopMs,
    onJump: n => {
      if (live.phase !== 'saute') return;
      if (!live.first) live.first = Date.now();
      showCount(n); if (opts.tick) beep(); if (n % 50 === 0) say(String(n));
    },
    onSeriesEnd: endSeries,
  });
  audio ??= window.AudioContext && new AudioContext(); audio?.resume();
  $('home').hidden = true; $('live').hidden = false; $('lLast').textContent = '0'; showCount(0);
  status('Autorise la caméra pour commencer');
  try { await openCamera(); } catch (e) {
    if (live !== me) return;
    status(e?.name === 'NotAllowedError' ? "La caméra est bloquée. Autorise-la dans les réglages du site, puis réessaie."
      : e?.name === 'NotFoundError' ? 'Aucune caméra trouvée sur cet appareil.' : "La caméra ne démarre pas. Ferme les autres applis qui l'utilisent.", 'warn');
    return;
  }
  keepAwake();
  if (live !== me) return;
  status('Chargement de la détection, 20 Mo la première fois…');
  try { live.vision = await loadVision(); } catch {
    if (live === me) status('La détection ne se charge pas. Vérifie ta connexion et réessaie.', 'warn');
    return;
  }
  if (live !== me) return;
  $('countLabel').textContent = 'place-toi';
  if (calib) say('Place-toi, puis fais 20 sauts en les comptant à voix haute.');
  live.go = performance.now() + (calib ? 8000 : 5000);
  requestAnimationFrame(loop);
}
const small = Object.assign(document.createElement('canvas'), { width: MOTION_W, height: MOTION_H });
const smallCtx = small.getContext('2d', { willReadFrequently: true });
const gray = new Uint8Array(MOTION_W * MOTION_H);
let light = 128, lastTs = 0, lastFrame = -1;
function readGray() {
  smallCtx.drawImage(video, 0, 0, MOTION_W, MOTION_H);
  const d = smallCtx.getImageData(0, 0, MOTION_W, MOTION_H).data;
  let sum = 0;
  for (let i = 0; i < gray.length; i++) { const v = (d[4 * i] * 3 + d[4 * i + 1] * 6 + d[4 * i + 2]) / 10; gray[i] = v; sum += v; }
  light = sum / gray.length;
}
const ADVICE = {
  sombre: ['Il fait trop sombre', 'warn'], recule: ["Recule d'un pas", 'warn'], avance: ['Avance un peu', 'warn'],
  incline: ['Incline le téléphone vers le haut', 'warn'], jambes: ['Je suis tes jambes, tu peux sauter', 'good'], ok: ["Je vois tes pieds, c'est bon", 'good'],
};
// Un conseil ne change que s'il tient une demi-seconde, pour ne pas clignoter ni bavarder.
function advise(code, now) {
  const a = live.advice;
  if (code !== a.next) { a.next = code; a.since = now; }
  if (code !== a.code && (now - a.since > 500 || !a.code)) a.code = code;
  const [text, kind] = ADVICE[a.code];
  status(text, kind);
  const good = kind === 'good', wait = good ? 1e9 : 6000;
  if (now - a.since > 900 && (live.spoken.code !== a.code ? now - (live.spoken.at ?? -1e9) > 2500 : now - live.spoken.at > wait)) {
    live.spoken = { code: a.code, at: now }; say(text);
  }
}
function loop() {
  if (!live) return;
  requestAnimationFrame(loop);
  const now = performance.now();
  if (live.phase === 'placement') countdown(now);
  if (live.calibEnd && now - live.calibEnd > 2500 && live.total >= 8 && !live.detector.count) { stop(); return; }
  if (video.readyState < 2 || video.currentTime === lastFrame) { live.detector.tick(now); return; }
  lastFrame = video.currentTime;
  const ts = Math.max(lastTs + 1, now), gap = ts - lastTs; lastTs = ts;
  live.frame = (live.frame ?? 0) + 1;
  const pose = live.detector.wantsPose(live.frame) ? live.vision.detectForVideo(video, ts).landmarks[0] ?? null : undefined;
  readGray();
  const samples = live.detector.update(pose, video.videoWidth / video.videoHeight, gray, ts);
  if (live.calib && live.phase === 'saute') for (const k in samples) if (samples[k]) live.samples[k].push(samples[k]);
  live.pace = (live.pace ?? 40) + (Math.min(gap, 500) - (live.pace ?? 40)) * 0.05;
  const d = live.detector, code = placement({ info: d.info, light, amount: d.amount, trust: d.trust });
  if (pose !== undefined || !live.detector.count) draw(pose, live.advice.code);
  if (d.count && live.phase === 'saute') quality(code, now);
  else if (live.pace > 110 && live.phase === 'saute' && ADVICE[code][1] === 'good') status("Le téléphone rame, le compte est moins sûr", 'warn');
  else advise(code, now);
}
// Pendant une série : dire si les pieds sont bien suivis, et prévenir à voix haute s'ils sortent.
function quality(code, now) {
  const d = live.detector, lost = d.source === 'corps' ? !d.info || !d.info.feet : code === 'sombre';
  if (!lost) live.lostSince = 0; else live.lostSince ||= now;
  if (live.lostSince && now - live.lostSince > 500) {
    status(code === 'sombre' ? 'Trop sombre, compte peu sûr' : 'Pieds perdus', 'warn');
    if (now - (live.lostSaid ?? -1e9) > 5000) { live.lostSaid = now; say(code === 'sombre' ? 'Il fait trop sombre' : 'Je perds tes pieds'); }
  } else if (d.source === 'corps') status(d.trust > 0.9 ? 'Pieds bien vus' : 'Pieds mal vus', d.trust > 0.9 ? 'good' : 'warn');
  else status('Jambes seules, compte moins sûr');
}
function countdown(now) {
  const left = Math.ceil((live.go - now) / 1000);
  if (left === live.left) return;
  live.left = left;
  if (left > 0) { $('count').textContent = left; $('count').parentElement.className = 'liveCount wait'; if (left <= 5) beep(660, 90); return; }
  // Tout ce qui a bougé pendant le placement est oublié : la séance commence au premier saut.
  live.detector.restart(); live.phase = 'saute'; beep(1180, 350); showCount(0);
}
const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [31, 27], [28, 30], [30, 32], [32, 28]];
function draw(p, code) {
  const w = video.videoWidth, h = video.videoHeight;
  if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
  ctx.clearRect(0, 0, w, h);
  if (live && !live.detector.count) {          // zone où poser les pieds
    const good = ADVICE[code]?.[1] === 'good';
    ctx.lineWidth = h / 90; ctx.strokeStyle = good ? '#9fd8ff' : '#ffd84a'; ctx.setLineDash(good ? [] : [h / 28, h / 45]);
    ctx.strokeRect(w * 0.14, h * 0.6, w * 0.72, h * 0.35); ctx.setLineDash([]);
  }
  if (!p) return;
  ctx.lineWidth = Math.max(2, h / 130); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgb(255 255 255 / .8)';
  ctx.beginPath();
  for (const [a, b] of BONES) if (p[a].visibility > 0.5 && p[b].visibility > 0.5) { ctx.moveTo(p[a].x * w, p[a].y * h); ctx.lineTo(p[b].x * w, p[b].y * h); }
  ctx.stroke();
}
function stop() {
  if (!live) return;
  live.detector.finish();
  const last = live.series.at(-1); if (last) last.end = last.end === 'perdu' ? 'perdu' : 'fin';
  const s = store.clean(snapshot()), me = live, record = Math.max(0, ...sessions.map(x => store.sessionStats(x).best));
  live = null;
  me.stream?.getTracks().forEach(t => t.stop()); video.srcObject = null; me.lock?.release().catch(() => {});
  $('live').hidden = true; $('home').hidden = false;
  if (me.calib) { askCalibration(me); return; }
  if (s) {
    setOpt({ placed: true }); commit([...sessions, s]); store.clearDraft(); navigator.storage?.persist?.().catch(() => {});
    openDetail(s.id, record && me.best > record ? 'Nouveau record !' : 'Séance enregistrée');
  } else { render(); if (me.vision) toast("Aucune série comptée, rien n'est enregistré"); }
}

/* ---------- Calibration ---------- */
let calibRun = null;
function askCalibration(run) {
  const src = run.detector.source, samples = run.samples[src], base = opts.calib?.base?.[src] ?? SENSITIVITY[opts.sensitivity];
  if (samples.length < 50) { render(); toast('Calibration annulée, pas assez de sauts vus'); return; }
  calibRun = { src, samples, base, target: 20 };
  $('cTitle').textContent = 'Combien de sauts as-tu faits ?';
  $('cText').textContent = `L'appli en a compté ${recount(samples, base, opts.stopMs)}.`;
  $('cN').textContent = 20; $('cAsk').hidden = false; $('cDone').hidden = true; $('calib').showModal(); render();
}
const bump = by => { calibRun.target = Math.max(5, Math.min(200, calibRun.target + by)); $('cN').textContent = calibRun.target; };
$('cMinus').addEventListener('click', () => bump(-1)); $('cPlus').addEventListener('click', () => bump(1));
$('cOk').addEventListener('click', () => {
  const { src, samples, base, target } = calibRun, c = calibrate(samples, target, opts.stopMs, base), gap = Math.abs(c.after - target);
  $('cAsk').hidden = true; $('cDone').hidden = false;
  if (gap > 2) {
    $('cTitle').textContent = "Je n'arrive pas à me régler";
    $('cText').textContent = `Au mieux, je compte ${c.after} sauts au lieu de ${target}. Rien n'est changé. Vérifie que tes pieds restent dans le cadre et qu'il y a assez de lumière, puis recommence.`;
    return;
  }
  setOpt({ calib: { base: { ...opts.calib?.base, [src]: c.base }, target, before: c.before, after: c.after } });
  $('cTitle').textContent = c.before === c.after ? 'Le réglage était déjà bon' : 'Réglage terminé';
  $('cText').textContent = `Tu as fait ${target} sauts. L'appli en comptait ${c.before} avant, ${c.after} maintenant.`;
});
$('cCancel').addEventListener('click', () => $('calib').close()); $('cClose').addEventListener('click', () => $('calib').close());
$('cAgain').addEventListener('click', () => { $('calib').close(); start(true); });
$('calibrate').addEventListener('click', () => { $('settings').close(); start(true); });
$('start').addEventListener('click', () => start());
$('stop').addEventListener('click', stop);
$('flip').addEventListener('click', async () => {
  setOpt({ facing: opts.facing === 'user' ? 'environment' : 'user' });
  live?.detector.restart();
  try { await openCamera(); } catch { status('Cette caméra ne démarre pas.', 'warn'); }
});
document.addEventListener('visibilitychange', () => {
  if (!live) return;
  if (document.hidden) live.detector.finish(); else { live.detector.restart(); keepAwake(); video.play().catch(() => {}); }
});

render();
