package main

import (
	"context"
	"fmt"
	"io"
	"log"
	"net/http"
	"reflect"
	"sync"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
	"github.com/jackc/pgx/v5"
)

const (
	mediaSignal       = "text/event-stream"
	trameRelis        = "event: relis\ndata:\n\n"
	limiteFlux        = 4
	battementFlux     = 15 * time.Second
	dureeMaximaleFlux = 5 * time.Minute
)

var (
	tropDeFlux         = motif{"trop-de-flux", "Trop de flux", 429, "Limite de flux de cette personne atteinte sur cette instance"}
	signalIndisponible = motif{"signal-indisponible", "Signal indisponible", 503, "Écoute des invalidations indisponible"}
)

type signauxSession struct {
	mu       sync.Mutex
	fin      chan struct{}
	parCible map[string]map[chan struct{}]struct{}
}

func nouveauxSignaux() *signauxSession {
	return &signauxSession{parCible: make(map[string]map[chan struct{}]struct{})}
}

func (s *signauxSession) abonner(cible string) (<-chan struct{}, <-chan struct{}, func(), error) {
	if s == nil {
		return nil, nil, nil, signalIndisponible
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.fin == nil {
		return nil, nil, nil, signalIndisponible
	}
	flux := s.parCible[cible]
	if len(flux) >= limiteFlux {
		return nil, nil, nil, tropDeFlux
	}
	if flux == nil {
		flux = make(map[chan struct{}]struct{})
		s.parCible[cible] = flux
	}
	signal := make(chan struct{}, 1)
	flux[signal] = struct{}{}
	return signal, s.fin, func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		delete(flux, signal)
		if len(flux) == 0 {
			delete(s.parCible, cible)
		}
	}, nil
}

func (s *signauxSession) diffuser(cible string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if cible != "" {
		reveiller(s.parCible[cible])
		return
	}
	for _, flux := range s.parCible {
		reveiller(flux)
	}
}

func reveiller(flux map[chan struct{}]struct{}) {
	for signal := range flux {
		select {
		case signal <- struct{}{}:
		default: // Une relecture est déjà en attente.
		}
	}
}

func (s *signauxSession) ecouter(ctx context.Context) {
	for ctx.Err() == nil {
		if err := s.ecouterBase(ctx); ctx.Err() == nil {
			log.Printf("écoute des sessions interrompue : %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Second):
		}
	}
}

func (s *signauxSession) ecouterBase(ctx context.Context) error {
	demarrage, annuler := context.WithTimeout(ctx, 5*time.Second)
	defer annuler()
	connexion, err := pgx.Connect(demarrage, "")
	if err != nil {
		return err
	}
	defer func() {
		fermeture, annuler := context.WithTimeout(context.Background(), time.Second)
		defer annuler()
		_ = connexion.Close(fermeture)
	}()
	if _, err := connexion.Exec(demarrage, "LISTEN atelier_sessions"); err != nil {
		return err
	}

	s.mu.Lock()
	s.fin = make(chan struct{})
	s.mu.Unlock()
	defer func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		close(s.fin)
		s.fin = nil
	}()

	for {
		notification, err := connexion.WaitForNotification(ctx)
		if err != nil {
			return err
		}
		s.diffuser(notification.Payload)
	}
}

type ProblemeSignal Probleme

func (s service) inscrireSignal(api huma.API) {
	schema := api.OpenAPI().Components.Schemas.Schema(reflect.TypeFor[ProblemeSignal](), true, "")
	probleme := func(m motif) *huma.Response {
		return &huma.Response{
			Description: m.description,
			Content:     map[string]*huma.MediaType{mediaProbleme: {Schema: schema}},
		}
	}
	huma.Register(api, huma.Operation{
		Method: http.MethodGet, Path: "/sessions/signal", OperationID: operationSignal,
		Description: "Flux SSE sans données. Une trame relis à l’ouverture et pour chaque invalidation. Battement 15 s, durée maximale 5 min, quatre flux par personne et par instance.",
		Middlewares: huma.Middlewares{func(h huma.Context, suivant func(huma.Context)) {
			if h.Method() == http.MethodHead {
				h.SetHeader("Allow", http.MethodGet)
				h.SetStatus(http.StatusMethodNotAllowed)
				return
			}
			suivant(h)
		}},
		Responses: map[string]*huma.Response{
			"429": probleme(tropDeFlux),
			"503": probleme(signalIndisponible),
			"200": {
				Description: "Flux de demandes de relecture.",
				Content: map[string]*huma.MediaType{
					mediaSignal: {Schema: &huma.Schema{Type: "string"}, Example: trameRelis},
				},
			},
		},
	}, func(ctx context.Context, _ *struct{}) (*huma.StreamResponse, error) {
		a := personneConnectee(ctx)
		signal, fin, liberer, err := s.signaux.abonner(fmt.Sprintf("%x", empreinte(a.identifiant)))
		if err == tropDeFlux {
			return nil, huma.ErrorWithHeaders(tropDeFlux.probleme(tropDeFlux.statut), http.Header{"Retry-After": {"5"}})
		}
		if err != nil {
			return nil, refus(err)
		}
		// L'abonnement précède cette vérification pour couvrir une révocation
		// survenue entre la garde HTTP et l'ouverture du flux.
		expiration, err := s.expirationFlux(ctx, a)
		if err != nil {
			liberer()
			return nil, refus(err)
		}
		return &huma.StreamResponse{Body: func(h huma.Context) {
			defer liberer()
			requete, sortie := humago.Unwrap(h)
			sortie.Header().Set("Content-Type", mediaSignal)
			sortie.Header().Set("Cache-Control", projectionPrivee)
			sortie.Header().Set("X-Accel-Buffering", "no")
			s.ecrireSignal(requete.Context(), sortie, a, expiration, signal, fin)
		}}, nil
	})
}

func (s service) expirationFlux(ctx context.Context, a acteur) (time.Time, error) {
	verification, annuler := context.WithTimeout(ctx, 3*time.Second)
	defer annuler()
	actuel, expiration, err := identifierAvecExpiration(verification, s.db, a.jeton)
	if err == nil && actuel != a {
		err = identification
	}
	return expiration, err
}

func (s service) ecrireSignal(ctx context.Context, sortie http.ResponseWriter, a acteur, expiration time.Time, signal, fin <-chan struct{}) {
	ctx, annuler := context.WithTimeout(ctx, dureeMaximaleFlux)
	defer annuler()
	controle := http.NewResponseController(sortie)
	ecrire := func(trame string) bool {
		_ = controle.SetWriteDeadline(time.Now().Add(2 * time.Second))
		if _, err := io.WriteString(sortie, trame); err != nil || controle.Flush() != nil {
			return false
		}
		_ = controle.SetWriteDeadline(time.Time{})
		return true
	}

	battement := time.NewTicker(battementFlux)
	defer battement.Stop()
	echeance := time.NewTimer(time.Until(expiration))
	defer echeance.Stop()
	if !ecrire(trameRelis) {
		return
	}
	for {
		select {
		case <-ctx.Done():
			return
		case <-fin:
			return
		case <-echeance.C:
			expiration, err := s.expirationFlux(ctx, a)
			if ctx.Err() != nil {
				return
			}
			if err != nil {
				ecrire(trameRelis)
				return
			}
			echeance.Reset(time.Until(expiration))
		case <-battement.C:
			if !ecrire(": battement\n\n") {
				return
			}
		case <-signal:
			expiration, err := s.expirationFlux(ctx, a)
			if ctx.Err() != nil || !ecrire(trameRelis) || err != nil {
				return
			}
			echeance.Reset(time.Until(expiration))
		}
	}
}
