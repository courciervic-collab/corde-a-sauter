// Lancer : node --test tests/*.mjs
// Tout est simulé : des points du corps bruités d'un côté, de petites images de jambes de l'autre.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../detector.js', import.meta.url), 'utf8');
const { JumpDetector, MOTION_W: W, MOTION_H: H, placement, calibrate, stopKind } =
  await import('data:text/javascript,' + encodeURIComponent(src));

let seed;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;

/* Mouvements : b hauteur du corps, l et r hauteur de chaque pied, x décalage, k taille. Unité : un buste. */
const still = () => ({});
const hop = (hz, amp) => t => { const s = Math.sin(2 * Math.PI * hz * t), f = amp * Math.max(0, s); return { b: f - 0.05 * Math.max(0, -s), l: f, r: f }; };
const smallBounce = t => t % 1 < 0.5 ? hop(1, 0.25)(t % 1) : hop(1, 0.08)(t % 1 - 0.5);
const steps = t => { const s = Math.sin(2 * Math.PI * t); return { b: 0.08 * Math.abs(s), l: 0.3 * Math.max(0, s), r: 0.3 * Math.max(0, -s) }; };
const chain = (...parts) => t => { for (const [d, f] of parts) { if (t < d) return f(t); t -= d; } return {}; };

function body(q, { cut = 0, lowAngle = false, hideFeet = false }) {
  const T = 0.2 * (q.k ?? 1), L = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const put = (i, dx, h) => {
    let x = 0.5 + ((q.x ?? 0) + dx) * T / 0.75, y = 0.52 - h * T;
    if (lowAngle) { const z = 1 - 0.35 * (0.9 - y); x = 0.5 + (x - 0.5) * z; y = 0.9 - (0.9 - y) * z; }   // le haut du corps rapetisse
    L[i] = { x: x + rnd() * 0.004, y: y + rnd() * 0.004, visibility: y < cut ? 0.2 : 0.95 };
  };
  const { b = 0, l = 0, r = 0 } = q;
  put(11, -0.3, 1 + b); put(12, 0.3, 1 + b); put(23, -0.2, b); put(24, 0.2, b);
  put(25, -0.2, -0.8 + (b + l) / 2); put(26, 0.2, -0.8 + (b + r) / 2);
  for (const [i, s, f] of [[27, -1, l], [28, 1, r]]) { put(i, 0.2 * s, -1.6 + f); put(i + 2, 0.17 * s, -1.67 + f); put(i + 4, 0.27 * s, -1.7 + f); }
  if (hideFeet) for (let i = 27; i < 33; i++) L[i].visibility = 0.1;
  return L;
}
const texture = Array.from({ length: W * H }, (_, i) => 150 + 25 * Math.sin(i * 0.37) + 15 * Math.sin(i * 0.011));
function legs(q, { noise = 4, dim = 1 }) {
  const g = new Uint8Array(W * H), u = 28, cx = W / 2 + (q.x ?? 0) * 15;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = texture[y * W + x];
    for (const [side, f] of [[-1, q.l ?? 0], [1, q.r ?? 0]]) {
      const c = cx + side * 7, foot = 68 - f * u;
      if (Math.abs(x - c) < 4 && y < foot) v = y > foot - 5 ? 215 : 45 + 20 * Math.sin((y + f * u) * 0.5);
    }
    g[y * W + x] = Math.max(0, Math.min(255, v * dim + rnd() * 2 * noise));
  }
  return g;
}
const blank = new Uint8Array(W * H);
function run(motion, secs, { fps = 25, view = {}, image = false, base, stopMs } = {}) {
  seed = 7;
  const series = [], samples = [];
  const d = new JumpDetector({ base, stopMs, onSeriesEnd: s => series.push(s) });
  for (let t = 0; t < secs * 1000; t += 1000 / fps * (1 + rnd() * 0.4)) {
    const q = motion(t / 1000);
    const s = d.update(image || q.gone ? null : body(q, { ...view, hideFeet: q.hideFeet }), 0.75, image ? legs(q, view) : blank, t);
    samples.push(s);
  }
  d.finish();
  return { n: series.map(s => s.n), series, samples };
}
const near = (got, want, tol = 1) => assert.ok(got.length === want.length && got.every((g, i) => Math.abs(g - want[i]) <= tol), `compté ${JSON.stringify(got)}, attendu ${JSON.stringify(want)}`);

const normal = chain([2, still], [10, hop(2, 0.18)], [3, still]);
const views = {
  'corps entier': {},
  'téléphone au sol': { view: { lowAngle: true } },
  'haut du corps coupé': { view: { lowAngle: true, cut: 0.45 } },
  'jambes seules (image)': { image: true },
};
for (const [name, o] of Object.entries(views)) {
  test(`${name} : 20 sauts`, () => near(run(normal, 15, o).n, [20], 0));
  test(`${name} : sauts lents`, () => near(run(chain([1, still], [15, hop(1.2, 0.2)], [2, still]), 18, o).n, [18]));
  test(`${name} : sauts rapides, 210 par minute`, () => near(run(chain([1, still], [10, hop(3.5, 0.14)], [2, still]), 13, { ...o, fps: 30 }).n, [35]));
  test(`${name} : petit rebond non compté`, () => near(run(chain([1, still], [16, smallBounce], [2, still]), 19, o).n, [16]));
  test(`${name} : marcher sur place ne compte pas`, () => near(run(chain([1, still], [10, steps], [1, still]), 12, o).n, []));
  test(`${name} : immobile`, () => near(run(still, 12, o).n, []));
  test(`${name} : traverser l'image ne compte pas`, () => near(run(t => ({ ...steps(t), x: t * 0.6 - 2 }), 7, o).n, []));
  test(`${name} : raté puis reprise`, () => {
    const r = run(chain([1, still], [6, hop(2, 0.18)], [1, still], [2, steps], [1, still], [5, hop(2, 0.18)], [2, still]), 18, o);
    near(r.n, [12, 10]);
    assert.equal(stopKind(r.series[0].end, r.series[1].start - r.series[0].last), 'rate');
  });
}
test('téléphone lent, 12 images par seconde', () => near(run(normal, 15, { fps: 12 }).n, [20]));
test('squats : les pieds restent au sol', () => near(run(t => ({ b: -0.6 * (1 - Math.cos(2 * Math.PI * 0.4 * t)) / 2 }), 16).n, []));
test('pieds hors du cadre en pleine série : les hanches prennent le relais', () => {
  near(run(t => ({ ...normal(t), hideFeet: t > 6 && t < 7 }), 15).n, [20]);
});
test('corps perdu : la série se termine et le motif est gardé', () => {
  const r = run(t => ({ ...hop(2, 0.18)(t), gone: t > 6 }), 9);
  near(r.n, [12]); assert.equal(r.series[0].end, 'perdu');
});
test('image sombre et bruitée : aucun saut inventé', () => near(run(still, 20, { image: true, view: { dim: 0.2, noise: 10 } }).n, []));
test('relais entre le corps et les jambes : une seule série, sans doublon', () => {
  seed = 7; const out = [], d = new JumpDetector({ onSeriesEnd: s => out.push(s.n) });
  const m = chain([1, still], [15, hop(2, 0.18)], [3, still]);
  for (let t = 0; t < 19000; t += 40) d.update(t > 5000 && t < 10000 ? null : body(m(t / 1000), {}), 0.75, legs(m(t / 1000), {}), t);
  d.finish(); near(out, [30]);
});
test('arrêt long noté pause', () => assert.equal(stopKind('arret', 20000), 'pause'));
test('calibration : retrouve les petits sauts oubliés', () => {
  const r = run(chain([1, still], [10, hop(2, 0.055)], [2, still]), 13, { view: { lowAngle: true } });
  const c = calibrate(r.samples.map(s => s.corps).filter(Boolean), 20, 1000, 0.11);
  assert.ok(c.before < 18 && Math.abs(c.after - 20) <= 1, JSON.stringify(c));
});
test('consignes de placement', () => {
  const p = (info, light = 120, amount = 0) => placement({ info, light, amount });
  assert.equal(p({ size: 0.2, bottom: 0.85, feet: 2 }), 'ok');
  assert.equal(p({ size: 0.2, bottom: 0.99, feet: 1 }), 'recule');
  assert.equal(p({ size: 0.05, bottom: 0.7, feet: 2 }), 'avance');
  assert.equal(p(null), 'incline');
  assert.equal(p(null, 120, 0.05), 'jambes');
  assert.equal(p({ size: 0.2, bottom: 0.85, feet: 2 }, 20), 'sombre');
});
