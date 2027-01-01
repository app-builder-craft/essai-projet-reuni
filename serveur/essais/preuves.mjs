import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { setTimeout as attendre } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { test as playwright } from '@playwright/test'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'
import pg from 'pg'
import { contratPrevu, ouvertes } from './attentes.mjs'
import { banc, donnees, etat, service } from './banc.mjs'

// Chaque réponse respecte le contrat gelé et celui que la pile publie pour l'écran.
const contrats = {
  prevu: contratPrevu,
  publie: JSON.parse(readFileSync(new URL('../contrat.json', import.meta.url), 'utf8')),
}
const ajv = addFormats(new Ajv2020())
const adresse = nom => `https://contrats.example/${nom}`
const local = (nom, schema) => JSON.parse(JSON.stringify(schema, (cle, valeur) => cle === '$ref'
  ? adresse(nom) + valeur.replace('#/components/schemas/', '#/$defs/') : valeur))
for (const [nom, contrat] of Object.entries(contrats)) {
  ajv.addSchema({ $defs: local(nom, contrat.components?.schemas ?? {}) }, adresse(nom))
}
const validateurs = new Map()
export const pool = new pg.Pool({ connectionTimeoutMillis: 3000, statement_timeout: 8000, lock_timeout: 6500,
  application_name: 'service-essais', idleTimeoutMillis: 1000 })
const fictif = 'service-jeton-inconnu'
export const personnes = Object.fromEntries(donnees.personnes.map(p => [p.identifiant, p]))
const interne = /\b(?:SQLSTATE|stack\s*trace|traceback|check_violation|select\s+.+\s+from|insert\s+into|delete\s+from|update\s+\S+\s+set)\b|(?:\bat\s+[^\n]+:\d+:\d+|\b[A-Z]:\\|\/(?:Users|home|var|tmp|app|srv|opt|etc)\/|\.[a-z]{1,8}:\d+)/i

function exige(ok, message, categorie = 'ATTENTE MANQUÉE') {
  if (!ok) throw new Error(`${categorie} · ${message}`)
}
function egal(obtenu, attendu, message, categorie) {
  exige(isDeepStrictEqual(obtenu, attendu), message, categorie)
}
const panne = (ok, message) => exige(ok, message, 'PANNE DU BANC')
function verifierEnsemble(...verifications) {
  const erreurs = []
  for (const verification of verifications) {
    try { verification() } catch (e) { erreurs.push(e) }
  }
  if (erreurs.length === 1) throw erreurs[0]
  if (erreurs.length) throw new AggregateError(erreurs, erreurs.map(e => e.message).join('\n'))
}

// Qui peut appeler chaque opération, tel que le contrat le dit : personne en particulier,
// toute personne connectée, ou celles qui ont un droit nommé.
function operations({ paths, security }) {
  const methodes = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']
  return Object.entries(paths).flatMap(([modele, chemin]) => methodes.filter(m => chemin[m]).map(methode => {
    const regles = chemin[methode].security ?? security ?? []
    const publique = !regles.length || regles.some(regle => !Object.keys(regle).length)
    const droits = regles.map(regle => Object.values(regle).flat().sort().join(' et '))
    const params = [...(chemin.parameters ?? []), ...(chemin[methode].parameters ?? [])]
    const url = modele.replace(/\{([^}]+)\}/g, (_, nom) => {
      const p = params.findLast(p => p.in === 'path' && p.name === nom)
      return encodeURIComponent(p?.example ?? p?.schema?.example ?? '1')
    })
    return {
      nom: `${methode.toUpperCase()} ${modele}`,
      acces: publique ? 'publique' : droits.includes('') ? 'toute session' : droits.sort().join(' ou '),
      droit: !publique && !droits.includes(''),
      brouillon: chemin[methode]['x-stability-level'] === 'draft',
      appel: { ...demande(methode.toUpperCase(), url), modele },
    }
  }))
}

const prevues = operations(contrats.prevu)
const publiees = operations(contrats.publie)
export const droitsExiges = prevues.filter(o => o.droit && !o.brouillon).map(o => o.nom)

export const test = playwright.extend({
  api: async ({}, utiliser) => {
    const api = new Service(etat())
    await banc('preparer')
    await utiliser(api)
  },
})

export const entree = nom => ({ identifiant: nom, mot_de_passe: personnes[nom].mot_de_passe })
export const faux = identifiant => ({ identifiant, mot_de_passe: 'FAUX' })
export const enorme = 'a'.repeat(32 * 1024 * 1024)
export const requete = {
  entrer: corps => demande('POST', '/sessions', corps),
  sortir: jeton => demande('DELETE', '/sessions', undefined, jeton),
}
export { attendre, banc, donnees, etat, fictif, service, exige, egal, panne }

export function demande(methode, chemin, corps, jeton) {
  const headers = { accept: 'application/json, application/problem+json', connection: 'close' }
  if (jeton !== undefined) headers.authorization = 'Bearer ' + jeton
  if (corps !== undefined) headers['content-type'] = 'application/json'
  return { methode, chemin, headers, body: typeof corps === 'string' ? corps : JSON.stringify(corps) }
}

// Le serveur peut répondre avant d'avoir tout lu. Une fermeture immédiate avec
// des octets encore en vol peut faire perdre le 413 au client.
async function appelDemesure(adresse, { methode, chemin, headers, body }) {
  const octets = Buffer.from(body)
  const envoi = request(adresse + chemin, {
    method: methode, agent: false,
    headers: { ...headers, connection: 'keep-alive', 'content-length': octets.length },
    signal: AbortSignal.timeout(11000),
  })
  envoi.on('error', () => {}) // Une coupure avant la réponse est signalée par once.
  let recue = false
  const reponse = once(envoi, 'response').finally(() => { recue = true })
  try {
    envoi.flushHeaders()
    await Promise.race([reponse, attendre(300)])
    for (let i = 0; i < octets.length && !recue; i += 65536) {
      if (!envoi.write(octets.subarray(i, i + 65536))) {
        await Promise.race([reponse, once(envoi, 'drain')])
      }
      if (!recue) await attendre(1)
    }
    if (!recue) envoi.end()
    const [r] = await reponse
    const recus = []
    for await (const morceau of r) recus.push(morceau)
    const corps = Buffer.concat(recus)
    return { statut: r.statusCode, headers: new Headers(r.headers), octets: corps, texte: corps.toString('utf8') }
  } finally {
    envoi.destroy()
  }
}

async function appel(adresse, { methode, chemin, headers, body }) {
  // Une connexion coupée a pu emporter la réponse : redemander. Une réponse reçue, elle, fait foi.
  for (let essai = 1; body?.length > 1024 * 1024; essai++) {
    try { return await appelDemesure(adresse, { methode, chemin, headers, body }) } catch (e) {
      if (essai === 3 || !['ECONNRESET', 'EPIPE'].includes(e.code)) throw e
    }
  }
  const r = await fetch(adresse + chemin, {
    method: methode, headers, body, redirect: 'manual', signal: AbortSignal.timeout(11000),
  })
  const octets = Buffer.from(await r.arrayBuffer())
  return { statut: r.status, headers: r.headers, octets, texte: octets.toString('utf8') }
}

export function verifier(reponse, demande, statuts, media, categorie) {
  exige([statuts].flat().includes(reponse.statut), `HTTP ${reponse.statut}, attendu ${statuts}`, categorie)
  const descriptions = Object.keys(contrats).map(nom => [nom, decrite(nom, demande, reponse.statut, categorie)])
  const vide = descriptions.filter(([, description]) => !Object.keys(description.content ?? {}).length)
  for (const [nom] of vide) {
    exige(reponse.octets.length === 0, `contrat ${nom} · HTTP ${reponse.statut} sans contenu : corps non vide`, categorie)
  }
  if (reponse.statut === 204) {
    exige(reponse.octets.length === 0 && !reponse.headers.has('content-length') &&
      !reponse.headers.has('transfer-encoding'), '204 vide', categorie)
  }
  if (vide.length === descriptions.length) return
  const recu = reponse.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  media ??= recu
  exige(media && recu === media, `type ${media ?? 'manquant'}`, categorie)
  let corps = reponse.texte
  if (media === 'application/json' || media.endsWith('+json')) {
    try { corps = JSON.parse(corps) } catch { exige(false, 'corps JSON illisible', categorie) }
  }
  for (const [nom, description] of descriptions) {
    const contenu = description.content?.[media]
    exige(contenu, `corps ${media} non décrit dans le contrat ${nom} · ${demande.methode} ${demande.chemin} ${reponse.statut}`, categorie)
    if (contenu.schema) {
      const valider = validateur(nom, demande, reponse.statut, media, contenu.schema)
      exige(valider(corps), `contrat ${nom} · ${ajv.errorsText(valider.errors)}`, categorie)
    }
  }
  return corps
}

function cheminContrat(contrat, appel) {
  const chemin = appel.chemin.split('?')[0]
  if (appel.modele || contrat.paths[chemin]) return appel.modele ?? chemin
  return Object.keys(contrat.paths).find(modele => {
    const segments = modele.split(/(\{[^}]+\})/)
    return new RegExp('^' + segments.map(s => s.startsWith('{') ? '[^/]+' : RegExp.escape(s)).join('') + '$').test(chemin)
  }) ?? chemin
}

function decrite(nom, demande, statut, categorie) {
  const chemin = cheminContrat(contrats[nom], demande), methode = demande.methode.toLowerCase()
  const reponse = contrats[nom].paths[chemin]?.[methode]?.responses?.[statut]
  exige(reponse, `réponse non décrite dans le contrat ${nom} : ${methode} ${chemin} ${statut}`, categorie)
  return reponse.$ref ? reponse.$ref.slice(2).split('/').reduce((objet, segment) => objet[segment], contrats[nom]) : reponse
}

function validateur(nom, demande, statut, media, schema) {
  const cle = [nom, cheminContrat(contrats[nom], demande), demande.methode, statut, media].join(' ')
  if (!validateurs.has(cle)) {
    try { validateurs.set(cle, ajv.compile(local(nom, schema))) } catch (e) { panne(false, `schéma du contrat ${nom} · ${e.message}`) }
  }
  return validateurs.get(cle)
}

function contient(texte, valeur) {
  return new RegExp(`(?<![\\p{L}\\p{N}_])${RegExp.escape(valeur)}(?![\\p{L}\\p{N}_])`, 'iu').test(texte)
}

export class Service {
  constructor(description) {
    this.description = description
    this.jetons = new Set([fictif])
    this.sessions = new Map()
    this.prives = donnees.personnes.flatMap(p => [p.identifiant, p.mot_de_passe])
    this.secrets = [...this.prives, ...(donnees.clients ?? [])]
  }
  async base(lectures = this.description.lectures) {
    const connexion = await pool.connect().catch(e => { throw new Error('PANNE DU BANC · PostgreSQL · ' + e.message) })
    try {
      await connexion.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      const photo = {}
      for (const [cle, sql] of Object.entries(lectures)) {
        photo[cle] = (await connexion.query(
          `SELECT lecture.* FROM (${sql.trim().replace(/;$/, '')}) lecture ORDER BY to_jsonb(lecture)`
        )).rows
      }
      return photo
    } catch (e) {
      throw new Error('PANNE DU BANC · lectures PostgreSQL · ' + e.message)
    } finally {
      try { await connexion.query('ROLLBACK') } finally { connexion.release() }
    }
  }
  discret(reponse, valeurs, corps = reponse.texte, categorie) {
    const parcourir = valeur => {
      if (!valeur || typeof valeur !== 'object') return [String(valeur)]
      return Object.entries(valeur).flatMap(([cle, enfant]) => [cle, ...parcourir(enfant)])
    }
    for (const zone of [parcourir(corps), [...reponse.headers].flat()]) {
      for (const valeur of zone) {
        let texte = valeur
        try { texte += ' ' + decodeURIComponent(valeur) } catch { /* Valeur non encodée. */ }
        exige(!interne.test(texte) && !valeurs.some(v => contient(texte, v)) &&
          ![...this.jetons].some(j => contient(texte, j)), 'donnée privée ou interne dans le corps ou les en-têtes', categorie)
      }
    }
  }
  refusEmis(reponse, appel, statut, type) {
    const categorie = 'REFUS MANQUÉ'
    let corps
    verifierEnsemble(
      () => { corps = this.probleme(reponse, appel, statut, type, categorie) },
      () => this.discret(reponse, [
        ...this.secrets,
        ...Object.values(this.description.tables).map(nom => nom.split('.').at(-1).replaceAll('"', '')),
      ], corps ?? reponse.texte, categorie),
    )
  }
  probleme(reponse, appel, statut, type, categorie) {
    if (appel.methode === 'HEAD') {
      exige([statut].flat().includes(reponse.statut), `HTTP HEAD ${reponse.statut}, attendu ${statut}`, categorie)
      egal(reponse.octets.length, 0, 'HEAD sans corps', categorie)
      for (const nom of Object.keys(contrats)) decrite(nom, appel, reponse.statut, categorie)
      if (reponse.statut === 401) {
        exige(/^Bearer(?:\s|$)/i.test(reponse.headers.get('www-authenticate') ?? ''), 'WWW-Authenticate Bearer', categorie)
      }
      return
    }
    const corps = verifier(reponse, appel, statut, 'application/problem+json', categorie)
    const motif = type[reponse.statut] ?? type
    exige(this.prefixe ? corps.type === `${this.prefixe}:${motif}` : corps.type.endsWith(':' + motif),
      'type du problème', categorie)
    egal(corps.status, reponse.statut, 'status du problème', categorie)
    if (reponse.statut === 401) {
      exige(/^Bearer(?:\s|$)/i.test(reponse.headers.get('www-authenticate') ?? ''), 'WWW-Authenticate Bearer', categorie)
    }
    if (reponse.statut === 429) echeance(reponse)
    return corps
  }
  async envoyer(demande, voie = 0) {
    const porteur = new Headers(demande.headers).get('authorization')?.match(/^Bearer +([^\s,]+)$/i)?.[1]
    const connectee = (this.sessions.get(porteur) ?? 0) > Date.now()
    let reponse
    try { reponse = await appel(this.description.adresses[voie], demande) } catch (e) {
      throw new Error('PANNE DU BANC · transport HTTP · ' + e.message)
    }
    const nom = `${demande.methode} ${cheminContrat(contrats.prevu, { ...demande, modele: undefined })}`
    playwright.info().annotations.push({
      type: 'appel HTTP', description: JSON.stringify([nom, reponse.statut, connectee]),
    })
    if (nom === 'DELETE /sessions' && reponse.statut === 204) this.sessions.delete(porteur)
    return reponse
  }
  async sansSession() {
    verifierEnsemble(
      ...prevues.filter(o => !o.brouillon).map(({ nom }) => () => {
        exige(publiees.some(o => o.nom === nom), `${nom} · opération stable absente du contrat publié`, 'REFUS MANQUÉ')
      }),
      ...publiees.map(({ nom, acces }) => () => {
        const prevue = prevues.find(o => o.nom === nom)
        exige(acces === prevue?.acces, `${nom} · accès publié : ${acces}, prévu : ${prevue?.acces ?? 'opération absente du contrat prévu'}`, 'REFUS MANQUÉ')
      }),
      ...[['publique', 'Opérations publiques'], ['toute session', 'Opérations ouvertes à toute session']].map(([acces, titre]) => () => {
        const noms = prevues.filter(o => o.acces === acces).map(o => o.nom).sort()
        const nommees = ouvertes(titre)
        egal(noms, nommees, `${titre} · prévues [${noms.join(', ')}] · nommées dans les attentes [${nommees.join(', ')}]`, 'REFUS MANQUÉ')
      }),
    )
    await this.refuserSession()
  }
  async refuserSession(jeton) {
    const erreurs = []
    for (const { nom, appel } of publiees.filter(o => o.acces !== 'publique')) {
      const headers = { ...appel.headers }
      if (jeton !== undefined) headers.authorization = 'Bearer ' + jeton
      try {
        await this.refus({ ...appel, headers }, 401, 'identification')
      } catch (e) {
        erreurs.push(new Error(`${nom} · ${e.message}`))
      }
    }
    if (erreurs.length) throw new AggregateError(erreurs, erreurs.map(e => e.message).join('\n'))
  }
  async refus(demande, statut, type) {
    const avant = await this.base()
    const reponse = await this.envoyer(demande)
    const apres = await this.base()
    verifierEnsemble(
      () => this.refusEmis(reponse, demande, statut, type),
      () => egal(apres, avant, 'écriture malgré le refus dans les tables annoncées', 'REFUS MANQUÉ'),
    )
    return reponse
  }
  async sansEcriture(demande, attendu, statut = 200) {
    const avant = await this.base()
    const reponse = await this.envoyer(demande)
    egal(await this.base(), avant, 'tables annoncées inchangées')
    egal(verifier(reponse, demande, statut), attendu, 'corps de succès exact')
    this.discret(reponse, this.secrets, null)
    return reponse
  }
  async entrer(nom, attendu) {
    const demande = requete.entrer(entree(nom))
    const avant = await this.base()
    const debut = Date.now()
    const reponse = await this.envoyer(demande)
    const corps = verifier(reponse, demande, 200, 'application/json')
    egal(corps.personne, { identifiant: nom }, 'personne de la session')
    if (attendu) egal(corps, { jeton: corps.jeton, personne: corps.personne, ...attendu }, 'session, menu, chemins et actions')
    const { jeton, personne, ...publications } = corps
    this.discret(reponse, this.prives, publications)
    exige(corps.jeton.trim() && !this.jetons.has(corps.jeton), 'jeton neuf, opaque et non vide')
    this.jetons.add(corps.jeton)
    this.sessions.set(corps.jeton, debut + this.description.duree * 1000)
    egal(await this.base(), avant, 'une connexion laisse les tables annoncées intactes')
    return corps.jeton
  }
  // Chaque demande part quand la précédente attend déjà. `pendant` agit quand toutes attendent.
  async concurrence(cle, demandes, envoyer = (d, i) => this.envoyer(d, i), pendant = () => {}) {
    const controle = await pool.connect()
    const appels = []
    try {
      const table = await relation(controle, this.description.tables[cle])
      const [{ pid }] = (await controle.query('SELECT pg_backend_pid() AS pid')).rows
      await controle.query('BEGIN')
      await controle.query(`LOCK TABLE ${table} IN SHARE MODE`)
      let pids = []
      for (const [i, demande] of demandes.entries()) {
        appels.push(Promise.allSettled([envoyer(demande, i)]))
        const borne = performance.now() + 5000
        while (pids.length <= i && performance.now() < borne) {
          pids = (await pool.query(`
            WITH RECURSIVE bloques(pid) AS (
              VALUES ($1::integer)
              UNION
              SELECT a.pid FROM pg_stat_activity a JOIN bloques b ON b.pid = ANY(pg_blocking_pids(a.pid))
              WHERE a.datname = current_database() AND a.wait_event_type = 'Lock'
            )
            SELECT pid FROM bloques WHERE pid <> $1 ORDER BY pid`, [pid])).rows
          if (pids.length <= i) await attendre(25)
        }
      }
      exige(pids.length === 2, `deux attentes du même verrou requises, ${pids.length} observée(s)`)
      playwright.info().annotations.push({ type: 'preuve', description: `contrôle ${pid}, clients ${pids.map(p => p.pid).join(', ')}` })
      await pendant()
    } finally {
      try { await controle.query('ROLLBACK') } finally {
        controle.release()
        await Promise.all(appels)
      }
    }
    return (await Promise.all(appels)).flat().map(r => {
      if (r.status === 'rejected') throw r.reason
      return r.value
    })
  }
}

export async function relation(connexion, nom) {
  const [ligne] = (await connexion.query(`
    SELECT format('%I.%I', n.nspname, c.relname) AS nom FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = to_regclass($1)`, [nom])).rows
  panne(ligne, 'table du banc introuvable')
  return ligne.nom
}

export async function cinqEchecs(api, identifiant) {
  const debut = Date.now()
  for (let i = 0; i < 5; i++) await api.refus(requete.entrer(faux(identifiant)), 401, 'identification')
  panne(Date.now() - debut < 60000, 'cinq échecs dans la même minute')
}

export async function limiter(api, identifiant) {
  const debut = Date.now()
  await cinqEchecs(api, identifiant)
  const reponse = await api.refus(requete.entrer(entree(identifiant)), 429, 'trop-de-tentatives')
  panne(Date.now() - debut < 60000, 'les six tentatives doivent tenir en une minute')
  return echeance(reponse)
}

export async function reglerSession(duree) {
  if (etat().duree !== duree) {
    await banc('arreter')
    await service('demarrer', duree)
  }
}

export function echeance(reponse) {
  const valeur = reponse.headers.get('retry-after')
  const date = /^\d+$/.test(valeur ?? '') ? Date.now() + Number(valeur) * 1000 : Date.parse(valeur)
  exige(Number.isFinite(date) && date >= Date.now() - 1000 && date <= Date.now() + 65000,
    'Retry-After valide et borné', 'REFUS MANQUÉ')
  return date
}

// Attend l'heure murale, celle du service. Une minuterie seule suit une autre
// horloge et peut finir trop tôt quand le système corrige la sienne.
export async function jusqua(date, maximum) {
  const fin = date + 120
  panne(Number.isFinite(fin) && fin - Date.now() <= maximum, 'attente hors borne')
  while (Date.now() < fin) await attendre(Math.max(1, fin - Date.now()))
}

// Le relais lit les octets émis, puis coupe le transport du client sur les succès.
export async function perdre(service, scenario) {
  const reussie = statut => statut >= 200 && statut < 300
  const captures = new Map()
  const relais = createServer(async (req, res) => {
    const voie = Number(req.url.split('/')[1])
    try {
      const morceaux = []
      for await (const morceau of req) morceaux.push(morceau)
      const reponse = await service.envoyer({
        methode: req.method, chemin: req.url.replace(/^\/\d+/, ''), headers: req.headers,
        body: morceaux.length ? Buffer.concat(morceaux).toString() : undefined,
      }, voie)
      captures.set(voie, reponse)
      if (reussie(reponse.statut)) res.destroy()
      else res.writeHead(reponse.statut, Object.fromEntries(reponse.headers)).end(reponse.octets)
    } catch (e) {
      captures.set(voie, e)
      res.destroy()
    }
  })
  relais.listen(0, '127.0.0.1')
  await once(relais, 'listening').catch(e => panne(false, 'relais HTTP · ' + e.message))
  try {
    return await scenario(async (d, voie = 0) => {
      const reponse = await appel(`http://127.0.0.1:${relais.address().port}/${voie}`, d).catch(() => null)
      const emis = captures.get(voie)
      if (emis instanceof Error) throw emis
      panne(emis && (reussie(emis.statut) ? reponse === null : reponse?.octets.equals(emis.octets)), 'interception HTTP incomplète')
      return emis
    })
  } finally {
    relais.closeAllConnections()
    await new Promise(resolve => relais.close(resolve))
  }
}
