# Corde à sauter

Appli web installable qui compte les sauts à la corde avec la caméra du téléphone. Tout se passe sur l'appareil : aucune image n'est envoyée, et les séances restent dans le navigateur.

- `detector.js` : transforme les points du corps en sauts et en séries.
- `store.js` : séances enregistrées et calcul des statistiques.
- `app.js` : écrans, caméra, courbe.
- `sw.js` : fonctionnement hors ligne. Changer `APP` à chaque mise à jour.
- `vendor/` : MediaPipe et son modèle (voir `LICENSES.md`).

Pas d'étape de build : servir le dossier en HTTPS suffit.
