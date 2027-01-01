CREATE TABLE IF NOT EXISTS clients (
    identifiant text PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS profils (
    identifiant text PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS personnes (
    identifiant text PRIMARY KEY,
    client text NOT NULL REFERENCES clients,
    profil text NOT NULL REFERENCES profils,
    sel bytea NOT NULL,
    empreinte bytea NOT NULL,
    UNIQUE (client, identifiant)
);

CREATE TABLE IF NOT EXISTS sessions (
    jeton bytea PRIMARY KEY,
    personne text NOT NULL REFERENCES personnes,
    expiration timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS echecs_connexion (
    empreinte bytea NOT NULL,
    date timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS echecs_connexion_empreinte_date
    ON echecs_connexion (empreinte, date);
