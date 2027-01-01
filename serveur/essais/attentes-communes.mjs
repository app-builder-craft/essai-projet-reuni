import {
  test, donnees, entree, faux, fictif, requete, enorme, egal, exige, jusqua,
  cinqEchecs, limiter, reglerSession,
} from './preuves.mjs'

const { entrer, sortir } = requete
const [a, b] = donnees.personnes.map(p => p.identifiant)
const absent = 'identifiant-inexistant'
const fermer = (api, jeton) => api.sansEcriture(sortir(jeton), undefined, 204)
const identification = (api, demande) => api.refus(demande, 401, 'identification')

test('C01 Ouvrir sa session et pouvoir la présenter', async ({ api }) =>
  fermer(api, await api.entrer(a)))
test('C04 Une seconde session est distincte et la première reste valide', async ({ api }) => {
  const premier = await api.entrer(a), second = await api.entrer(a)
  await fermer(api, premier)
  await fermer(api, second)
})
test('C05 Refuser le mauvais mot de passe', ({ api }) => identification(api, entrer(faux(a))))
test('C06 Un identifiant inconnu reçoit le même refus', async ({ api }) => {
  const connu = await identification(api, entrer(faux(a)))
  const inconnu = await identification(api, entrer(faux(absent)))
  egal(inconnu.octets, connu.octets, 'même refus octet pour octet', 'REFUS MANQUÉ')
})
test('C08 Refuser le champ ajouté', ({ api }) =>
  api.refus(entrer({ ...entree(a), profil: 'responsable' }), 422, 'invalide'))
test('C10 Refuser le corps tronqué', ({ api }) =>
  api.refus(entrer('{"identifiant":'), [400, 422], 'invalide'))
test('C11 Refuser cinq mauvais mots de passe dans la même minute', ({ api }) => cinqEchecs(api, a))
test('C12 Limiter la sixième connexion, même avec le bon mot de passe', ({ api }) => limiter(api, a))
test('C13 La limite laisse l’autre compte et la session ouverte utilisables', async ({ api }) => {
  const jeton = await api.entrer(a)
  const fin = await limiter(api, a)
  await fermer(api, await api.entrer(b))
  await fermer(api, jeton)
  exige(Date.now() < fin, 'les deux appels réussissent pendant la limite')
})
test('C14 Accepter de nouveau la connexion après Retry-After', async ({ api }) => {
  await jusqua(await limiter(api, a), 66000)
  await api.entrer(a)
})
test('C15 Limiter aussi un identifiant inconnu', async ({ api }) => {
  await cinqEchecs(api, absent)
  await api.refus(entrer(faux(absent)), 429, 'trop-de-tentatives')
})
test('C17 Refuser le caractère nul', ({ api }) =>
  api.refus(entrer({ ...entree(a), identifiant: a + '\0' }), [401, 422], { 401: 'identification', 422: 'invalide' }))
test('C18 Refuser le corps démesuré', ({ api }) =>
  api.refus(entrer({ ...entree(a), mot_de_passe: enorme }), 413, 'invalide'))
test('C19 Refuser un espace ajouté à la fin du bon mot de passe', ({ api }) =>
  identification(api, entrer({ ...entree(a), mot_de_passe: entree(a).mot_de_passe + ' ' })))
test('D01 Révoquer uniquement la session présentée', async ({ api }) => {
  const premier = await api.entrer(a), second = await api.entrer(a), autre = await api.entrer(b)
  await fermer(api, premier)
  await api.refuserSession(premier)
  await fermer(api, second)
  await fermer(api, autre)
})
test('A02 Refuser un jeton inventé', ({ api }) => identification(api, sortir(fictif)))
test('A07 Exiger une session pour chaque opération protégée et nommer les publiques', ({ api }) => api.sansSession())
test('A11 Refuser un jeton valide présenté sous Basic', async ({ api }) => {
  const jeton = await api.entrer(a)
  const appel = sortir(jeton)
  appel.headers.authorization = 'Basic ' + jeton
  await identification(api, appel)
  await fermer(api, jeton)
})

test.describe('Session de courte durée', () => {
  test.beforeAll(() => reglerSession(donnees.dureeSessionExpireeSecondes))
  test.afterAll(() => reglerSession(donnees.dureeSessionSecondes))
  test('A03 Refuser une session expirée', async ({ api }) => {
    await fermer(api, await api.entrer(a))
    const jeton = await api.entrer(a)
    const duree = donnees.dureeSessionExpireeSecondes * 1000
    await jusqua(Date.now() + duree, duree + 1000)
    await api.refuserSession(jeton)
  })
})
