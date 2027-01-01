package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
)

func TestCommandesReserveesAuBanc(t *testing.T) {
	t.Setenv("SERVICE_BANC", "")
	t.Setenv("PGPORT", "invalide")
	for _, args := range [][]string{{"preparer"}, {"profil", "demo", "lecteur"}} {
		if err := commande(args); err == nil || !strings.Contains(err.Error(), "réservé à ./banc") {
			t.Errorf("%s : %v", args[0], err)
		}
	}
}

func TestMetadonneeInconnue(t *testing.T) {
	api := apiService(http.NewServeMux(), service{})
	defer func() {
		if err := recover(); err == nil || !strings.Contains(fmt.Sprint(err), "droti") {
			t.Errorf("métadonnée droti acceptée : %v", err)
		}
	}()
	huma.Register(api, huma.Operation{
		Method: "POST", Path: "/sonde", OperationID: "sonde", Metadata: map[string]any{"droti": "decider"},
	}, func(context.Context, *struct{}) (*struct{}, error) { return nil, nil })
}

func TestStatutsPubliesExacts(t *testing.T) {
	for chemin, operations := range apiService(http.NewServeMux(), service{}).OpenAPI().Paths {
		for _, op := range []*huma.Operation{operations.Get, operations.Post, operations.Put, operations.Patch, operations.Delete} {
			if op != nil && op.Responses["default"] != nil {
				t.Errorf("%s %s publie une réponse sans statut exact", op.Method, chemin)
			}
		}
	}
}

func TestCorpsCommun(t *testing.T) {
	mux := http.NewServeMux()
	api := apiService(mux, service{})
	type corps struct {
		Fin string              `json:"fin"`
		Obj map[string][]string `json:"objet"`
	}
	huma.Register(api, huma.Operation{
		Method: "POST", Path: "/sonde", OperationID: "sonde", Security: []map[string][]string{},
	}, func(context.Context, *struct{ Body corps }) (*struct{}, error) { return nil, nil })
	for _, cas := range []struct {
		corps  string
		statut int
	}{
		{`{"Fin":"a","objet":{}}`, 422},
		{`{"fin":"a","Fin":"b","objet":{}}`, 422},
		{`{"fin":"a","fin":"b","objet":{}}`, 400},
		{`{"fin":"a","objet":{"\u0000":[]}}`, 422},
		{`{"fin":"a","objet":{"b":["\u0000"]}}`, 422},
		{`{"fin":"a","objet":{"b":["\\\u0000"]}}`, 422},
		{`{"fin":"a","objet":{"b":["\\u0000"]}}`, 204},
		{"{\"fin\":\"\x00\",\"objet\":{}}", 422},
	} {
		r := httptest.NewRequest("POST", "/sonde", strings.NewReader(cas.corps))
		r.Header.Set("Content-Type", "application/json; charset=utf-8")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != cas.statut || cas.statut >= 400 && !strings.Contains(w.Body.String(), invalide.probleme(cas.statut).Type) {
			t.Errorf("%q : HTTP %d %s, attendu %d", cas.corps, w.Code, w.Body, cas.statut)
		}
	}
}

func TestSessionsCorrigees(t *testing.T) {
	ctx, db, nom := baseVideTest(t)
	if err := migrer(ctx, db); err != nil {
		t.Fatal("seconde migration :", err)
	}
	// Empreinte d’EXEMPLE-demo avec un sel fictif de seize octets nuls.
	const secret = "d3064c03b4dbaa5db84d54572b156f72ad7300fc52841706f56fed1a0ec69e56"
	if _, err := db.ExecContext(ctx, `
		INSERT INTO clients VALUES ('local');
		INSERT INTO profils (identifiant) VALUES ('lecteur');
		INSERT INTO personnes VALUES ('Demo', 'local', 'lecteur', decode(repeat('00', 16), 'hex'), decode('`+secret+`', 'hex'));
		INSERT INTO sessions VALUES (sha256(convert_to('jeton-essai', 'UTF8')), 'Demo', now() + interval '1 hour');
	`); err != nil {
		t.Fatal(err)
	}
	s := service{db: db, sessionSecondes: 3600}
	mux := http.NewServeMux()
	apiService(mux, s)
	appeler := func(methode, corps string, autorisations ...string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(methode, "/sessions", strings.NewReader(corps))
		r.Header.Set("Content-Type", "application/json")
		for _, valeur := range autorisations {
			r.Header.Add("Authorization", valeur)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	for _, corps := range []string{
		`{"Identifiant":"Demo","mot_de_passe":"EXEMPLE-demo"}`,
		`{"identifiant":"Demo","mot_de_passe":"EXEMPLE-demo\u0000"}`,
	} {
		if w := appeler("POST", corps); w.Code != 422 {
			t.Errorf("entrée invalide : HTTP %d, attendu 422", w.Code)
		}
	}

	id := make([]byte, 2500)
	rand.Read(id)
	corps, err := json.Marshal(Entree{hex.EncodeToString(id), "incorrect"})
	if err != nil {
		t.Fatal(err)
	}
	if w := appeler("POST", string(corps)); w.Code != 401 {
		t.Errorf("identifiant de 5000 caractères : HTTP %d, attendu 401", w.Code)
	}

	if w := appeler("DELETE", "", "Bearer jeton-essai", "Bearer inconnu"); w.Code != 401 || w.Header().Get("WWW-Authenticate") != "Bearer" {
		t.Errorf("Authorization en double : HTTP %d, attendu 401 avec challenge", w.Code)
	}
	if w := appeler("DELETE", "", "bEaReR jeton-essai"); w.Code != 204 {
		t.Errorf("session intacte sous bEaReR : HTTP %d, attendu 204", w.Code)
	}

	w := appeler("POST", `{"identifiant":"Demo","mot_de_passe":"EXEMPLE-demo"}`)
	var session Session
	if err := json.Unmarshal(w.Body.Bytes(), &session); w.Code != 200 || err != nil || session.Personne.Identifiant != "Demo" {
		t.Errorf("identifiant de session : HTTP %d, personne %q, erreur %v", w.Code, session.Personne.Identifiant, err)
	}
	if w := appeler("DELETE", "", "Bearer "+session.Jeton); w.Code != 204 {
		t.Fatalf("fermer la session : HTTP %d, attendu 204", w.Code)
	}

	tx, pid := verrou(t, ctx, db, "SELECT pg_advisory_xact_lock(hashtextextended('Demo', 0))")
	reponse := make(chan error, 1)
	go func() {
		_, err := s.connecter(ctx, Entree{"Demo", "EXEMPLE-demo"})
		reponse <- err
	}()
	attendreVerrou(t, ctx, db, pid, nom, 1)
	if _, err := tx.ExecContext(ctx, "UPDATE personnes SET empreinte = decode('00', 'hex') WHERE identifiant = 'Demo'"); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-reponse:
		if !errors.Is(err, identification) {
			t.Errorf("mot de passe remplacé : %v, attendu 401", err)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	var sessions int
	if err := db.QueryRowContext(ctx, "SELECT count(*) FROM sessions").Scan(&sessions); err != nil || sessions != 0 {
		t.Fatalf("sessions après refus : %d, erreur %v", sessions, err)
	}
}

func TestLimiteDeConnexionRelueSousVerrou(t *testing.T) {
	ctx, db, nom := baseVideTest(t)
	tx, pid := verrou(t, ctx, db, "SELECT pg_advisory_xact_lock(hashtextextended('temoin', 0))")
	s := service{db: db}
	reponse := make(chan error, 1)
	go func() {
		_, err := s.connecter(ctx, Entree{"temoin", "EXEMPLE"})
		reponse <- err
	}()
	attendreVerrou(t, ctx, db, pid, nom, 1)
	digest := empreinte("temoin")
	if _, err := tx.ExecContext(ctx, `INSERT INTO echecs_connexion
		SELECT $1, clock_timestamp() FROM generate_series(1, 5)`, digest[:]); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-reponse:
		var statut huma.StatusError
		if !errors.As(err, &statut) || statut.GetStatus() != http.StatusTooManyRequests {
			t.Fatalf("limite atteinte pendant l’attente du verrou : attendu 429, obtenu %v", err)
		}
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
}
