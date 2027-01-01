import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { verifierDivkit } from './pages-divkit.mjs'
import { publier } from '../publier-pages.mjs'

import { masque, temoin } from './divkit-temoin.mjs'

const surface = 'reservation'
const actions = { reserver: { source: 'envoyer', champs: ['creneau'] } }
const raison = 'Le numéro doit être espacé pendant la frappe.'
const texte = (text, autre) => ({ type: 'text', text, ...autre })

for (const besoin of ['masque-de-saisie', 'montrer-cacher', 'calculer-comparer']) {
  test(besoin, () => verifierDivkit(temoin(besoin), surface, { actions }, besoin, raison))
}

test('DivKit reste motivé et présente une interaction qui manque à A2UI', () => {
  const carte = temoin('masque-de-saisie')
  assert.throws(() => verifierDivkit(carte, surface, { actions }, undefined, raison), /Besoin/)
  assert.throws(() => verifierDivkit(carte, surface, { actions }, 'dessin-a-toucher', raison), /natif/)
  assert.throws(() => verifierDivkit(carte, surface, { actions }, 'masque-de-saisie', ' '), /raison/)
  assert.throws(() => verifierDivkit(carte, surface, { actions }, 'montrer-cacher', raison), /A2UI suffit/)
  assert.throws(() => verifierDivkit(carte, surface, { actions }, 'calculer-comparer', raison), /A2UI suffit/)
  delete carte.states[0].div.items[2].mask
  assert.throws(() => verifierDivkit(carte, surface, { actions }, 'masque-de-saisie', raison), /A2UI suffit/)
})

test('Une propriété ignorée ne peut pas justifier une carte', () => {
  const carte = temoin('masque-de-saisie')
  carte.items = [carte.states[0].div.items.splice(2, 1)[0]]
  assert.throws(() => verifierDivkit(carte, surface, { actions }, 'masque-de-saisie', raison), /emplacement/i)
})

const refus = [
  ['Ajv contrôle les champs requis', /state_id/, carte => delete carte.states[0].state_id],
  ['Taille', /trop volumineuse/, carte => { carte.states[0].div.items[0].text = 'a'.repeat(16 * 1024) }],
  ['Blocs', /Nombre de blocs/, carte => carte.states[0].div.items.push(...Array.from({ length: 128 }, () => ({ type: 'text', text: 'x' })))],
  ['Profondeur', /Profondeur/, carte => {
    let parent = carte.states[0].div
    for (let i = 0; i < 15; i++) {
      const enfant = { type: 'container', items: [] }
      parent.items.push(enfant)
      parent = enfant
    }
  }],
  ['Adresse externe', /Adresse/, carte => carte.states[0].div.items.push(
    texte('Lien', { actions: [{ log_id: 'lien', url: 'https://exemple.invalid/' }] }))],
  ['Adresse image', /Adresse/, carte => carte.states[0].div.items.push(
    { type: 'image', image_url: 'https://exemple.invalid/a.png', accessibility: { description: 'Illustration' } })],
  ['Action automatique', /hors profil/, carte => { carte.states[0].div.visibility_actions = [] }],
  ['Envoi DivKit', /hors profil/, carte => { carte.states[0].div.items.at(-1).actions[0].typed.type = 'submit' }],
  ['Téléchargement', /hors profil/, carte => { carte.states[0].div.items.at(-1).actions[0].typed.type = 'download' }],
  ['Geste inconnu', /Geste DivKit/, carte => { carte.states[0].div.items.at(-1).actions[0].payload.name = 'autre' }],
  ['Champ du geste', /Liaison du geste/, carte => { carte.states[0].div.items.at(-1).actions[0].payload.context.creneau = 'autre' }],
  ['Masque sans formatage', /Masque/, carte => { carte.states[0].div.items[2].mask = { ...masque, pattern: '9999999999' } }],
]

for (const [nom, attendu, modifier] of refus) {
  test(nom, () => {
    const carte = temoin('masque-de-saisie')
    modifier(carte)
    assert.throws(() => verifierDivkit(carte, surface, { actions }, 'masque-de-saisie', raison), attendu)
  })
}

test('Politique et repli A2UI partagent une publication atomique', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'publication-divkit-'))
  try {
    const candidat = join(dossier, 'candidat.json')
    const politique = join(dossier, 'politique.json')
    const dest = join(dossier, 'publication.json')
    const pages = JSON.parse(readFileSync(new URL('../a2ui-catalogue/cas.json', import.meta.url)))
    const navigation = pages.pages.find(p => p.nom === 'Navigation locale v0.9').messages
    const messages = JSON.parse(JSON.stringify(navigation).replaceAll('"catalogue"', '"reservation"'))
    const page = { surface, messages, titre: 'Réservation' }
    const regle = { surface, client: 'nord', depuis: 19, droit: true, valeurs: [], actions: {}, menu: ['/studio'] }
    await writeFile(politique, JSON.stringify({ temoin: regle }))
    await writeFile(candidat, JSON.stringify({ temoin: page }))
    await publier(candidat, dest, politique)
    const avant = await readFile(dest, 'utf8')
    const besoin = 'masque-de-saisie'
    const divkit = temoin(besoin)
    divkit.states[0].div.items.pop()
    await writeFile(politique, JSON.stringify({ temoin: { ...regle, format: 'divkit' } }))
    await assert.rejects(publier(candidat, dest, politique), /Besoin/)
    assert.equal(await readFile(dest, 'utf8'), avant)
    await writeFile(candidat, JSON.stringify({ temoin: { ...page, divkit, besoin, raison } }))
    await publier(candidat, dest, politique)
    assert.deepEqual(JSON.parse(await readFile(dest, 'utf8')).temoin.messages, messages)
    for (let i = 0; i < 5; i++) {
      divkit.states[0].div.items.push({
        type: 'image', image_url: '/pages/images/photo-' + i + '.png',
        accessibility: { description: 'Illustration' },
      })
    }
    await writeFile(candidat, JSON.stringify({ temoin: { ...page, divkit, besoin, raison } }))
    await assert.rejects(publier(candidat, dest, politique), /Au plus 4 images/)
    await writeFile(politique, JSON.stringify({ temoin: regle }))
    await writeFile(candidat, JSON.stringify({ temoin: page }))
    await publier(candidat, dest, politique)
    assert.equal(await readFile(dest, 'utf8'), avant)
  } finally {
    await rm(dossier, { recursive: true, force: true })
  }
})
