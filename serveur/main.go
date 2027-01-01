package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

func main() {
	log.SetFlags(log.LstdFlags | log.LUTC)
	if err := commande(os.Args[1:]); err != nil {
		log.Fatal(err)
	}
}

func commande(args []string) error {
	if len(args) == 0 {
		return errors.New("usage : service servir | contrat | preparer | profil")
	}
	if (args[0] == "preparer" || args[0] == "profil") && os.Getenv("SERVICE_BANC") != "1" {
		return fmt.Errorf("%s est réservé à ./banc", args[0])
	}
	ctx, annuler := context.WithTimeout(context.Background(), 10*time.Second)
	defer annuler()

	switch args[0] {
	case "contrat":
		if len(args) != 1 {
			return errors.New("usage : service contrat")
		}
		api := apiService(http.NewServeMux(), service{})
		return json.NewEncoder(os.Stdout).Encode(api.OpenAPI())
	case "preuves":
		if len(args) != 2 {
			return errors.New("usage : service preuves adresse")
		}
		return decrireBanc(args[1])
	case "servir":
		options := flag.NewFlagSet("servir", flag.ContinueOnError)
		duree := options.Int("session", 3600, "durée de session en secondes")
		pret := options.String("pret", "", "fichier créé après ouverture du port")
		if err := options.Parse(args[1:]); err != nil {
			return err
		}
		if options.NArg() != 0 || *duree <= 0 {
			return errors.New("usage : service servir [--session secondes]")
		}
		return servir(ctx, *duree, *pret)
	case "preparer":
		db, err := ouvrirBase(ctx)
		if err != nil {
			return err
		}
		defer db.Close()
		preparer := projet.preparer
		if preparer == nil {
			preparer = preparerBase
		}
		resultat, err := preparer(ctx, db, args[1:])
		if err != nil {
			return err
		}
		return json.NewEncoder(os.Stdout).Encode(resultat)
	case "profil":
		if len(args) != 3 {
			return errors.New("usage : service profil identifiant profil")
		}
		db, err := ouvrirBase(ctx)
		if err != nil {
			return err
		}
		defer db.Close()
		resultat, err := db.ExecContext(ctx, "UPDATE personnes SET profil = $2 WHERE identifiant = $1", args[1], args[2])
		if err != nil {
			return err
		}
		nombre, err := resultat.RowsAffected()
		if err == nil && nombre != 1 {
			return errors.New("personne introuvable")
		}
		return err
	default:
		return fmt.Errorf("commande inconnue : %s", args[0])
	}
}

func servir(demarrage context.Context, duree int, pret string) error {
	arret, fermer := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer fermer()

	db, err := ouvrirBase(demarrage)
	if err != nil {
		return err
	}
	defer db.Close()
	if err := migrer(demarrage, db); err != nil {
		return err
	}

	routeur := http.NewServeMux()
	signaux := nouveauxSignaux()
	apiService(routeur, service{db: db, sessionSecondes: duree, signaux: signaux})
	serveur := &http.Server{
		Handler:           routeur,
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       30 * time.Second,
		BaseContext:       func(net.Listener) context.Context { return arret },
	}
	adresse := net.JoinHostPort(cmp.Or(os.Getenv("SERVICE_HOTE"), "127.0.0.1"), cmp.Or(os.Getenv("SERVICE_PORT"), "8150"))
	listener, err := net.Listen("tcp", adresse)
	if err != nil {
		return err
	}
	defer listener.Close()
	if pret != "" {
		if err := os.WriteFile(pret, nil, 0600); err != nil {
			return err
		}
	}

	go signaux.ecouter(arret)
	fini := make(chan error, 1)
	go func() { fini <- serveur.Serve(listener) }()
	select {
	case err := <-fini:
		return err
	case <-arret.Done():
		contexte, annuler := context.WithTimeout(context.Background(), 4*time.Second)
		defer annuler()
		return serveur.Shutdown(contexte)
	}
}
