# Ma Vigne — l'appli

Écran de l'appli Ma Vigne (Confrérie des Minimes), publié par GitHub Pages.
Ce dépôt ne contient **que du code** : aucune donnée, aucun nom, aucun jeton. Tout ce qui est affiché vient du
serveur de l'association, après connexion Google à une adresse autorisée.

## Scanner d'étiquettes (écran Rechercher)

- `lecture.js` : lit les étiquettes d'une photo (`lirePhoto`) ou d'une image de caméra (`lireVite`) et les rattache au registre (`rattacher`). Tourne en arrière-plan.
- `scanner.js` : bouton, résultats et enchaînement des photos. N'écrit rien au registre.
- `direct.js` : caméra en direct. Sans ce fichier, le scanner ouvre l'appareil photo.
- `lecture/` : modèles de lecture, gardés dans le téléphone après la première utilisation (voir `lecture/LISEZ-MOI.md`).

## Nouveaux compagnons (écran Intervention)

- `rangs.js` : « Préparer mes poses » réserve un cep libre à chacun (rangs presque complets d'abord), « Qui poses-tu ? » remplit le numéro sur le terrain. Demande les fonctions `reserver` et `annulerReservation` du serveur.
