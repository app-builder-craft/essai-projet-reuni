# Construire un service

Avant d’utiliser une API, lis sa documentation officielle pour la version installée ([profil](PROFIL.md)). Commence chaque travail par la commande de consultation des versions donnée dans le profil, et mets la pile à jour dans une PR dédiée. L’atelier s’améliore aussi : sa commande `mettre-a-jour` montre ce qu’il apporte à ce service, puis l’applique sur une branche propre. Justifie toute exception de dépréciation dans le code, au plus près de l’appel.

## Confirmer le besoin

Pars de [BESOIN.md](BESOIN.md). Dans un projet complet, lis celui à la racine du projet. Sans confirmation, mène ou demande un briefing complet avec le skill [`briefing`](https://github.com/app-builder-craft/atelier-skills), ou celui que le propriétaire choisit. Consigne les décisions du propriétaire et attends sa confirmation avant de construire. Fais préciser les choix d’usage ouverts, dont qui choisit, connaît ou change un mot de passe.

Enregistre la base livrée dans Git. Tire les attentes du seul besoin confirmé. Dans `attentes/ATTENTES.md`, chaque exemple précise identifiant stable, acteur, client, état initial, appel exact, réponse et effet en base. Équilibre cas permis et interdits. Fais geler attentes et contrat avant le métier. Les auteurs écrivent service et essais indépendamment.

Pour chaque ajout, ouvre trois PR.

1. **Règles.** Marque chaque exemple `**à venir**` et chaque opération prévue `x-stability-level: draft`. Joue l’essai. Seul son échec fonctionnel est toléré.
2. **Service.** Indique quelles règles à venir sont tenues.
3. **Exigence.** Retire les marques pour rendre les règles bloquantes.

## Règles du service

- Ferme les routes par défaut. Nomme toute opération publique ou ouverte à toute session dans les attentes, avec son exemple. Déclare chaque droit dans le contrat prévu (`security: [{ Jeton: ['/page#action'] }]`), sous le nom lu dans le menu. Prends la première page si l’action apparaît sur plusieurs pages. Prouve un succès et un refus `interdit` (403) avec session valide pour chaque droit. A07 compare routes et droits.
- Vérifie dans cet ordre la session (401), le droit courant pour l’action (403), puis l’appartenance de la cible au client (404). Tire la personne et son client de la session. Filtre aussi les listes. Voir une liste ne donne aucun droit d’agir. Le service fournit le menu et protège l’action, même sans relais ni écran.
- N’envoie ni un champ ni sa valeur à qui n’a pas le droit de les voir : un champ caché à l’écran reste lisible. Applique toi-même les conditions et refais les calculs de l’écran.
- Quand une action dépend de l’élément, de sa date, de son état ou de son auteur, envoie avec chaque élément la liste des actions permises à cette personne, par exemple `actions: ["annuler"]`, avec les noms du menu. L’écran ne recopie jamais la condition. Refais le calcul au moment du geste.
- Refuse les champs inconnus à tous les niveaux (422). Les refus suivent RFC 9457 (`application/problem+json`), avec un `type` traduisible et sans détail interne.
- Garde le plafond JSON de la pile. Règle la taille des fichiers sur l’opération qui les reçoit, selon le besoin et le profil.
- **Ne casse pas les téléphones déjà installés.** Quand une application mobile est publiée, son contrat est protégé dans `attentes/en-service/`. Lis [les règles](attentes/COMPATIBILITE-MOBILE.md) avant de changer ou de retirer ce qu'elle utilise.
- Limite les tentatives de connexion. Les sessions expirent et se révoquent.
- Lis [Écrire une opération](.agents/skills/ecrire-operation/SKILL.md).

## Décrire une page

Prends les [attentes de pages](attentes/PAGES.md). Valide chaque variante avant publication avec le schéma officiel épinglé hors ligne.

Indique pour chaque variante la première version qui sait l’ouvrir. Parmi les variantes dont la première version est inférieure ou égale à celle du téléphone, prends la plus récente. La version doit être un entier positif. Si elle est illisible ou trop ancienne, omets la page du menu et réponds 406 à la lecture.

Le service relie le nom du geste à l'opération métier existante ; aucune règle n'est recopiée dans la page.
Déclare la lecture et le geste dans l’OpenAPI natif. Vérifie qu’après le retrait du droit, la réponse omet le champ, sa valeur et le bouton.

## Contrôler et remettre

Exporte l’OpenAPI depuis le code et corrige les écarts à la source. L’export fait foi pour l’écran. Sur PostgreSQL jetable, lance dans cet ordre.

1. `./verifier`
2. `oasdiff breaking --fail-on ERR attentes/contrat-prevu.yaml contrat.json`
3. `cd essais && bun install --frozen-lockfile --ignore-scripts && bun run test`

Joue chaque attente gelée une fois par HTTP sur le vrai serveur et la vraie base. Après un refus d’écriture, relis la base. Un serveur qui ne démarre pas ne prouve aucun refus.

Un agent neuf, sans lire attentes ni essais, pose une vingtaine de fautes plausibles, joue les contrôles et retire chaque faute avant la suivante. Toute faute grave qui passe ajoute une attente. Aucun pourcentage ne bloque la remise.

Consigne révision, versions, commandes, attentes jouées et réussies, écarts du contrat, durée et points non vérifiés.
