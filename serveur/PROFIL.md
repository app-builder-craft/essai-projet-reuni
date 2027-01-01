# Profil Go

## Documentation installée

Lis `go version` et `go list -m all`. `go doc net/http.ServeMux` donne le texte du SDK local et `go doc github.com/danielgtaylor/huma/v2.Operation` celui du module résolu. Sur le web, ajoute la version au chemin du paquet. Exemples [net/http](https://pkg.go.dev/net/http@go1.27.5), [Huma](https://pkg.go.dev/github.com/danielgtaylor/huma/v2@v2.41.0), [pgx](https://pkg.go.dev/github.com/jackc/pgx/v5@v5.14.1).

Garde le plafond JSON Huma de 1 Mio. Pour un fichier, fixe `MaxBodyBytes` sur la `huma.Operation` qui le reçoit, y compris en multipart. [Huma](https://pkg.go.dev/github.com/danielgtaylor/huma/v2@v2.41.0#Operation)

Créer le module avec `go mod init`, puis partir de `net/http`, `context`, `database/sql` et `testing`. Avec PostgreSQL, utiliser l’adaptateur `pgx/v5/stdlib`. Garder les migrations dans des fichiers SQL. Utiliser `BeginTx` avec le contexte de la requête et `defer tx.Rollback()`. Vérifier les reprises et la concurrence sur PostgreSQL.

Quand l’OpenAPI et la validation des corps sont demandés, Huma et son adaptateur `humago` réutilisent les structs des opérations. Huma infère les formes JSON, les champs requis et les statuts de succès. Les tags ajoutent les contraintes comme les énumérations. Une liste de statuts d’erreur active la génération de leurs schémas et ajoute automatiquement 422 pour les opérations avec corps, ainsi que 500. Exporter l’objet OpenAPI directement avec `json.Encoder`.

Faire passer l’authentification et les droits par un middleware avant la validation. Déclarer la sécurité, les autres statuts et les en-têtes dans l’OpenAPI. Remplacer la fabrique d’erreurs par un problème public stable. Les détails Huma peuvent contenir une valeur rejetée, voire le corps illisible. Désactiver les routes documentaires et le transformateur de liens si le contrat exige des corps exacts et des chemins stricts. Vérifier aussi `HEAD`, que `ServeMux` associe à GET. Un slice nil produit `null`, ou disparaît avec `omitempty`. Initialiser les tableaux vides destinés au client et déclarer leur non-nullabilité.

`./verifier` joue le formatage, `go vet`, le refus des formes dépassées (`go tool staticcheck -checks=SA1019 ./...`), les essais avec détection de concurrence et `govulncheck`.

Ne tiens aucune connexion à la base pendant un calcul long comme celui d’un mot de passe : les autres demandes attendraient. La base refuse le caractère nul au décodage JSON, avant le métier. Sous Huma, active `ValidateStrictCasing` pour respecter exactement la casse publiée. Huma 2.41 refuse déjà les clés JSON répétées.

Pour une dépréciation consentie, place `//lint:ignore SA1019 <raison>` sur la ligne précédant l’appel. [Staticcheck](https://staticcheck.dev/docs/configuration/#ignoring-problems)

## Versions disponibles

Depuis la racine du service, lance cette consultation en dehors de `./verifier`.

```sh
go list -mod=readonly -u -m all || printf '%s\n' 'Consultation des versions indisponible.' >&2
```

Les versions proposées apparaissent entre crochets. [Documentation](https://go.dev/ref/mod#go-list-m)
