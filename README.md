# Ma Vigne — l'appli

Écran de l'appli Ma Vigne (Confrérie des Minimes), publié par GitHub Pages.
Ce dépôt ne contient **que du code** : aucune donnée, aucun nom, aucun jeton. Tout ce qui est affiché vient du
serveur de l'association, après connexion Google à une adresse autorisée.

## Scanner d'étiquettes (écran Rechercher)

- `lecture.js` : lit les étiquettes d'une photo (`lirePhoto`) ou d'une image de caméra (`lireVite`) et les rattache au registre (`rattacher`). Tourne en arrière-plan.
- `scanner.js` : bouton, résultats et enchaînement des photos. N'écrit rien au registre.
- `direct.js` : caméra en direct. Sans ce fichier, le scanner ouvre l'appareil photo.
- `tour.js` : tour du parc, écran retiré le 24/12 et gardé de côté. Le fichier envoie encore les photos d'un tour déjà commencé (`enregistrerTour`).
- `lecture/` : modèles de lecture, gardés dans le téléphone après la première utilisation (voir `lecture/LISEZ-MOI.md`).

## Nouveaux compagnons (écran Intervention)

- `rangs.js` : « Préparer mes poses » réserve un cep libre à chacun (rangs presque complets d'abord), « Qui poses-tu ? » remplit le numéro sur le terrain. Demande les fonctions `reserver` et `annulerReservation` du serveur.
### Scanner dans Intervention (`pose.js`)

- Renouvellement et Observation : l'étiquette scannée, ou lue sur la photo de l'intervention, remplit le cep. Si plusieurs ceps portent ce nom, l'appli demande lequel.
- Déplacement : l'étiquette donne l'ancien cep, le nouveau reste dicté.
- Nouveau compagnon : rien ne change, le cep est dicté.
- Un numéro dicté passe toujours devant le scan. Rien n'est enregistré avant « Enregistrer ».
- Sans réseau, la dernière lecture du registre gardée dans le téléphone sert à retrouver le cep (effacée à la déconnexion).

## Photo du cep (fiche)

- « Reprendre la photo » (administrateur) remplace la photo de la fiche. Ce n'est pas une pose : aucune demande, date de pose ni statistique ne change (`reprendrePhoto` du serveur, onglet « Photos reprises » du registre).
- L'ancienne photo reste dans le Drive et se voit depuis l'historique. « Remettre la photo d'avant » annule.
- Une étiquette posée ensuite par Intervention reprend la place avec sa propre photo.
