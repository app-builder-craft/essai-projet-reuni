package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"flag"
	"maps"
	"os"
	"slices"
	"time"
)

type donnees struct {
	Clients []string
	Droits  map[string]struct {
		Actions []string
	}
	Personnes []compteEssai
	Creneaux  []struct {
		Creneau string
		Client  string
		Debut   float64
	}
	DebutProcheMinutes float64
}

type preparation struct {
	Instant time.Time            `json:"instant"`
	Debuts  map[string]time.Time `json:"debuts"`
}

func preparerStudio(ctx context.Context, db *sql.DB, args []string) (any, error) {
	options := flag.NewFlagSet("preparer", flag.ContinueOnError)
	proche := options.Bool("proche", false, "rapproche les créneaux nord-proche et sud-proche")
	fichier := options.String("donnees", "attentes/donnees.json", "données fictives")
	if err := options.Parse(args); err != nil {
		return nil, err
	}
	if options.NArg() != 0 {
		return nil, errors.New("usage : banc preparer [--proche]")
	}
	contenu, err := os.ReadFile(*fichier)
	if err != nil {
		return nil, err
	}
	var d donnees
	if err := json.Unmarshal(contenu, &d); err != nil {
		return nil, err
	}

	var resultat preparation
	err = preparerEssai(ctx, db, d.Clients, slices.Sorted(maps.Keys(d.Droits)), d.Personnes,
		[]string{"creneaux", "reservations", "traces"}, func(tx *sql.Tx) error {
			for profil, droit := range d.Droits {
				if slices.Contains(droit.Actions, droitReserver) {
					if _, err := tx.ExecContext(ctx, "UPDATE profils SET reserver = true WHERE identifiant = $1", profil); err != nil {
						return err
					}
				}
			}
			resultat = preparation{Instant: time.Now().UTC().Truncate(time.Microsecond), Debuts: map[string]time.Time{}}
			for _, c := range d.Creneaux {
				decalage := c.Debut
				if *proche && (c.Creneau == "nord-proche" || c.Creneau == "sud-proche") {
					decalage = d.DebutProcheMinutes
				}
				debut := resultat.Instant.Add(time.Duration(decalage * float64(time.Minute)))
				if _, err := tx.ExecContext(ctx, "INSERT INTO creneaux VALUES ($1, $2, $3)", c.Client, c.Creneau, debut); err != nil {
					return err
				}
				resultat.Debuts[c.Creneau] = debut
			}
			return nil
		})
	return resultat, err
}
