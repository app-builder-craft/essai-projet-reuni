package main

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
)

type Entree struct {
	Identifiant string `json:"identifiant" minLength:"1"`
	MotDePasse  string `json:"mot_de_passe" minLength:"1"`
}

type Personne struct {
	Identifiant string `json:"identifiant" minLength:"1"`
}

type EntreeMenu struct {
	Titre   string   `json:"titre"`
	Chemin  string   `json:"chemin"`
	Actions []string `json:"actions" nullable:"false"`
}

type Session struct {
	Jeton string `json:"jeton" minLength:"1"`
	ProjectionSession
}

type ProjectionSession struct {
	Personne Personne     `json:"personne"`
	Menu     []EntreeMenu `json:"menu" nullable:"false"`
	Chemins  []string     `json:"chemins" nullable:"false"`
}

var erreurNul = errors.New("caractère nul dans le JSON")

func decoderCorps(data []byte, cible any) error {
	if bytes.IndexByte(data, 0) >= 0 {
		return erreurNul
	}
	if bytes.Contains(data, []byte(`\u0000`)) {
		d := jsontext.NewDecoder(bytes.NewReader(data), jsontext.AllowDuplicateNames(true), jsontext.AllowInvalidUTF8(true))
		for jeton, err := d.ReadToken(); err == nil; jeton, err = d.ReadToken() {
			if jeton.Kind() == '"' && strings.ContainsRune(jeton.String(), 0) {
				return erreurNul
			}
		}
	}
	return huma.DefaultJSONFormat.Unmarshal(data, cible)
}

func refus(err error) error {
	if m, ok := errors.AsType[motif](err); ok {
		p := m.probleme(m.statut)
		if m == identification {
			return huma.ErrorWithHeaders(p, http.Header{"WWW-Authenticate": {"Bearer"}})
		}
		return p
	}
	if _, ok := errors.AsType[Probleme](err); ok {
		return err
	}
	log.Print(err)
	return interne.probleme(interne.statut)
}

type cleActeur struct{}
type cleAgent struct{}

func personneConnectee(ctx context.Context) acteur {
	return ctx.Value(cleActeur{}).(acteur)
}

func droitOperation(op *huma.Operation) string {
	for cle := range op.Metadata {
		if cle != "droit" {
			panic("métadonnée inconnue pour " + op.OperationID + " : " + cle)
		}
	}
	if valeur, existe := op.Metadata["droit"]; existe {
		droit, ok := valeur.(string)
		if !ok || droit == "" || publique(op) || projet.droits == nil {
			panic("droit invalide pour " + op.OperationID)
		}
		return droit
	}
	return ""
}

func publique(op *huma.Operation) bool {
	return op.Security != nil && len(op.Security) == 0
}

func (s service) autoriser(api huma.API, ctx huma.Context, suivant func(huma.Context)) {
	op := ctx.Operation()
	requete, annuler := context.WithTimeout(ctx.Context(), 12*time.Second)
	defer annuler()
	if op.OperationID != operationSignal {
		ctx = huma.WithContext(ctx, requete)
	}
	if projet.menuDecrit != nil {
		ctx = huma.WithValue(ctx, cleAgent{}, ctx.Header("User-Agent"))
	}
	var autorisations []string
	ctx.EachHeader(func(nom, valeur string) {
		if strings.EqualFold(nom, "Authorization") {
			autorisations = append(autorisations, valeur)
		}
	})
	if len(autorisations) <= 1 && publique(op) {
		suivant(ctx)
		return
	}

	err := error(identification)
	var a acteur
	if len(autorisations) == 1 {
		champs := strings.Fields(autorisations[0])
		if len(champs) == 2 && strings.EqualFold(champs[0], "Bearer") {
			a, err = identifier(requete, s.db, empreinte(champs[1]))
		}
	}
	if err == nil {
		err = verifierDroit(requete, s.db, a, droitOperation(op))
	}
	switch err {
	case nil:
		suivant(huma.WithValue(ctx, cleActeur{}, a))
	case identification:
		ctx.SetHeader("WWW-Authenticate", "Bearer")
		huma.WriteErr(api, ctx, http.StatusUnauthorized, "")
	case interdit:
		huma.WriteErr(api, ctx, http.StatusForbidden, "")
	default:
		log.Print(err)
		huma.WriteErr(api, ctx, http.StatusInternalServerError, "")
	}
}

func apiService(routeur *http.ServeMux, s service) huma.API {
	api := humago.New(routeur, configurationContrat())
	routeur.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		huma.WriteErr(api, humago.NewContext(nil, r, w), http.StatusNotFound, "")
	})
	api.UseMiddleware(func(ctx huma.Context, suivant func(huma.Context)) {
		s.autoriser(api, ctx, suivant)
	})

	huma.Register(api, huma.Operation{
		Method: http.MethodPost, Path: "/sessions", OperationID: "entrer",
		Description: "Ouvre une session personnelle pour une heure par défaut, sans prolongation. Cinq échecs en une minute limitent la tentative suivante du même identifiant.",
		Security:    []map[string][]string{},
		Errors:      []int{401, 429},
		Responses: map[string]*huma.Response{
			"200": {Description: "Session personnelle avec les seules actions permises."},
		},
	}, func(ctx context.Context, in *struct{ Body Entree }) (*struct{ Body Session }, error) {
		session, err := s.connecter(ctx, in.Body)
		if err != nil {
			return nil, refus(err)
		}
		return &struct{ Body Session }{session}, nil
	})

	huma.Register(api, huma.Operation{
		Method: http.MethodDelete, Path: "/sessions", OperationID: "sortir",
		Description: "Révoque uniquement la session présentée.",
		Responses: map[string]*huma.Response{
			"204": {Description: "Session révoquée, corps vide."},
		},
	}, func(ctx context.Context, _ *struct{}) (*struct{}, error) {
		if err := s.revoquer(ctx, personneConnectee(ctx)); err != nil {
			return nil, refus(err)
		}
		return &struct{}{}, nil
	})

	s.inscrireRelecture(api)
	s.inscrireSignal(api)

	if projet.operations != nil {
		projet.operations(api, s.db)
	}
	decrireSchemas(api.OpenAPI())
	return api
}
