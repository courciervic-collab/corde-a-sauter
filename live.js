// Séance en direct : caméra, comptage, consignes et déroulé.
import { JumpDetector, SENSITIVITY, MOTION_W, MOTION_H, placement, stopKind } from './detector.js';
import { Engine, clock } from './modes.js';
import { clean, saveDraft, clearDraft } from './store.js';
import { cadence, variation } from './stats.js';
import { $, nf, say, beep, unlockAudio, audioTime, keepAwake } from './ui.js';

const video = $('video'), overlay = $('overlay'), ctx = overlay.getContext('2d');
let live = null, opts, done, landmarkerPromise;
export const isLive = () => !!live;

function loadVision() {
  return landmarkerPromise ??= (async () => {
    const { PoseLandmarker } = await import('./vendor/vision_bundle.mjs');
    const url = p => new URL(p, import.meta.url).href;
    const files = { wasmLoaderPath: url('vendor/vision_wasm_internal.js'), wasmBinaryPath: url('vendor/vision_wasm_internal.wasm') };
    const make = delegate => PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: url('vendor/pose_landmarker_lite.task'), delegate }, runningMode: 'VIDEO', numPoses: 1 });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })().catch(e => { landmarkerPromise = null; throw e; });
}
function status(text, kind = '') { const s = $('status'); if (s.textContent !== text) s.textContent = text; s.className = kind; }
const snapshot = () => {
  const { cfg, engine } = live, now = performance.now(), ms = Math.round(engine.elapsed(now));
  return {
    id: live.start, start: live.start, ms, series: live.series, mode: cfg.type, label: cfg.label, prog: cfg.prog, rope: opts.rope,
    done: engine.over, off: Math.round(engine.pausedMs), cad: cadence(live.jumpTimes, 0, ms),
  };
};

function showCount(n) {
  const c = $('count'), record = live.oldBest > 0 && n > live.oldBest && !live.calib;
  c.textContent = n; c.parentElement.className = `liveCount${n > 999 ? ' long' : ''}${record ? ' pr' : ''}`;
  $('countLabel').textContent = record ? 'nouveau record, continue !' : "sauts d'affilée";
  if (n) { void c.offsetWidth; c.parentElement.classList.add('hop'); }
  $('lBest').textContent = nf.format(Math.max(live.oldBest, n)); $('lTotal').textContent = nf.format(live.total + n);
}
async function openCamera() {
  const me = live; me.stream?.getTracks().forEach(t => t.stop());
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: opts.facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
  if (live !== me) { stream.getTracks().forEach(t => t.stop()); return; }
  me.stream = stream;
  stream.getVideoTracks()[0].addEventListener('ended', () => live === me && me.stream === stream && status("La caméra s'est coupée. Termine la séance et relance.", 'warn'));
  video.srcObject = stream;
  for (const e of [video, overlay]) e.classList.toggle('mirror', opts.facing === 'user');
  await video.play();
  $('view').style.setProperty('--ar', video.videoWidth / video.videoHeight);
}

export async function start(cfg, options, { best = 0, calib = false, onDone }) {
  if (live) return;
  opts = options; done = onDone; unlockAudio();
  const me = live = {
    cfg, calib, engine: new Engine(cfg, { minutes: opts.minutes }), start: Date.now(), series: [], jumpTimes: [], total: 0, activeMs: 0, steps: 0, oldBest: best,
    samples: { corps: [], mouvement: [] }, phase: 'placement', advice: {}, spoken: {}, frame: 0, pace: 40, beat: 0,
  };
  const base = opts.calib?.base ?? {}, preset = SENSITIVITY[opts.sensitivity];
  live.detector = new JumpDetector({ base: { corps: base.corps ?? preset, mouvement: base.mouvement ?? preset }, stopMs: opts.stopMs, onJump, onSeriesEnd: endSeries });
  document.body.classList.toggle('sun', opts.sun);
  $('home').hidden = true; $('live').hidden = false; $('live').className = ''; $('goal').hidden = true; $('pause').textContent = 'Pause'; $('pause').hidden = calib;
  for (const id of ['lLast', 'lNow', 'lRate']) $(id).textContent = '0'; $('lTime').textContent = '0:00'; showCount(0);
  status('Autorise la caméra pour commencer');
  try {
    if (!navigator.mediaDevices) throw 0;
    await openCamera();
  } catch (e) {
    if (live === me) status(e?.name === 'NotAllowedError' ? "La caméra est bloquée. Autorise-la dans les réglages du site, puis réessaie."
      : e?.name === 'NotFoundError' ? 'Aucune caméra trouvée sur cet appareil.' : "La caméra ne démarre pas. Ferme les autres applis qui l'utilisent, puis réessaie.", 'warn');
    return;
  }
  if (live !== me) return;
  keepAwake(true); status('Chargement de la détection, 20 Mo la première fois…');
  try { me.vision = await loadVision(); } catch { if (live === me) status('La détection ne se charge pas. Vérifie ta connexion et réessaie.', 'warn'); return; }
  if (live !== me) return;
  navigator.getBattery?.().then(b => { if (live === me && !b.charging && b.level < 0.15) say('Batterie faible'); }).catch(() => {});
  if (calib) say('Place-toi, puis fais 20 sauts en les comptant à voix haute.');
  countFrom(calib ? 8 : 5, 'place-toi'); requestAnimationFrame(loop);
}
function countFrom(seconds, label) { live.phase = 'placement'; live.left = null; live.go = performance.now() + seconds * 1000; $('countLabel').textContent = label; }

function onJump(n) {
  if (live.phase !== 'saute') return;
  const now = performance.now(), times = live.detector.times;
  if (live.t0 === undefined) live.t0 = times[0] ?? now;
  live.engine.begin(live.t0); live.engine.jumps = live.total + n;
  showCount(n); if (opts.tick) beep();
  if (opts.every && n % opts.every === 0) say(String(n));
}
function endSeries(s) {
  if (live.phase !== 'saute') return;
  if (live.calib) { live.total += s.n; live.calibEnd = performance.now(); showCount(0); $('lLast').textContent = nf.format(s.n); return; }
  const prev = live.series.at(-1);
  // On ne sait si l'arrêt précédent était un raté qu'au moment où la série suivante commence.
  if (prev?.end === 'arret') prev.end = stopKind('arret', s.start - live.lastStop);
  live.lastStop = s.last; live.t0 ??= s.start; live.engine.begin(live.t0);
  const rest = live.stopping ?? (live.engine.block(s.last)?.kind === 'repos' || live.engine.block(performance.now())?.kind === 'repos' ? 'pause' : null);
  const from = live.t0 + live.engine.pausedMs;                    // début de séance, pauses déduites
  live.series.push({ n: s.n, ms: s.ms, at: Math.max(0, Math.round(s.start - from)), end: rest ?? s.end, cv: variation(s.times) });
  for (const t of s.times) live.jumpTimes.push(t - from); live.total += s.n; live.activeMs += s.ms; live.steps += s.n - 1; live.engine.jumps = live.total;
  saveDraft(snapshot());
  const lost = s.end === 'perdu' ? 'Je ne te vois plus. ' : '', record = live.oldBest && s.n > live.oldBest;
  if (!live.stopping) say(lost + (record ? `Nouveau record, ${s.n} sauts` : `${s.n} sauts`), rest === 'pause');
  live.oldBest = Math.max(live.oldBest, s.n);
  $('lLast').textContent = nf.format(s.n); showCount(0);
  live.engine.seriesEnd(s.n);
  if (live.engine.t0 === null) { live.t0 = undefined; live.jumpTimes = []; }               // endurance : trop court, on repart de zéro
}

const small = Object.assign(document.createElement('canvas'), { width: MOTION_W, height: MOTION_H });
const smallCtx = small.getContext('2d', { willReadFrequently: true }), gray = new Uint8Array(MOTION_W * MOTION_H);
let light = 128, lastTs = 0, lastFrame = -1;
function readGray() {
  smallCtx.drawImage(video, 0, 0, MOTION_W, MOTION_H);
  const d = smallCtx.getImageData(0, 0, MOTION_W, MOTION_H).data; let sum = 0;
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
  const [text, kind] = ADVICE[a.code]; status(text, kind);
  const good = kind === 'good', speak = live.phase === 'placement' || !good;   // en séance, on ne parle que s'il y a un problème
  if (live.engine.block(now)?.kind === 'repos' || !speak) return;
  if (now - a.since > 900 && (live.spoken.code !== a.code ? now - (live.spoken.at ?? -1e9) > 2500 : now - live.spoken.at > (good ? 1e9 : 8000))) { live.spoken = { code: a.code, at: now }; say(text); }
}
function loop() {
  if (!live) return;
  requestAnimationFrame(loop);
  const now = performance.now();
  if (live.phase === 'pause') return;
  if (live.phase === 'placement') countdown(now); else run(now);
  if (!live) return;
  if (live.calibEnd && now - live.calibEnd > 2500 && live.total >= 8 && !live.detector.count) { stop(); return; }
  if (video.readyState < 2 || video.currentTime === lastFrame) { live.detector.tick(now); return; }
  lastFrame = video.currentTime;
  const ts = Math.max(lastTs + 1, now), gap = ts - lastTs; lastTs = ts;
  const pose = live.detector.wantsPose(++live.frame) ? live.vision.detectForVideo(video, ts).landmarks[0] ?? null : undefined;
  readGray();
  const samples = live.detector.update(pose, video.videoWidth / video.videoHeight, gray, ts);
  if (live.calib && live.phase === 'saute') for (const k in samples) if (samples[k]) live.samples[k].push(samples[k]);
  live.pace += (Math.min(gap, 500) - live.pace) * 0.03;
  if (live.pace > 115 && live.frame > 60 && !live.detector.slow) { live.detector.slow = true; live.slowAt = now; }
  const d = live.detector, code = placement({ info: d.info, light, amount: d.amount, trust: d.slow ? 1 : d.trust });
  if (pose !== undefined || !d.count) draw(pose, live.advice.code);
  if (now - (live.slowAt ?? -1e9) < 4000) status('Le téléphone rame, je passe en mode léger', 'warn');
  else if (d.count && live.phase === 'saute') quality(code, now); else advise(code, now);
}
// Pendant une série : dire si les pieds sont bien suivis, et prévenir à voix haute s'ils sortent.
function quality(code, now) {
  const d = live.detector, lost = d.source === 'corps' ? !d.info || !d.info.feet : code === 'sombre';
  if (!lost) live.lostSince = 0; else live.lostSince ||= now;
  if (live.lostSince && now - live.lostSince > 500) {
    status(code === 'sombre' ? 'Trop sombre, compte peu sûr' : 'Pieds perdus', 'warn');
    if (now - (live.lostSaid ?? -1e9) > 5000) { live.lostSaid = now; say(code === 'sombre' ? 'Il fait trop sombre' : 'Je perds tes pieds'); }
  } else if (d.source === 'corps') status(d.trust > 0.9 ? 'Pieds bien vus' : 'Pieds mal vus', d.trust > 0.9 ? 'good' : 'warn');
  else status(d.slow ? 'Mode léger, compte moins sûr' : 'Jambes seules, moins sûr');
}
function countdown(now) {
  const left = Math.ceil((live.go - now) / 1000);
  if (left === live.left) return;
  live.left = left;
  if (left > 0) { $('count').textContent = left; $('count').parentElement.className = 'liveCount wait'; if (left <= 5) beep(660, 90); return; }
  // Tout ce qui a bougé pendant le placement est oublié : la séance commence au premier saut.
  live.detector.restart(); live.phase = 'saute'; beep(1180, 350); showCount(0);
  live.engine.resume(now);
}
const BEEPS = { tic: [660, 90], effort: [1180, 350], repos: [440, 500], fin: [1320, 700] };
// Chrono, objectifs, couleurs d'effort et de repos, métronome.
function run(now) {
  const e = live.engine;
  if (!live.calib) for (const c of e.tick(now)) { if (c.beep) beep(...BEEPS[c.beep]); if (c.say) say(c.say); }
  metronome(e, now);
  if (e.over) { stop(); return; }
  if (now - (live.painted ?? 0) < 200) return;
  live.painted = now;
  const t = live.detector.times, last = t.slice(-7), n = live.detector.count, b = e.block(now), left = e.remaining(now);
  const active = live.activeMs + (n ? t.at(-1) - t[0] : 0), steps = live.steps + (n ? n - 1 : 0);
  $('lTime').textContent = clock(e.elapsed(now));
  $('lNow').textContent = n && last.length > 2 ? Math.round((last.length - 1) / (last.at(-1) - last[0]) * 60000) : 0;
  $('lRate').textContent = active ? Math.round(steps / active * 60000) : 0;
  $('live').className = b && e.t0 !== null ? b.kind : '';
  $('goal').hidden = !left;
  if (left) $('goal').textContent = b ? `${b.kind === 'repos' ? 'Repos' : 'Saute'} ${clock(Math.ceil(b.left / 1000) * 1000)}` : left.jumps !== undefined ? `Reste ${nf.format(left.jumps)}` : `Reste ${clock(Math.ceil(left.ms / 1000) * 1000)}`;
}
function metronome(e, now) {
  if (!opts.metro || live.calib || e.block(now)?.kind === 'repos') { live.beat = 0; return; }
  const t = audioTime(), step = 60 / opts.metro;
  if (live.beat < t) live.beat = t + 0.05;
  while (live.beat < t + 0.15) { beep(1600, 25, 0.12, live.beat - t); live.beat += step; }
}
const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [31, 27], [28, 30], [30, 32], [32, 28]];
function draw(p, code) {
  const w = video.videoWidth, h = video.videoHeight;
  if (overlay.width !== w || overlay.height !== h) { overlay.width = w; overlay.height = h; }
  ctx.clearRect(0, 0, w, h);
  if (!live.detector.count) {          // zone où poser les pieds
    const good = ADVICE[code]?.[1] === 'good';
    ctx.lineWidth = h / 90; ctx.strokeStyle = good ? '#9fd8ff' : '#ffd84a'; ctx.setLineDash(good ? [] : [h / 28, h / 45]);
    ctx.strokeRect(w * 0.14, h * 0.6, w * 0.72, h * 0.35); ctx.setLineDash([]);
  }
  if (!p) return;
  ctx.lineWidth = Math.max(2, h / 130); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgb(255 255 255 / .8)'; ctx.beginPath();
  for (const [a, b] of BONES) if (p[a].visibility > 0.5 && p[b].visibility > 0.5) { ctx.moveTo(p[a].x * w, p[a].y * h); ctx.lineTo(p[b].x * w, p[b].y * h); }
  ctx.stroke();
}

function pause() {
  if (!live?.vision || live.calib || live.phase === 'pause') return;
  live.stopping = 'pause'; live.detector.finish(); live.stopping = undefined;
  if (live.engine.over) { stop(); return; }
  live.engine.pause(performance.now()); live.phase = 'pause';
  $('pause').textContent = 'Reprendre'; $('live').className = ''; $('count').textContent = 'II'; $('countLabel').textContent = 'en pause'; status('Séance en pause');
}
function resume() { if (live?.phase === 'pause') { $('pause').textContent = 'Pause'; countFrom(3, 'on reprend'); } }
export function stop() {
  if (!live) return;
  const me = live, now = performance.now();
  live.stopping = 'fin'; live.detector.finish();
  const last = live.series.at(-1); if (last?.end === 'arret') last.end = me.cfg.type === 'endurance' ? 'rate' : 'fin';
  const session = clean(snapshot()), progress = me.engine.progress(now);
  live = null; keepAwake(false); clearDraft();
  me.stream?.getTracks().forEach(t => t.stop()); video.srcObject = null; ctx.clearRect(0, 0, overlay.width, overlay.height);
  $('live').hidden = true; $('home').hidden = false; document.body.classList.remove('sun');
  done({ session, progress, cfg: me.cfg, calib: me.calib ? { source: me.detector.source, samples: me.samples[me.detector.source] } : null, started: !!me.vision });
}
$('stop').addEventListener('click', stop);
$('pause').addEventListener('click', () => live?.phase === 'pause' ? resume() : pause());
$('flip').addEventListener('click', async () => {
  if (!live) return;
  opts.setFacing(opts.facing = opts.facing === 'user' ? 'environment' : 'user'); live.detector.restart();
  try { await openCamera(); } catch { status('Cette caméra ne démarre pas.', 'warn'); }
});
// Appel entrant ou changement d'appli : la séance se met en pause toute seule.
document.addEventListener('visibilitychange', () => {
  if (!live) return;
  if (document.hidden) { if (live.phase === 'saute' && !live.calib) { pause(); if (live) live.auto = true; } }
  else { keepAwake(true); video.play().catch(() => {}); if (live.auto) { live.auto = false; resume(); } }
});

/* Échauffement et étirements */
let guide = null;
export function runGuide(steps, end) {
  unlockAudio(); keepAwake(true); guide = { steps, end, i: -1 };
  $('home').hidden = true; $('guide').hidden = false; nextStep(); guide.timer = setInterval(guideTick, 200);
}
function nextStep() {
  const s = guide.steps[++guide.i]; if (!s) { endGuide(true); return; }
  guide.until = performance.now() + s[2] * 1000; guide.s = null;
  $('gStep').textContent = `${guide.i + 1} sur ${guide.steps.length}`; $('gName').textContent = s[0]; $('gText').textContent = s[1];
  $('gNext').textContent = guide.i === guide.steps.length - 1 ? 'Finir' : 'Suivant'; beep(1180, 200); say(`${s[0]}. ${s[1]}`); guideTick();
}
function guideTick() {
  const s = Math.ceil((guide.until - performance.now()) / 1000); if (s === guide.s) return;
  guide.s = s; if (s <= 0) { nextStep(); return; } $('gLeft').textContent = s; if (s <= 3) beep(660, 90);
}
function endGuide(finished) { const g = guide; guide = null; clearInterval(g.timer); keepAwake(false); $('guide').hidden = true; $('home').hidden = false; g.end(finished); }
$('gNext').addEventListener('click', () => guide && nextStep()); $('gQuit').addEventListener('click', () => guide && endGuide(false));
