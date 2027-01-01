# Essais HTTP

Depuis ce dossier, avec Node 26.15.1, Bun 1.5.0 et les outils de la pile.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run test
```

Le lanceur appelle `../banc`. Sans `PGHOST`, il démarre et arrête un cluster PostgreSQL 19 sur socket Unix. Place ses programmes dans le PATH. Avec `PGHOST`, renseigne aussi `PGPORT`, `PGUSER` et `PGDATABASE` pour une **base jetable**. Le banc réinitialise les données pour chaque essai.

`banc demarrer --session <secondes>` annonce deux adresses HTTP, éventuellement identiques, et deux objets `tables` et `lectures`. À chaque clé d’une table métier correspond un SELECT qui expose les lignes à comparer. Les deux objets sont vides sur une base sans métier. `banc preparer` remet les comptes fictifs et les données d’essai. `banc arreter` arrête le service.

Ajoute les cas métier à `service.spec.mjs` ou importe-les depuis ce fichier. Le préfixe du titre est l’identifiant de la ligne dans `attentes/ATTENTES.md` : une à trois lettres, puis au moins deux chiffres. Toute ligne de tableau qui commence ainsi est une règle à jouer. Le lanceur exige un passage par identifiant et refuse les doublons, reprises et omissions. Une ligne marquée `**à venir**` est jouée et affichée sans être exigée. Le cas A07 compare l’accès publié de chaque opération (publique, toute session, droit nommé) au contrat prévu et aux listes des attentes, puis appelle les opérations fermées sans session. L’exemple OpenAPI d’un paramètre de chemin sert à l’appel, avec `1` par défaut.

`preuves.mjs` fournit les requêtes, la validation des deux contrats, la comparaison des tables et les vérifications de refus sans secret. Pour une course, donne à `concurrence` la clé de la table à verrouiller. `perdre` intercepte une réponse sur un port libre et la jette avant livraison. Le rôle PostgreSQL doit pouvoir prendre les verrous que demandent les essais.

Le bilan exige un appel HTTP par exemple, même à venir. Pour chaque opération avec droit hors brouillon, il exige un succès et un 403 obtenu avec un jeton valide issu de `api.entrer`.
