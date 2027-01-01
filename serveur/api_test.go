package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
)

func TestRefusHTTP(t *testing.T) {
	mux := http.NewServeMux()
	api := apiService(mux, service{})
	huma.Register(api, huma.Operation{Method: "POST", Path: "/exemple", OperationID: "exemple"},
		func(context.Context, *struct{ Body Entree }) (*struct{}, error) {
			t.Fatal("opération exécutée sans session")
			return nil, nil
		})

	for _, cas := range []struct {
		nom, methode, chemin, corps string
		statut                      int
		motif                       motif
	}{
		{"opération sans déclaration d’accès", "POST", "/exemple", "{", 401, identification},
		{"corps mal formé", "POST", "/sessions", "{", 400, invalide},
		{"champ inconnu", "POST", "/sessions", `{"identifiant":"demo","mot_de_passe":"EXEMPLE-demo","autre":true}`, 422, invalide},
		{"corps fragmenté hors limite", "POST", "/sessions", strings.Repeat(" ", 1024*1024+1), 413, invalide},
		{"opération inconnue", "GET", "/inconnue", "", 404, invalide},
	} {
		t.Run(cas.nom, func(t *testing.T) {
			requete := httptest.NewRequest(cas.methode, cas.chemin, strings.NewReader(cas.corps))
			requete.ContentLength = -1
			requete.Header.Set("Content-Type", "application/json")
			sortie := httptest.NewRecorder()
			mux.ServeHTTP(sortie, requete)
			var p Probleme
			if err := json.Unmarshal(sortie.Body.Bytes(), &p); err != nil {
				t.Fatal(err)
			}
			if sortie.Code != cas.statut || sortie.Header().Get("Content-Type") != mediaProbleme || p != cas.motif.probleme(cas.statut) {
				t.Fatalf("HTTP %d, en-têtes %v, corps %s", sortie.Code, sortie.Header(), sortie.Body)
			}
			if cas.statut == 401 && sortie.Header().Get("WWW-Authenticate") != "Bearer" {
				t.Fatal("en-tête WWW-Authenticate absent")
			}
		})
	}
}
