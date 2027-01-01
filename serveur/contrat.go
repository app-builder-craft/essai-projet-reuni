package main

import (
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/danielgtaylor/huma/v2"
)

const mediaProbleme = "application/problem+json"

type Probleme struct {
	Type   string `json:"type"`
	Titre  string `json:"title"`
	Statut int    `json:"status"`
}

func (p Probleme) Error() string             { return p.Titre }
func (p Probleme) GetStatus() int            { return p.Statut }
func (p Probleme) ContentType(string) string { return mediaProbleme }

type motif struct {
	code, titre string
	statut      int
	description string
}

func (m motif) Error() string { return m.titre }

func (m motif) probleme(statut int) Probleme {
	return Probleme{projet.prefixe + ":" + m.code, m.titre, statut}
}

var (
	identification = motif{"identification", "Identification requise", 401, "Identifiants incorrects ou session absente, inconnue, expirée ou révoquée"}
	interdit       = motif{"interdit", "Action interdite", 403, "Droit requis pour cette action absent"}
	invalide       = motif{code: "invalide", titre: "Demande invalide"}
	limite         = motif{"trop-de-tentatives", "Trop de tentatives", 429, "Limite de connexion atteinte pour cet identifiant"}
	interne        = motif{"erreur-interne", "Erreur interne", 500, "Erreur interne"}
)

func init() {
	projet = definir()
	huma.ValidateStrictCasing = true
	huma.NewError = func(statut int, _ string, details ...error) huma.StatusError {
		for _, err := range details {
			// Huma rapporte les erreurs de décodage sous forme de détails HTTP 400.
			if d, ok := err.(*huma.ErrorDetail); ok && d.Location == "body" && d.Message == erreurNul.Error() {
				return invalide.probleme(http.StatusUnprocessableEntity)
			}
		}
		for _, m := range []motif{identification, interdit, interne} {
			if m.statut == statut {
				return m.probleme(statut)
			}
		}
		// Huma peut inclure le corps rejeté dans ses détails.
		return invalide.probleme(statut)
	}
}

func configurationContrat() huma.Config {
	cfg := huma.DefaultConfig(projet.nom, "0.1.0")
	cfg.OpenAPIPath, cfg.DocsPath, cfg.SchemasPath = "", "", ""
	cfg.CreateHooks = nil
	cfg.OpenAPI.OpenAPI = "3.1.1"
	cfg.Info.Description = projet.description
	cfg.Servers = []*huma.Server{&projet.serveur}
	format := huma.DefaultJSONFormat
	format.Unmarshal = decoderCorps
	cfg.Formats = map[string]huma.Format{"application/json": format, "json": format}
	cfg.Security = []map[string][]string{{"Jeton": {}}}
	cfg.Components.SecuritySchemes = map[string]*huma.SecurityScheme{
		"Jeton": {Type: "http", Scheme: "bearer", Description: "Jeton individuel opaque obtenu par entrer."},
	}
	cfg.OnAddOperation = []huma.AddOpFunc{decrireReponses}
	return cfg
}

func motifsDeclares() []motif {
	return append([]motif{identification, interdit, invalide, limite, interne}, projet.motifs...)
}

func decrireReponses(_ *huma.OpenAPI, op *huma.Operation) {
	// Huma ajoute « default » sans refus déclaré. Un écran ne sait lire que des statuts exacts.
	delete(op.Responses, "default")
	if op.OperationID == operationRelecture {
		for _, nom := range []string{"ETag", "Cache-Control"} {
			op.Responses["200"].Headers[nom].Required = true
		}
	}
	invalides := map[int]string{
		400: "Corps absent ou illisible", 408: "Délai de lecture du corps dépassé",
		413: "Corps trop volumineux", 415: "Type de contenu non pris en charge",
		422: "Corps non conforme ou contenant des champs superflus",
	}
	parStatut := map[int][]string{}
	for _, m := range motifsDeclares() {
		if m.description != "" {
			parStatut[m.statut] = append(parStatut[m.statut], m.description+" ("+m.probleme(m.statut).Type+")")
		}
	}
	for statut, description := range invalides {
		parStatut[statut] = append([]string{description + " (" + invalide.probleme(statut).Type + ")"}, parStatut[statut]...)
	}

	necessaires := []int{500}
	if !publique(op) {
		necessaires = append(necessaires, 401)
	}
	if droit := droitOperation(op); droit != "" {
		nom := droit
		for _, rubrique := range projet.menu {
			if slices.Contains(rubrique.actions, droit) {
				nom = rubrique.chemin + "#" + droit
				break
			}
		}
		op.Security = []map[string][]string{{"Jeton": {nom}}}
		necessaires = append(necessaires, 403)
	}
	if op.RequestBody != nil {
		necessaires = append(necessaires, 400, 408, 413, 415, 422)
	}
	for _, statut := range necessaires {
		cle := strconv.Itoa(statut)
		if op.Responses[cle] == nil {
			op.Responses[cle] = &huma.Response{
				Content: map[string]*huma.MediaType{mediaProbleme: {Schema: &huma.Schema{Ref: "#/components/schemas/Probleme"}}},
			}
		}
	}
	for statut, parties := range parStatut {
		if r := op.Responses[strconv.Itoa(statut)]; r != nil && (r.Description == "" || r.Description == http.StatusText(statut)) {
			r.Description = strings.Join(parties, " ou ") + "."
		}
	}
	if r := op.Responses["401"]; r != nil {
		r.Headers = map[string]*huma.Param{
			"WWW-Authenticate": {Description: "Schéma Bearer.", Required: true, Schema: &huma.Schema{Type: "string"}},
		}
	}
	if r := op.Responses["429"]; r != nil {
		r.Headers = map[string]*huma.Param{
			"Retry-After": {Description: "Nombre de secondes avant une nouvelle tentative.", Required: true, Schema: &huma.Schema{Type: "integer"}},
		}
	}
}

func decrireSchemas(doc *huma.OpenAPI) {
	schemas := doc.Components.Schemas.Map()
	types := schemas["Probleme"].Properties["type"]
	for _, m := range motifsDeclares() {
		types.Enum = append(types.Enum, m.probleme(m.statut).Type)
	}

	for _, m := range []motif{tropDeFlux, signalIndisponible} {
		ajouterEnum(schemas["ProblemeSignal"].Properties["type"], m.probleme(m.statut).Type)
	}

	entree := schemas["EntreeMenu"].Properties
	minimum, maximum, maxActions := 0, len(projet.menu), 0
	for _, r := range projet.menu {
		if r.droit == "" {
			minimum++
		}
		ajouterEnum(entree["titre"], r.titre)
		ajouterEnum(entree["chemin"], r.chemin)
		maxActions = max(maxActions, len(r.actions))
		for _, action := range r.actions {
			ajouterEnum(entree["actions"].Items, action)
		}
	}
	if projet.pagesDecrites > 0 {
		maximum += projet.pagesDecrites
		entree["titre"].Enum, entree["chemin"].Enum = nil, nil
	}
	for _, nom := range []string{"Session", "ProjectionSession"} {
		menu, chemins := schemas[nom].Properties["menu"], schemas[nom].Properties["chemins"]
		menu.MinItems, menu.MaxItems = &minimum, &maximum
		chemins.MinItems, chemins.MaxItems = &minimum, &maximum
		chemins.Items.Enum = entree["chemin"].Enum
	}
	entree["actions"].MaxItems = &maxActions
}

func ajouterEnum(schema *huma.Schema, valeur string) {
	if !slices.Contains(schema.Enum, any(valeur)) {
		schema.Enum = append(schema.Enum, valeur)
	}
}
