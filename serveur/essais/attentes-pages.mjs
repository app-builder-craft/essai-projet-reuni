import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { horsContrat } from './attentes.mjs'
import { verifierGeste, verifierPage, verifierPng, mediaPage } from './pages-a2ui.mjs'
import { publier } from './publier-pages.mjs'
import { test, demande, egal, exige, requete, verifier, banc, personnes } from './preuves.mjs'

export function attendrePages(fixture) {
  function cas(titre, essai) {
    if (horsContrat.has(titre.split(' ', 1)[0])) test.skip(titre, async () => {})
    else test(titre, async ({ api }) => {
      exige(fixture, 'jeu de données des pages requis', 'PANNE DU BANC')
      await essai(api)
    })
  }
  function appel(jeton, page, { version = 18, agent = fixture.agent + '/' + version, accept = mediaPage, geste, type = mediaPage } = {}) {
    const chemin = '/pages/' + page + (geste ? '/actions' : '')
    const a = demande(geste ? 'POST' : 'GET', chemin, geste, jeton)
    a.headers.accept = accept
    a.headers['user-agent'] = agent
    if (geste) a.headers['content-type'] = type
    return a
  }
  async function succes(api, a, surface, actions = {}) {
    const r = await api.envoyer(a)
    const corps = verifier(r, a, 200, mediaPage)
    verifierPage(corps, surface, actions)
    egal(r.headers.get('cache-control')?.split(',').map(h => h.trim()).sort(), ['no-store', 'private'], 'page hors cache')
    egal(r.headers.get('vary')?.toLowerCase().split(',').map(h => h.trim()).sort(),
      ['accept', 'user-agent'], 'sélection par média et version')
    return corps
  }
  function geste(valeur, changer = {}) {
    const corps = { version: 'v0.9', action: {
      name: fixture.action, surfaceId: fixture.formulaire, sourceComponentId: 'envoyer',
      timestamp: '2026-12-31T12:00:00Z', context: { [fixture.champ]: valeur }, ...changer,
    } }
    verifierGeste(corps)
    return corps
  }
  function valeurs(page) { return page.find(m => m.updateDataModel)?.updateDataModel.value }
  const lire = (api, jeton, page, options) => succes(api, appel(jeton, page, options), page)
  const actions = () => ({ [fixture.action]: { source: 'envoyer', champs: [fixture.champ] } })
  const formulaire = (api, jeton) => succes(api, appel(jeton, fixture.formulaire),
    fixture.formulaire, actions())
  const agir = (jeton, valeur, options = {}) =>
    appel(jeton, fixture.formulaire, { geste: geste(valeur), ...options })

  cas('PG01 Lire la page permise', async api => {
    const avant = await api.base()
    const a = await api.entrer(fixture.membre)
    exige(JSON.stringify(await lire(api, a, fixture.annonce)).includes(fixture.nouveau), 'annonce de la version courante')
    egal(await api.base(), avant, 'lecture sans écriture')
  })
  cas('PG02 Refuser la page interdite', async api => {
    const a = await api.entrer(fixture.lecteur)
    await api.refus(appel(a, fixture.annonce), 403, 'interdit')
  })
  cas('PG03 Cacher la page de l’autre client comme une page inconnue', async api => {
    const a = await api.entrer(fixture.membre)
    const b = await api.entrer(fixture.autre)
    await lire(api, b, fixture.etrangere)
    const etrangere = await api.refus(appel(a, fixture.etrangere), 404, 'introuvable')
    const absente = await api.refus(appel(a, 'absente'), 404, 'introuvable')
    egal(etrangere.texte, absente.texte, 'même corps 404')
  })
  cas('PG04 Refuser la session révoquée avant la négociation', async api => {
    const a = await api.entrer(fixture.membre)
    await lire(api, a, fixture.annonce)
    await api.sansEcriture(requete.sortir(a), undefined, 204)
    await api.refus(appel(a, fixture.annonce, { accept: 'application/json' }), 401, 'identification')
  })
  cas('PG05 Refuser le média incompatible et respecter q=0', async api => {
    const a = await api.entrer(fixture.membre)
    for (const accept of ['application/json', mediaPage + ';q=0, */*;q=1']) {
      await api.refus(appel(a, fixture.annonce, { accept }), 406, 'invalide')
    }
    await lire(api, a, fixture.annonce, { accept: 'application/*;q=0.5' })
  })
  cas('PG06 Retirer le droit entre lecture et geste et supprimer la donnée', async api => {
    const a = await api.entrer(fixture.membre)
    egal(valeurs(await formulaire(api, a))[fixture.champ], fixture.valeur, 'valeur personnelle initiale')
    await banc('profil', fixture.membre, fixture.profilLecture)
    const session = demande('GET', '/sessions', undefined, a)
    session.headers['user-agent'] = fixture.agent + '/18'
    const projection = verifier(await api.envoyer(session), session, 200, 'application/json')
    egal(projection.menu.find(entree => entree.chemin === '/' + fixture.formulaire)?.actions, [], 'geste retiré du menu')
    const reduite = JSON.stringify(await lire(api, a, fixture.formulaire))
    for (const secret of [fixture.champ, fixture.valeur, 'Button', 'TextField', fixture.action, 'envoyer']) {
      exige(!reduite.includes(secret), 'absence du champ, de sa valeur et du bouton')
    }
    await api.refus(agir(a, fixture.valeur), 403, 'interdit')
  })
  cas('PG07 Réserver et retrouver la page sans seconde écriture', async api => {
    const a = await api.entrer(fixture.membre)
    const avant = await api.base()
    const page = await formulaire(api, a)
    const aFaire = agir(a, valeurs(page)[fixture.champ])
    const apres = await succes(api, aFaire, fixture.formulaire, actions())
    exige(JSON.stringify(apres).includes(fixture.confirmation), 'page actualisée après la réservation')
    const base = await api.base()
    for (const table of fixture.tables) {
      egal(base[table].length, avant[table].length + 1, 'écriture unique dans ' + table)
      egal(base[table][0].personne, fixture.membre, 'écriture de la personne connectée')
      egal(base[table][0][fixture.champ], fixture.valeur, 'écriture du créneau demandé')
    }
    await succes(api, aFaire, fixture.formulaire, actions())
    egal(await api.base(), base, 'reprise sans écriture')
  })
  async function champRefuse(api, a, pointeur) {
    const r = await api.refus(a, 422, 'invalide')
    const erreurs = JSON.parse(r.texte).errors
    exige(erreurs?.[pointeur]?.some(message => message.trim()), 'message pour ' + pointeur)
  }
  cas('PG08 Refuser la valeur invalide avec son pointeur', async api => {
    const a = await api.entrer(fixture.membre)
    await champRefuse(api, agir(a, ''), '/' + fixture.champ)
  })
  cas('PG17 Expliquer les refus métier et la lecture seule', async api => {
    const a = await api.entrer(fixture.membre)
    const autre = await api.entrer(fixture.membreDuMemeClient)
    await formulaire(api, a)
    await succes(api, agir(autre, fixture.valeur), fixture.formulaire, actions())
    const echecs = []
    for (const [valeur, message] of [
      [fixture.valeurInconnue, "Ce créneau n'existe pas."],
      [fixture.valeur, 'Ce créneau est déjà pris.'],
      [fixture.valeurCommencee, 'Ce créneau a commencé.'],
    ]) {
      try {
        const refus = await api.refus(agir(a, valeur), 422, 'invalide')
        egal(JSON.parse(refus.texte).errors, { ['/' + fixture.champ]: [message] }, message)
      } catch (erreur) {
        echecs.push(valeur + ' · ' + erreur.message)
      }
    }
    await api.refus(appel(a, 'absente', { geste: geste(fixture.valeur) }), 404, 'introuvable')
    await banc('profil', fixture.membre, fixture.profilLecture)
    const session = demande('GET', '/sessions', undefined, a)
    session.headers['user-agent'] = fixture.agent + '/18'
    const projection = verifier(await api.envoyer(session), session, 200, 'application/json')
    exige(projection.chemins.includes(fixture.lecturePossible), 'destination annoncée autorisée')
    const page = await lire(api, a, fixture.formulaire)
    if (!JSON.stringify(page).includes(fixture.lectureSeule)) echecs.push('possibilités en lecture seule')
    exige(echecs.length === 0, echecs.join('\n'))
  })
  cas('PG09 Refuser le mauvais nom, la surface ou le bouton étranger', async api => {
    const a = await api.entrer(fixture.membre)
    for (const [propriete, valeur] of Object.entries({ name: 'inconnue', surfaceId: 'absente', sourceComponentId: 'absent' })) {
      await champRefuse(api, agir(a, fixture.valeur, { geste: geste(fixture.valeur, { [propriete]: valeur }) }),
        '/action/' + propriete)
    }
  })
  cas('PG10 Refuser les champs supplémentaires du contexte et de l’enveloppe', async api => {
    const a = await api.entrer(fixture.membre)
    await champRefuse(api, agir(a, fixture.valeur, { geste: geste(fixture.valeur, {
      context: { [fixture.champ]: fixture.valeur, client: 'invente' },
    }) }), '/action/context')
    await champRefuse(api, agir(a, fixture.valeur, { geste: { ...geste(fixture.valeur), superflu: true } }), '/action')
  })
  cas('PG11 Garder la page ancienne et projeter un menu compatible', async api => {
    const avant = await api.base()
    const membre = fixture.membre
    const anciennes = [16, '18abc', '-1', '', '2147483648', '999999999999999999999']
    const courantes = [fixture.annonce, fixture.formulaire]
    const telephone = 'example.studio.mobile/19'
    const autresClients = ['Mozilla/5.0 (Linux; Android 16) Chrome/142.0 Mobile Safari/537.36', 'curl/8.7.1']
    const candidat = JSON.parse(await readFile(new URL('../pages/candidat.json', import.meta.url)))
    const politique = JSON.parse(await readFile(new URL('../pages/politique.json', import.meta.url)))
    const variantes = Object.entries(candidat).map(([nom, variante]) => ({ ...politique[nom], ...variante }))
      .filter(variante => variante.client === personnes[membre].client)
      .sort((a, b) => b.depuis - a.depuis || Number(b.droit) - Number(a.droit))
    let menuCourant
    for (const [version, pages, agent = fixture.agent + '/' + version] of [
      [17, [fixture.annonce]], [18, courantes], [19, courantes, telephone],
      ...anciennes.map(version => [version, []]), ...autresClients.map(agent => [0, [], agent]),
    ]) {
      const session = requete.entrer({ identifiant: membre, mot_de_passe: fixture.motDePasse })
      session.headers['user-agent'] = agent
      const projeter = p => {
        const chemins = [...fixture.natif, ...pages.map(nom => '/' + nom)].sort()
        egal([...p.chemins].sort(), chemins, 'chemins compatibles')
        egal(p.menu.map(e => e.chemin).sort(), chemins, 'menu compatible')
        for (const entree of p.menu) {
          const variante = variantes.find(v => '/' + v.surface === entree.chemin && v.depuis <= version)
          if (variante?.titre !== undefined) egal(entree.titre, variante.titre, 'titre de la variante compatible')
        }
      }
      const p = verifier(await api.envoyer(session), session, 200, 'application/json')
      projeter(p)
      if (version === 18) menuCourant = p.menu
      if (version === 19) egal(p.menu, menuCourant, 'même menu en 18 et en 19')
      const relire = demande('GET', '/sessions', undefined, p.jeton)
      relire.headers['user-agent'] = session.headers['user-agent']
      const relue = verifier(await api.envoyer(relire), relire, 200, 'application/json')
      projeter(relue)
      egal(relue.menu, p.menu, 'même menu à la connexion et à la relecture')
    }
    const a = await api.entrer(membre)
    exige(JSON.stringify(await lire(api, a, fixture.annonce, { version: 17 })).includes(fixture.ancien), 'annonce conservée')
    const annonce = await lire(api, a, fixture.annonce)
    exige(JSON.stringify(annonce).includes(fixture.nouveau), 'annonce courante')
    egal(await lire(api, a, fixture.annonce, { agent: telephone }), annonce, 'même annonce en 18 et en 19')
    egal(await succes(api, appel(a, fixture.formulaire, { agent: telephone }), fixture.formulaire, actions()),
      await formulaire(api, a), 'même formulaire en 18 et en 19')
    for (const version of anciennes) {
      await api.refus(appel(a, fixture.annonce, { version }), 406, 'invalide')
    }
    await api.refus(appel(a, fixture.formulaire, { version: 17 }), 406, 'invalide')
    for (const agent of autresClients) {
      for (const page of courantes) await api.refus(appel(a, page, { agent }), 406, 'invalide')
    }
    egal(await api.base(), avant, 'aucune écriture métier')
  })
  cas('PG12 Conserver la dernière bonne publication après refus', async api => {
    const a = await api.entrer(fixture.membre)
    const avant = await api.base()
    const publication = process.env.PAGES_PUBLIEES
    if (!publication) {
      await lire(api, a, fixture.annonce)
      throw new Error('Publication indisponible')
    }
    const page = await lire(api, a, fixture.annonce)
    const dossier = await mkdtemp(join(dirname(publication), 'candidat-'))
    const candidat = join(dossier, 'candidat.json')
    const source = JSON.parse(await readFile(new URL('../pages/candidat.json', import.meta.url)))
    const politique = new URL('../pages/politique.json', import.meta.url)
    const ecran = source[fixture.variante]
    const originale = structuredClone(source)
    try {
      for (const [changer, message] of [
        [p => { p[fixture.variante].messages[1].updateComponents.components[0].variant = 17 }, /string|allowed values/],
        [p => { p[fixture.variante].messages[1].updateComponents.components[0].component = 'Inconnu' }, /allowed values|must be equal/],
        [p => { delete p[fixture.ancienneVariante] }, /Variante perdue/],
        [p => { p[fixture.variante].messages[1].updateComponents.components[0].text = 'a'.repeat(17000) }, /volumineuse/],
        [p => {
          const composants = p[fixture.varianteAvecGeste].messages[1].updateComponents.components
          composants.find(c => c.component === 'Button').action = {
            functionCall: { call: 'openUrl', args: { url: 'https://exemple.invalid' } },
          }
        }, /Chemin du menu/],
        [p => {
          const composants = p[fixture.varianteAvecGeste].messages[1].updateComponents.components
          composants.find(c => c.component === 'Button').action.event.name = 'autre'
        }, /Action indisponible/],
        [p => {
          const composants = p[fixture.varianteAvecGeste].messages[1].updateComponents.components
          composants[0].children.push('root')
        }, /cyclique/],
      ]) {
        const copie = structuredClone(source)
        changer(copie)
        await writeFile(candidat, JSON.stringify(copie))
        let refus
        try { await publier(candidat, publication, politique) } catch (erreur) { refus = erreur }
        exige(message.test(refus?.message), 'publication invalide refusée')
        egal(await lire(api, a, fixture.annonce), page, 'dernière bonne page encore servie')
        egal(await api.base(), avant, 'publication sans écriture métier')
      }
      ecran.messages[1].updateComponents.components[0].text = 'Nouvelle annonce valide'
      await writeFile(candidat, JSON.stringify(source))
      await publier(candidat, publication, politique)
      exige(JSON.stringify(await lire(api, a, fixture.annonce)).includes('Nouvelle annonce valide'), 'publication effective')
      exige(JSON.stringify(await lire(api, a, fixture.annonce, { version: 17 })).includes(fixture.ancien), 'version ancienne toujours valide')
    } finally {
      await writeFile(candidat, JSON.stringify(originale))
      await publier(candidat, publication, politique)
      await rm(dossier, { recursive: true, force: true })
    }
  })
  cas('PG13 Refuser le geste hors client, hors format ou révoqué', async api => {
    const a = await api.entrer(fixture.membre)
    const b = await api.entrer(fixture.autre)
    await api.refus(agir(b, fixture.autreValeur), 404, 'introuvable')
    await api.refus(agir(a, fixture.valeur, { accept: 'application/json' }), 406, 'invalide')
    await api.refus(agir(a, fixture.valeur, { type: 'application/json' }), 415, 'invalide')
    await api.sansEcriture(requete.sortir(a), undefined, 204)
    await api.refus(agir(a, fixture.valeur), 401, 'identification')
  })
  cas('PG14 Borner la taille du geste à 16 Kio', async api => {
    const a = await api.entrer(fixture.membre)
    const gesteBorne = agir(a, fixture.valeur)
    const taille = Buffer.byteLength(gesteBorne.body)
    const limite = 16 * 1024
    gesteBorne.body += ' '.repeat(limite - taille)
    await api.refus({ ...gesteBorne, body: gesteBorne.body + ' ' }, 413, 'invalide')
    const avant = await api.base()
    await succes(api, gesteBorne, fixture.formulaire, actions())
    const apres = await api.base()
    for (const table of fixture.tables) egal(apres[table].length, avant[table].length + 1, 'geste à la borne traité')
  })

  cas('PG15 Servir l’image de la seule variante accessible', async api => {
    const avant = await api.base()
    const agent = 'example.studio.mobile/20'
    const membre = await api.entrer(fixture.membre)
    const annonce = await lire(api, membre, fixture.annonce, { agent })
    const images = annonce.find(m => m.updateComponents).updateComponents.components
      .filter(c => c.component === 'Image')
    exige(images.length === 1, 'image illustrant la page publiée')
    const image = (jeton, version = agent) => {
      const a = demande('GET', images[0].url, undefined, jeton)
      a.headers['user-agent'] = version
      a.headers.accept = 'image/png, application/problem+json'
      return a
    }
    const a = image(membre)
    const rep = await api.envoyer(a)
    verifier(rep, a, 200, 'image/png')
    verifierPng(rep.octets)
    egal(rep.headers.get('cache-control'), 'private, no-store', 'image hors cache')
    await api.refus(image(undefined), 401, 'identification')
    await api.refus(image(membre, 'example.studio.mobile/19'), 404, 'introuvable')
    await api.refus(image(await api.entrer(fixture.lecteur)), 404, 'introuvable')
    await api.refus(image(await api.entrer(fixture.autre)), 404, 'introuvable')
    egal(await api.base(), avant, 'image lue sans écriture métier')
  })

  cas('PG16 Négocier DivKit et revenir à A2UI en publiant', async api => {
    const contrat = JSON.parse(await readFile(new URL('../contrat.json', import.meta.url)))
    const route = contrat.paths['/pages/{page}']
    const post = contrat.paths['/pages/{page}/actions']
    const json = 'application/json'
    const aDivkit = operation => Object.hasOwn(operation?.responses?.['200']?.content ?? {}, json)
    egal(aDivkit(route?.get), aDivkit(post?.post), 'même négociation pour la lecture et le geste')
    const a = await api.entrer(fixture.membre)
    const repli = await formulaire(api, a)
    if (!aDivkit(route?.get)) {
      await api.refus(appel(a, fixture.formulaire, { accept: json }), 406, 'invalide')
      return
    }
    const { temoin } = await import('./divkit/divkit-temoin.mjs')
    const { verifierDivkit } = await import('./divkit/pages-divkit.mjs')
    const original = new URL('../pages/candidat.json', import.meta.url)
    const politiqueOriginale = new URL('../pages/politique.json', import.meta.url)
    const pages = JSON.parse(await readFile(original))
    const regles = JSON.parse(await readFile(politiqueOriginale))
    const besoin = 'montrer-cacher'
    const nom = fixture.varianteAvecGeste
    Object.assign(pages[nom], { divkit: temoin(besoin), besoin, raison: 'La précision apparaît pendant la frappe.' })
    regles[nom].format = 'divkit'
    const dossier = await mkdtemp(join(dirname(process.env.PAGES_PUBLIEES), 'divkit-'))
    const candidat = join(dossier, 'candidat.json')
    const politique = new URL('divkit-politique.json', politiqueOriginale)
    const publication = process.env.PAGES_PUBLIEES
    const accept = mediaPage + ', ' + json
    const carte = r => {
      // Le contrat prévu accepte encore les services antérieurs à DivKit.
      egal(r.statut, 200, 'lecture ou geste réussi')
      egal(r.headers.get('content-type')?.split(';')[0], json, 'média DivKit')
      const corps = JSON.parse(r.texte)
      verifierDivkit(corps, fixture.formulaire, regles[nom], besoin, pages[nom].raison)
      return Object.fromEntries(corps.variables.map(v => [v.name, v.value]))
    }
    try {
      await writeFile(candidat, JSON.stringify(pages))
      await writeFile(politique, JSON.stringify(regles), { flag: 'wx' })
      await publier(candidat, publication, politique)
      const lecture = appel(a, fixture.formulaire, { accept })
      egal(carte(await api.envoyer(lecture))[fixture.champ], fixture.valeur, 'valeur issue du service')
      egal(await formulaire(api, a), repli, 'le même chemin reste lisible en A2UI')
      const exclu = appel(a, fixture.formulaire, { accept: 'application/json;q=0, */*' })
      egal(await succes(api, exclu, fixture.formulaire, actions()), repli, 'le joker ne demande pas DivKit')
      await champRefuse(api, agir(a, '', { accept }), '/' + fixture.champ)
      const ecriture = agir(a, fixture.valeur, { accept })
      egal(carte(await api.envoyer(ecriture)).etat, fixture.confirmation, 'geste et réponse DivKit')
      carte(await api.envoyer(ecriture))
      const base = await api.base()
      for (const table of fixture.tables) egal(base[table].length, 1, 'une seule écriture dans ' + table)
      await publier(original, publication, politiqueOriginale)
      const retour = await succes(api, lecture, fixture.formulaire, actions())
      egal(valeurs(retour).etat, fixture.confirmation, 'retour A2UI sur le même chemin')
    } finally {
      await publier(original, publication, politiqueOriginale)
      await rm(dossier, { recursive: true, force: true })
      await rm(politique, { force: true })
    }
  })

}
