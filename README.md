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

## Carte d'un nouveau compagnon (`carte.js`)

- À l'actualisation, la carte d'un nouveau compagnon montre la photo et le plan de la vigne (d’un seul tenant : l’escalier du plan de 2004 n’existe plus), l'allée de gravier autour de la Tour (dessinée d'après photo, porte tournée vers nous), le numéro du cep expliqué (rang, place dans le rang) et une plaque avec ce numéro sur le cep (`mvPlaceCep`). Un déplacement garde la carte simple.
- La Cartographie montre le même terrain (`mvFondVigne`) et partage la même géométrie (`cartoDebut`, `cartoFin`, `cartoContour` dans index.html).
- Si le cep n'est pas au registre ou si le plan ne se charge pas, l'appli dessine la carte simple.
- Rapport, « Déjà envoyées » : une liste permet de choisir un cep déjà posé et de refaire sa carte, avec sa dernière photo ou une nouvelle. Rien n'est écrit au registre ni dans le Drive, la nouvelle photo non plus : il faut partager la carte avant de fermer l'appli.
- Police `carte/caslon-italique.woff2` : Libre Caslon Text, licence SIL OFL 1.1.

## Photo du cep (fiche)

- « Reprendre la photo » (administrateur) remplace la photo de la fiche. Ce n'est pas une pose : aucune demande, date de pose ni statistique ne change (`reprendrePhoto` du serveur, onglet « Photos reprises » du registre).
- L'ancienne photo reste dans le Drive et se voit depuis l'historique. « Remettre la photo d'avant » annule.
- Une étiquette posée ensuite par Intervention reprend la place avec sa propre photo.

## Publication

`.github/verifier.js` contrôle la syntaxe, ouvre tous les écrans avec un serveur factice et lit une étiquette dessinée. La publication s'arrête s'il échoue. Ensuite, la page en ligne est comparée au dépôt.

Composants d'autres auteurs : [LICENCES.md](LICENCES.md).

## Photo des étiquettes imprimées

- `recadrage.js` : trouve la ou les étiquettes noires sur une photo pour les recadrer, même à côté d'un objet noir ou sur un tissu à rayures. Sans résultat, l'ancien repérage de `index.html` prend le relais.
