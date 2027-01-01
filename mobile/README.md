# Coque Android

Ouvrez ce dossier dans Android Studio. Le module `interface` porte l’application.
Lancez `./verifier` avec le JDK 21, la plateforme Android 37.2 et les outils
37.0.0. Vous obtenez les résultats du format, de Lint, des essais JVM et de
la frontière, puis l’APK release non signé sous `interface/build/outputs/apk/`.
Pour corriger le format, lancez `./gradlew formater --no-daemon`.

## Faire évoluer le moteur

Lisez `atelier` dans `gradle/libs.versions.toml`. Dans cette
[livraison de l’atelier](https://github.com/app-builder-craft/atelier-mobile/releases),
ouvrez les JAR `*-sources.jar` et le client de votre application dans
`moteur/build/generated/moteur/`. Comparez leurs empreintes à `SHA256SUMS`.
Si vous trouvez un défaut, indiquez à l’atelier le numéro exact, le contrat
minimal anonymisé, la commande pour reproduire, le résultat attendu et le
résultat observé. Faites adopter la correction dans une nouvelle version.

Lisez les notes entre les deux tags, puis lancez `./actualiser-atelier X.Y.Z`.
La commande affiche l’écart du verrou et ramène le catalogue, le verrou et les
empreintes à leur état précédent si la résolution échoue. Relisez et
commitez ces trois fichiers, puis lancez `./verifier`.
Après une modification des dépendances ou des réglages de pages, relancez
`./actualiser-atelier` pour votre configuration. Les empreintes existantes
sont réutilisées à numéro égal. Avec un cache complet,
`./verifier --offline` reconstruit pendant une panne du dépôt.

## Suivre un service

Faites produire le nouveau contrat hors de `moteur/contrats/` par l’atelier
front avec Node 26 et `bun run read:service --openapi … --service … --out …`.
Depuis la coque, lancez `./suivre-service luth /chemin/nouveau.json` avec
Python 3.9 ou ultérieur. Ici, `luth` désigne `moteur/contrats/luth.json`.

Le rapport place les opérations utilisées qui disparaissent et les droits
retirés en tête. Il signale aussi les changements de comportements et de
données que Kotlin peut accepter sans erreur. Les fichiers sont des pistes
tirées des appels avec récepteur repérable, des imports, des droits et des
liaisons de session. Les appels indirects et les récepteurs dont le type est
inféré peuvent échapper au repérage. `--tout` détaille les opérations résumées
sur la dernière ligne. La comparaison est en lecture seule.

Après décision, lancez `./suivre-service --adopter luth /chemin/nouveau.json`.
Le fichier de contrat est remplacé en une opération atomique. Lancez ensuite
`./verifier`, corrigez les usages concernés et essayez les parcours indiqués
par le rapport. Revenez au contrat suivi par Git avec
`git restore -- moteur/contrats/luth.json` si vous décidez de revenir à la
version précédente.

[Guide de réalisation](AGENTS.md)

## Écrire un parcours

Dans une coque raccordée, placez les parcours partagés dans
`interface/src/essais/kotlin`. Ouvrez l’activité habituelle et utilisez ses
libellés visibles. Programmez les réponses typées sur `parcours.faux` avant
`ouvrir()` si l’écran appelle le service. Par exemple, avec le contrat Luth,
`parcours.faux.luth.consulter(instrument)` programme la fiche. Après le geste,
vérifiez la fiche affichée et le chemin de la requête dans `parcours.faux.appels`.

Ce témoin complet utilise l’accueil de la coque et vérifie sa recréation.
L’atelier le joue sur la JVM et sur Android.

```kotlin
package atelier.mobile.interfaceui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.onNodeWithText
import androidx.test.ext.junit.runners.AndroidJUnit4
import atelier.mobile.essai.ParcoursAndroid
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ParcoursTemoinTest {
    @get:Rule val parcours = ParcoursAndroid(ActivitePrincipale::class.java)

    @Test
    fun accueilApresRecreation() {
        parcours.ouvrir()
        val accueil = parcours.compose.onNodeWithText(parcours.texte(R.string.accueil))
        accueil.assertIsDisplayed()
        parcours.recreer()
        accueil.assertIsDisplayed()
    }
}
```

## Vérifier l’interface

- `./verifier` relève les opérations dans les classes compilées et les compare aux
  requêtes reçues au transport. Chaque écriture appelée doit avoir une réponse
  HTTP acceptée et une refusée. Le faux service reste dans les sources d’essai.
- Les parcours tournent en clair et en sombre à 200 %. `./verifier-telephone`
  les joue dès Android 11. AndroidX contrôle les noms et les cibles des actions
  à partir d’Android 14. La commande affiche un avis sur les versions antérieures.
- Défilez avec le clavier ouvert à 200 %. Vérifiez le contraste sur le fond réel.
  Avec TalkBack, écoutez l’ordre de lecture et le motif d’une erreur de champ.

## Versions et documentation officielle

Dans l’interface, Kotlin traite les avertissements en erreurs. Si une API
dépréciée reste indispensable, utilisez un `@Suppress("DEPRECATION")` au plus
près de l’appel avec un commentaire qui explique sa nécessité.

Lancez `./versions` pour comparer le wrapper et les dépendances Gradle déclarées
aux versions stables. Gradle Versions Plugin consulte les dépôts sans modifier
le projet. Il intervient uniquement dans cette commande. Le BOM Compose et les
bibliothèques qui partagent une version se mettent à jour ensemble.

Si une bibliothèque exige un SDK de compilation plus récent, Gradle indique la version minimale dans le diagnostic de métadonnées AAR.

Après une mise à jour qui touche le classpath de l’interface, régénérez le
verrou avec `./actualiser-atelier`,
puis lancez `./verifier` et ajoutez le verrou mis à jour au même changement.

| Pour dessiner ou tester | Page officielle | Index de la rubrique |
| --- | --- | --- |
| Material 3 | [Material 3](https://developer.android.com/develop/ui/compose/designsystems/material3.md.txt) | [Systèmes de design](https://developer.android.com/develop/ui/compose/designsystems/llms.txt) |
| Accessibilité | [Accessibilité dans Compose](https://developer.android.com/develop/ui/compose/accessibility.md.txt) | [Accessibilité](https://developer.android.com/develop/ui/compose/accessibility/llms.txt) |
| Navigation 3 | [Navigation 3](https://developer.android.com/guide/navigation/navigation-3.md.txt) | [Navigation 3](https://developer.android.com/guide/navigation/navigation-3/llms.txt) |
| Listes | [Listes et grilles](https://developer.android.com/develop/ui/compose/lists.md.txt) | [Développer une interface](https://developer.android.com/develop/ui/llms.txt) |
| Formulaires | [Champs de saisie](https://developer.android.com/develop/ui/compose/text/user-input.md.txt) | [Texte dans Compose](https://developer.android.com/develop/ui/compose/text/llms.txt) |
| Essais | [Tester dans Compose](https://developer.android.com/develop/ui/compose/testing.md.txt) | [Essais Compose](https://developer.android.com/develop/ui/compose/testing/llms.txt) |

## Rendre le contrôle obligatoire sur GitHub

La coque livre `.github/workflows/verify.yml`. Sur chaque demande de fusion,
la tâche `verify` lance `./verifier` avec Java 21 et le SDK Android du
runner. Commitez ce fichier dans le dépôt de l’application puis ouvrez une
PR d’essai pour que GitHub enregistre le contrôle. Une personne qui administre
le dépôt ouvre ensuite **Settings → Branches**, ajoute une règle de
protection pour la branche cible (par exemple `main`), exige les demandes de
fusion et active **Require status checks to pass before merging**. Elle
sélectionne `verify` de GitHub Actions et enregistre la règle. Gardez ce nom
unique parmi les tâches du dépôt.

Si le contrôle doit s’imposer aussi aux administrateurs, activez **Do not
allow bypassing the above settings**. Vérifiez la règle avec une PR qui fait
échouer `./verifier`, puis avec sa correction. Réservez la revue des
changements au workflow et aux contrôles à leurs responsables. Ces réglages
se font dans le dépôt de l’application avec votre accord.
[Configuration d’une règle de protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule).

## Ouvrir une page A2UI

Dans `gradle.properties`, ajoute `pagesA2ui=lanterne,lire-page,agir-page`.
Le réglage nomme `moteur/contrats/lanterne.json`, le GET et le POST. Exporte les deux
opérations avec accès Bearer pour toute session complète et contrôle du chemin côté service.
Le GET et le POST déclarent HTTP 200 avec un tableau `application/a2ui+json`.
Le POST reçoit le message d’action officiel sous ce même média ou sous `application/json`, selon le contrat. Pour les chemins imbriqués,
les deux opérations peuvent prendre `chemin` en query sur `/pages` et `/pages/actions`.
La version annoncée par l’application est son `versionCode` dans le `User-Agent`.
Régénère le verrou facultatif avec `./gradlew :interface:dependencies --write-locks --no-daemon`.

Si le service publie aussi DivKit, ajoute `pagesDivkit=true` et vérifie que
les deux opérations conservent dans `bodies` le tableau A2UI et l’objet
`application/json` (DivKit). Le même appel `PageDecrite` affiche le format livré.
Enlève `pagesDivkit` pour retirer ce lecteur de l’APK. Relance `./actualiser-atelier` après un changement de réglage.
Pour retirer aussi A2UI avec un contrat qui propose deux formats de page, utilise un contrat sans ces opérations.

Donne la priorité à tes écrans natifs. Pour le reste du menu autorisé, appelle
`service.PageDecrite(chemin, modifier, etat = { EtatEcran(it) }, ouvrir = { naviguer(it) })`
(import `atelier.mobile.pages.PageDecrite`), sous ton `MaterialTheme`. Le navigateur de
l’application vérifie la destination actuelle et gère le retour. Donne au lecteur l’espace dont
il a besoin et, si la page ne contient pas de liste, le défilement approprié.

Le contenu Compose obligatoire `etat` reçoit un `EtatPage` (même import que
`PageDecrite`, par son nom). Utilise un `when` exhaustif pour que Kotlin signale
tout état ajouté. Le besoin ou le propriétaire choisit les mots et le dessin.

| État | Ce que la personne doit comprendre |
| --- | --- |
| `Chargement` | La page est en cours de lecture. Si elle est déjà affichée, une marque discrète suffit. Aucun geste ne part avant la fin de cette relecture. |
| `Affichee` | Le contenu est affiché. Il peut suffire à lui seul. |
| `HorsLigne` | Il n’y a pas de connexion. Indique si la page est encore affichée et sa saisie gardée, ou si la page attend sa première lecture. |
| `Envoi` | Le geste est en cours. |
| `NonEnvoye` | Le transport sait que l’envoi n’a pas commencé. Le message s’efface dès qu’une relecture reçoit une réponse au retour de la connexion. |
| `SansReponse` | L’issue du geste est inconnue. Le message reste pendant la relecture et s’efface dès qu’une page à jour permet de vérifier le résultat, ou quand l’accès à la page prend fin. Une nouvelle tentative attend cette relecture. |
| `Refus` | Affiche la raison reçue. Pour un refus au champ, le lecteur affiche et annonce la raison auprès du champ et n’appelle pas le contenu d’état. |
| `Indisponible` | La page ne peut plus être affichée. Donne le message reçu quand il existe. |

Garde un emplacement d’état accessible. Une région dynamique (`liveRegion`) signale
les changements de texte. Pour un panneau de résultat, `paneTitle` en annonce les
apparitions. Le lecteur recrée le contenu d’état à chaque résultat de geste, même si
son texte est identique. Dans le témoin, la tentative distingue les titres de panneau
à voix identique, avec un espace sans chasse une fois sur deux. Éprouve deux échecs
identiques de suite avec TalkBack, ainsi
qu’un refus au champ et un droit retiré.
[Propriétés d’accessibilité Compose](https://developer.android.com/develop/ui/compose/accessibility/semantics).

Les pages lues et leur saisie restent en mémoire pendant la session. La réouverture
hors ligne montre le dernier contenu reçu. La page se relit au retour du réseau
Android, à la reprise de l’écran et au signal du service. Si seul le serveur est
injoignable, le signal du service ou la reprise de l’écran permet une nouvelle lecture.
Une action dont l’envoi n’a pas commencé peut être retentée sur la page ouverte.
Un 403, 404 ou 409 de geste lance une relecture. Le lecteur conserve le refus et la
saisie des champs encore permis. Un retrait de droit retire le contenu concerné.

Publie une surface Basic v0.9 ou v0.9.1 par réponse. Envoie `createSurface` en premier, puis
`updateComponents` et, si nécessaire, `updateDataModel` à la racine, dans l’un ou l’autre ordre.
Le catalogue officiel Basic fournit texte, icônes du catalogue, images, lignes, colonnes,
cartes, séparateurs, listes, onglets, fenêtres, boutons et champs. Les champs
couvrent le texte, la case, le menu de choix, la date, l’heure et le curseur.
Les contrôles A2UI `required`, `length`, `numeric` et `email` aident à corriger
une saisie. Le service valide la saisie et le droit à chaque geste. Les champs texte A2UI
utilisent l’état d’erreur Material 3 et sa ligne de texte sous la saisie. Garde des rôles
`error` contrastés sous les deux thèmes. Dans une carte DivKit, affiche la variable
d’erreur sous le champ, avec `atelierErreur` et un autre indice comme une taille de texte
distincte. Vérifie le contraste sur le fond du champ et la lisibilité à 200 %.

Pour une image, publie un PNG sous `/pages/images/nom.png` sur le service du
contrat avec un texte de remplacement. Le lecteur le demande avec le jeton de
la page. Le service publie au plus quatre images. Le transport borne chaque réponse image à 256 Kio.
Android lit les dimensions avec ImageDecoder, dans la limite de 2 048 pixels par côté
et 2 097 152 pixels par image. Le décodage est dimensionné à la place disponible.

Un gabarit officiel dans `children` répète une vue par objet du modèle.
Il couvre jusqu’à 24 objets par gabarit et 128 vues au total après expansion.
Une liaison relative lit la donnée de la ligne. Un bouton de ligne peut
envoyer son identifiant de donnée au service. Une liste d’actions vide ne
produit aucun bouton. Mets `List` à la racine et donne-lui la place de défiler.

Le bouton émet un événement ou appelle `openUrl` vers un chemin littéral
autorisé par le menu. Le service publie le titre de chaque entrée de menu.
Garde en natif les longues listes, les mots de passe, la vidéo et le son.
La politique de publication refuse les images externes, les SVG libres, les regex
distantes et les appels automatiques. DivKit reste une option pour un masque de
saisie, une mise en page conditionnelle ou un dessin absent d’A2UI.

Le transport borne la réponse à 128 Kio décompressés. Le lecteur borne le rendu
à 128 vues et 16 niveaux. Un 422 porte un `errors` avec des pointeurs vers le modèle
ou vers `/action/context/<clé>`. Les messages de refus s’affichent auprès du champ lié.

Le faux service fabriqué accepte un tableau JSON par opération, par exemple
``faux.lanterne.`lire-page`(document)``, puis ``faux.lanterne.`agir-page`(ReponseFactice.Refus(…))``
ou ``faux.lanterne.`agir-page`(documentMisAJour)``. Vérifie le chemin et le corps dans `appels`.
Dans un parcours, teste un nouveau nom d’action en changeant exclusivement les réponses.

[Material 3 A2UI](https://developer.android.com/jetpack/androidx/releases/compose-material3)
fournit le catalogue Android et son rendu. A2UI Engine donne accès au modèle de saisie. Material 3 1.5.0 garantit les API utilisées par cet
alpha. Lifecycle ViewModel conserve le brouillon en mémoire à la recréation de l’activité.
Lifecycle Compose relit aux retours au premier plan. AndroidX lit les messages et applique son catalogue. Kotlinx Serialization lit
le tableau HTTP et écrit le message réseau. [Cycle de vie du ViewModel](https://developer.android.com/topic/libraries/architecture/viewmodel)

### Mettre à jour A2UI

1. Consulte les notes d’AndroidX et la version A2UI prise en charge. Mets à jour
   `material3A2ui` dans `gradle/libs.versions.toml` pour le moteur et le rendu
   Material. Vérifie aussi la version Material 3 requise par le nouvel alpha.
2. Construis une livraison locale de l’atelier et essaie une application avec
   `./essayer-atelier`. Compare les APK sans réglage avant et après.
3. Rejoue `essais/pages/verifier`, `essais/pages/telephone.py` et le catalogue
   sur appareil. Le test du contexte nullable et le bouton dans un gabarit
   permettent de retirer les adaptations alpha03 quand AndroidX transmet les
   liaisons d’origine. Réessaie alors avec le bouton Material standard.
4. Pour une évolution du protocole, épingle les schémas officiels côté serveur
   et rejoue les variantes des versions déjà installées. Il n’y a aucun profil
   à recopier dans le téléphone. Les contrats des opérations et le code des
   sessions suivent les besoins du service.

[Notes de version AndroidX A2UI Compose](https://developer.android.com/jetpack/androidx/releases/a2ui-compose)
