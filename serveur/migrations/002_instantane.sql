ALTER TABLE personnes ADD COLUMN active boolean NOT NULL DEFAULT true;

-- Sans argument, le changement touche potentiellement tous les menus.
-- Avec la colonne de la personne, le signal interne reste ciblé, sans valeur personnelle.
CREATE FUNCTION signaler_sessions() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_NARGS = 0 THEN
        PERFORM pg_notify('atelier_sessions', '');
    ELSE
        PERFORM pg_notify('atelier_sessions',
            encode(sha256(convert_to(to_jsonb(OLD) ->> TG_ARGV[0], 'UTF8')), 'hex'));
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER signal_personne AFTER UPDATE OF client, profil, active OR DELETE ON personnes
    FOR EACH ROW EXECUTE FUNCTION signaler_sessions('identifiant');

CREATE TRIGGER signal_session AFTER UPDATE OR DELETE ON sessions
    FOR EACH ROW EXECUTE FUNCTION signaler_sessions('personne');

-- Certaines piles déclarent leurs profils dans le code.
DO $$
BEGIN
    IF to_regclass('profils') IS NOT NULL THEN
        CREATE TRIGGER signal_profils AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON profils
            FOR EACH STATEMENT EXECUTE FUNCTION signaler_sessions();
    END IF;
END;
$$;
