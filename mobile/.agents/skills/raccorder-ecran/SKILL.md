---
name: raccorder-ecran
description: Relier un écran Compose au moteur et traiter lectures, pagination, écritures et reprise de session.
---

# Raccorder un écran au moteur

- Active `libs.lifecycle.viewmodel.compose` et `libs.lifecycle.runtime.compose` dans le module. Injecte le `Service` commun dans le `ViewModel`. Expose un `StateFlow` immuable et lis-le avec `collectAsStateWithLifecycle()`. Donne à Compose l’état et les callbacks. L’[exemple Kotlin](Exemple.kt) prend des fonctions typées que l’application relie aux opérations générées.
- Garde chaque saisie dans un `TextFieldState` tenu par le `ViewModel` et passe-le au paramètre `state` des champs Material 3. Google déprécie la forme `value` et `onValueChange` à partir de Compose 1.13. Un mot de passe ne va jamais dans l’état sauvegardé.
- Distingue attente initiale, liste vide, résultats, refus ou réponse hors contrat et coupure `Injoignable`. Une page suivante en attente ou en échec conserve les lignes acquises. Accumule par identifiant et suis le curseur du service. Arrête à la dernière page. Annule une lecture remplacée et vérifie qu’elle est encore courante avant de publier.
- Raccorde les champs de `Refus.champs` aux entrées correspondantes. Affiche et annonce l’erreur près du champ, conserve la saisie et rends les erreurs générales accessibles. Distingue également `DroitManquant`, `RequeteInvalide`, `HorsContrat` et `SessionFermee`.
- Vérifie le droit avant l’envoi. Verrouille l’action avant de lancer la coroutine pour absorber un double appui. Après succès, relis la donnée écrite. Si la relecture échoue, propose de relire. Après coupure pendant l’écriture, montre que l’issue est inconnue. Relis pour vérifier son effet avant toute nouvelle tentative. Une liste filtrée ou une page partielle ne prouve pas l’absence d’un ajout.
- Garde l’état actif dans le `ViewModel` en rotation. Avec `SavedStateHandle` ou `rememberSaveable`, conserve uniquement les petits éléments non sensibles nécessaires au retour après destruction du processus. Relis les données et vérifie session, étape et droits avant de restaurer une destination. Attache le `ViewModel` à cette destination. Si un envoi avait pu partir, reprends par la vérification de son effet.
- À la fermeture de session, retire les destinations protégées, purge leurs états et reviens à la connexion ou à l’étape demandée par le moteur. Écarte les résultats de l’ancienne session.
- Si le besoin demande l’envoi d’un contenu choisi, passe son `Uri` à `context.lireFichier(uri)` dans `atelier.mobile.android`. Donne la `PieceJointe` au moteur et traite l’annulation et le contenu illisible. Pour enregistrer un `Fichier`, utilise `CreateDocument(fichier.type)` puis `context.enregistrerFichier(uri, fichier)`.

Pour afficher une image renvoyée par une opération binaire déclarée, décode les octets du `Fichier` hors du fil principal et à la taille utile.
