# Dessiner l’application

Ta mémoire peut être dépassée. Avant d’employer un composant ou une bibliothèque, lis sa page officielle. Toute page de developer.android.com existe en texte à la même adresse suivie de `.md.txt`, et sa première ligne donne l’index de la rubrique. Exemple : <https://developer.android.com/develop/ui/compose/text/user-input.md.txt>. En cas d’écart avec ce que tu sais, la page a raison.

Commence chaque travail par `./versions`, et applique les mises à jour stables avant de dessiner. Le [README](README.md#versions-et-documentation-officielle) donne la page officielle de chaque sujet. Kotlin refuse ici une forme dépassée et nomme sa remplaçante. Une exception s’écrit au plus près de l’appel, avec `@Suppress("DEPRECATION")` et sa raison.

L’atelier et le backend évoluent aussi. La commande `mettre-a-jour` de l’atelier montre ce qu’il apporte à cette application, puis l’applique sur une branche propre, sans toucher à tes écrans. Quand un service change, `./suivre-service` dit d’abord ce que cela touche ici, même ce que Kotlin accepterait sans erreur, comme un droit de plus. Après l’une ou l’autre, relance `./verifier`.

## Décider et dessiner

1. Pars de `BESOIN.md`, à la racine du projet entier. S’il manque ou si le propriétaire ne l’a pas confirmé, mène ou demande un briefing complet avec le skill [`briefing`](https://github.com/app-builder-craft/atelier-skills), ou celui que le propriétaire choisit, et ne construis rien avant son oui. Lis ensuite le [README](README.md) et le [catalogue Gradle](gradle/libs.versions.toml). L’atelier fournit les JSON dans `moteur/contrats/` et, pour une session, `moteur/session.json`. Lance `./gradlew :moteur:fabriquerMoteur --no-daemon`. Lis les opérations écartées dans la sortie et les signatures dans `moteur/build/generated/moteur/`.
2. Le besoin décide des fonctions. N’ajoute rien qui n’y figure pas. Présente au propriétaire chaque choix important laissé ouvert, ses conséquences et ta recommandation. Attends sa décision avant de réaliser ce choix. Photo, caméra, position et notification exigent une demande dans le besoin.
3. Associe chaque action demandée à l’opération et aux droits du contrat. Fais préciser toute capacité manquante. Un menu ou une opération disponible ne suffit pas à l’ajouter au produit. Un champ caché n’est pas protégé : une donnée réservée à un droit ne doit pas arriver dans la réponse du service. Si elle arrive, signale-le. Les calculs de l’écran aident, le service décide.

   Quand une action dépend de l'élément, de sa date, de son état ou de son auteur, le service envoie avec chaque élément la liste des actions permises. Montre le bouton si l'action y figure. Ne recopie jamais la condition. Si la liste manque au contrat, demande-la.
4. Dessine dans `interface/src/main/java/atelier/mobile/interfaceui/`, connexion comprise. Remplace l’écran provisoire. Travaille avec des données fictives et des actions déléguées. Place les textes et descriptions dans `res/values/strings.xml` et lis-les avec `stringResource`. Le français est la langue par défaut. Complète chaque traduction déclarée.
5. Avant de dessiner, discute du style avec le propriétaire. Propose-lui trois directions vraiment différentes et suis son choix. L’apparence lui appartient, l’atelier ne la juge pas. Emploie Material 3. Place couleurs, formes et polices dans `IdentiteProvisoire.kt` et les ressources de couleur claires et sombres qu’il lit. Remplace l’icône adaptative `res/mipmap-anydpi/icone_provisoire.xml` et son signe et actualise le démarrage natif dans `res/values/themes.xml`.

### Choisir le rendu d’une page

Le natif Compose est le choix par défaut. Un écran natif nourri par le service change déjà sans nouvelle version : données, textes reçus, ordre, menu, droits, fonction présente que l’on montre ou que l’on cache. Passe à la suite seulement si c’est la **forme** de la page qui doit changer.

1. Photo, position, micro, scanner, mot de passe, enregistrement sans réseau, très longue liste, ou page qui change rarement : écran natif.
2. La page doit changer sans nouvelle version, et le catalogue officiel A2UI pour Android suffit : page A2UI.
3. Si A2UI ne répond pas au besoin, DivKit est disponible avec `pagesDivkit`. Indique pourquoi il faut montrer ou cacher un champ sans réseau, calculer ou comparer pendant la saisie, ou appliquer un masque pendant la frappe. Pour un dessin tactile, choisis Compose natif et fais fournir les données par le service. Un bouton « Continuer » et une page renvoyée par le service suffisent souvent. Dessine les champs DivKit avec les couleurs du thème et donne-leur un nom pour le lecteur d’écran. Leur rendu est propre à DivKit.

Une donnée réservée à un droit ne choisit pas l'outil : le service ne l'envoie pas.

Pour une page A2UI ou DivKit, lis [Ouvrir une page A2UI](README.md#ouvrir-une-page-a2ui).
Le besoin ou le propriétaire décide des mots, des boutons et de l’apparence. Dans le contenu obligatoire d’état, traite chaque cas de `EtatPage` avec un `when` exhaustif.
Distingue l’absence de connexion à la lecture, le geste dont l’envoi n’a pas commencé et l’issue inconnue. Laisse une raison de champ auprès de la saisie, avec un contraste suffisant et un indice visible en plus de la couleur. Vérifie avec TalkBack que la raison, deux échecs successifs identiques et un droit retiré sont annoncés.

## Raccorder et éprouver

6. À l’entrée, appelle `context.obtenirService()` dans une coroutine (import `atelier.mobile.android.obtenirService`). Transmets le `Service` commun à l’interface. Observe `session` et `etape`, garde cette session comme autorité et appelle `peut` avec le `Droit` généré. Avec plusieurs contrats, appelle le client correspondant sur `service`. Confie le réseau et le stockage au moteur et à son raccord Android. `moteur/src/`, `moteur-android/`, `pages-a2ui/`, `gradle/fabrication/` et `gradle/regles-lint/` appartiennent à l’atelier. S’ils te bloquent, décris le cas au propriétaire sans les modifier. Lis [Raccorder un écran](.agents/skills/raccorder-ecran/SKILL.md).
   Construis le menu depuis `session` et vérifie la destination avec `permetPage`.
   Hors ligne, conserve la dernière projection et la saisie en cours.
   Dans `ParcoursAndroid`, programme la réponse du faux service puis appelle `relireSession()` pour éprouver le changement.
7. Rends chaque résultat compréhensible et chaque action accessible. Vérifie une cible effective de 48 × 48 dp, le contraste, les noms et annonces TalkBack, la police à 200 % et les marges système et clavier. Les aides ci-dessous s’ouvrent selon la pile choisie.
8. Écris un parcours par usage important dans `interface/src/essais/kotlin`, avec `ParcoursAndroid` (exemple dans le [README](README.md#écrire-un-parcours)). Il ouvre la vraie application et agit par les libellés visibles. Un faux service, fabriqué avec le moteur, rend les réponses que tu choisis : succès, refus, coupure, droit manquant, session fermée. Vérifie ce que l’écran montre **et** ce qui est vraiment parti : un « Enregistré » à l’écran ne prouve pas l’envoi. Lance `./verifier` : il trouve seul chaque opération appelée par l’interface et exige que chaque écriture soit jouée acceptée **et** refusée. Pour essayer contre un service en marche, passe `-PadresseLocale.<contrat>=http://127.0.0.1:8080` à Gradle, avec son préfixe d’API, puis `adb -s <serial> reverse tcp:8080 tcp:8080`. La release garde l’adresse du contrat.
9. Sur Android, vérifie retour, rotation, changement de largeur et reprise après destruction du processus. Teste une session ou un droit perdu avant d’afficher une destination restaurée.
10. Lance `./verifier-telephone` sur un téléphone branché ou simulé, dès Android 11, la version minimum. Les mêmes parcours y sont rejoués en clair, en sombre, à 200 % et après une recréation. Puis fais ce qu’aucun outil ne juge : le contraste sur le fond réel, l’ordre de lecture et l’annonce d’une erreur avec TalkBack, le dernier bouton d’un formulaire avec le clavier ouvert à 200 %, et une coupure du réseau. Montre les parcours essayés et leurs limites.

Déclare les alias utilisés dans `interface/build.gradle.kts`. Pour Navigation 3 avec clés sérialisables, active aussi `libs.plugins.kotlin.serialization` et déclare les clés sans visibilité `private`. Régénère le verrou avec `./gradlew :interface:dependencies --write-locks --no-daemon`. Relis le diff.

### Aides Google à la demande

Si tu utilises Navigation 3, lis [navigation-3](aides/google/navigation/navigation-3/SKILL.md) pour la pile sauvegardée et les destinations conditionnelles. Si ta pile remplit les prérequis d’[adaptive](aides/google/jetpack-compose/adaptive/SKILL.md), ouvre-le pour le redimensionnement et la conservation de l’état. Choisis les techniques utiles à ton dessin.

Révision Google `c3391a1fd07434c7d4e4b34838cbca26e5f569d0`. Arbres `navigation/navigation-3` (`e3ace22212cecf200e4bd8c99816e2d14c6ef424`) et `jetpack-compose/adaptive` (`093a0bae4c6568cfd612e0f0baca2b21c7fd5c88`).
