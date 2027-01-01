package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
)

func baseVideTest(t *testing.T) (context.Context, *sql.DB, string) {
	t.Helper()
	if os.Getenv("PGDATABASE") == "" {
		t.Skip("PGDATABASE requis pour les essais PostgreSQL")
	}
	ctx, annuler := context.WithTimeout(context.Background(), 30*time.Second)
	t.Cleanup(annuler)
	admin, err := ouvrirBase(ctx)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.Close() })
	nom := "test_" + strings.ToLower(rand.Text())
	schema := pgx.Identifier{nom}.Sanitize()
	if _, err := admin.ExecContext(ctx, "CREATE SCHEMA "+schema); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		nettoyage, annuler := context.WithTimeout(context.Background(), 4*time.Second)
		defer annuler()
		if _, err := admin.ExecContext(nettoyage, "DROP SCHEMA "+schema+" CASCADE"); err != nil {
			t.Error(err)
		}
	})
	config, err := pgx.ParseConfig("")
	if err != nil {
		t.Fatal(err)
	}
	config.RuntimeParams["search_path"] = nom
	config.RuntimeParams["application_name"] = nom
	db := stdlib.OpenDB(*config)
	t.Cleanup(func() { db.Close() })
	if err := migrer(ctx, db); err != nil {
		t.Fatal(err)
	}
	return ctx, db, nom
}

func verrou(t *testing.T, ctx context.Context, db *sql.DB, requete string) (*sql.Tx, int) {
	t.Helper()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { tx.Rollback() })
	if _, err := tx.ExecContext(ctx, requete); err != nil {
		t.Fatal(err)
	}
	var pid int
	if err := tx.QueryRowContext(ctx, "SELECT pg_backend_pid()").Scan(&pid); err != nil {
		t.Fatal(err)
	}
	return tx, pid
}

func attendreVerrou(t *testing.T, ctx context.Context, db *sql.DB, pid int, nom string, nombre int) {
	t.Helper()
	attente, annuler := context.WithTimeout(ctx, 10*time.Second)
	defer annuler()
	tic := time.NewTicker(25 * time.Millisecond)
	defer tic.Stop()
	for {
		var vus int
		err := db.QueryRowContext(attente, `
			WITH RECURSIVE attentes(pid) AS (
				SELECT $1::int
				UNION
				SELECT a.pid FROM pg_stat_activity a JOIN attentes v
					ON v.pid = ANY(pg_blocking_pids(a.pid))
				WHERE a.application_name = $2 AND a.wait_event_type = 'Lock'
			)
			SELECT count(*) - 1 FROM attentes`, pid, nom).Scan(&vus)
		if err != nil {
			t.Fatal(err)
		}
		if vus == nombre {
			return
		}
		select {
		case <-attente.Done():
			t.Fatalf("%d connexions bloquées sur %d attendues", vus, nombre)
		case <-tic.C:
		}
	}
}
