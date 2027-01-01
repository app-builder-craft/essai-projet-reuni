package main

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
)

const droitReserver = "reserver"

var (
	introuvable   = motif{"introuvable", "Créneau introuvable", http.StatusNotFound, "Créneau absent ou hors client"}
	commence      = motif{"commence", "Créneau commencé", http.StatusConflict, "Créneau dont le début est atteint"}
	creneauOccupe = motif{"occupe", "Créneau occupé", http.StatusConflict, "créneau futur déjà réservé par autrui"}
)

func droitsStudio(ctx context.Context, db lecteur, identifiant string) ([]string, error) {
	var reserver bool
	err := db.QueryRowContext(ctx, `
		SELECT f.reserver FROM profils f JOIN personnes p ON p.profil = f.identifiant
		WHERE p.identifiant = $1`, identifiant).Scan(&reserver)
	if reserver {
		return []string{droitReserver}, err
	}
	return nil, err
}

type Creneau struct {
	Reference string    `json:"creneau" minLength:"1"`
	Debut     time.Time `json:"debut"`
	Etat      string    `json:"etat" enum:"libre,réservé,réservé par moi"`
}

type listeCreneaux struct {
	Body []Creneau `nullable:"false"`
}

type Demande struct {
	Reference string `json:"creneau" minLength:"1"`
	Libelle   string `json:"libelle,omitempty" doc:"Libellé facultatif du scénario d’essai."`
}

type Reservation struct {
	Reference string `json:"creneau" minLength:"1"`
	Etat      string `json:"etat" enum:"réservé par moi"`
}

func operationsStudio(api huma.API, db *sql.DB) {
	s := studio{db: db}
	s.pages(api)
	huma.Register(api, huma.Operation{
		Method: http.MethodGet, Path: "/creneaux", OperationID: "lister",
		Description: "Liste les créneaux strictement futurs de son client dans l’ordre des débuts, y compris pour le lecteur. Ignore les paramètres de requête inconnus.",
		Responses: map[string]*huma.Response{
			"200": {Description: "Liste éventuellement vide, vue par la personne connectée."},
		},
	}, func(ctx context.Context, _ *struct{}) (*listeCreneaux, error) {
		liste, err := s.lister(ctx, personneConnectee(ctx))
		if err != nil {
			return nil, refus(err)
		}
		return &listeCreneaux{liste}, nil
	})

	huma.Register(api, huma.Operation{
		Method: http.MethodPost, Path: "/reservations", OperationID: "reserver",
		Description: "Vérifie la session, le droit actuel /studio#reserver, le corps et le client du créneau. Une reprise personnelle réussit même après le début. La réservation et sa trace sont atomiques.",
		Metadata:    map[string]any{"droit": droitReserver},
		Errors:      []int{introuvable.statut, commence.statut},
		Responses: map[string]*huma.Response{
			"200": {Description: "Même confirmation pour une réservation avec trace ou sa reprise sans écriture."},
		},
	}, func(ctx context.Context, in *struct{ Body Demande }) (*struct{ Body Reservation }, error) {
		err := s.reserver(ctx, personneConnectee(ctx), in.Body.Reference)
		if err != nil {
			return nil, refus(err)
		}
		return &struct{ Body Reservation }{Reservation{in.Body.Reference, aMoi}}, nil
	})
}
