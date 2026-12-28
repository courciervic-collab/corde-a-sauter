// Petits outils d'affichage partagés.
export const $ = id => document.getElementById(id);
export const nf = new Intl.NumberFormat('fr-FR'), nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
export const jumps = n => `${nf.format(n)} saut${n > 1 ? 's' : ''}`;
export const day = t => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDay = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
export const hour = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

// Tout texte passe par textContent : une note ou un nom ne peut pas devenir du code.
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'on') for (const n in v) e.addEventListener(n, v[n]);
    else if (k === 'text') e.textContent = v;
    else if (k.includes('-') || k === 'role' || k === 'for') e.setAttribute(k, v);
    else e[k] = v;
  }
  e.append(...kids.flat().filter(k => k != null && k !== false)); return e;
}
export const btn = (text, click, className = '') => el('button', { type: 'button', text, className, on: { click } });

// Choix unique : items = [[valeur, libellé], ...]
export function seg(items, value, change, label = '') {
  const box = el('div', { className: 'seg', role: 'group', 'aria-label': label });
  const paint = v => { for (const b of box.children) b.setAttribute('aria-pressed', b.value === String(v)); };
  box.append(...items.map(([v, t]) => { const b = btn(t, () => { paint(v); change(v); }); b.value = String(v); return b; }));
  paint(value); return box;
}
// Nombre réglable. fmt : comment l'écrire. step peut dépendre de la valeur.
export function stepper(value, { min, max, step = 1, fmt = nf.format, label = '' }, change) {
  const out = el('output', { text: fmt(value) }), by = k => { const s = typeof step === 'function' ? step(k > 0 ? value : value - 1) : step; value = Math.max(min, Math.min(max, value + k * s)); out.textContent = fmt(value); change?.(value); };
  return el('div', { className: 'step', role: 'group', 'aria-label': label }, el('button', { type: 'button', text: '−', 'aria-label': `${label} : moins`, on: { click: () => by(-1) } }), out, el('button', { type: 'button', text: '+', 'aria-label': `${label} : plus`, on: { click: () => by(1) } }));
}
export const field = (text, ...kids) => el('div', { className: 'field' }, el('h3', { text }), ...kids);
export function check(text, value, change) {
  const i = el('input', { type: 'checkbox', checked: value, on: { change: e => change(e.target.checked) } });
  return el('label', { className: 'check' }, i, el('span', { text }));
}
export function tiles(target, rows) {
  target.replaceChildren(...rows.filter(Boolean).map(([k, v, unit]) => el('div', {}, el('dt', { text: k }), el('dd', {}, String(v), ...(unit ? [' ', el('small', { text: unit })] : [])))));
  return target;
}
export function sheet(title, ...kids) {
  const d = $('sheet'), box = d.firstElementChild;
  box.replaceChildren(el('h2', { text: title }), ...kids.flat().filter(Boolean));
  if (!d.open) d.showModal(); d.scrollTop = 0; return d;
}
export const closeSheet = () => $('sheet').open && $('sheet').close();

let timer;
export function toast(text, undo) {
  const t = $('toast'), b = t.lastElementChild;
  // Une fenêtre ouverte passe devant toute la page : le message doit être dedans.
  (document.querySelector('dialog[open]') || document.body).append(t);
  t.firstElementChild.textContent = text; b.hidden = !undo;
  b.onclick = () => { t.hidden = true; closeSheet(); undo(); };
  t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 6000);
}
for (const d of document.querySelectorAll('dialog')) d.addEventListener('close', () => document.body.append($('toast')));

const NS = 'http://www.w3.org/2000/svg';
export const svg = (tag, a = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); e.append(...kids.map(k => typeof k === 'number' ? nf.format(k) : k)); return e; };
function niceStep(max) { const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)); return Math.max(1, [1, 2, 5, 10].find(k => k * p >= raw) * p); }
// pts : [{ v, x (libellé de l'axe), tip (texte sous la valeur) }]
export function lineChart(box, pts, { label, unit = '', dots = true }) {
  const W = box.clientWidth, H = box.clientHeight; if (!W || !pts.length) return;
  const max = Math.max(3, ...pts.map(p => p.v)), step = niceStep(max), top = Math.ceil(max / step) * step;
  const l = 10 + nf.format(top).length * 8, r = W - 22, t = 26, b = H - 28, n = pts.length - 1;
  const X = i => n ? l + 10 + (r - l - 10) * i / n : (l + r) / 2, Y = v => b - (b - t) * v / top;
  const root = svg('svg', { role: 'img', 'aria-label': label });
  for (let v = 0; v <= top; v += step) root.append(svg('line', { x1: l, x2: r + 12, y1: Y(v), y2: Y(v), stroke: 'var(--line)' }), svg('text', { x: l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v));
  root.append(svg('polyline', { points: pts.map((p, i) => `${X(i)},${Y(p.v)}`).join(' '), fill: 'none', stroke: 'var(--mark)', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  const spaced = dots && (!n || X(1) - X(0) > 16);
  pts.forEach((p, i) => { if (spaced || (dots && i === n)) root.append(svg('circle', { cx: X(i), cy: Y(p.v), r: 5, fill: 'var(--mark)', stroke: 'var(--bg)', 'stroke-width': 2 })); });
  if (dots) root.append(svg('text', { x: Math.min(X(n), r + 8), y: Y(pts[n].v) + (n && pts[n - 1].v > pts[n].v && Y(pts[n].v) < b - 30 ? 24 : -12), 'text-anchor': n ? 'end' : 'middle', class: 'end' }, nf1.format(pts[n].v)));
  if (n) root.append(svg('text', { x: l, y: H - 6 }, pts[0].x));
  root.append(svg('text', { x: n ? r + 12 : X(0), y: H - 6, 'text-anchor': n ? 'end' : 'middle' }, pts[n].x));
  const cursor = svg('line', { y1: t, y2: b, stroke: 'var(--soft)', visibility: 'hidden' }), tip = el('div', { className: 'tip', hidden: true });
  root.append(cursor); box.replaceChildren(root, tip);
  box.onpointermove = box.onpointerdown = e => {
    const x = e.clientX - box.getBoundingClientRect().left, i = n ? Math.max(0, Math.min(n, Math.round((x - X(0)) / (X(1) - X(0))))) : 0;
    cursor.setAttribute('x1', X(i)); cursor.setAttribute('x2', X(i)); cursor.setAttribute('visibility', 'visible');
    tip.replaceChildren(el('b', { text: `${nf1.format(pts[i].v)} ${unit}` }), pts[i].tip ?? pts[i].x); tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, X(i) - tip.offsetWidth / 2))}px`;
  };
  box.onpointerleave = () => { tip.hidden = true; cursor.setAttribute('visibility', 'hidden'); };
}

/* Voix et sons */
let audio, opts = {};
export const setSound = o => { opts = o; };
export function unlockAudio() { audio ??= window.AudioContext && new AudioContext(); audio?.resume(); }
// after : attendre la fin de la phrase en cours au lieu de la couper.
export function say(text, after = false) {
  if (!opts.voice || !('speechSynthesis' in window)) return;
  // Seulement une voix installée sur l'appareil : certaines autres passent par un serveur.
  const all = speechSynthesis.getVoices(), voice = all.find(v => v.localService && v.lang.startsWith('fr'));
  if (all.length && !voice) return;
  const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; u.rate = opts.rate; u.volume = opts.volume; if (voice) u.voice = voice;
  if (!after) speechSynthesis.cancel(); speechSynthesis.speak(u);
}
export function beep(freq = 880, ms = 60, vol = 0.3, delay = 0) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + ms / 1000 + 0.01);
}
export const audioTime = () => audio?.currentTime ?? 0;
let lock;
export async function keepAwake(on) { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch {} }
