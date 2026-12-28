# Corde à sauter

Appli web installable qui compte les sauts à la corde avec la caméra du téléphone, posé par terre contre un mur et incliné vers le haut. Tout se passe sur l'appareil : aucune image n'est envoyée, et les séances restent dans le navigateur. Une règle de sécurité dans `index.html` bloque toute connexion vers un autre serveur.

## Ce que fait l'appli

- **Sauter** : comptage libre en un appui, objectif de sauts ou de temps, intervalles, 30 secondes, 1 minute, endurance, séances personnalisées, échauffement et étirements guidés, pause.
- **Progrès** : courbes, records, calendrier, étapes, historique. Chaque série se corrige, et une séance faite sans l'appli s'ajoute à la main.
- **Coach** : programmes qui s'adaptent aux ratés, à l'effort et à la douleur notés, test du mois, mouvements dessinés, longueur de corde.
- **Réglages** : calibration, voix, métronome, plein soleil, objectif de la semaine, cordes, calories estimées, sauvegarde JSON et export CSV.

## Comment le comptage marche

`detector.js` compte de deux façons en parallèle et retient la plus fiable du moment :

- **corps** : MediaPipe repère chevilles, talons, pointes, genoux et hanches. Le buste aide s'il est visible, mais n'est pas nécessaire. L'échelle vient du tibia.
- **mouvement** : quand le haut du corps est trop coupé pour MediaPipe, l'appli mesure le mouvement vertical des jambes directement dans une image de 60 x 80 pixels, à gauche et à droite.

Un saut compte si le corps monte assez et si les deux pieds quittent le sol. Une série commence au troisième saut d'affilée.

## Fichiers

- `detector.js` : comptage, conseils de placement, calibration.
- `modes.js` : déroulé d'une séance (objectifs, effort et repos, annonces).
- `live.js` : séance en direct (caméra, consignes, pause) et guide d'échauffement.
- `store.js` : séances et réglages enregistrés, relecture des anciennes sauvegardes.
- `stats.js` : statistiques, records, défis, export CSV.
- `coach.js` : programmes, séance du jour, garde-fous, mouvements.
- `ui.js` : éléments d'écran, courbe, voix et sons.
- `app.js` : les quatre pages et les fiches.
- `sw.js` : fonctionnement hors ligne. Changer `APP` à chaque mise à jour.
- `vendor/` : MediaPipe et son modèle (voir `LICENSES.md`).

Pas d'étape de build : servir le dossier en HTTPS suffit.

## Tester

`node --test tests/*.mjs` (Node 20 ou plus). Les tests simulent des points du corps et de petites images de jambes : téléphone au sol, haut du corps coupé, sauts lents et rapides, petit rebond, marche sur place, pieds perdus, reprise après raté, calibration. Ils vérifient aussi le déroulé des séances, les statistiques, les programmes et la relecture des anciennes séances.

Sur le téléphone : 3 fois 20 sauts comptés à voix haute, une série jusqu'au raté, puis 20 sauts en lumière faible, et comparer.

## Limites connues

- La corde n'est pas détectée. Un arrêt suivi d'une reprise en moins de 8 secondes est noté « raté », et se corrige à la main.
- Un double passage de corde compte pour un seul saut.
- Jambes seules : sauter d'un pied sur l'autre peut être mal compté, et une personne qui bouge dans le champ peut gêner.
- Pas de rappels d'entraînement : sans serveur, ils ne sont pas fiables dans une appli web sur Android.
- Pas de note vocale transcrite : dans Chrome, la transcription peut passer par un serveur.
- Les calories sont une estimation, et l'appli ne mesure pas le cœur.
- Dans la pénombre, le compte est moins sûr. L'appli le signale.
