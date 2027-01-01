package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAccesReluSousVerrou(t *testing.T) {
	for _, cas := range []struct {
		nom, changement string
		motif           motif
	}{
		{"expiration", "UPDATE sessions SET expiration = clock_timestamp() WHERE personne = 'nora'", identification},
		{"révocation", "DELETE FROM sessions WHERE personne = 'nora'", identification},
		{"droit retiré", "UPDATE profils SET reserver = false WHERE identifiant = 'membre'", interdit},
	} {
		t.Run(cas.nom, func(t *testing.T) {
			ctx, s, nom := baseDeTest(t)
			mux := http.NewServeMux()
			apiService(mux, service{db: s.db})
			tx, pid := verrou(t, ctx, s.db, "SELECT 1 FROM creneaux FOR NO KEY UPDATE")
			r := httptest.NewRequest("POST", "/reservations", strings.NewReader(`{"creneau":"nord-proche"}`))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("Authorization", "Bearer nora")
			reponse := make(chan *httptest.ResponseRecorder, 1)
			go func() {
				w := httptest.NewRecorder()
				mux.ServeHTTP(w, r)
				reponse <- w
			}()
			attendreVerrou(t, ctx, s.db, pid, nom, 1)
			if _, err := s.db.ExecContext(ctx, cas.changement); err != nil {
				t.Fatal(err)
			}
			if err := tx.Commit(); err != nil {
				t.Fatal(err)
			}
			select {
			case w := <-reponse:
				if w.Code != cas.motif.statut || !strings.Contains(w.Body.String(), cas.motif.probleme(w.Code).Type) {
					t.Errorf("HTTP %d %s, attendu %d", w.Code, w.Body, cas.motif.statut)
				}
			case <-ctx.Done():
				t.Fatal(ctx.Err())
			}
			verifierEcritures(t, ctx, s.db, 0)
		})
	}
}
