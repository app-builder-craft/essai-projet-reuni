package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image/png"
	"mime"
	"net/http"
	"os"
	"reflect"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
)

const mediaPage = "application/a2ui+json"
const mediaDivkit = "application/json"

var formatPage = motif{"invalide", "Format de page indisponible", 406, "Aucune variante compatible"}

type documentPage []map[string]json.RawMessage
type variantePage struct {
	Surface, Client, Titre, Format string
	Depuis                         int64
	Droit                          bool
	Messages                       documentPage
	Divkit                         *carteDivkit
	Images                         map[string][]byte
}

func (v variantePage) geste() bool { return v.Surface == "reservation" && v.Droit }

func pagesPubliees() map[string]variantePage {
	fichier := os.Getenv("PAGES_PUBLIEES")
	if fichier == "" {
		fichier = "pages/publie.json"
	}
	octets, err := os.ReadFile(fichier)
	if err != nil {
		return nil
	}
	var pages map[string]variantePage
	if json.Unmarshal(octets, &pages) != nil {
		return nil
	}
	return pages
}

var produitMobile = regexp.MustCompile("^[!#$%&'*+.^_`|~0-9A-Za-z-]+/([0-9]+)(?:[ \t]|$)")

// Seul le premier produit annonce la version. Les droits se vérifient séparément.
func versionMobile(agent string) int64 {
	produit := produitMobile.FindStringSubmatch(agent)
	if produit == nil {
		return 0
	}
	version, err := strconv.ParseInt(produit[1], 10, 32)
	if err != nil {
		return 0
	}
	return version
}

var pageIntrouvable = motif{"introuvable", "Page introuvable", http.StatusNotFound, "Page absente ou hors client"}

func variante(pages map[string]variantePage, nom, client string, version int64, droit bool) (variantePage, error) {
	var choix variantePage
	err := error(pageIntrouvable)
	for _, page := range pages {
		if page.Surface != nom || page.Client != client {
			continue
		}
		if page.Droit && !droit {
			if err == pageIntrouvable {
				err = interdit
			}
			continue
		}
		err = formatPage
		if page.Depuis <= version && (page.Depuis > choix.Depuis ||
			(page.Depuis == choix.Depuis && page.Droit)) {
			choix = page
		}
	}
	if choix.Depuis == 0 {
		return choix, err
	}
	return choix, nil
}

func menuPages(agent, client string, droits []string) []EntreeMenu {
	version := versionMobile(agent)
	if version == 0 {
		return nil
	}
	pages := pagesPubliees()
	droit := slices.Contains(droits, droitReserver)
	surfaces := map[string]bool{}
	var menu []EntreeMenu
	for _, page := range pages {
		nom := page.Surface
		if surfaces[nom] {
			continue
		}
		surfaces[nom] = true
		if choix, err := variante(pages, nom, client, version, droit); err == nil {
			actions := []string{}
			if choix.geste() {
				actions = append(actions, droitReserver)
			}
			titre := choix.Titre
			if titre == "" {
				titre = nom // Publication antérieure à l’arrivée des titres.
			}
			menu = append(menu, EntreeMenu{titre, "/" + nom, actions})
		}
	}
	slices.SortFunc(menu, func(a, b EntreeMenu) int { return strings.Compare(a.Chemin, b.Chemin) })
	return menu
}

// Le joker suffit pour A2UI historique. DivKit exige un média annoncé explicitement.
func qualitePage(accept, attendu string, explicite bool) float64 {
	if accept == "" && !explicite {
		return 1
	}
	meilleur, qualite := -1, 0.0
	for _, choix := range strings.Split(accept, ",") {
		media, params, err := mime.ParseMediaType(strings.TrimSpace(choix))
		if err != nil {
			continue
		}
		rang := slices.Index([]string{"*/*", "application/*", attendu}, media)
		if rang < 0 || (explicite && rang != 2) {
			continue
		}
		q := 1.0
		if valeur, ok := params["q"]; ok {
			q, err = strconv.ParseFloat(valeur, 64)
			delete(params, "q")
			if err != nil || !(q >= 0 && q <= 1) {
				continue
			}
		}
		if len(params) == 0 && (rang > meilleur || (rang == meilleur && q < qualite)) {
			meilleur, qualite = rang, q
		}
	}
	return qualite
}

func (v variantePage) media(accept string) string {
	a2ui := qualitePage(accept, mediaPage, false)
	if v.Format == "divkit" && v.Divkit != nil {
		divkit := qualitePage(accept, mediaDivkit, true)
		if divkit > 0 && divkit >= a2ui {
			return mediaDivkit
		}
	}
	if a2ui > 0 {
		return mediaPage
	}
	return ""
}

type carteDivkit struct {
	LogID     string            `json:"log_id"`
	States    []json.RawMessage `json:"states"`
	Variables []variableDivkit  `json:"variables,omitempty"`
}

type variableDivkit struct {
	Type  string `json:"type"`
	Name  string `json:"name"`
	Value string `json:"value"`
}

type lirePage struct {
	Page string `path:"page"`
}
type entetesPage struct{}

func tous(ctx huma.Context, nom string) string {
	var valeurs []string
	ctx.EachHeader(func(cle, valeur string) {
		if strings.EqualFold(cle, nom) {
			valeurs = append(valeurs, valeur)
		}
	})
	return strings.Join(valeurs, ",")
}

type messageGeste struct {
	Version string     `json:"version" enum:"v0.9"`
	Action  actionPage `json:"action"`
}
type actionPage struct {
	Nom      string    `json:"name"`
	Surface  string    `json:"surfaceId"`
	Source   string    `json:"sourceComponentId"`
	Instant  time.Time `json:"timestamp"`
	Contexte Demande   `json:"context"`
}
type messagesChamp []string

func (messagesChamp) Schema(huma.Registry) *huma.Schema {
	return &huma.Schema{Type: huma.TypeArray, Items: &huma.Schema{Type: huma.TypeString}}
}

type erreurGeste struct {
	Probleme
	Champs map[string]messagesChamp `json:"errors" required:"true" nullable:"false"`
}

func invaliderGeste(pointeur, message string) erreurGeste {
	return erreurGeste{invalide.probleme(422), map[string]messagesChamp{pointeur: {message}}}
}

func (s studio) ouvrirPage(ctx context.Context, nom string, geste bool) (variantePage, string, error) {
	a := personneConnectee(ctx)
	entetes := ctx.Value(entetesPage{}).(huma.Context)
	droits, err := droitsStudio(ctx, s.db, a.identifiant)
	if err != nil {
		return variantePage{}, "", err
	}
	droit := slices.Contains(droits, droitReserver)
	page, err := variante(pagesPubliees(), nom, a.client, versionMobile(entetes.Header("User-Agent")), droit)
	if err != nil {
		return variantePage{}, "", err
	}
	if geste && !page.geste() {
		return variantePage{}, "", interdit
	}
	media := page.media(tous(entetes, "Accept"))
	if media == "" {
		return variantePage{}, "", formatPage
	}
	return page, media, nil
}

func (s studio) afficherPage(ctx context.Context, page variantePage, media string, confirmation *Reservation) (*huma.StreamResponse, error) {
	if page.geste() {
		if confirmation == nil {
			creneaux, err := s.lister(ctx, personneConnectee(ctx))
			if err != nil {
				return nil, refus(err)
			}
			confirmation = &Reservation{Etat: "Aucun créneau"}
			if len(creneaux) > 0 {
				confirmation = &Reservation{creneaux[0].Reference, creneaux[0].Etat}
			}
		}
		if media == mediaDivkit {
			for i, variable := range page.Divkit.Variables {
				switch variable.Name {
				case "creneau":
					page.Divkit.Variables[i].Value = confirmation.Reference
				case "etat":
					page.Divkit.Variables[i].Value = confirmation.Etat
				}
			}
		} else if err := completerA2ui(page.Messages, confirmation); err != nil {
			return nil, refus(err)
		}
	}
	return &huma.StreamResponse{Body: func(ctx huma.Context) {
		ctx.SetHeader("Content-Type", media)
		ctx.SetHeader("Cache-Control", "private, no-store")
		ctx.SetHeader("Vary", "Accept, User-Agent")
		ctx.SetStatus(200)
		if media == mediaDivkit {
			_ = json.NewEncoder(ctx.BodyWriter()).Encode(page.Divkit)
		} else {
			_ = json.NewEncoder(ctx.BodyWriter()).Encode(page.Messages)
		}
	}}, nil
}

func completerA2ui(page documentPage, confirmation *Reservation) error {
	for _, message := range page {
		if modele, ok := message["updateDataModel"]; ok {
			var miseAJour struct {
				Surface string                     `json:"surfaceId"`
				Path    string                     `json:"path"`
				Valeurs map[string]json.RawMessage `json:"value"`
			}
			if err := json.Unmarshal(modele, &miseAJour); err != nil {
				return err
			}
			if miseAJour.Valeurs == nil {
				return errors.New("modèle de page absent")
			}
			miseAJour.Valeurs["creneau"], _ = json.Marshal(confirmation.Reference)
			miseAJour.Valeurs["etat"], _ = json.Marshal(confirmation.Etat)
			message["updateDataModel"], _ = json.Marshal(miseAJour)
			break
		}
	}
	return nil
}

const mediaImagePage = "image/png"

func imagePageValide(octets []byte) bool {
	if len(octets) > 256*1024 {
		return false
	}
	taille, err := png.DecodeConfig(bytes.NewReader(octets))
	return err == nil && taille.Width > 0 && taille.Width <= 2048 &&
		taille.Height > 0 && taille.Height <= 2048 && taille.Width*taille.Height <= 2097152
}

func (s studio) imagePage(ctx context.Context, in *struct {
	Image string `path:"image"`
}) (*huma.StreamResponse, error) {
	a := personneConnectee(ctx)
	version := versionMobile(ctx.Value(entetesPage{}).(huma.Context).Header("User-Agent"))
	if version == 0 {
		return nil, refus(introuvable)
	}
	droits, err := droitsStudio(ctx, s.db, a.identifiant)
	if err != nil {
		return nil, refus(err)
	}
	droit := slices.Contains(droits, droitReserver)
	pages := pagesPubliees()
	for _, page := range pages {
		choisie, err := variante(pages, page.Surface, a.client, version, droit)
		if err != nil {
			continue
		}
		octets := choisie.Images[in.Image]
		if !imagePageValide(octets) {
			continue
		}
		return &huma.StreamResponse{Body: func(ctx huma.Context) {
			ctx.SetHeader("Content-Type", mediaImagePage)
			ctx.SetHeader("Cache-Control", "private, no-store")
			ctx.SetHeader("X-Content-Type-Options", "nosniff")
			ctx.SetStatus(200)
			_, _ = ctx.BodyWriter().Write(octets)
		}}, nil
	}
	return nil, refus(introuvable)
}

func (s studio) pages(api huma.API) {
	registre := api.OpenAPI().Components.Schemas
	carte := &huma.Schema{
		Type: "object", Required: []string{"log_id", "states"},
		Properties: map[string]*huma.Schema{
			"log_id":    {Type: "string"},
			"states":    {Type: "array", Items: &huma.Schema{Type: "object"}},
			"variables": registre.Schema(reflect.TypeFor[[]variableDivkit](), true, ""),
		},
	}
	intro := func(id, chemin, methode string) huma.Operation {
		return huma.Operation{Method: methode, Path: chemin, OperationID: id, DefaultStatus: 200, Middlewares: huma.Middlewares{func(ctx huma.Context, suite func(huma.Context)) { suite(huma.WithValue(ctx, entetesPage{}, ctx)) }},
			Errors: []int{403, 404, 406}, Responses: map[string]*huma.Response{"200": {
				Description: "Page A2UI ou DivKit", Content: map[string]*huma.MediaType{
					mediaPage:   {Schema: &huma.Schema{Type: "array", Items: &huma.Schema{Type: "object"}}},
					mediaDivkit: {Schema: carte},
				},
			}},
		}
	}
	ressource := intro("image-page", "/pages/images/{image}", "GET")
	ressource.Errors = []int{404}
	ressource.Responses["200"] = &huma.Response{Description: "Image PNG de la page", Content: map[string]*huma.MediaType{
		mediaImagePage: {Schema: &huma.Schema{Type: "string", Format: "binary"}},
	}}
	huma.Register(api, ressource, s.imagePage)
	huma.Register(api, intro("lire-page", "/pages/{page}", "GET"), func(ctx context.Context, in *lirePage) (*huma.StreamResponse, error) {
		page, representation, err := s.ouvrirPage(ctx, in.Page, false)
		if err != nil {
			return nil, refus(err)
		}
		return s.afficherPage(ctx, page, representation, nil)
	})
	op := intro("agir-page", "/pages/{page}/actions", "POST")
	op.MaxBodyBytes = 16 * 1024
	op.RequestBody = &huma.RequestBody{Required: true, Content: map[string]*huma.MediaType{mediaPage: {}}}
	huma.Register(api, op, func(ctx context.Context, in *struct {
		Page    string `path:"page"`
		RawBody []byte `contentType:"application/a2ui+json"`
	}) (*huma.StreamResponse, error) {
		page, representation, err := s.ouvrirPage(ctx, in.Page, true)
		if err != nil {
			return nil, refus(err)
		}
		media, _, err := mime.ParseMediaType(tous(ctx.Value(entetesPage{}).(huma.Context), "Content-Type"))
		if err != nil || media != mediaPage {
			return nil, invalide.probleme(415)
		}
		creneau, pointeur := lireGeste(registre, in.RawBody)
		if pointeur != "" {
			return nil, invaliderGeste(pointeur, "Valeur non valide.")
		}
		switch err := s.reserver(ctx, personneConnectee(ctx), creneau); err {
		case nil:
		case introuvable:
			return nil, invaliderGeste("/creneau", "Ce créneau n'existe pas.")
		case creneauOccupe:
			return nil, invaliderGeste("/creneau", "Ce créneau est déjà pris.")
		case commence:
			return nil, invaliderGeste("/creneau", "Ce créneau a commencé.")
		default:
			return nil, refus(err)
		}
		return s.afficherPage(ctx, page, representation, &Reservation{creneau, aMoi})
	})
	// Huma installe d’abord ses formes génériques pour le corps brut et les refus.
	op.RequestBody.Content[mediaPage].Schema = registre.Schema(reflect.TypeFor[messageGeste](), true, "")
	op.Responses["422"] = &huma.Response{Description: "Geste invalide avec pointeurs", Content: map[string]*huma.MediaType{mediaProbleme: {Schema: registre.Schema(reflect.TypeFor[erreurGeste](), true, "")}}}
}

func lireGeste(registre huma.Registry, octets []byte) (string, string) {
	var corps map[string]any
	if decoderCorps(octets, &corps) != nil {
		return "", "/action"
	}
	action, _ := corps["action"].(map[string]any)
	instant, _ := action["timestamp"].(string)
	if _, err := time.Parse(time.RFC3339, instant); err != nil || len(corps) != 2 ||
		len(action) != 5 || corps["version"] != "v0.9" {
		return "", "/action"
	}
	switch {
	case action["name"] != droitReserver:
		return "", "/action/name"
	case action["surfaceId"] != "reservation":
		return "", "/action/surfaceId"
	case action["sourceComponentId"] != "envoyer":
		return "", "/action/sourceComponentId"
	}
	contexte, _ := action["context"].(map[string]any)
	for cle := range contexte {
		if cle != "creneau" {
			return "", "/action/context"
		}
	}
	// Le geste et l'opération directe utilisent le même schéma métier.
	schema := registre.Schema(reflect.TypeFor[Demande](), true, "")
	resultat := &huma.ValidateResult{}
	huma.Validate(registre, schema, huma.NewPathBuffer(nil, 0), huma.ModeWriteToServer, contexte, resultat)
	if len(resultat.Errors) > 0 {
		return "", "/creneau"
	}
	return contexte["creneau"].(string), ""
}
