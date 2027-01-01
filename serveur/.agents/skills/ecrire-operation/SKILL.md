---
name: ecrire-operation
description: Écrire et éprouver une opération HTTP de son entrée jusqu’à son effet en base.
---

# Écrire une opération

1. Déclare l’entrée, la sortie, le droit, les statuts et les médias dans l’OpenAPI. Projette explicitement les champs de sortie dans un type dédié. Pour un rejet de saisie, publie `errors` avec `pointer` (pointeur JSON) et `detail` par champ. Écarte les valeurs reçues et les détails internes. Prouve le corps complet, le média et le statut par HTTP.
2. Pour une écriture, ouvre une transaction. Prends les verrous utiles dans un ordre stable, puis relis la session, le droit, la cible et l’heure qui décident, sur la même connexion. PostgreSQL fige `now()` au début de la transaction. Utilise `clock_timestamp()` après l’attente. Confie l’unicité à une contrainte SQL et inclus toutes les écritures liées avant le commit.
3. Pour une réponse perdue après commit, rejoue l’appel, retrouve le premier résultat et vérifie l’absence de nouvel effet. Préfère une identité stable pour `PUT` et `DELETE`. Pour une création sans identité unique exploitable, lie la clé de reprise au client, à l’appelant, à l’opération et à la saisie. Enregistre résultat et effet ensemble. Pour deux appels concurrents, observe leur attente au point critique depuis une autre connexion (`pg_blocking_pids`), puis vérifie les deux réponses et l’état final.
4. Si le besoin demande une liste, filtre avant de paginer. Utilise un ordre stable avec identifiant pour départager les égalités. Documente la suite et prouve son arrêt, les filtres, les égalités et l’absence de doublons. Tire tailles, tri et navigation du besoin.
5. Si le besoin demande un fichier, déclare le champ multipart ou le média binaire et les tailles confirmées. Vérifie les limites héritées. Lis et sers en flux si possible. Valide le contenu reçu, emploie une clé de stockage interne et vérifie le droit avant de rendre les octets. Déclare `Content-Type` et, pour un téléchargement, un `Content-Disposition` avec nom sûr. Prouve les octets, les en-têtes, le rejet d’un fichier invalide et le refus d’un autre client.

Dans le dépôt de l’atelier, lis l’opération de réservation sous `exemples/studio/` dans la pile choisie. `Service/Operations.cs`, `src/metier/reservations.rs` et `studio.go` montrent le verrou et la relecture du droit. `essais/studio.spec.mjs` montre la reprise et la concurrence.
