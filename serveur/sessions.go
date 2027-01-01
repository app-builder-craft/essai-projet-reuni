package main

import (
	"bytes"
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"embed"
	"errors"
	"math"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/danielgtaylor/huma/v2"
	_ "github.com/jackc/pgx/v5/stdlib"
)

//go:embed migrations/*.sql
var migrations embed.FS

type service struct {
	db              *sql.DB
	sessionSecondes int
	signaux         *signauxSession
}

type acteur struct {
	identifiant string
	client      string
	jeton       [sha256.Size]byte
}

func ouvrirBase(ctx context.Context) (*sql.DB, error) {
	db, err := sql.Open("pgx", "")
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(16)
	db.SetMaxIdleConns(4)
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

func migrer(ctx context.Context, db *sql.DB) error {
	fichiers, err := migrations.ReadDir("migrations")
	if err != nil {
		return err
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `
		SELECT pg_advisory_xact_lock(1, 0);
		CREATE TABLE IF NOT EXISTS migrations (nom text PRIMARY KEY)
	`); err != nil {
		return err
	}
	for _, fichier := range fichiers {
		nom := fichier.Name()
		err := tx.QueryRowContext(ctx, "INSERT INTO migrations VALUES ($1) ON CONFLICT DO NOTHING RETURNING nom", nom).Scan(&nom)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		schema, err := migrations.ReadFile("migrations/" + nom)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, string(schema)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func empreinteMotDePasse(motDePasse string, sel []byte) ([]byte, error) {
	return pbkdf2.Key(sha256.New, motDePasse, sel, 600_000, sha256.Size)
}

// Une vérification de mot de passe prend du temps, exprès. Aucune connexion à la
// base n'est tenue pendant ce calcul : la limite est lue avant, puis relue après.
func (s service) connecter(ctx context.Context, entree Entree) (Session, error) {
	digest := empreinte(entree.Identifiant)
	if err := compterEchecs(ctx, s.db, digest[:]); err != nil {
		return Session{}, err
	}

	const lireSecret = "SELECT sel, empreinte FROM personnes WHERE identifiant = $1 AND active"
	sel, secret := make([]byte, 16), make([]byte, sha256.Size)
	err := s.db.QueryRowContext(ctx, lireSecret, entree.Identifiant).Scan(&sel, &secret)
	connu := err == nil
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Session{}, err
	}
	calcul, err := empreinteMotDePasse(entree.MotDePasse, sel)
	if err != nil {
		return Session{}, err
	}
	accepte := subtle.ConstantTimeCompare(calcul, secret) == 1 && connu

	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return Session{}, err
	}
	defer tx.Rollback()
	// Sérialise la décision par identifiant, même si le compte n'existe pas.
	if _, err := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", entree.Identifiant); err != nil {
		return Session{}, err
	}
	if err := compterEchecs(ctx, tx, digest[:]); err != nil {
		return Session{}, err
	}
	if accepte {
		var selActuel, secretActuel []byte
		err := tx.QueryRowContext(ctx, lireSecret+" FOR SHARE", entree.Identifiant).Scan(&selActuel, &secretActuel)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return Session{}, err
		}
		accepte = err == nil && bytes.Equal(sel, selActuel) && subtle.ConstantTimeCompare(secret, secretActuel) == 1
	}
	if !accepte {
		if _, err := tx.ExecContext(ctx, `
			DELETE FROM echecs_connexion
			WHERE empreinte = $1 AND date <= clock_timestamp() - interval '1 minute'`, digest[:]); err != nil {
			return Session{}, err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO echecs_connexion VALUES ($1, clock_timestamp())", digest[:]); err != nil {
			return Session{}, err
		}
		if err := tx.Commit(); err != nil {
			return Session{}, err
		}
		return Session{}, identification
	}

	jeton := rand.Text()
	jetonHache := empreinte(jeton)
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO sessions (jeton, personne, expiration)
		VALUES ($1, $2, clock_timestamp() + $3::bigint * interval '1 second')`,
		jetonHache[:], entree.Identifiant, s.sessionSecondes); err != nil {
		return Session{}, err
	}
	projection, err := lireProjection(ctx, tx, entree.Identifiant)
	if err != nil {
		return Session{}, err
	}
	if err := tx.Commit(); err != nil {
		return Session{}, err
	}
	return Session{jeton, projection}, nil
}

func lireProjection(ctx context.Context, base lecteur, identifiant string) (ProjectionSession, error) {
	var droits []string
	if projet.droits != nil {
		var err error
		droits, err = projet.droits(ctx, base, identifiant)
		if err != nil {
			return ProjectionSession{}, err
		}
	}
	session := ProjectionSession{Personne{identifiant}, []EntreeMenu{}, []string{}}
	for _, rubrique := range projet.menu {
		if rubrique.droit != "" && !slices.Contains(droits, rubrique.droit) {
			continue
		}
		actions := []string{}
		for _, action := range rubrique.actions {
			if slices.Contains(droits, action) {
				actions = append(actions, action)
			}
		}
		session.Menu = append(session.Menu, EntreeMenu{rubrique.titre, rubrique.chemin, actions})
		session.Chemins = append(session.Chemins, rubrique.chemin)
	}
	if projet.menuDecrit != nil {
		var client string
		if err := base.QueryRowContext(ctx, "SELECT client FROM personnes WHERE identifiant = $1", identifiant).Scan(&client); err != nil {
			return ProjectionSession{}, err
		}
		agent, _ := ctx.Value(cleAgent{}).(string)
		for _, page := range projet.menuDecrit(agent, client, droits) {
			session.Menu = append(session.Menu, page)
			session.Chemins = append(session.Chemins, page.Chemin)
		}
	}
	return session, nil
}

func (s service) relire(ctx context.Context, a acteur) (ProjectionSession, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return ProjectionSession{}, err
	}
	defer tx.Rollback()
	if err := relireAcces(ctx, tx, a, ""); err != nil {
		return ProjectionSession{}, err
	}
	session, err := lireProjection(ctx, tx, a.identifiant)
	if err != nil {
		return ProjectionSession{}, err
	}
	return session, tx.Commit()
}

type lecteur interface {
	QueryRowContext(ctx context.Context, requete string, args ...any) *sql.Row
}

// Refuse après cinq échecs dans la dernière minute, avec les secondes à attendre.
func compterEchecs(ctx context.Context, base lecteur, empreinte []byte) error {
	var nombre int
	var attente float64
	err := base.QueryRowContext(ctx, `
		SELECT count(*), coalesce(extract(epoch FROM min(date) + interval '1 minute' - clock_timestamp()), 0)
		FROM echecs_connexion
		WHERE empreinte = $1 AND date > clock_timestamp() - interval '1 minute'`, empreinte).Scan(&nombre, &attente)
	if err != nil || nombre < 5 {
		return err
	}
	secondes := max(1, int(math.Ceil(attente)))
	return huma.ErrorWithHeaders(limite.probleme(limite.statut), http.Header{"Retry-After": {strconv.Itoa(secondes)}})
}

func empreinte(texte string) [sha256.Size]byte {
	return sha256.Sum256([]byte(texte))
}

func identifier(ctx context.Context, db lecteur, jeton [sha256.Size]byte) (acteur, error) {
	a, _, err := identifierAvecExpiration(ctx, db, jeton)
	return a, err
}

func identifierAvecExpiration(ctx context.Context, db lecteur, jeton [sha256.Size]byte) (acteur, time.Time, error) {
	a := acteur{jeton: jeton}
	depart := time.Now()
	var secondes float64
	err := db.QueryRowContext(ctx, `
		SELECT p.identifiant, p.client,
		       least(extract(epoch FROM s.expiration - clock_timestamp())::double precision, $2)
		FROM sessions s
		JOIN personnes p ON p.identifiant = s.personne
		WHERE s.jeton = $1 AND s.expiration > clock_timestamp() AND p.active`,
		a.jeton[:], dureeMaximaleFlux.Seconds(),
	).Scan(&a.identifiant, &a.client, &secondes)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && secondes <= 0) {
		return acteur{}, time.Time{}, identification
	}
	return a, depart.Add(time.Duration(secondes * float64(time.Second))), err
}

// Relit l'accès dans la transaction, après le verrou de la cible.
func relireAcces(ctx context.Context, tx *sql.Tx, a acteur, droit string) error {
	actuel, err := identifier(ctx, tx, a.jeton)
	if err != nil {
		return err
	}
	if actuel != a {
		return identification
	}
	return verifierDroit(ctx, tx, a, droit)
}

func verifierDroit(ctx context.Context, db lecteur, a acteur, droit string) error {
	if droit == "" {
		return nil
	}
	droits, err := projet.droits(ctx, db, a.identifiant)
	if err == nil && !slices.Contains(droits, droit) {
		return interdit
	}
	return err
}

func (s service) revoquer(ctx context.Context, a acteur) error {
	resultat, err := s.db.ExecContext(ctx, `
		DELETE FROM sessions WHERE jeton = $1 AND expiration > statement_timestamp()`, a.jeton[:])
	if err != nil {
		return err
	}
	nombre, err := resultat.RowsAffected()
	if err == nil && nombre == 0 {
		return identification
	}
	return err
}
