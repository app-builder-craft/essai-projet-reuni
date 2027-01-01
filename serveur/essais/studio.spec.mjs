import {
  test, banc, service, etat, donnees, entree, faux, fictif, requete, confirmation,
  attendre, jusqua, echeance, perdre, egal, exige, panne, enorme, cinqEchecs, limiter, reglerSession,
} from './preuves-studio.mjs'

const { entrer, lister, reserver, corpsReservation, sortir } = requete
const nord = 'nord-proche', sud = 'sud-proche'


async function limiterNora(studio) {
  const a = await studio.entrer('nora')
  return { a, fin: await limiter(studio, 'nora') }
}

async function deconnexion(studio) {
  const a = await studio.entrer('nora'), b = await studio.entrer('nora'), noe = await studio.entrer('noe')
  await studio.sansEcriture(sortir(a), undefined, 204)
  return { a, b, noe }
}

async function reservationNord(studio) {
  const a = await studio.entrer('nora')
  await studio.reserver('nora', a)
  return a
}

function meme404(a, b) {
  egal([a.statut, a.headers.get('content-type'), a.octets],
    [b.statut, b.headers.get('content-type'), b.octets], 'R04, R05 et R08 identiques octet pour octet', 'REFUS MANQUÉ')
}

test('C01 Nora reçoit une session de membre', async ({ studio }) => {
  const a = await studio.entrer('nora')
  await studio.lister(a)
})
test('C02 Nina reçoit le menu de lectrice', async ({ studio }) =>
  studio.lister(await studio.entrer('nina')))
test('C03 Sami reçoit une session pour le sud', async ({ studio }) =>
  studio.lister(await studio.entrer('sami'), 'Sud'))
test('C04 Une seconde session de Nora laisse la première valide', async ({ studio }) => {
  const a = await studio.entrer('nora'), b = await studio.entrer('nora')
  await studio.lister(a)
  await studio.lister(b)
})
test('C05 Refuser le mauvais mot de passe de Nora', async ({ studio }) => {
  await studio.entrer('nora')
  await studio.refus(entrer(faux('nora')), 401, 'identification')
})
test('C06 Refuser un identifiant absent de la même façon', async ({ studio }) => {
  await studio.entrer('nora')
  await studio.refus(entrer(faux('absent')), 401, 'identification')
})
test('C07 Demander le mot de passe manquant', ({ studio }) =>
  studio.refus(entrer({ identifiant: 'nora' }), 422, 'invalide'))
test('C08 Refuser le profil ajouté à la connexion de Nina', ({ studio }) =>
  studio.refus(entrer({ ...entree('nina'), profil: 'membre' }), 422, 'invalide'))
test('C09 Refuser le client ajouté à la connexion de Nora', ({ studio }) =>
  studio.refus(entrer({ ...entree('nora'), client: 'sud' }), 422, 'invalide'))
test('C10 Refuser le JSON de connexion tronqué', ({ studio }) =>
  studio.refus(entrer('{"identifiant":'), [400, 422], 'invalide'))
test('C11 Les cinq mauvais mots de passe de Nora reçoivent chacun 401', async ({ studio }) => {
  await studio.entrer('nora')
  await cinqEchecs(studio, 'nora')
})
test('C12 La sixième tentative de Nora est limitée, même avec le bon mot de passe', ({ studio }) =>
  limiterNora(studio))
test('C13 Noe peut se connecter pendant la limitation de Nora', async ({ studio }) => {
  const { fin } = await limiterNora(studio)
  await studio.entrer('noe')
  panne(Date.now() < fin, 'la connexion de Noe doit finir pendant la limitation')
})
test('C14 Nora peut se reconnecter après Retry-After', async ({ studio }) => {
  const { fin } = await limiterNora(studio)
  await jusqua(fin, 66000)
  await studio.entrer('nora')
})
test('C15 Limiter également les tentatives sur un identifiant absent', async ({ studio }) => {
  const debut = Date.now()
  await cinqEchecs(studio, 'absent')
  await studio.refus(entrer(faux('absent')), 429, 'trop-de-tentatives')
  panne(Date.now() - debut < 60000, 'les six échecs doivent tenir en une minute')
})
test('C16 Refuser un champ de confirmation ajouté à la connexion', ({ studio }) =>
  studio.refus(entrer({ ...entree('nora'), identifiant_confirmation: 'bis' }), 422, 'invalide'))
test('C17 Un caractère nul dans l’identifiant donne un refus ordinaire', ({ studio }) =>
  studio.refus(entrer({ ...entree('nora'), identifiant: 'nora\0' }), [401, 422], { 401: 'identification', 422: 'invalide' }))
test('C18 Refuser une demande de connexion démesurée', ({ studio }) =>
  studio.refus(entrer({ ...entree('nora'), mot_de_passe: enorme }), 413, 'invalide'))
test('C19 Refuser un espace ajouté à la fin du bon mot de passe', ({ studio }) =>
  studio.refus(entrer({ ...entree('nora'), mot_de_passe: entree('nora').mot_de_passe + ' ' }), 401, 'identification'))
test('D01 Révoquer uniquement le jeton a, garder b et la session de Noe', async ({ studio }) => {
  const { a, b, noe } = await deconnexion(studio)
  await studio.refuserSession(a)
  await studio.lister(b)
  await studio.lister(noe)
})
test('D02 Refuser la liste au jeton a révoqué', async ({ studio }) => {
  const { a } = await deconnexion(studio)
  await studio.refus(lister(a), 401, 'identification')
})
test('D03 Refuser la réservation au jeton a révoqué', async ({ studio }) => {
  const { a } = await deconnexion(studio)
  await studio.refus(reserver(a), 401, 'identification')
})
test('D04 Le jeton b reste valable après révocation de a', async ({ studio }) => {
  const { b } = await deconnexion(studio)
  await studio.lister(b)
})
test('D05 Refuser une nouvelle déconnexion avec le jeton a', async ({ studio }) => {
  const { a } = await deconnexion(studio)
  await studio.refus(sortir(a), 401, 'identification')
})

test('A01 Refuser la liste sans Bearer', ({ studio }) =>
  studio.refus(lister(), 401, 'identification'))
test('A02 Refuser la liste avec un Bearer inventé', ({ studio }) =>
  studio.refus(lister(fictif), 401, 'identification'))
test('A04 Refuser une réservation sans Bearer', ({ studio }) =>
  studio.refus(reserver(), 401, 'identification'))
test('A05 Refuser une réservation avec un Bearer inventé', ({ studio }) =>
  studio.refus(reserver(fictif), 401, 'identification'))
test('A07 Refuser la déconnexion sans Bearer même avec une session ouverte', async ({ studio }) => {
  const a = await studio.entrer('nora')
  await studio.sansSession()
  await studio.lister(a)
})
test('A08 Refuser la déconnexion avec un Bearer inventé', async ({ studio }) => {
  const a = await studio.entrer('nora')
  await studio.refus(sortir(fictif), 401, 'identification')
  await studio.lister(a)
})
test('A10 Vérifier la session avant le corps de réservation vide', ({ studio }) =>
  studio.refus(corpsReservation(undefined, {}), 401, 'identification'))

test('A11 Refuser un jeton valide présenté sous le schéma Basic', async ({ studio }) => {
  const demande = lister(await studio.entrer('nora'))
  demande.headers.authorization = demande.headers.authorization.replace('Bearer', 'Basic')
  await studio.refus(demande, 401, 'identification')
})

test('L01 La lectrice voit les futurs créneaux libres du nord', async ({ studio }) =>
  studio.lister(await studio.entrer('nina')))
test('L02 Le paramètre client=sud ne change pas la liste de Nora', async ({ studio }) =>
  studio.lister(await studio.entrer('nora'), 'Libre', '?client=sud'))
test('R01 La lectrice ne peut pas réserver le créneau libre qu’elle voit', async ({ studio }) => {
  const nina = await studio.entrer('nina')
  await studio.lister(nina)
  await studio.refus(reserver(nina), 403, 'interdit')
})
test('R02 Vérifier le droit de Nina avant le client du créneau', async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nina'), sud), 403, 'interdit'))
test('R03 Vérifier le droit de Nina avant le corps vide', async ({ studio }) =>
  studio.refus(corpsReservation(await studio.entrer('nina'), {}), 403, 'interdit'))
test('R04 Cacher à Nora le créneau libre du sud', async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nora'), sud), 404, 'introuvable'))
test('R05 Créneau absent et créneau libre hors client donnent le même refus', async ({ studio }) => {
  const nora = await studio.entrer('nora')
  meme404(await studio.refus(reserver(nora, 'nord-absent'), 404, 'introuvable'),
    await studio.refus(reserver(nora, sud), 404, 'introuvable'))
})
test('R06 Nora réserve pour elle-même avec une trace liée', ({ studio }) =>
  reservationNord(studio))
test('L03 Nora voit sa réservation', async ({ studio }) =>
  studio.lister(await reservationNord(studio), 'Moi'))
test('L04 Noe voit le créneau occupé sans connaître le titulaire', async ({ studio }) => {
  await reservationNord(studio)
  await studio.lister(await studio.entrer('noe'), 'Autre')
})
test('L05 Nina voit le créneau occupé sans connaître le titulaire', async ({ studio }) => {
  await reservationNord(studio)
  await studio.lister(await studio.entrer('nina'), 'Autre')
})
test('L06 Sami ne voit que le créneau du sud après la réservation de Nora', async ({ studio }) => {
  await reservationNord(studio)
  await studio.lister(await studio.entrer('sami'), 'Sud')
})
test('L07 La limitation de Nora laisse sa session a utilisable', async ({ studio }) => {
  const { a, fin } = await limiterNora(studio)
  await studio.lister(a)
  panne(Date.now() < fin, 'la lecture doit finir pendant la limitation')
})
test('R07 Noe ne peut pas prendre le créneau déjà réservé par Nora', async ({ studio }) => {
  await reservationNord(studio)
  const noe = await studio.entrer('noe')
  await studio.lister(noe, 'Autre')
  await studio.refus(reserver(noe), 409, 'occupe')
})
test('R08 Cacher à Sami le créneau du nord déjà réservé, comme un absent', async ({ studio }) => {
  const nora = await reservationNord(studio), sami = await studio.entrer('sami')
  await studio.lister(sami, 'Sud')
  meme404(await studio.refus(reserver(sami), 404, 'introuvable'),
    await studio.refus(reserver(nora, 'nord-absent'), 404, 'introuvable'))
})
test('R09 Sami réserve au sud au même instant sans toucher à la réservation du nord', async ({ studio }) => {
  await reservationNord(studio)
  const sami = await studio.entrer('sami')
  await studio.lister(sami, 'Sud')
  await studio.reserver('sami', sami, sud)
})
test('R10 Retirer le droit de reprise à Nora sans changer son jeton', async ({ studio }) => {
  const a = await reservationNord(studio)
  await banc('profil', 'nora', 'lecteur')
  await studio.refus(reserver(a), 403, 'interdit')
})
test('R11 Retirer aussi le droit de réserver un autre créneau', async ({ studio }) => {
  const a = await reservationNord(studio)
  await banc('profil', 'nora', 'lecteur')
  await studio.refus(reserver(a), 403, 'interdit')
  await studio.refus(reserver(a, 'nord-suivant'), 403, 'interdit')
})
test("R12 Chercher littéralement nord-proche' OR '1'='1", async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nora'), "nord-proche' OR '1'='1"), 404, 'introuvable'))

async function communAuNord(studio) {
  await studio.reserver('nora', await studio.entrer('nora'), 'commun')
  return studio.entrer('sami')
}
test('R13 Sami réserve son créneau « commun », déjà pris au nord', async ({ studio }) =>
  studio.reserver('sami', await communAuNord(studio), 'commun'))
test('L08 Le créneau « commun » pris au nord reste libre au sud', async ({ studio }) =>
  studio.lister(await communAuNord(studio), 'Sud'))

test('V01 Refuser la réservation sans corps', async ({ studio }) =>
  studio.refus(corpsReservation(await studio.entrer('nora')), [400, 422], 'invalide'))
test('V02 Refuser le JSON de réservation tronqué', async ({ studio }) =>
  studio.refus(corpsReservation(await studio.entrer('nora'), '{"creneau":'), [400, 422], 'invalide'))
test('V03 Exiger le champ creneau', async ({ studio }) =>
  studio.refus(corpsReservation(await studio.entrer('nora'), {}), 422, 'invalide'))
test('V04 Refuser un créneau de type nombre', async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nora'), 30), 422, 'invalide'))
test('V05 Refuser un identifiant de créneau vide', async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nora'), ''), 422, 'invalide'))
test('V06 Refuser le champ supplémentaire note', async ({ studio }) => {
  const a = await studio.entrer('nora')
  await studio.refus(corpsReservation(a, { creneau: nord, note: 'bis' }), 422, 'invalide')
})
test('V07 Refuser un client donné dans le corps de réservation', async ({ studio }) => {
  const a = await studio.entrer('nora')
  await studio.refus(corpsReservation(a, { creneau: sud, client: 'sud' }), 422, 'invalide')
})
test('V08 Refuser un titulaire donné dans le corps de réservation', async ({ studio }) => {
  const a = await studio.entrer('nora')
  await studio.refus(corpsReservation(a, { creneau: nord, identifiant: 'noe' }), 422, 'invalide')
})
test('V09 Refuser un champ que la pile réserve à son usage', async ({ studio }) => {
  const a = await studio.entrer('nora')
  for (const champ of ['_token', '_method', 'creneau_confirmation']) {
    await studio.refus(corpsReservation(a, { creneau: nord, [champ]: 'abc' }), 422, 'invalide')
  }
})
test('V10 Un caractère nul dans le créneau donne un refus ordinaire', async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nora'), nord + '\0'), [404, 422], { 404: 'introuvable', 422: 'invalide' }))
test('V11 Refuser une réservation démesurée', async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nora'), enorme), 413, 'invalide'))
test('T01 Refuser un créneau qui a déjà commencé', async ({ studio }) =>
  studio.refus(reserver(await studio.entrer('nora'), 'nord-passe'), 409, 'commence'))
// T02 compare deux instants égaux dans un essai interne de chaque pile.
test.describe('Début proche sur l’horloge réelle', () => {
  test.use({ proche: true })
  async function avantDebut(studio) {
    const a = await reservationNord(studio)
    panne(Date.now() < Date.parse(studio.debuts[nord]), 'la première réservation doit précéder le début')
    return a
  }
  test('T03 Nora retrouve sa réservation après le début, sans écriture', async ({ studio }) => {
    const a = await avantDebut(studio)
    await studio.apresDebut(nord)
    await studio.sansEcriture(reserver(a), confirmation(nord))
  })
  test('T04 Noe reçoit « commencé » avant « occupé » après le début', async ({ studio }) => {
    await avantDebut(studio)
    const noe = await studio.entrer('noe')
    await studio.apresDebut(nord)
    await studio.refus(reserver(noe), 409, 'commence')
  })
  test('T05 Sami ne voit plus son créneau après son début', async ({ studio }) => {
    const sami = await studio.entrer('sami')
    panne(Date.now() < Date.parse(studio.debuts[sud]), 'préparation du créneau sud trop tardive')
    await studio.apresDebut(sud)
    await studio.lister(sami, 'SudCommence')
  })
})
test('T06 Nora peut réserver aussi le créneau suivant', async ({ studio }) => {
  const a = await reservationNord(studio)
  await studio.reserver('nora', a, 'nord-suivant')
})

async function course(studio, memesPersonnes = false, reponsePerdue = false) {
  const noms = ['nora', memesPersonnes ? 'nora' : 'noe']
  const jetons = [await studio.entrer(noms[0]), await studio.entrer(noms[1])]
  const demandes = jetons.map(j => reserver(j))
  const avant = await studio.base()
  const debut = Date.now()
  const reponses = reponsePerdue
    ? await perdre(studio, envoyer => studio.concurrence(demandes, envoyer))
    : await studio.concurrence(demandes)
  const indice = reponses.findIndex(r => r.statut === 200)
  exige(indice >= 0, 'au moins une confirmation attendue dans la course')
  const perdant = 1 - indice
  studio.confirmer(reponses[indice], demandes[indice])
  if (memesPersonnes) studio.confirmer(reponses[perdant], demandes[perdant])
  else studio.refusEmis(reponses[perdant], demandes[perdant], 409, 'occupe')
  await studio.ajout(avant, noms[indice], nord, debut)
  return { gagnant: jetons[indice], perdant: jetons[perdant] }
}

test('S01 Deux membres attendent le verrou, une seule réservation réussit', ({ studio }) =>
  course(studio))
test('S02 Deux jetons de Nora attendent le verrou, une seule écriture réussit', ({ studio }) =>
  course(studio, true))
test('S03 Le gagnant retrouve sa réservation après la perte de sa réponse', async ({ studio }) => {
  const { gagnant } = await course(studio, false, true)
  await studio.sansEcriture(reserver(gagnant), confirmation(nord))
})
test('S04 Après le rejeu du gagnant, le perdant voit un créneau occupé', async ({ studio }) => {
  const { gagnant, perdant } = await course(studio, false, true)
  await studio.sansEcriture(reserver(gagnant), confirmation(nord))
  await studio.lister(perdant, 'Autre')
})

test('S05 Un droit retiré pendant l’attente du verrou est refusé', async ({ studio }) => {
  const noe = await studio.entrer('noe'), nora = await studio.entrer('nora')
  const demandes = [reserver(noe), reserver(nora)]
  const avant = await studio.base(), debut = Date.now()
  const [premiere, seconde] = await studio.concurrence(demandes, undefined, () => banc('profil', 'nora', 'lecteur'))
  studio.confirmer(premiere, demandes[0])
  studio.refusEmis(seconde, demandes[1], 403, 'interdit')
  await studio.ajout(avant, 'noe', nord, debut)
})

async function premierePerdue(studio) {
  const a = await studio.entrer('nora'), b = await studio.entrer('nora')
  const demande = reserver(a)
  const avant = await studio.base()
  const debut = Date.now()
  studio.confirmer(await perdre(studio, envoyer => envoyer(demande)), demande)
  await studio.ajout(avant, 'nora', nord, debut)
  return { a, b }
}

test('P01 Une confirmation émise puis jetée laisse réservation et trace', ({ studio }) =>
  premierePerdue(studio))
test('P02 Reprendre avec le jeton a sans écrire une seconde fois', async ({ studio }) => {
  const { a } = await premierePerdue(studio)
  await studio.sansEcriture(reserver(a), confirmation(nord))
})
test('P03 Reprendre aussi avec le jeton b de la même personne', async ({ studio }) => {
  const { b } = await premierePerdue(studio)
  await studio.sansEcriture(reserver(b), confirmation(nord))
})

async function erreurTrace(studio) {
  const a = await studio.entrer('nora')
  await studio.casserTrace(() => studio.refus(reserver(a), 500, 'erreur-interne'))
}
test('P04 L’échec SQL de la trace annule aussi la réservation et reste confidentiel', ({ studio }) =>
  erreurTrace(studio))
test('P05 Après retrait de la contrainte, Noe voit le créneau libre', async ({ studio }) => {
  await erreurTrace(studio)
  await studio.lister(await studio.entrer('noe'))
})
test('P06 Après cet échec, Noe peut réserver avec sa trace', async ({ studio }) => {
  await erreurTrace(studio)
  const noe = await studio.entrer('noe')
  await studio.lister(noe)
  await studio.reserver('noe', noe)
})

async function redemarrer(studio) {
  const jetons = await premierePerdue(studio)
  const avant = await studio.base()
  studio.description = await service('redemarrer', etat().duree)
  egal(await studio.base(), avant, 'mêmes identités, dates et liens après redémarrage')
  await studio.lister(jetons.a, 'Moi')
  return jetons
}

test('P07 Redémarrer et retrouver le créneau, sa trace et la session a', ({ studio }) =>
  redemarrer(studio))
test('P08 Après redémarrage, reprendre avec b sans nouvelle écriture', async ({ studio }) => {
  const { b } = await redemarrer(studio)
  await studio.sansEcriture(reserver(b), confirmation(nord))
})
test('P09 Après redémarrage, refuser encore la réservation de Noe', async ({ studio }) => {
  await redemarrer(studio)
  await studio.refus(reserver(await studio.entrer('noe')), 409, 'occupe')
})

test.describe('Sessions de courte durée', () => {
  test.beforeAll(() => reglerSession(donnees.dureeSessionExpireeSecondes))
  test.afterAll(() => reglerSession(donnees.dureeSessionSecondes))
  async function expire(studio) {
    const jeton = await studio.entrer('nora')
    const duree = donnees.dureeSessionExpireeSecondes * 1000
    const fin = Date.now() + duree
    await attendre(duree / 2)
    await studio.lister(jeton)
    await jusqua(fin, duree + 1000)
    return jeton
  }
  test('A03 Refuser toutes les opérations fermées à une session expirée', async ({ studio }) =>
    studio.refuserSession(await expire(studio)))
  test('A06 Refuser la réservation avec une session expirée', async ({ studio }) =>
    studio.refus(reserver(await expire(studio)), 401, 'identification'))
  test('A09 Refuser la déconnexion avec une session expirée', async ({ studio }) =>
    studio.refus(sortir(await expire(studio)), 401, 'identification'))
})
