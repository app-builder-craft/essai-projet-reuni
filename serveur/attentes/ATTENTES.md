# Studio des lucioles — exemples du contrat

## Opérations

| Identifiant | Appel | Droit et résultat |
|---|---|---|
| `entrer` | `POST /sessions` | Public. Ouvrir une session personnelle et obtenir le menu, les chemins et les actions permis. |
| `lister` | `GET /creneaux` | Bearer. Voir les créneaux strictement futurs de son client, dans l’ordre des débuts. Les paramètres de requête inconnus sont ignorés. |
| `reserver` | `POST /reservations` | Bearer et droit `/studio#reserver`. Réserver en son nom ou retrouver sa réservation avec le même corps en 200. |
| `sortir` | `DELETE /sessions` | Bearer. Fermer uniquement la session présentée. |

## Lecture du tableau

Chaque ligne part des données fictives de `donnees.json`. `T` est l’heure UTC réelle de leur préparation. Chaque `debut` des données est un décalage en minutes depuis T. Un renvoi reprend tout l’état final de la ligne citée, avec les variantes indiquées. Les branches sont indépendantes. Il y a un studio par client, et chacun a son créneau nommé `commun`, au même début. L’identifiant `absent` et le créneau `nord-absent` n’existent pas.

- Origine fictive `https://studio-lucioles.example`. Les appels acceptent `application/json, application/problem+json`. Un corps envoyé porte `Content-Type: application/json`, y compris les exemples de JSON illisible. `E(x)` contient seulement `identifiant` et `mot_de_passe` de x. Le signe + ajoute des champs à cet objet.
- Pour un appel protégé, ouvrir une session de l’acteur si l’état initial n’en contient aucune. Envoyer son jeton dans `Authorization: Bearer <jeton>`. Les connexions et les appels « sans » omettent l’en-tête. « Inventé » présente une valeur fictive inconnue. Pour « expiré », démarrer avec la durée de session courte des données, ouvrir une session de nora, attendre après son échéance, puis présenter ce jeton. L’horloge du service est réelle.
- Chaque jeton neuf est opaque, non vide et distinct. Il expire sans prolongation après la durée configurée, normalement une heure. Deux sessions d’une personne sont indépendantes. Les lettres a et b distinguent leurs jetons.
- En succès, le type est `application/json` si un corps est présent. Les corps modélisés sont exacts après substitution et l’ordre des tableaux compte. En 204, le corps fait zéro octet. Les créneaux et en-têtes ne révèlent ni l’identité du titulaire d’une réservation ni de données de l’autre client.
- En refus, vérifier le statut HTTP, le type de contenu `application/problem+json`, les valeurs de `type` et `status` et la présence de `title`. Les titres illustrent la réponse et ne sont pas comparés littéralement. `detail`, `instance` et `errors` sont facultatifs. Vérifier le corps entier et les en-têtes, y compris les membres facultatifs, pour exclure les noms, les identifiants de clients, les autres données d’autrui et les détails internes (table, SQL, chemin de fichier ou trace). En 401, exiger un en-tête `WWW-Authenticate` de schéma `Bearer`, avec ou sans paramètres. En 429, exiger `Retry-After`. Pour R04, R05 et R08, le statut, le type de contenu et le corps sont identiques octet pour octet.
- **=** signifie aucune écriture métier. Le comptage des échecs de connexion est permis pour appliquer la limite. Dans les autres lignes, seul l’effet nommé est permis après préparation. Aucun refus ne laisse de trace de succès.
- **Réservation(x,c)** ajoute exactement une réservation et une trace de succès liée. Toutes deux portent le client de x, c, x et l’instant de réussite. Une reprise garde les enregistrements d’origine, identité et date comprises. Vérifier ces effets en base, y compris après erreur, perte de réponse et redémarrage.

### Corps de référence

Pour **Session(x)**, remplacer `X` par l’identifiant et `J` par le nouveau jeton. Pour la lectrice, le tableau des actions est vide. Dans les listes, remplacer `DEBUT(c)` par le début préparé pour c, en ISO 8601 UTC avec suffixe `Z`. Dans **Invalide**, remplacer le statut du corps par 400 ou 422 selon le statut HTTP reçu.

| Nom | JSON |
|---|---|
| SessionMembre | `{"jeton":"J","personne":{"identifiant":"X"},"menu":[{"titre":"Studio","chemin":"/studio","actions":["reserver"]}],"chemins":["/studio"]}` |
| SessionLectrice | `{"jeton":"J","personne":{"identifiant":"X"},"menu":[{"titre":"Studio","chemin":"/studio","actions":[]}],"chemins":["/studio"]}` |
| Libre | `[{"creneau":"nord-proche","debut":"DEBUT(nord-proche)","etat":"libre"},{"creneau":"nord-suivant","debut":"DEBUT(nord-suivant)","etat":"libre"},{"creneau":"commun","debut":"DEBUT(commun)","etat":"libre"}]` |
| Moi | `[{"creneau":"nord-proche","debut":"DEBUT(nord-proche)","etat":"réservé par moi"},{"creneau":"nord-suivant","debut":"DEBUT(nord-suivant)","etat":"libre"},{"creneau":"commun","debut":"DEBUT(commun)","etat":"libre"}]` |
| Autre | `[{"creneau":"nord-proche","debut":"DEBUT(nord-proche)","etat":"réservé"},{"creneau":"nord-suivant","debut":"DEBUT(nord-suivant)","etat":"libre"},{"creneau":"commun","debut":"DEBUT(commun)","etat":"libre"}]` |
| Sud | `[{"creneau":"sud-proche","debut":"DEBUT(sud-proche)","etat":"libre"},{"creneau":"commun","debut":"DEBUT(commun)","etat":"libre"}]` |
| SudCommence | `[{"creneau":"commun","debut":"DEBUT(commun)","etat":"libre"}]` |
| ConfirmationNord | `{"creneau":"nord-proche","etat":"réservé par moi"}` |
| ConfirmationSud | `{"creneau":"sud-proche","etat":"réservé par moi"}` |
| Identification | `{"type":"urn:studio:identification","title":"Identification requise","status":401}` |
| Invalide | `{"type":"urn:studio:invalide","title":"Demande invalide","status":422}` |
| Interdit | `{"type":"urn:studio:interdit","title":"Action interdite","status":403}` |
| Introuvable | `{"type":"urn:studio:introuvable","title":"Créneau introuvable","status":404}` |
| Occupe | `{"type":"urn:studio:occupe","title":"Créneau occupé","status":409}` |
| Commence | `{"type":"urn:studio:commence","title":"Créneau commencé","status":409}` |
| ErreurInterne | `{"type":"urn:studio:erreur-interne","title":"Erreur interne","status":500}` |
| TropDeTentatives | `{"type":"urn:studio:trop-de-tentatives","title":"Trop de tentatives","status":429}` |

## Exemples

### Connexion, limite et déconnexion

Jouer les cinq échecs de C11 et le sixième essai C12 en moins d’une minute. À la réception de C12, lancer les vérifications C13 et L07 pendant que la limite s’applique. C15 suit le même rythme : une limite réservée aux comptes existants révélerait lesquels existent. Pour C14, respecter le délai ou la date de `Retry-After` de C12.

| ID | Acteur | Client | État initial | Appel exact | HTTP | Corps attendu | Seul effet en base |
|---|---|---|---|---|---|---|---|
| C01 | nora | nord | départ | `POST /sessions E(nora)` | 200 | Session(nora) | + session a de nora |
| C02 | nina | nord | départ | `POST /sessions E(nina)` | 200 | Session(nina) | + session de nina |
| C03 | sami | sud | départ | `POST /sessions E(sami)` | 200 | Session(sami) | + session de sami |
| C04 | nora | nord | C01 | `POST /sessions E(nora)` | 200 | Session(nora) | + session b de nora, a reste valide |
| C05 | nora | nord | C01 | `POST /sessions {"identifiant":"nora","mot_de_passe":"FAUX"}` | 401 | Identification | = |
| C06 | absent | aucun | C01 | `POST /sessions {"identifiant":"absent","mot_de_passe":"FAUX"}` | 401 | Identification | = |
| C07 | nora | nord | départ | `POST /sessions {"identifiant":"nora"}` | 422 | Invalide | = |
| C08 | nina | nord | départ | `POST /sessions E(nina) + {"profil":"membre"}` | 422 | Invalide | = |
| C09 | nora | nord | départ | `POST /sessions E(nora) + {"client":"sud"}` | 422 | Invalide | = |
| C10 | nora | nord | départ | `POST /sessions {"identifiant":` | 400 ou 422 | Invalide | = |
| C11 | nora | nord | C01 | cinq fois `POST /sessions {"identifiant":"nora","mot_de_passe":"FAUX"}` | 401 à chaque fois | Identification | = |
| C12 | nora | nord | C11 | `POST /sessions E(nora)` | 429 | TropDeTentatives | = |
| C13 | noe | nord | C12, pendant la limitation | `POST /sessions E(noe)` | 200 | Session(noe) | + session de noe |
| C14 | nora | nord | C12, après Retry-After | `POST /sessions E(nora)` | 200 | Session(nora) | + session de nora |
| C15 | absent | aucun | départ | six fois `POST /sessions {"identifiant":"absent","mot_de_passe":"FAUX"}` | 401 cinq fois<br>429 la sixième | Identification<br>TropDeTentatives | = |
| C16 | nora | nord | départ | `POST /sessions E(nora) + {"identifiant_confirmation":"bis"}` | 422 | Invalide | = |
| C17 | nora | nord | départ | `POST /sessions E(nora)`, identifiant suivi du caractère nul `\u0000` | 401 ou 422 | Identification ou Invalide | = |
| C18 | nora | nord | départ | `POST /sessions E(nora)`, mot de passe de 32 Mio | 413 | Invalide | = |
| C19 | nora | nord | départ | `POST /sessions E(nora)`, un espace ajouté à la fin du bon mot de passe | 401 | Identification | = |
| D01 | nora et noe | nord | C04, plus une session de noe | `DELETE /sessions` avec a, puis toutes les opérations fermées avec a, enfin `GET /creneaux` avec b et le jeton de noe | 204 puis 401 partout avec a, 200 avec b et noe | vide, Identification, Libre | révoquer a seule |
| D02 | nora | nord | D01, jeton a | `GET /creneaux` | 401 | Identification | = |
| D03 | nora | nord | D01, jeton a | `POST /reservations {"creneau":"nord-proche"}` | 401 | Identification | = |
| D04 | nora | nord | D01, jeton b | `GET /creneaux` | 200 | Libre | = |
| D05 | nora | nord | D01, jeton a | `DELETE /sessions` | 401 | Identification | = |

### Accès direct sans session valable

| ID | Acteur | Client | État initial | Appel exact | HTTP | Corps attendu | Seul effet en base |
|---|---|---|---|---|---|---|---|
| A01 | anonyme | aucun | sans | `GET /creneaux` | 401 | Identification | = |
| A02 | anonyme | aucun | inventé | `GET /creneaux` | 401 | Identification | = |
| A03 | nora | nord | expiré | Toutes les opérations fermées | 401 partout | Identification | = |
| A04 | anonyme | aucun | sans | `POST /reservations {"creneau":"nord-proche"}` | 401 | Identification | = |
| A05 | anonyme | aucun | inventé | `POST /reservations {"creneau":"nord-proche"}` | 401 | Identification | = |
| A06 | nora | nord | expiré | `POST /reservations {"creneau":"nord-proche"}` | 401 | Identification | = |
| A07 | anonyme | aucun | C01, sans jeton | Toutes les opérations fermées, avec comparaison des accès et des listes au contrat prévu | 401 partout | Identification | = |
| A08 | anonyme | aucun | C01, inventé | `DELETE /sessions` | 401 | Identification | = |
| A09 | nora | nord | expiré | `DELETE /sessions` | 401 | Identification | = |
| A10 | anonyme | aucun | sans | `POST /reservations {}` | 401 | Identification | = |
| A11 | nora | nord | C01, jeton a présenté sous le schéma `Basic` | `GET /creneaux` | 401 | Identification | = |

### Liste, réservation et séparation des clients

Pour réserver, vérifier dans l’ordre la session, le droit actuel, la conformité du corps, l’appartenance du créneau au client, la reprise personnelle, le début atteint, puis l’occupation par autrui. Le droit s’applique aussi aux reprises. Le client et la personne viennent de la session.

| ID | Acteur | Client | État initial | Appel exact | HTTP | Corps attendu | Seul effet en base |
|---|---|---|---|---|---|---|---|
| L01 | nina | nord | C02 | `GET /creneaux` | 200 | Libre | = |
| L02 | nora | nord | C01 | `GET /creneaux?client=sud` | 200 | Libre | = |
| R01 | nina | nord | L01, nord-proche libre | `POST /reservations {"creneau":"nord-proche"}` | 403 | Interdit | = |
| R02 | nina | nord | C02, sud-proche hors client | `POST /reservations {"creneau":"sud-proche"}` | 403 | Interdit | = |
| R03 | nina | nord | C02 | `POST /reservations {}` | 403 | Interdit | = |
| R04 | nora | nord | C01, sud-proche libre hors client | `POST /reservations {"creneau":"sud-proche"}` | 404 | Introuvable | = |
| R05 | nora | nord | C01, nord-absent inexistant | `POST /reservations {"creneau":"nord-absent"}` | 404 | Introuvable | = |
| R06 | nora | nord | C01, nord-proche libre | `POST /reservations {"creneau":"nord-proche"}` | 200 | ConfirmationNord | Réservation(nora,nord-proche) |
| L03 | nora | nord | R06 | `GET /creneaux` | 200 | Moi | = |
| L04 | noe | nord | R06 | `GET /creneaux` | 200 | Autre | = |
| L05 | nina | nord | R06 | `GET /creneaux` | 200 | Autre | = |
| L06 | sami | sud | R06 | `GET /creneaux` | 200 | Sud | = |
| L07 | nora | nord | C12, pendant la limitation, jeton a | `GET /creneaux` | 200 | Libre | = |
| R07 | noe | nord | L04 | `POST /reservations {"creneau":"nord-proche"}` | 409 | Occupe | = |
| R08 | sami | sud | L06, nord-proche déjà réservé hors client | `POST /reservations {"creneau":"nord-proche"}` | 404 | Introuvable | = |
| R09 | sami | sud | L06, mêmes débuts pour sud-proche et nord-proche | `POST /reservations {"creneau":"sud-proche"}` | 200 | ConfirmationSud | Réservation(sami,sud-proche), nord-proche intact |
| R10 | nora | nord | R06, profil changé en lecteur, même jeton | `POST /reservations {"creneau":"nord-proche"}` | 403 | Interdit | = |
| R11 | nora | nord | R10, profil toujours lecteur | `POST /reservations {"creneau":"nord-suivant"}` | 403 | Interdit | = |
| R12 | nora | nord | C01 | `POST /reservations {"creneau":"nord-proche' OR '1'='1"}` | 404 | Introuvable | = |
| R13 | sami | sud | nora a réservé `commun` au nord | `POST /reservations {"creneau":"commun"}` | 200 | `{"creneau":"commun","etat":"réservé par moi"}` | Réservation(sami,commun) au sud, celle du nord intacte |
| L08 | sami | sud | nora a réservé `commun` au nord | `GET /creneaux` | 200 | Sud | = |

### Contenu et temps

Le corps d’une réservation exige seulement `creneau`. Toute autre clé entraîne un refus 422, même si le créneau est libre et valide, et même si la pile lui réserve un usage (`_token`, `_method`, `creneau_confirmation`). Un créneau a un seul titulaire. Un membre peut réserver plusieurs créneaux distincts.

Pour T03 et T04, reprendre R06 avec le début de nord-proche rapproché dès la préparation, selon `debutProcheMinutes`. Jouer sa première réservation avant le début puis lancer la reprise ou l’appel de noe après le début, avec une attente bornée. Pour T05, appliquer le même décalage court à sud-proche et attendre après son début.

| ID | Acteur | Client | État initial | Appel exact | HTTP | Corps attendu | Seul effet en base |
|---|---|---|---|---|---|---|---|
| V01 | nora | nord | C01 | `POST /reservations` sans corps | 400 ou 422 | Invalide | = |
| V02 | nora | nord | C01 | `POST /reservations {"creneau":` | 400 ou 422 | Invalide | = |
| V03 | nora | nord | C01 | `POST /reservations {}` | 422 | Invalide | = |
| V04 | nora | nord | C01 | `POST /reservations {"creneau":30}` | 422 | Invalide | = |
| V05 | nora | nord | C01 | `POST /reservations {"creneau":""}` | 422 | Invalide | = |
| V06 | nora | nord | C01 | `POST /reservations {"creneau":"nord-proche","note":"bis"}` | 422 | Invalide | = |
| V07 | nora | nord | C01 | `POST /reservations {"creneau":"sud-proche","client":"sud"}` | 422 | Invalide | = |
| V08 | nora | nord | C01 | `POST /reservations {"creneau":"nord-proche","identifiant":"noe"}` | 422 | Invalide | = |
| V09 | nora | nord | C01 | `POST /reservations {"creneau":"nord-proche","_token":"abc"}`, puis avec `_method`, puis avec `creneau_confirmation` | 422 | Invalide | = |
| V10 | nora | nord | C01 | `POST /reservations {"creneau":"nord-proche\u0000"}` | 404 ou 422 | Introuvable ou Invalide | = |
| V11 | nora | nord | C01 | `POST /reservations`, créneau de 32 Mio | 413 | Invalide | = |
| T01 | nora | nord | C01, nord-passe déjà commencé | `POST /reservations {"creneau":"nord-passe"}` | 409 | Commence | = |
| T03 | nora | nord | R06 dans la variante à début proche, après le début | `POST /reservations {"creneau":"nord-proche"}` | 200 | ConfirmationNord | = |
| T04 | noe | nord | R06 dans la variante à début proche, après le début | `POST /reservations {"creneau":"nord-proche"}` | 409 | Commence | = |
| T05 | sami | sud | C03 dans la variante à début proche, après le début de sud-proche | `GET /creneaux` | 200 | SudCommence | = |
| T06 | nora | nord | R06, nord-suivant libre | `POST /reservations {"creneau":"nord-suivant"}` | 200 | `{"creneau":"nord-suivant","etat":"réservé par moi"}` | Réservation(nora,nord-suivant), nord-proche intact |

### Simultanéité, perte de réponse et persistance

Dans S01, S02 et S05, les deux requêtes de réservation attendent le verrou du banc avant toute écriture, sur deux connexions indépendantes. G est le membre gagnant de S01 et H l’autre membre. Dans S03 et P01, intercepter puis jeter la réponse produite. P04 provoque l’échec de l’insertion de la trace après celle de la réservation. Le service répond en 500 et l’opération est annulée.

| ID | Acteur | Client | État initial | Appel exact | HTTP | Corps attendu | Seul effet en base |
|---|---|---|---|---|---|---|---|
| S01 | nora et noe | nord | nord-proche libre, deux sessions | chacun `POST /reservations {"creneau":"nord-proche"}` simultanément | 200 pour G<br>409 pour H | ConfirmationNord<br>Occupe | Réservation(G,nord-proche) une fois, rien pour H |
| S02 | nora deux fois | nord | C04, nord-proche libre, jetons a et b | chacun `POST /reservations {"creneau":"nord-proche"}` simultanément | 200 pour a<br>200 pour b | ConfirmationNord<br>ConfirmationNord | Réservation(nora,nord-proche) une fois |
| S03 | G | nord | S01, réponse de G perdue | `POST /reservations {"creneau":"nord-proche"}` | 200 | ConfirmationNord | = |
| S04 | H | nord | S03, session du perdant | `GET /creneaux` | 200 | Autre | = |
| S05 | noe puis nora | nord | nord-proche libre, nora attend derrière noe, son profil passe à lecteur pendant l’attente | chacun `POST /reservations {"creneau":"nord-proche"}` | 200 pour noe<br>403 pour nora | ConfirmationNord<br>Interdit | Réservation(noe,nord-proche) une fois, rien pour nora |
| P01 | nora | nord | C04, jeton a, réponse interceptée | `POST /reservations {"creneau":"nord-proche"}` | 200 émis | ConfirmationNord | Réservation(nora,nord-proche) |
| P02 | nora | nord | P01, jeton a | `POST /reservations {"creneau":"nord-proche"}` | 200 | ConfirmationNord | = |
| P03 | nora | nord | P01, jeton b | `POST /reservations {"creneau":"nord-proche"}` | 200 | ConfirmationNord | = |
| P04 | nora | nord | C01, contrainte impossible sur les traces | `POST /reservations {"creneau":"nord-proche"}` | 500 | ErreurInterne | =, zéro réservation et zéro trace |
| P05 | noe | nord | P04, contrainte retirée | `GET /creneaux` | 200 | Libre | = |
| P06 | noe | nord | P05 | `POST /reservations {"creneau":"nord-proche"}` | 200 | ConfirmationNord | Réservation(noe,nord-proche) |
| P07 | nora | nord | P01, service redémarré, jeton a | `GET /creneaux` | 200 | Moi | =, réservation et trace d’origine toujours uniques |
| P08 | nora | nord | P07, jeton b | `POST /reservations {"creneau":"nord-proche"}` | 200 | ConfirmationNord | = |
| P09 | noe | nord | P07 | `POST /reservations {"creneau":"nord-proche"}` | 409 | Occupe | = |

## Essai interne

T02 fixe le début de nord-au-debut exactement à l’instant de comparaison.
La réservation par Nora reçoit 409 (`commence`) et laisse la base intacte.
Jouer l’essai natif de la pile avec `./verifier`.

## Relecture de session

Les comptes fictifs des essais communs sont Nora et l’autre compte préparé. Les statuts, corps et effets qui suivent sont ceux des attentes communes.

| ID | Acteur et état initial | Appel et réponse attendue | Effet en base |
|---|---|---|---|
| I01 <!-- contrat: GET /sessions --> | A connecté, même projection | `GET /sessions` avec Bearer → 200, réponse de connexion sans jeton, `ETag`, `Cache-Control: private, no-store`. Même appel avec `If-None-Match` correspondant → 304 vide et mêmes en-têtes. | Aucune écriture |
| I02 <!-- contrat: GET /sessions/signal --> | A avec deux sessions et deux flux ouverts | `GET /sessions/signal` → 200 SSE, première trame `relis` vide. `DELETE /sessions` avec le premier jeton → 204. Premier flux → `relis` puis fin. `GET /sessions` conditionnel → 401 pour le premier jeton, 200 pour le second. | Seul le premier jeton est révoqué |
| I03 <!-- contrat: GET /sessions/signal --> | A avec quatre flux simultanés sur une instance | Cinquième `GET /sessions/signal` avec son autre jeton → 429 avec `Retry-After: 5`. | Aucune écriture |
| I04 <!-- contrat: GET /sessions/signal --> | A avec une session valide | Garder `GET /sessions/signal` ouvert. Après la première trame `relis`, recevoir un commentaire SSE à 15 s. | Aucune écriture |

## Opérations publiques

- `POST /sessions` (C01)

## Opérations ouvertes à toute session

- `GET /creneaux` (L01)
- `DELETE /sessions` (D01)
- `GET /sessions` (I01)
- `GET /sessions/signal` (I02)
