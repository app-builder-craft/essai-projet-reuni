package main

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

func TestT02(t *testing.T) {
	instant := time.Now()
	if err := decisionReservation("", "nora", instant, instant); !errors.Is(err, commence) {
		t.Fatalf("à l'instant exact du début : %v, attendu %v", err, commence)
	}
}

func baseDeTest(t *testing.T) (context.Context, studio, string) {
	t.Helper()
	ctx, db, nom := baseVideTest(t)
	if _, err := db.ExecContext(ctx, `
		INSERT INTO clients VALUES ('nord');
		INSERT INTO profils VALUES ('membre', true);
		INSERT INTO personnes (identifiant, client, profil, sel, empreinte)
			VALUES ('nora', 'nord', 'membre', '', ''), ('noe', 'nord', 'membre', '', '');
		INSERT INTO sessions SELECT sha256(convert_to(identifiant, 'UTF8')), identifiant, now() + interval '1 hour' FROM personnes;
		INSERT INTO creneaux VALUES ('nord', 'nord-proche', now() + interval '30 minutes')
	`); err != nil {
		t.Fatal(err)
	}
	return ctx, studio{db: db}, nom
}

func acteurStudioEssai(identifiant string) acteur {
	return acteur{identifiant: identifiant, client: "nord", jeton: empreinte(identifiant)}
}

func verifierEcritures(t *testing.T, ctx context.Context, db *sql.DB, nombre int) {
	t.Helper()
	var reservations, traces, liees int
	err := db.QueryRowContext(ctx, `
		SELECT (SELECT count(*) FROM reservations), (SELECT count(*) FROM traces),
			count(*) FROM traces t JOIN reservations r ON r.id = t.reservation
			AND (r.client, r.creneau, r.personne, r.date) = (t.client, t.creneau, t.personne, t.date)`,
	).Scan(&reservations, &traces, &liees)
	if err != nil {
		t.Fatal(err)
	}
	if reservations != nombre || traces != nombre || liees != nombre {
		t.Fatalf("réservations=%d traces=%d liées=%d, attendu %d partout", reservations, traces, liees, nombre)
	}
}

func TestReservationsConcurrentes(t *testing.T) {
	for _, cas := range []struct {
		nom, seconde string
		conflits     int
	}{
		{"deux membres", "noe", 1},
		{"même membre", "nora", 0},
	} {
		t.Run(cas.nom, func(t *testing.T) {
			ctx, s, nom := baseDeTest(t)
			tx, pid := verrou(t, ctx, s.db, "LOCK TABLE reservations IN SHARE MODE")
			reponses := make(chan error, 2)
			for _, membre := range []string{"nora", cas.seconde} {
				go func() {
					reponses <- s.reserver(ctx, acteurStudioEssai(membre), "nord-proche")
				}()
			}
			attendreVerrou(t, ctx, s.db, pid, nom, 2)
			if err := tx.Commit(); err != nil {
				t.Fatal(err)
			}
			conflits := 0
			for range 2 {
				select {
				case err := <-reponses:
					switch {
					case errors.Is(err, creneauOccupe):
						conflits++
					case err != nil:
						t.Fatal(err)
					}
				case <-ctx.Done():
					t.Fatal(ctx.Err())
				}
			}
			if conflits != cas.conflits {
				t.Fatalf("%d conflits, attendu %d", conflits, cas.conflits)
			}
			verifierEcritures(t, ctx, s.db, 1)
		})
	}
}

func TestAnnulation(t *testing.T) {
	t.Run("échec de la trace", func(t *testing.T) {
		ctx, s, _ := baseDeTest(t)
		if _, err := s.db.ExecContext(ctx, "ALTER TABLE traces ADD CONSTRAINT echec_trace CHECK (false) NOT VALID"); err != nil {
			t.Fatal(err)
		}
		a := acteurStudioEssai("nora")
		err := s.reserver(ctx, a, "nord-proche")
		erreur, ok := errors.AsType[*pgconn.PgError](err)
		if !ok || erreur.Code != "23514" || erreur.ConstraintName != "echec_trace" {
			t.Fatalf("échec de la contrainte attendu, obtenu %v", err)
		}
		verifierEcritures(t, ctx, s.db, 0)
	})
	t.Run("contexte annulé pendant la trace", func(t *testing.T) {
		ctx, s, nom := baseDeTest(t)
		tx, pid := verrou(t, ctx, s.db, "LOCK TABLE traces IN SHARE MODE")
		requete, annuler := context.WithCancel(ctx)
		defer annuler()
		reponse := make(chan error, 1)
		go func() {
			a := acteurStudioEssai("nora")
			reponse <- s.reserver(requete, a, "nord-proche")
		}()
		attendreVerrou(t, ctx, s.db, pid, nom, 1)
		annuler()
		select {
		case err := <-reponse:
			if !errors.Is(err, context.Canceled) {
				t.Fatalf("annulation attendue, obtenu %v", err)
			}
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
		if err := tx.Commit(); err != nil {
			t.Fatal(err)
		}
		verifierEcritures(t, ctx, s.db, 0)
	})
}
