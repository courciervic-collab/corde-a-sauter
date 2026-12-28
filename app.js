import { JumpDetector } from './detector.js';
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
  $('empty').hidden = has; $('full').hidden = !has;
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
let openId = null;
function openDetail(id, title) {
  const s = sessions.find(x => x.id === id); if (!s) return;
  openId = id;
  const x = store.sessionStats(s);
  $('dTitle').textContent = title || `${day(s.start)}`;
  $('dSub').textContent = `${hour(s.start)}, séance de ${mins(s.ms)}`;
  tiles($('dTiles'), [['Plus longue série', nf.format(x.best), 'sauts'], ['Total', nf.format(x.total), 'sauts'],
    ['Moyenne par série', nf1.format(x.avg), 'sauts'], ['Cadence', nf.format(Math.round(x.rate)), 'par minute']]);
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
    return el('li', {}, el('b', { textContent: nf.format(q.n) }), bar, rm);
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
  $('oVoice').checked = opts.voice; $('oTick').checked = opts.tick;
}
const setOpt = o => { opts = { ...opts, ...o }; store.saveOptions(opts); renderOpts(); };
$('openSettings').addEventListener('click', () => { renderOpts(); $('settings').showModal(); });
$('sClose').addEventListener('click', () => $('settings').close());
$('oSens').addEventListener('click', e => e.target.dataset.v && setOpt({ sensitivity: e.target.dataset.v }));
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
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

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
function tick() {
  if (!opts.tick || !audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = 880; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.07);
}
function status(text, warn) { const s = $('status'); if (s.textContent !== text) s.textContent = text; s.classList.toggle('warn', !!warn); }
const snapshot = () => ({ id: live.start, start: live.start, ms: Date.now() - live.start, series: live.series });

function showCount(n) {
  const c = $('count'), box = c.parentElement;
  c.textContent = n; box.classList.toggle('long', n > 999);
  box.classList.toggle('pr', live.oldBest > 0 && n > live.oldBest);
  $('countLabel').textContent = live.oldBest > 0 && n > live.oldBest ? 'nouveau record, continue !' : "sauts d'affilée";
  if (n) { box.classList.remove('hop'); void box.offsetWidth; box.classList.add('hop'); }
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
  stream.getVideoTracks()[0].addEventListener('ended', () => live && status("La caméra s'est coupée. Termine la séance et relance.", true));
  video.srcObject = stream;
  for (const e of [video, overlay]) e.classList.toggle('mirror', opts.facing === 'user');
  await video.play();
}
async function keepAwake() { try { if (live) live.lock = await navigator.wakeLock?.request('screen'); } catch {} }

async function start() {
  if (live) return;
  const oldBest = store.globalStats(sessions).best;
  live = { start: Date.now(), series: [], best: 0, total: 0, oldBest };
  const me = live;
  live.detector = new JumpDetector({
    sensitivity: opts.sensitivity, stopMs: opts.stopMs,
    onJump: n => { showCount(n); tick(); if (n % 50 === 0) say(String(n)); },
    onSeriesEnd: s => {
      const top = Math.max(live.oldBest, live.best);
      live.series.push(s); live.total += s.n; live.best = Math.max(live.best, s.n);
      store.saveDraft(snapshot());
      say(top && s.n > top ? `Nouveau record, ${s.n} sauts` : `${s.n} sauts`);
      live.oldBest = Math.max(live.oldBest, s.n);
      $('lLast').textContent = nf.format(s.n); showCount(0);
    },
  });
  audio ??= window.AudioContext && new AudioContext(); audio?.resume();
  $('home').hidden = true; $('live').hidden = false; $('lLast').textContent = '0'; showCount(0);
  status('Autorise la caméra pour commencer');
  try { await openCamera(); } catch (e) {
    if (live !== me) return;
    status(e?.name === 'NotAllowedError' ? "La caméra est bloquée. Autorise-la dans les réglages du site, puis réessaie."
      : e?.name === 'NotFoundError' ? 'Aucune caméra trouvée sur cet appareil.' : "La caméra ne démarre pas. Ferme les autres applis qui l'utilisent.", true);
    return;
  }
  keepAwake();
  if (live !== me) return;
  status('Chargement de la détection, 20 Mo la première fois…');
  try { live.vision = await loadVision(); } catch {
    if (live === me) status('La détection ne se charge pas. Vérifie ta connexion et réessaie.', true);
    return;
  }
  if (live === me) requestAnimationFrame(loop);
}
let lastTs = 0, lastFrame = -1, okSince = 0;
function loop() {
  if (!live) return;
  requestAnimationFrame(loop);
  const now = performance.now();
  if (video.readyState < 2 || video.currentTime === lastFrame) { live.detector.tick(now); return; }
  lastFrame = video.currentTime;
  const ts = Math.max(lastTs + 1, now); lastTs = ts;
  const pose = live.vision.detectForVideo(video, ts).landmarks[0];
  const state = live.detector.update(pose, video.videoWidth / video.videoHeight, ts);
  draw(pose);
  if (state !== 'ok') okSince = 0; else okSince ||= now;
  if (live.detector.count) status('Série en cours');
  else if (state === 'absent') status('Je ne te vois pas. Mets-toi devant la caméra.', true);
  else if (state === 'partiel') status('Recule un peu, je ne vois pas tes pieds.', true);
  else if (now - okSince > 400) status("C'est bon, saute !");
}
const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16]];
function draw(p) {
  const w = video.videoWidth, h = video.videoHeight;
  if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
  ctx.clearRect(0, 0, w, h); if (!p) return;
  ctx.lineWidth = Math.max(2, h / 130); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgb(255 255 255 / .8)';
  ctx.beginPath();
  for (const [a, b] of BONES) if (p[a].visibility > 0.5 && p[b].visibility > 0.5) { ctx.moveTo(p[a].x * w, p[a].y * h); ctx.lineTo(p[b].x * w, p[b].y * h); }
  ctx.stroke();
}
function stop() {
  if (!live) return;
  live.detector.finish();
  const s = store.clean(snapshot()), me = live, record = Math.max(0, ...sessions.map(x => store.sessionStats(x).best));
  live = null;
  me.stream?.getTracks().forEach(t => t.stop()); video.srcObject = null; me.lock?.release().catch(() => {});
  $('live').hidden = true; $('home').hidden = false;
  if (s) {
    commit([...sessions, s]); store.clearDraft(); navigator.storage?.persist?.().catch(() => {});
    openDetail(s.id, record && me.best > record ? 'Nouveau record !' : 'Séance enregistrée');
  } else { render(); if (me.vision) toast("Aucune série comptée, rien n'est enregistré"); }
}
$('start').addEventListener('click', start);
$('stop').addEventListener('click', stop);
$('flip').addEventListener('click', async () => {
  setOpt({ facing: opts.facing === 'user' ? 'environment' : 'user' });
  live?.detector.resetMotion();
  try { await openCamera(); } catch { status('Cette caméra ne démarre pas.', true); }
});
document.addEventListener('visibilitychange', () => {
  if (!live) return;
  if (document.hidden) live.detector.finish(); else { live.detector.resetMotion(); keepAwake(); video.play().catch(() => {}); }
});

render();
