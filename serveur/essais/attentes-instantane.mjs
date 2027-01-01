import { horsContrat } from './attentes.mjs'
import { test, donnees, demande, entree, egal, exige, requete, verifier } from './preuves.mjs'

function attendre(titre, essai) {
  const operation = horsContrat.get(titre.split(' ', 1)[0])
  if (operation) test.skip(titre, async () => {})
  else test(titre, essai)
}

const personne = donnees.personnes[0].identifiant
const relisVide = /^event: ?relis\ndata: ?\n\n$/

function cachePrive(entetes) {
  const directives = (entetes.get('cache-control') ?? '').split(',').map(x => x.trim()).sort()
  egal(directives, ['no-store', 'private'], 'réponse privée hors cache')
}

function relire(jeton, etag) {
  const appel = demande('GET', '/sessions', undefined, jeton)
  if (etag) appel.headers['if-none-match'] = etag
  return appel
}

async function ouvrir(api, jeton, statut = 200, delai = 8000) {
  const arret = new AbortController()
  try {
    const r = await fetch(api.description.adresses[0] + '/sessions/signal', {
      headers: { authorization: 'Bearer ' + jeton, accept: 'text/event-stream' },
      redirect: 'manual',
      signal: AbortSignal.any([arret.signal, AbortSignal.timeout(delai)]),
    })
    test.info().annotations.push({
      type: 'appel HTTP', description: JSON.stringify(['GET /sessions/signal', r.status, true]),
    })
    if (statut === 429 && r.status === statut) {
      const appel = demande('GET', '/sessions/signal', undefined, jeton)
      const octets = Buffer.from(await r.arrayBuffer())
      api.refusEmis({ statut, headers: r.headers, texte: octets.toString(), octets }, appel, 429, 'trop-de-flux')
      egal(r.headers.get('retry-after'), '5', 'reconnexion retardée')
      return
    }
    egal(r.status, statut, 'statut du flux')
    egal(r.headers.get('content-type')?.split(';')[0], 'text/event-stream', 'type SSE')
    cachePrive(r.headers)
    const lecteur = r.body.getReader()
    const decodeur = new TextDecoder()
    let tampon = ''
    async function lire() {
      while (!tampon.includes('\n\n')) {
        const { done, value } = await lecteur.read()
        if (done) return tampon
        tampon = (tampon + decodeur.decode(value, { stream: true })).replaceAll('\r\n', '\n')
        exige(tampon.length < 4096, 'trame SSE bornée')
      }
      const fin = tampon.indexOf('\n\n') + 2
      const message = tampon.slice(0, fin)
      tampon = tampon.slice(fin)
      return message
    }
    exige(relisVide.test(await lire()), 'première trame de relecture sans donnée')
    return { lire, fermer: () => arret.abort() }
  } catch (e) {
    arret.abort()
    throw e
  }
}

attendre('I01 Relire la projection actuelle avec validation HTTP', async ({ api }) => {
  const ouverture = requete.entrer(entree(personne))
  const { jeton, ...projection } = verifier(await api.envoyer(ouverture), ouverture, 200, 'application/json')
  const avant = await api.base()
  const appel = relire(jeton)
  const reponse = await api.envoyer(appel)
  egal(verifier(reponse, appel, 200, 'application/json'), projection, 'projection de connexion sans jeton')
  const etag = reponse.headers.get('etag')
  exige(/^(?:W\/)?"[^"]+"$/.test(etag), 'validateur HTTP présent')
  cachePrive(reponse.headers)
  const condition = relire(jeton, `"autre,etiquette", ${etag.replace(/^W\//, '')}`)
  const identique = await api.envoyer(condition)
  verifier(identique, condition, 304)
  egal(identique.headers.get('etag'), etag, 'validateur reconduit')
  cachePrive(identique.headers)
  egal(await api.base(), avant, 'état métier inchangé')
})

attendre('I02 Demander la relecture puis finir le flux de la session révoquée', async ({ api }) => {
  const premier = await api.entrer(personne)
  const second = await api.entrer(personne)
  const avant = await api.envoyer(relire(premier))
  const etag = avant.headers.get('etag')
  const a = await ouvrir(api, premier)
  let b
  try {
    b = await ouvrir(api, second)
    await api.sansEcriture(requete.sortir(premier), undefined, 204)
    exige(relisVide.test(await a.lire()), 'révocation annoncée sans donnée')
    egal(await a.lire(), '', 'flux révoqué terminé')
    await api.refus(relire(premier, etag), 401, 'identification')
    const appel = relire(second)
    verifier(await api.envoyer(appel), appel, 200, 'application/json')
  } finally {
    a.fermer()
    b?.fermer()
  }
})

attendre('I03 Limiter les flux d’une personne même avec plusieurs jetons', async ({ api }) => {
  const premier = await api.entrer(personne)
  const second = await api.entrer(personne)
  const flux = []
  try {
    for (let i = 0; i < 4; i++) flux.push(await ouvrir(api, premier))
    await ouvrir(api, second, 429)
  } finally {
    for (const f of flux) f.fermer()
  }
})

attendre('I04 Garder le flux ouvert et envoyer un battement SSE', async ({ api }) => {
  const jeton = await api.entrer(personne)
  const flux = await ouvrir(api, jeton, 200, 19000)
  try {
    let trame = await flux.lire()
    while (relisVide.test(trame)) trame = await flux.lire()
    exige(/^:[^\n]*\n\n$/.test(trame), 'commentaire SSE sans donnée')
  } finally {
    flux.fermer()
  }
})
