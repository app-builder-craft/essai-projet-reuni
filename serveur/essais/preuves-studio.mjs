import { randomBytes } from 'node:crypto'
import { test as playwright } from '@playwright/test'
import {
  Service, banc, demande, donnees, egal, etat, exige, personnes, panne, pool, relation,
  requete as sessions, verifier, jusqua,
} from './preuves.mjs'
export * from './preuves.mjs'

export const test = playwright.extend({
  proche: [false, { option: true }],
  studio: async ({ proche }, utiliser) => {
    const description = etat()
    const avant = (await banc('preparer', ...(proche ? ['--proche'] : []))) ?? {}
    const t = Date.parse(avant.instant)
    panne(Number.isFinite(t) && Math.abs(Date.now() - t) < 10000, 'instant de préparation')
    for (const c of donnees.creneaux) {
      const minutes = proche && c.creneau.endsWith('-proche') ? donnees.debutProcheMinutes : c.debut
      panne(avant.debuts?.[c.creneau]?.endsWith('Z') &&
        Date.parse(avant.debuts[c.creneau]) === t + 60000 * minutes, `début préparé de ${c.creneau}`)
    }
    const studio = new Studio(description, avant.debuts)
    egal(await studio.base(), { reservations: [], traces: [] }, 'préparation de la base', 'PANNE DU BANC')
    await utiliser(studio)
  },
})

export const confirmation = creneau => ({ creneau, etat: 'réservé par moi' })
export const requete = {
  ...sessions,
  lister: (jeton, suffixe = '') => demande('GET', '/creneaux' + suffixe, undefined, jeton),
  reserver: (jeton, creneau = 'nord-proche') => demande('POST', '/reservations', { creneau }, jeton),
  corpsReservation: (jeton, corps) => demande('POST', '/reservations', corps, jeton),
}

class Studio extends Service {
  constructor(description, debuts) {
    super(description)
    this.debuts = debuts
    this.prefixe = 'urn:studio'
    this.secrets.push(...donnees.creneaux.map(c => c.creneau))
  }
  base() {
    const lire = (cle, lien) => `SELECT id::text, client, creneau, personne, date::text ${lien}
      FROM (${this.description.lectures[cle].trim().replace(/;$/, '')}) lecture`
    return super.base({ reservations: lire('reservations', ''), traces: lire('traces', ', reservation::text') })
  }
  entrer(nom) {
    const droits = donnees.droits[personnes[nom].profil]
    return super.entrer(nom, {
      menu: [{ titre: 'Studio', chemin: '/studio', actions: droits.actions }], chemins: droits.chemins,
    })
  }
  prive() { return this.prives }
  concurrence(demandes, envoyer, pendant) {
    return super.concurrence('reservations', demandes, envoyer, pendant)
  }
  async lister(jeton, vue = 'Libre', suffixe = '') {
    const noms = { Sud: ['sud-proche', 'commun'], SudCommence: ['commun'] }[vue] ?? ['nord-proche', 'nord-suivant', 'commun']
    const attendus = noms.map((creneau, i) => ({
      creneau, debut: this.debuts[creneau],
      etat: (i === 0 && { Moi: 'réservé par moi', Autre: 'réservé' }[vue]) || 'libre',
    }))
    const reponse = await this.sansEcriture(requete.lister(jeton, suffixe), attendus)
    this.discret(reponse, [...this.prive(), vue.startsWith('Sud') ? 'nord' : 'sud'], attendus)
  }
  async reserver(nom, jeton, creneau = 'nord-proche') {
    const demande = requete.reserver(jeton, creneau)
    const avant = await this.base()
    const debut = Date.now()
    const reponse = await this.envoyer(demande)
    this.confirmer(reponse, demande, creneau)
    await this.ajout(avant, nom, creneau, debut)
  }
  confirmer(reponse, demande, creneau = 'nord-proche') {
    egal(verifier(reponse, demande, 200, 'application/json'), confirmation(creneau), 'confirmation exacte')
    this.discret(reponse, [...this.prive(), ...donnees.clients.filter(c => !creneau.startsWith(c + '-'))])
  }
  async ajout(avant, personne, creneau, debut) {
    const apres = await this.base()
    const client = personnes[personne].client
    for (const [cle, lignes] of Object.entries(apres)) {
      const nouvelles = lignes.filter(r => !avant[cle].some(a => a.id === r.id && a.client === r.client))
      egal(nouvelles.length, 1, `une seule nouvelle ligne · ${cle}`)
      egal(lignes.filter(r => r !== nouvelles[0]), avant[cle], `lignes antérieures intactes · ${cle}`)
      const ligne = nouvelles[0]
      egal({ client: ligne.client, personne: ligne.personne, creneau: ligne.creneau },
        { client, personne, creneau }, `client, personne et créneau · ${cle}`)
      const date = Date.parse(ligne.date)
      exige(ligne.id && date >= debut - 1000 && date <= Date.now() + 1000, `identité et date de réussite · ${cle}`)
    }
    const reservation = apres.reservations.find(r => r.client === client && r.creneau === creneau)
    const trace = apres.traces.find(r => r.client === client && r.creneau === creneau)
    egal([trace.reservation, trace.date], [reservation.id, reservation.date], 'trace liée et datée comme la réservation')
  }
  async apresDebut(creneau) {
    await jusqua(Date.parse(this.debuts[creneau]), 60000)
  }
  async casserTrace(jouer) {
    const trace = await relation(pool, this.description.tables.traces)
    const reservation = await relation(pool, this.description.tables.reservations)
    const nom = 'preuve_' + randomBytes(6).toString('hex')
    const lectures = this.description.lectures.reservations.trim().replace(/;$/, '')
    await pool.query(`CREATE SCHEMA ${nom};
      CREATE SEQUENCE ${nom}.passage;
      CREATE FUNCTION ${nom}.noter() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
        BEGIN
          IF EXISTS (SELECT 1 FROM (${lectures}) lectures) THEN
            PERFORM nextval('${nom}.passage');
          END IF;
          RETURN NEW;
        END $$;
      CREATE TABLE ${nom}.validees (passage integer);
      CREATE FUNCTION ${nom}.garder() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path FROM CURRENT AS $$
        BEGIN INSERT INTO ${nom}.validees VALUES (1); RETURN NEW; END $$;
      CREATE TRIGGER ${nom} AFTER INSERT ON ${reservation} FOR EACH ROW EXECUTE FUNCTION ${nom}.garder();
      CREATE TRIGGER ${nom} BEFORE INSERT ON ${trace} FOR EACH ROW EXECUTE FUNCTION ${nom}.noter();
      ALTER TABLE ${trace} ADD CONSTRAINT ${nom} CHECK (false) NOT VALID`)
    try {
      await jouer()
      const [marque] = (await pool.query(`SELECT last_value, is_called FROM ${nom}.passage`)).rows
      exige(marque.is_called && marque.last_value === '1', 'une tentative de trace après la réservation, sous contrainte CHECK (false)')
      // Une réservation validée puis effacée laisserait ici sa ligne.
      const [{ validees }] = (await pool.query(`SELECT count(*)::integer AS validees FROM ${nom}.validees`)).rows
      egal(validees, 0, 'la réservation a été validée avant l’échec de sa trace')
      test.info().annotations.push({ type: 'preuve', description: 'insertion tentée avec la réservation présente, rien de validé' })
    } finally {
      await pool.query(`ALTER TABLE ${trace} DROP CONSTRAINT ${nom}; DROP TRIGGER ${nom} ON ${trace}; DROP TRIGGER ${nom} ON ${reservation}; DROP SCHEMA ${nom} CASCADE`)
    }
  }
}
