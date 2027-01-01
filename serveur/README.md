# Service Go

Adapte le nom du module avec `go mod edit -module exemple.org/mon-service`.

Dans `service.go`, complète `definir` avec le nom, le serveur publié et le préfixe des refus. Branche tes routes dans `operations` et les droits courants de la personne dans `droits`. L’écran lit le droit déclaré par `Metadata["droit"]` sous la forme `chemin#action` si le menu porte l’action, ou `action` seule.

Une opération sans droit déclaré est ouverte à **toute** session. Pour une opération publique approuvée, déclare `Security: []map[string][]string{}`. L’accès est contrôlé avant la lecture du corps JSON fermé.
`rubrique.droit` filtre la page et son chemin par le droit indiqué avant de filtrer les actions.
`nullable:"false"` décrit une tranche de réponse comme un tableau qui ne peut pas valoir `null`.
Déclare les routes avec `huma.Register` : `api.Adapter().Handle` peut monter une route qui échappe à l’export.

## Actualiser le menu et les droits

`GET /sessions` relit la session courante. Si la projection est inchangée, `If-None-Match` reçoit un 304. `GET /sessions/signal` demande une relecture à l’ouverture et après les changements validés en base. Les deux opérations prennent le jeton Bearer en en-tête. La durée de session reste celle de la connexion.

Pour couper un compte, passe `personnes.active` à `false`. Les opérations protégées et la connexion le refusent. Les changements de personne, de session et de profil déclenchent déjà une invalidation. Si tes droits ou ton menu dépendent d’une autre table, ajoute dans une migration un déclencheur par instruction :

```sql
CREATE TRIGGER signal_droits
    AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON droits
    FOR EACH STATEMENT EXECUTE FUNCTION signaler_sessions();
```

Prévois une connexion PostgreSQL d’écoute par instance, en plus du pool normal. Pour le flux, désactive la mise en tampon, le cache et la compression du relais nginx, utilise HTTP/1.1 vers Go et règle `proxy_read_timeout 45s`. Le navigateur peut multiplexer ses requêtes via HTTP/2 devant le relais.

## Modifier une cible

Copie ce fichier Go et branche `operations: operationsCarnet`, `motifs: []motif{noteAbsente, noteFermee}` et une fonction `droits` de signature `func(context.Context, lecteur, string) ([]string, error)` qui accorde `modifierNote` selon le profil courant. Pour publier `/notes#modifier`, ajoute `menu: []rubrique{{titre: "Notes", chemin: "/notes", actions: []string{modifierNote}}}` à `definir`. Ajoute à `migrations/` un fichier numéroté avec `CREATE TABLE notes (id bigint PRIMARY KEY, client text NOT NULL REFERENCES clients, titre text NOT NULL, fermee boolean NOT NULL DEFAULT false);`.

```go
package main

import (
	"context"
	"database/sql"
	"errors"

	"github.com/danielgtaylor/huma/v2"
)

const modifierNote = "modifier"

var (
	noteAbsente = motif{"introuvable", "Note introuvable", 404, "Note absente ou hors client"}
	noteFermee  = motif{"fermee", "Note fermée", 409, "La note est fermée"}
)

func operationsCarnet(api huma.API, db *sql.DB) {
	type demande struct {
		ID   int64 `path:"id"`
		Body struct {
			Titre string `json:"titre" minLength:"1"`
		}
	}
	type reponse struct {
		Body struct {
			Titre string `json:"titre"`
		}
	}
	huma.Register(api, huma.Operation{
		Method: "PUT", Path: "/notes/{id}", OperationID: "renommer",
		Metadata: map[string]any{"droit": modifierNote},
		Errors:   []int{noteAbsente.statut, noteFermee.statut},
	}, func(ctx context.Context, in *demande) (*reponse, error) {
		a := personneConnectee(ctx)
		tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
		if err != nil {
			return nil, refus(err)
		}
		defer tx.Rollback()
		var fermee bool
		cible := " WHERE client = $1 AND id = $2"
		err = tx.QueryRowContext(ctx, "SELECT fermee FROM notes"+cible+" FOR UPDATE", a.client, in.ID).Scan(&fermee)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, refus(noteAbsente)
		}
		if err != nil {
			return nil, refus(err)
		}
		if err := relireAcces(ctx, tx, a, modifierNote); err != nil {
			return nil, refus(err)
		}
		if fermee {
			return nil, refus(noteFermee)
		}
		if _, err := tx.ExecContext(ctx, "UPDATE notes SET titre = $3"+cible, a.client, in.ID, in.Body.Titre); err != nil {
			return nil, refus(err)
		}
		if err := tx.Commit(); err != nil {
			return nil, refus(err)
		}
		out := &reponse{}
		out.Body.Titre = in.Body.Titre
		return out, nil
	})
}
```

## Éprouver le service

Branche `preparer` et utilise `preparerEssai` pour créer clients, profils, comptes et données fictives dans la même transaction. Passe les tables métier à vider, ici `[]string{"notes"}`. Déclare la table et le SELECT de chaque lecture dans `preuves`. Mets Go et PostgreSQL dans le PATH et règle `PGHOST`, `PGPORT`, `PGUSER` et `PGDATABASE` sur une base jetable.

```sh
go run . contrat > contrat.json
./verifier
./banc demarrer --session 3600
./banc preparer
./banc arreter
```

La base seule fournit le compte d’essai `demo` et son mot de passe `EXEMPLE-demo`. Régénère et relis `contrat.json` quand tu changes les opérations, puis compare-le au contrat prévu.

## Mettre en ligne

Construis le binaire avec `go build -o service .` puis lance `./service servir`.
`SERVICE_HOTE` et `SERVICE_PORT` fixent l’écoute, `127.0.0.1` et `8150` par défaut.
Règle `PGHOST`, `PGPORT`, `PGUSER` et `PGDATABASE` sur la base du service.
Fournis les identifiants PostgreSQL au processus, par exemple via `PGPASSFILE`.
Au démarrage, le service applique les fichiers SQL embarqués dans l’ordre des noms, une fois chacun.
Ajoute un nouveau fichier pour chaque évolution de schéma.
Crée le premier client, profil et compte dans PostgreSQL avec ton outil d’amorçage. Pour `personnes`, tire un sel aléatoire de 16 octets et calcule `empreinteMotDePasse` (PBKDF2-SHA256, 600 000 itérations, 32 octets).
Livre le binaire. Garde le script `banc`, ses commandes de préparation et de changement de profil, et les comptes d’essai pour la base jetable.
Place un relais HTTPS devant l’écoute HTTP du service.

---

Pile : `go`. Révision de l’atelier : `b96550b8117be2afb0e32bca371a9cef2aa70c98`.
