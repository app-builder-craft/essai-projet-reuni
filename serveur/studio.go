package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

const aMoi = "réservé par moi"

type studio struct {
	db *sql.DB
}

func (s studio) lister(ctx context.Context, a acteur) ([]Creneau, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT c.creneau, c.debut, CASE
			WHEN r.id IS NULL THEN 'libre'
			WHEN r.personne = $2 THEN 'réservé par moi'
			ELSE 'réservé' END
		FROM creneaux c
		LEFT JOIN reservations r USING (client, creneau)
		WHERE c.client = $1 AND c.debut > statement_timestamp()
		ORDER BY c.debut, c.creneau`, a.client, a.identifiant)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	liste := []Creneau{}
	for rows.Next() {
		var c Creneau
		if err := rows.Scan(&c.Reference, &c.Debut, &c.Etat); err != nil {
			return nil, err
		}
		c.Debut = c.Debut.UTC()
		liste = append(liste, c)
	}
	return liste, rows.Err()
}

func decisionReservation(titulaire, personne string, debut, maintenant time.Time) error {
	if titulaire == personne {
		return nil
	}
	if !debut.After(maintenant) {
		return commence
	}
	if titulaire != "" {
		return creneauOccupe
	}
	return creneauOccupe
}

func (s studio) reserver(ctx context.Context, a acteur, reference string) error {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Le lecteur des réservations prend son instantané après acquisition du verrou.
	var debut time.Time
	err = tx.QueryRowContext(ctx, `
		SELECT debut FROM creneaux WHERE client = $1 AND creneau = $2
		FOR NO KEY UPDATE`, a.client, reference).Scan(&debut)
	if errors.Is(err, sql.ErrNoRows) {
		return introuvable
	}
	if err != nil {
		return err
	}

	if err := relireAcces(ctx, tx, a, droitReserver); err != nil {
		return err
	}

	// Une seule horloge décide partout, celle de la base, lue après le verrou.
	var titulaire string
	var maintenant time.Time
	err = tx.QueryRowContext(ctx, `
		SELECT clock_timestamp(), coalesce((
			SELECT personne FROM reservations WHERE client = $1 AND creneau = $2), '')`,
		a.client, reference).Scan(&maintenant, &titulaire)
	if err != nil {
		return err
	}
	if err := decisionReservation(titulaire, a.identifiant, debut, maintenant); err != nil {
		return err
	}
	if titulaire == a.identifiant {
		return nil
	}

	var id int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO reservations (client, creneau, personne, date)
		VALUES ($1, $2, $3, $4) RETURNING id`, a.client, reference, a.identifiant, maintenant).Scan(&id)
	if err != nil {
		return fmt.Errorf("insertion réservation : %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO traces (reservation, client, creneau, personne, date)
		VALUES ($1, $2, $3, $4, $5)`, id, a.client, reference, a.identifiant, maintenant); err != nil {
		return fmt.Errorf("insertion trace : %w", err)
	}
	return tx.Commit()
}
