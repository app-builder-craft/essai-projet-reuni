# Règles du produit

Entrées et contrats approuvés uniquement. Angular et React restent natifs et
séparés. Aucun secret, HAR, environnement réel, appel serveur implicite ni
publication sans accord. Compiler, linter sans avertissement et tester chaque
cible après modification. Lors d’une grosse mise à jour d’Angular, de React ou
d’une bibliothèque d’écrans, prenez des captures avant et après et faites-les
regarder par une personne. Une PR d’écran ne touche pas aux contrôles.

## Aides officielles

Ta mémoire peut être dépassée. Avant d’utiliser un composant ou une API, lis la
page officielle de la version installée et donne-lui la priorité en cas d’écart.

Travaille à la racine du produit. `bun run check:workspace` vérifie que les
versions installées sont celles du verrou.

- Angular. Lis d’abord le Markdown indiqué par `angular.bestPractices.path` dans
  `node_modules/@angular/core/package.json`, puis
  [la skill officielle au tag v22.3.4](https://github.com/angular/angular/tree/v22.3.4/skills/dev-skills/angular-developer).
  Si le produit utilise Material, lis ses types et
  [les sources des composants](https://github.com/angular/components) au tag
  `v<version de @angular/material>`.
- Dans les gabarits HTML, consulte les suggestions du
  [Service de langage Angular](https://angular.dev/tools/language-service) pour
  les entrées, sorties et composants dépréciés, et ouvre la définition d’un tube
  pour vérifier sa déclaration.
- Lis
  [les sources de Nx au tag 24.2.1](https://github.com/nrwl/nx/tree/24.2.1/packages).
- Lis
  [la documentation de Vitest au tag v5.1.2](https://github.com/vitest-dev/vitest/tree/v5.1.2/docs).
- Lis
  [les notes de TypeScript 6.0](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html).
- Playwright. Lis les skills sous `lib/tools/skills` dans le `playwright-core`
  résolu par `@playwright/test → playwright → playwright-core`.

Utilise les types et commandes locales. Signale toute aide manquante. Garde les
données, chemins et code du produit hors des services externes et conserve les
dépendances verrouillées.

## Dessiner un écran

Lis les [règles d’écran](./.atelier/support/regles-ecran.md) avant de dessiner
et adapte-les à l’écran. Dans ta remise, indique les repères dont tu t’écartes
et pourquoi.

## Fautes surprises

- Nouveau module ou gros changement → 24 fautes, quatre groupes de six, chacun
  sur six écrans distincts.
- Droits, connexion, envoi ou suppression → 4 à 8 fautes, même pour un petit
  changement, sur des écrans indépendants par groupe.
- Donne le code et la fiche à un agent neuf. Dis-lui « Sans lire les essais ni
  leur historique, choisis des fautes plausibles, visibles ou qui changent
  l’envoi. »
- Couvre droits, cible, données, erreurs et reprises, listes et filtres, saisie,
  double envoi, sortie, vide/panne, clavier, téléphone et bornes.
- Une faute qui bloque la connexion ou le cadre rougit les autres écrans.
  Mets-la dans un groupe où elle ne cache rien.
- Gravité → `grave` si une donnée, une cible ou un droit est faux, montré à tort
  ou perdu sans que la personne le sache ; `moyenne` si elle est gênée ou mal
  informée mais peut s’en rendre compte ; `légère` pour le confort.
- Gèle avant de jouer un tableau JSON sous `tmp/`. `groupe` va de 1 à 4,
  `origine` est unique dans le fichier. Exemple →
  `[{ "numero": 1, "groupe": 1, "fichier": "libs/mon-app-interface/src/pages/page_1/page.component.ts", "origine": "ligne.id", "fautif": "lignes[0].id", "regle": "Modifier la ligne choisie", "effet": "Une autre fiche est modifiée", "gravite": "grave" }]`
- Commit propre et Chromium installé. Lance
  `bun run test:fautes tmp/fautes.json`. Limite de 30 min, abaissable par
  `--limite-minutes`.
- Lis le bilan sous `tmp/`, puis les essais. Juge chaque faute. Le premier
  message peut cacher la cause, garde la sortie complète. Si deux fautes ont pu
  se masquer, rejoue la faute seule dans un autre passage.
- Ajoute un essai par faute grave ou moyenne manquée. Pour une moyenne, la
  personne qui relit peut accepter une raison écrite de l’écarter.
- Suis les [cinq règles d’écriture](#cinq-règles-décriture-des-parcours). Prouve
  chaque essai ajouté rouge avec la faute et vert sans elle.
- Parcours existant modifié → rejoue aussi les fautes qu’il détectait déjà. En
  renforcer un peut en faire perdre une autre.
- Dans la PR, joins le tableau des fautes, parcours ou manques et suites
  données. Le pourcentage est indicatif.

## Cinq règles d’écriture des parcours

- Agis sur une ligne qui en a une avant et deux après. Exemple → modifie la
  deuxième de quatre lignes et vérifie son identifiant dans `appels`.
- Sélectionne au moins deux options quand l’écran le permet. Exemple → coche
  deux droits et vérifie que les deux partent.
- Change d’avis après un premier choix. Exemple → change de catégorie et vérifie
  que l’ancien sous-choix a disparu de l’envoi.
- Joue les limites. Exemple → envoie zéro, un nom de longueur maximale et un
  champ facultatif vidé, puis retire la dernière ligne de la dernière page.
- Fournis une donnée incomplète ou illisible et vérifie le blocage. Exemple →
  joins un fichier illisible, attends l’erreur et vérifie l’absence d’envoi.
