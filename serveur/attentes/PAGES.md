# Pages facultatives

Le contrat prévu décide des opérations à éprouver. L’essai d’une opération absente indique « sans objet ». Chaque opération accepte toute session valide et résout ensuite la page dans le client de la personne. Le menu garde les chemins natifs, puis annonce uniquement les pages permises pour la version. Le geste suit le message Action officiel A2UI et reprend le droit et les validations de l’opération métier. Une personne privée du droit d’agir ne reçoit ni le champ, ni sa valeur, ni le bouton.

Quand une valeur du geste est refusée par le métier, la réponse est 422 avec le pointeur JSON du champ et la raison en clair dans `errors`. Sur `POST /pages/{page}/actions`, 404 signifie que la page n’existe pas pour cette personne. Les opérations métier directes gardent leurs réponses. Quand un droit est retiré, la variante en lecture dit ce que la personne peut encore faire.

## Opérations ouvertes à toute session

- `GET /pages/{page}` (PG01)
- `POST /pages/{page}/actions` (PG07)
- `GET /pages/images/{image}` (PG15)

## Exemples

| ID | Attente | Effet en base |
| --- | --- | --- |
| PG01 <!-- contrat: GET /pages/{page} --> | Lire une annonce permise, au média et au catalogue acceptés. | Aucun |
| PG02 <!-- contrat: GET /pages/{page} --> | Refuser une page interdite et les données privées. | Aucun |
| PG03 <!-- contrat: GET /pages/{page} --> | Même 404 pour page inconnue et page d’un autre client. | Aucun |
| PG04 <!-- contrat: GET /pages/{page} --> | Un jeton révoqué reçoit 401 avant la négociation du format. | Aucun |
| PG05 <!-- contrat: GET /pages/{page} --> | Refuser un média exclu, même avec un joker permis. | Aucun |
| PG06 <!-- contrat: POST /pages/{page}/actions --> | Après retrait du droit, cacher le champ, sa valeur et le bouton et refuser le geste vu avant le retrait. | Aucun |
| PG07 <!-- contrat: POST /pages/{page}/actions --> | Le geste réussi rend la page à jour. Reprendre ce geste de réservation ne réécrit pas. | Une réservation et sa trace |
| PG08 <!-- contrat: POST /pages/{page}/actions --> | Le rejet d’un champ fournit son pointeur JSON dans errors. | Aucun |
| PG09 <!-- contrat: POST /pages/{page}/actions --> | Refuser un geste inconnu ou venu d’une autre surface. | Aucun |
| PG10 <!-- contrat: POST /pages/{page}/actions --> | Refuser les propriétés supplémentaires. | Aucun |
| PG11 <!-- contrat: GET /pages/{page} --> | Garder la variante de la 17. La 19 reçoit le même menu et les mêmes pages que la 18. La 19 annonce `example.studio.mobile/19`. Un navigateur, curl et une version trop ancienne ou illisible gardent le menu natif et reçoivent 406 pour les pages. | Aucun |
| PG12 <!-- contrat: GET /pages/{page} --> | Rejeter une publication invalide et servir encore la dernière bonne par HTTP. | Aucun |
| PG13 <!-- contrat: POST /pages/{page}/actions --> | Refuser la session révoquée, le média incompatible et le client étranger avant l’écriture. | Aucun |
| PG14 <!-- contrat: POST /pages/{page}/actions --> | Accepter un corps de geste jusqu’à 16 Kio et refuser le premier octet de trop. | Une réservation pour le seul geste admis |
| PG15 <!-- contrat: GET /pages/images/{image} --> | Servir le PNG de la variante illustrée au client permis, refuser le jeton absent et cacher l’image aux autres clients et anciennes versions. | Aucun |
| PG16 <!-- contrat: GET /pages/{page} --> | Si le GET et le POST déclarent DivKit, publier et revenir à A2UI sur le même chemin. | Une réservation et sa trace |
| PG17 <!-- contrat: POST /pages/{page}/actions --> | Un geste avec une valeur inconnue, déjà prise ou dont le créneau a commencé reçoit 422 avec le pointeur et la raison. Après retrait du droit, la page dit ce qui reste possible. | Aucun pour les refus |

## Publier un écran Basic

Un écran A2UI peut montrer du texte, une icône du catalogue, une image avec son
texte de remplacement, des cartes, des lignes, des colonnes, une liste, des
onglets et une fenêtre d’aide. Il peut proposer un bouton, un champ, une case, un
menu de choix, une date, une heure et un curseur. Les contrôles `required`,
`length`, `numeric` et `email` aident la personne. Le service vérifie toujours
la saisie et le droit au moment du geste.

Donne à chaque variante un `titre` destiné au menu. Publie ensemble les
variantes, leurs titres et leurs images avec `essais/publier-pages.mjs`. Dans
la politique, déclare les données statiques dans `donnees` et les emplacements
que remplit le service dans `valeurs`.
Place les PNG dans `images/` auprès de la politique. Dans le document, écris
`/pages/images/nom.png` et la description. Le service sert ce chemin avec
le même jeton que la page, après avoir vérifié que l’image figure dans une
variante accessible. Le téléphone refuse les redirections. Une image fait au
plus 256 Kio, 2 048 pixels par côté et 2 097 152 pixels en tout.

Pour une liste, `children: {"componentId":"ligne","path":"/lignes"}` répète
une vue par objet. Dans la vue, `{"path":"nom"}` lit le nom de la ligne. Le
service peut fournir une liste d’actions vide pour une ligne sans droit. Le
geste contient le nom du bouton du gabarit et l’identifiant de la ligne.
Compte au plus 24 objets par gabarit et 128 vues en tout après expansion.
Garde en natif les longues listes, les mots de passe, la vidéo et le son.
Les regex, les SVG libres et les fonctions générales restent hors profil.

À la publication, Ajv applique le [schéma Basic officiel épinglé](../essais/a2ui-v0.9/Source.md).
La [politique de publication](../essais/pages-a2ui.mjs) contrôle les effets et les budgets de rendu.
Déclare les chemins utilisables par `openUrl` dans le tableau `menu` de la variante.
Les options, les dates et les contrôles de saisie suivent le catalogue officiel.
Les anciennes variantes déjà publiées gardent leur sélection.

## Publier une carte DivKit

Commence par Compose natif, puis A2UI. Pour une page qui doit changer sans mise
à jour, DivKit peut montrer un champ selon une saisie, calculer ou comparer deux
champs à l’écran, ou appliquer un masque pendant la frappe. Pour un graphique
tactile, garde Compose et laisse le service fournir les données. Un bouton
« Continuer » et une page renvoyée par le service suffisent souvent.

À la création, ajoute `--divkit` à la commande `creer.sh`. Dans un service
existant, installe le kit depuis l’atelier avec cette commande.

```sh
git archive --prefix=essais/divkit/ HEAD:exemples/studio/essais/divkit | tar -xf - -C /chemin/du/service
```

Ajv applique à la publication le schéma officiel épinglé dans le kit. Le
téléphone borne la carte à 16 Kio, 128 objets typés et 24 niveaux JSON.

Garde `messages` pour le repli A2UI. Ajoute `divkit`, l’objet officiel
`div-data`, le `besoin` (`montrer-cacher`, `calculer-comparer` ou
`masque-de-saisie`) et une phrase `raison`. Dans la politique, règle
`format` à `divkit`. Publie avec la commande habituelle. Le client doit annoncer
`application/json` pour recevoir la carte. L’action officielle DivKit `custom`
est déclenchée au toucher. Son `log_id` reprend l’identifiant de la source A2UI.
Son `payload` reprend `name` et les liaisons de `context` du geste A2UI.
Place les valeurs initiales dans des variables de texte et lie `nomErreur`
au message de refus du champ `nom`. Les champs DivKit ont leur propre rendu.
Dessine-les avec les couleurs du thème (`atelierEncre`, `atelierAccent`,
`atelierErreur`) et donne-leur un nom avec `accessibility.description` pour le
lecteur d’écran. Les tailles `atelierCorps` et `atelierTitre` suivent le thème.

Pour revenir à A2UI, enlève `divkit`, `besoin` et `raison`, règle `format`
à `a2ui` et republie. Le même APK relit la page A2UI à la réouverture.
Le réglage mobile `pagesDivkit` peut ensuite être retiré à la prochaine compilation.

| Besoin | Ce qu’il faut dans le lecteur Google | Vérification |
| --- | --- | --- |
| Montrer ou cacher | Visibilité liée à la valeur d’un champ local. | Hors ligne, saisir puis effacer la réponse. Le champ et son nom apparaissent puis disparaissent de l’arbre d’accessibilité. |
| Calculer ou comparer | Expressions entre champs avec conversion et gestion du vide. | Hors ligne, modifier chaque nombre puis vider un champ. Le résultat affiché se recalcule à chaque fois. |
| Masquer la saisie | Formatage du champ avec valeur brute distincte. | Taper, coller et effacer au milieu. Le format, le curseur et la valeur reçue par le service restent corrects. |

Pistes à vérifier sur Android 11 et API 36, en clair et sombre à 200 %.
Suivre le catalogue A2UI « Foundation » côté Android et le lecteur Remote
Compose. Rejouer aussi la publication PG16 avec le même APK.
[Catalogues A2UI Android](https://developer.android.com/develop/ui/compose/agentic/manage-catalogs) ·
[Architecture Remote Compose](https://github.com/androidx/androidx/blob/androidx-main/compose/remote/remote-core/doc/REMOTE_COMPOSE_ARCHITECTURE.md).
