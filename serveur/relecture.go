package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
)

const projectionPrivee = "private, no-store"
const operationRelecture = "relireSession"
const operationSignal = "signalSession"

type demandeRelecture struct {
	Validateurs string `header:"If-None-Match" doc:"Validateur conservé avec la projection de ce jeton."`
}

func (d *demandeRelecture) Resolve(ctx huma.Context) []error {
	var lignes []string
	ctx.EachHeader(func(nom, valeur string) {
		if strings.EqualFold(nom, "If-None-Match") {
			lignes = append(lignes, valeur)
		}
	})
	d.Validateurs = strings.Join(lignes, ",")
	return nil
}

type reponseRelecture struct {
	Status       int
	ETag         string `header:"ETag"`
	CacheControl string `header:"Cache-Control"`
	Body         ProjectionSession
}

func (s service) inscrireRelecture(api huma.API) {
	huma.Register(api, huma.Operation{
		Method: http.MethodGet, Path: "/sessions", OperationID: operationRelecture,
		Description: "Relit la personne, son menu et ses chemins avec les droits courants, sans jeton ni prolongation.",
		Extensions: map[string]any{
			"x-session-refresh": map[string]any{"pollIntervalSeconds": 5, "signalOperationId": operationSignal},
		},
		Responses: map[string]*huma.Response{
			"200": {Description: "Projection courante de la session."},
			"304": {
				Description: "Projection inchangée, corps vide.",
				Headers: map[string]*huma.Param{
					"ETag":          {Required: true, Schema: &huma.Schema{Type: "string"}},
					"Cache-Control": {Required: true, Schema: &huma.Schema{Type: "string"}},
				},
			},
		},
	}, func(ctx context.Context, in *demandeRelecture) (*reponseRelecture, error) {
		projection, err := s.relire(ctx, personneConnectee(ctx))
		if err != nil {
			return nil, refus(err)
		}
		octets, err := json.Marshal(projection)
		if err != nil {
			return nil, refus(err)
		}
		etiquette := fmt.Sprintf(`W/"%x"`, empreinte(string(octets)))
		statut := http.StatusOK
		if correspond(in.Validateurs, etiquette) {
			statut = http.StatusNotModified
		}
		return &reponseRelecture{statut, etiquette, projectionPrivee, projection}, nil
	})
}

// If-None-Match compare les étiquettes sans leur préfixe W/. Une virgule peut
// appartenir à la valeur entre guillemets.
func correspond(liste, etiquette string) bool {
	if strings.TrimSpace(liste) == "*" {
		return true
	}
	for {
		valeur := strings.TrimPrefix(strings.TrimLeft(liste, " \t,"), "W/")
		if !strings.HasPrefix(valeur, `"`) {
			return false
		}
		opaque, suite, ferme := strings.Cut(valeur[1:], `"`)
		suite = strings.TrimLeft(suite, " \t")
		if !ferme || (suite != "" && suite[0] != ',') {
			return false
		}
		if `"`+opaque+`"` == strings.TrimPrefix(etiquette, "W/") {
			return true
		}
		liste = suite
	}
}
