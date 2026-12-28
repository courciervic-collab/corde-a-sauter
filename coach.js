// Programmes, séance du jour, mouvements. Aucun affichage ici.
import { sessionStats, daysBetween, monday, addDays } from './stats.js';
const S = 1000, M = 60000;
const inter = (rounds, work, rest) => ({ type: 'intervalles', rounds, work: work * S, rest: rest * S });
const weeks = (...w) => w.flatMap((cfgs, i) => cfgs.map((cfg, j) => ({ week: i + 1, day: j + 1, cfg })));
export const PROGRAMS = {
  debutant: {
    name: 'Débutant', text: 'De séries de 20 secondes à 3 minutes sans s’arrêter, en 6 semaines.', rest: 1,
    steps: weeks([inter(6, 20, 40), inter(8, 20, 40), inter(8, 25, 40)], [inter(8, 30, 40), inter(8, 30, 30), inter(6, 40, 40)], [inter(6, 45, 45), inter(6, 45, 30), inter(5, 60, 45)],
      [inter(5, 60, 45), inter(4, 75, 45), inter(4, 90, 60)], [inter(4, 90, 45), inter(3, 120, 60), inter(3, 120, 45)], [inter(3, 135, 60), inter(2, 150, 60), { type: 'temps', ms: 3 * M }]),
  },
  endurance: {
    name: 'Endurance', text: 'De 2 à 10 minutes d’affilée, en 6 semaines.', rest: 1,
    steps: weeks([inter(4, 120, 60), inter(3, 150, 60), inter(3, 180, 60)], [inter(3, 180, 45), inter(2, 240, 60), inter(3, 210, 60)], [inter(2, 300, 90), inter(3, 240, 60), inter(2, 300, 60)],
      [inter(2, 330, 60), inter(3, 300, 75), inter(2, 360, 75)], [inter(2, 420, 90), inter(3, 330, 60), inter(2, 450, 90)], [inter(2, 480, 90), { type: 'temps', ms: 8 * M }, { type: 'temps', ms: 10 * M }]),
  },
  vitesse: {
    name: 'Vitesse', text: 'Des efforts courts et rapides, avec un test chaque semaine, en 4 semaines.', rest: 1,
    steps: weeks([inter(8, 15, 45), inter(10, 15, 45), { type: 'v30' }], [inter(8, 20, 40), inter(10, 20, 40), { type: 'v60' }], [inter(8, 30, 45), inter(12, 15, 30), { type: 'v30' }], [inter(8, 30, 30), inter(10, 20, 20), { type: 'v60' }]),
  },
  poids: {
    name: 'Perte de poids', text: 'Des intervalles qui font monter le cœur, en 6 semaines. La corde aide, l’alimentation compte au moins autant.', rest: 1,
    steps: weeks([inter(8, 30, 30), inter(10, 30, 30), inter(10, 30, 30)], [inter(12, 30, 30), inter(10, 40, 30), inter(12, 30, 30)], [inter(12, 40, 30), inter(14, 30, 20), inter(12, 40, 30)],
      [inter(12, 40, 20), inter(14, 40, 30), inter(12, 40, 20)], [inter(14, 40, 20), inter(12, 45, 20), inter(15, 40, 20)], [inter(15, 40, 20), inter(14, 45, 20), inter(16, 40, 20)]),
  },
  double: {
    name: 'Double unders', text: 'Deux passages de corde par saut, par étapes, en 6 semaines. La caméra ne sait pas les compter : c’est toi qui notes tes réussites après la séance.', rest: 1, ask: true,
    steps: weeks([inter(8, 20, 40), inter(8, 20, 40)], [inter(10, 15, 45), inter(10, 15, 45)], [inter(10, 20, 40), inter(10, 20, 40)], [inter(12, 15, 45), inter(12, 15, 45)], [inter(12, 20, 40), inter(12, 20, 40)], [inter(10, 30, 60), inter(10, 30, 60)]),
    tips: ['Sauts simples, plus hauts que d’habitude, sans plier les genoux.', 'Sauts hauts, en tapant deux fois tes cuisses en l’air pour prendre le rythme.', 'Trois sauts simples, un double, puis arrête-toi.', 'Trois simples, un double, et continue sans t’arrêter.', 'Un simple, un double, en alternance.', 'Enchaîne les doubles, même deux ou trois.'],
  },
};

const round5 = ms => Math.max(10 * S, Math.round(ms / (5 * S)) * 5 * S);
export function stepConfig(program) {
  const p = PROGRAMS[program?.id], s = p?.steps[program.step]; if (!s) return null;
  const c = { ...s.cfg }, k = program.level ?? 1;
  if (c.work) c.work = round5(c.work * k);
  if (c.type === 'temps') c.ms = round5(c.ms * k);
  c.prog = program.id; c.label = `${p.name}, semaine ${s.week}, séance ${s.day}`;
  return { ...s, cfg: c, tip: p.tips?.[s.week - 1], count: p.steps.length };
}
// Après une séance du programme : passer à la suite, alléger ou durcir un peu, et dire pourquoi.
export function adapt(program, session) {
  const x = sessionStats(session), k = program.level ?? 1, limit = v => Math.max(0.6, Math.min(1.2, +v.toFixed(2)));
  const perMin = x.active ? x.misses / (x.active / M) : 0;
  const next = (level, why, go = true) => ({ ...program, step: program.step + (go ? 1 : 0), level: limit(level), why });
  if (session.pain?.length) return next(k - 0.15, 'Tu as signalé une douleur : la prochaine séance est plus courte.', false);
  if (session.rpe >= 9) return next(k - 0.1, 'C’était très dur : la prochaine séance est un peu allégée.');
  if (perMin > 4) return next(k - 0.1, 'Beaucoup de ratés aujourd’hui : des efforts un peu plus courts pour rester propre.');
  if (session.rpe && session.rpe <= 5 && perMin <= 1) return next(k + 0.05, 'C’est passé facilement : la prochaine séance est un peu plus longue.');
  return next(k, 'Tout va bien : on suit le programme prévu.');
}

// Garde-fou : la douleur qui revient et les semaines qui grimpent trop vite.
export function caution(list, now = Date.now()) {
  const recent = list.filter(s => daysBetween(s.start, now) <= 21), last = recent.slice(-3);
  let run = 0; for (const s of [...recent].reverse()) { if (s.pain?.length) run++; else break; }
  const tendon = last.filter(s => s.pain?.includes('tendon')).length;
  if (run >= 3 || tendon >= 2) return { stop: true, text: 'La douleur revient d’une séance à l’autre. Arrête la corde quelques jours et parle-en à un médecin ou à un kiné avant de reprendre. Cette appli ne donne pas d’avis médical.' };
  if (last.at(-1)?.pain?.length && daysBetween(last.at(-1).start, now) < 2) return { stop: true, text: 'Tu avais mal à la dernière séance. Laisse passer au moins deux jours, et ne force pas si la douleur est encore là.' };
  const total = (a, b) => list.filter(s => s.start >= a && s.start < b).reduce((t, s) => t + s.series.reduce((q, x) => q + x.n, 0), 0);
  const w0 = monday(now), week = total(w0, Infinity), before = Math.max(total(addDays(w0, -7), w0), total(addDays(w0, -14), addDays(w0, -7)));
  if (before >= 500 && week > before * 1.3) return { stop: false, text: `Tu as déjà fait ${Math.round((week / before - 1) * 100)} % de sauts de plus que tes dernières semaines. Le tendon d’Achille s’adapte lentement : garde le reste de la semaine léger.` };
  return null;
}
export function today(list, program, now = Date.now()) {
  const care = caution(list, now), last = list.at(-1), since = last ? daysBetween(last.start, now) : 99;
  if (care?.stop) return { rest: true, title: 'Repos', why: care.text };
  if (since === 0) return { rest: true, title: 'Repos', why: 'Tu as déjà sauté aujourd’hui. Tes mollets se renforcent pendant le repos.' };
  const step = program && stepConfig(program);
  if (step) {
    const p = PROGRAMS[program.id], lastProg = list.filter(s => s.prog === program.id).at(-1);
    if (lastProg && daysBetween(lastProg.start, now) <= p.rest) return { rest: true, title: 'Repos', why: 'Le programme prévoit un jour de repos entre deux séances.', cfg: step.cfg };
    return { title: step.cfg.label, why: step.tip || program.why || 'La prochaine séance de ton programme.', cfg: step.cfg };
  }
  const days = new Set(list.filter(s => daysBetween(s.start, now) <= 3).map(s => daysBetween(s.start, now))).size;
  if (days >= 3) return { rest: true, title: 'Repos', why: 'Trois jours de corde d’affilée : souffle aujourd’hui.' };
  if (last?.rpe >= 9 && since <= 1) return { title: 'Séance légère', why: 'La dernière était très dure : des efforts courts aujourd’hui.', cfg: { ...inter(6, 20, 40), label: 'Séance légère' } };
  const base = list.filter(s => s.mode !== 'manuel').slice(-5).flatMap(s => s.series.map(x => x.ms)), long = Math.max(0, ...base);
  const work = long > 120 * S ? 60 : long > 45 * S ? 40 : 20, rounds = work === 20 ? 6 : 8;
  return { title: `${rounds} × ${work} s / 30 s`, why: list.length ? 'Proposée selon tes dernières séries.' : 'Pour commencer en douceur.', cfg: inter(rounds, work, 30) };
}

export const WARMUP = [
  ['Chevilles', 'Fais des cercles avec un pied, puis l’autre.', 30], ['Montées sur pointes', 'Monte doucement, redescends encore plus doucement.', 30], ['Marche sur place', 'Déroule bien les pieds, lève les genoux.', 30],
  ['Poignets et épaules', 'Fais des cercles, sans forcer.', 20], ['Petits sauts sans corde', 'Tout bas, sur l’avant du pied.', 30],
];
export const STRETCH = [
  ['Mollet gauche', 'Mains au mur, jambe gauche tendue derrière, talon au sol.', 30], ['Mollet droit', 'Change de jambe, talon au sol.', 30], ['Bas du mollet gauche', 'Même position, genou arrière un peu plié.', 30],
  ['Bas du mollet droit', 'Change de jambe.', 30], ['Avant des cuisses', 'Talon vers la fesse, 20 secondes par jambe.', 40], ['Épaules', 'Un bras devant toi, tire-le doucement vers la poitrine, puis change.', 30],
];

// Longueur totale du câble, poignées comprises.
export const ropeLength = (height, level) => Math.round(height + { debut: 90, normal: 75, vite: 60 }[level]);

// Dessins : têtes, mains, genoux et pieds en coordonnées, deux images par mouvement.
// [tête x, bas du dos y, main g, main d, genou g, pied g, genou d, pied d, corde haute ?, corde croisée ?]
const pose = (o = {}) => ({ y: 0, hl: [22, 62], hr: [78, 62], kl: [45, 92], fl: [45, 118], kr: [55, 92], fr: [55, 118], up: false, cross: false, ...o });
export const MOVES = [
  { name: 'Saut de base', how: 'Les deux pieds ensemble, à 2 ou 3 cm du sol. Atterris sur l’avant du pied, les poignets font tourner la corde.', errors: 'Sauter trop haut, tourner avec les bras, regarder ses pieds.', before: 'Rien, commence ici.', frames: [pose({ up: true }), pose({ y: -8 })] },
  { name: 'Pas de boxeur', how: 'Passe ton poids d’un pied à l’autre à chaque saut, l’autre pied effleure le sol.', errors: 'Trop lever le pied, perdre le rythme.', before: '50 sauts de base sans raté.', frames: [pose({ up: true, fr: [66, 112], kr: [59, 90] }), pose({ up: true, fl: [34, 112], kl: [41, 90] })] },
  { name: 'Alterné', how: 'Comme courir sur place : un pied par passage de corde.', errors: 'Avancer sans s’en rendre compte, taper les talons.', before: 'Le pas de boxeur.', frames: [pose({ kr: [60, 84], fr: [58, 106] }), pose({ kl: [40, 84], fl: [42, 106] })] },
  { name: 'Genoux hauts', how: 'Alterné, en montant chaque genou à hauteur de hanche.', errors: 'Se pencher en arrière, retenir sa respiration.', before: 'Une minute d’alterné.', frames: [pose({ kr: [64, 70], fr: [62, 94] }), pose({ kl: [36, 70], fl: [38, 94] })] },
  { name: 'Talons-fesses', how: 'Alterné, en ramenant le talon vers la fesse, genoux vers le bas.', errors: 'Avancer les genoux, accrocher la corde avec le talon.', before: 'Une minute d’alterné.', frames: [pose({ kr: [56, 94], fr: [72, 82] }), pose({ kl: [44, 94], fl: [28, 82] })] },
  { name: 'Croisés', how: 'Croise les bras devant toi, mains bien écartées de l’autre côté du corps, puis décroise au saut suivant.', errors: 'Croiser trop haut, sauter plus haut au lieu d’écarter les mains.', before: '100 sauts de base sans raté.', frames: [pose({ up: true }), pose({ y: -8, hl: [74, 68], hr: [26, 68], cross: true })] },
  { name: 'Balancés latéraux', how: 'La corde passe à gauche puis à droite du corps, sans sauter dedans. Ouvre ensuite les bras pour sauter.', errors: 'Écarter les mains pendant le balancé.', before: 'Le saut de base.', frames: [pose({ hl: [20, 70], hr: [26, 64], side: -1 }), pose({ hl: [74, 64], hr: [80, 70], side: 1 })] },
];
