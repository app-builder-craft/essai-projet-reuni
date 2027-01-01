import { readFileSync } from 'node:fs'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publier } from './publier-pages.mjs'
import { verifierPage, verifierPng } from './pages-a2ui.mjs'

const cas = JSON.parse(readFileSync(new URL('a2ui-catalogue/cas.json', import.meta.url)))

for (const { nom, accepte, messages } of cas.pages) {
  test(nom, () => {
    const lire = () => verifierPage(messages, 'catalogue', undefined, ['/studio'])
    if (accepte) assert.doesNotThrow(lire)
    else assert.throws(lire)
  })
}

function image({ taille, largeur, hauteur }) {
  const octets = Buffer.alloc(taille)
  Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(octets)
  octets.writeUInt32BE(largeur, 16)
  octets.writeUInt32BE(hauteur, 20)
  return octets
}

for (const essai of cas.images) {
  test(essai.nom, () => {
    const lire = () => verifierPng(image(essai))
    if (essai.accepte) assert.doesNotThrow(lire)
    else assert.throws(lire)
  })
}

test('La publication embarque seulement l’image contrôlée et garde l’ancienne en cas de refus', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'publication-catalogue-'))
  try {
    const candidat = join(dossier, 'candidat.json')
    const politique = join(dossier, 'politique.json')
    const destination = join(dossier, 'publie.json')
    const fichier = join(dossier, 'images', 'lucioles.png')
    await mkdir(join(dossier, 'images'))
    const messages = cas.pages[0].messages
    const titre = 'Catalogue des lucioles'
    await writeFile(candidat, JSON.stringify({ catalogue: { surface: 'catalogue', messages, titre } }))
    await writeFile(politique, JSON.stringify({ catalogue: {
      surface: 'catalogue', client: 'nord', depuis: 19, droit: true, valeurs: [],
      donnees: ['choix', 'date', 'niveau', 'courriel', 'accord', 'lignes'],
      actions: { reserver: { source: 'reserver', champs: ['creneau'] } },
    } }))
    const regles = JSON.parse(await readFile(politique, 'utf8'))
    await writeFile(fichier, image(cas.images[0]))
    await writeFile(politique, JSON.stringify({ catalogue: { ...regles.catalogue, donnees: [] } }))
    await assert.rejects(publier(candidat, destination, politique), /Emplacements de données/)
    await writeFile(politique, JSON.stringify(regles))
    await publier(candidat, destination, politique)
    const publication = await readFile(destination, 'utf8')
    assert.equal(JSON.parse(publication).catalogue.titre, titre)
    assert.equal(JSON.parse(publication).catalogue.images['lucioles.png'], image(cas.images[0]).toString('base64'))
    for (const essai of cas.images.filter(e => !e.accepte)) {
      await writeFile(fichier, image(essai))
      await assert.rejects(publier(candidat, destination, politique))
      assert.equal(await readFile(destination, 'utf8'), publication)
    }
  } finally {
    await rm(dossier, { recursive: true, force: true })
  }
})

test('Un chemin bien formé doit figurer au menu déclaré', () => {
  const { messages } = cas.pages.find(p => p.nom === 'Navigation locale v0.9')
  assert.throws(() => verifierPage(messages, 'catalogue', undefined, ['/annonce']), /Chemin du menu/)
})

test('Ajv refuse le composant inconnu et une propriété hors catalogue', () => {
  const messages = structuredClone(cas.pages[0].messages)
  const composant = messages[1].updateComponents.components[1]
  composant.inconnue = true
  assert.throws(() => verifierPage(messages, 'catalogue'))
  delete composant.inconnue
  composant.component = 'Inconnu'
  assert.throws(() => verifierPage(messages, 'catalogue'))
})

test('Une référence cyclique et une page trop grosse sont refusées', () => {
  const messages = structuredClone(cas.pages[0].messages)
  const racine = messages[1].updateComponents.components[0]
  racine.children = ['root']
  assert.throws(() => verifierPage(messages, 'catalogue'), /cyclique/)
  racine.children = ['titre']
  messages[1].updateComponents.components[1].text = 'x'.repeat(16_384)
  assert.throws(() => verifierPage(messages, 'catalogue'), /volumineuse/)
})

test('La publication borne les paramètres que Material convertit en allocations et en poids', () => {
  const messages = structuredClone(cas.pages[0].messages)
  const composants = messages[1].updateComponents.components
  const curseur = composants.find(c => c.component === 'Slider')
  const enfant = composants.find(c => c.id === 'icone')
  curseur.max = 2_147_483_648
  assert.throws(() => verifierPage(messages, 'catalogue'), /Allocation du curseur/)
  curseur.max = 10
  enfant.weight = 0
  assert.throws(() => verifierPage(messages, 'catalogue'), /Poids de disposition/)
  enfant.weight = 1
  assert.doesNotThrow(() => verifierPage(messages, 'catalogue'))
})
