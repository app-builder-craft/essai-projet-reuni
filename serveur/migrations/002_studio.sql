ALTER TABLE profils ADD COLUMN IF NOT EXISTS reserver boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS creneaux (
    client text NOT NULL REFERENCES clients,
    creneau text NOT NULL,
    debut timestamptz NOT NULL,
    PRIMARY KEY (client, creneau)
);

CREATE TABLE IF NOT EXISTS reservations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    client text NOT NULL,
    creneau text NOT NULL,
    personne text NOT NULL,
    date timestamptz NOT NULL,
    UNIQUE (client, creneau),
    FOREIGN KEY (client, creneau) REFERENCES creneaux,
    FOREIGN KEY (client, personne) REFERENCES personnes (client, identifiant)
);

CREATE TABLE IF NOT EXISTS traces (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    reservation bigint NOT NULL UNIQUE REFERENCES reservations,
    client text NOT NULL,
    creneau text NOT NULL,
    personne text NOT NULL,
    date timestamptz NOT NULL,
    FOREIGN KEY (client, creneau) REFERENCES creneaux,
    FOREIGN KEY (client, personne) REFERENCES personnes (client, identifiant)
);
