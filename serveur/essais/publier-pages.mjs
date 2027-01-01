import { fileURLToPath } from 'node:url'
import { open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { budgetPage, octetsImage, verifierPage, verifierPng } from './pages-a2ui.mjs'

const lire = async fichier => JSON.parse(await readFile(fichier, 'utf8'))

export async function publier(candidat, destination, politique) {
  const regles = await lire(politique)
  const dossierImages = join(dirname(politique instanceof URL ? fileURLToPath(politique) : politique), 'images')
  const texte = await readFile(candidat, 'utf8')
  if (Buffer.byteLength(texte) > 8 * budgetPage) throw new Error('Publication trop volumineuse')
  const variantes = JSON.parse(texte)
  if (Object.keys(regles).some(nom => !Object.hasOwn(variantes, nom))) throw new Error('Variante perdue')
  const selections = new Set()
  for (const [nom, { surface, messages, titre, divkit, besoin, raison }] of Object.entries(variantes)) {
    if (!Object.hasOwn(regles, nom) || regles[nom].surface !== surface) throw new Error('Variante inconnue')
    const { client, depuis, droit, actions, format = "a2ui" } = regles[nom]
    if (typeof client !== 'string' || !client || !Number.isInteger(depuis) || depuis < 1 ||
      depuis > 2147483647 || typeof droit !== 'boolean') throw new Error('Sélection de variante invalide')
    const selection = JSON.stringify([client, surface, depuis, droit])
    if (selections.has(selection)) throw new Error('Deux variantes pour la même sélection')
    selections.add(selection)
    if (titre !== undefined && (typeof titre !== 'string' || !titre.trim() || titre.length > 120)) {
      throw new Error('Titre de menu invalide')
    }
    const { images, utilisees } = verifierPage(messages, surface, actions, regles[nom].menu)
    variantes[nom] = { surface, client, depuis, droit, titre, messages }
    if (format === 'divkit') {
      const module = './divkit/pages-divkit.mjs'
      const { verifierDivkit } = await import(module).catch(erreur => {
        if (erreur.code === 'ERR_MODULE_NOT_FOUND' && erreur.url === new URL(module, import.meta.url).href) {
          throw new Error('Kit de publication DivKit absent. Voir attentes/PAGES.md.', { cause: erreur })
        }
        throw erreur
      })
      const carte = verifierDivkit(divkit, surface, regles[nom], besoin, raison)
      for (const url of carte.images) images.add(url)
      if (images.size > 4) throw new Error('Au plus 4 images par variante')
      const emplacements = regles[nom].valeurs
      if (!Array.isArray(emplacements) || emplacements.some(cle => !carte.variables.has(cle)) ||
        divkit.variables?.some(({ name, value }) => emplacements.includes(name) && value !== '')) {
        throw new Error('Emplacements DivKit invalides')
      }
      Object.assign(variantes[nom], { format, divkit, besoin, raison })
    } else if (format !== 'a2ui' || divkit !== undefined || besoin !== undefined || raison !== undefined) {
      throw new Error('Format de publication invalide')
    }
    if (images.size) {
      variantes[nom].images = Object.fromEntries(await Promise.all([...images].map(async url => {
        const nom = url.split('/').at(-1)
        const fichier = await open(join(dossierImages, nom), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
        try {
          const tampon = Buffer.alloc(octetsImage + 1)
          if (!(await fichier.stat()).isFile()) throw new Error('Fichier image ordinaire attendu')
          let longueur = 0
          while (longueur < tampon.length) {
            const { bytesRead } = await fichier.read(tampon, longueur, tampon.length - longueur, longueur)
            if (!bytesRead) break
            longueur += bytesRead
          }
          const octets = tampon.subarray(0, longueur)
          verifierPng(octets)
          return [nom, octets.toString('base64')]
        } finally {
          await fichier.close()
        }
      })))
    }
    const valeurs = messages.find(m => m.updateDataModel)?.updateDataModel.value ?? {}
    const emplacements = regles[nom].valeurs
    const statiques = regles[nom].donnees ?? []
    if (!Array.isArray(emplacements) || !Array.isArray(statiques)) throw new Error('Politique des données invalide')
    const noms = [...emplacements, ...statiques]
    if (new Set(noms).size !== noms.length || Object.keys(valeurs).length !== noms.length ||
      noms.some(cle => typeof cle !== 'string' || !Object.hasOwn(valeurs, cle) ||
        ![...utilisees].some(p => p === '/' + cle || p.startsWith('/' + cle + '/'))) ||
      emplacements.some(cle => valeurs[cle] !== '')) throw new Error('Emplacements de données invalides')
  }
  const precedente = await lire(destination).catch(erreur => {
    if (erreur.code !== 'ENOENT') throw erreur
  })
  for (const [nom, variante] of Object.entries(precedente ?? {})) {
    if (variantes[nom]?.surface !== variante.surface ||
      ['client', 'depuis', 'droit'].some(cle => Object.hasOwn(variante, cle) && variantes[nom][cle] !== variante[cle])) {
      throw new Error(`Variante perdue (${nom})`)
    }
  }
  const temporaire = destination + '.' + randomUUID()
  try {
    await writeFile(temporaire, JSON.stringify(variantes), { flag: 'wx' })
    await rename(temporaire, destination)
  } finally {
    await rm(temporaire, { force: true })
  }
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 5) throw new Error('Usage : node publier-pages.mjs candidat.json publication.json politique.json')
    await publier(...process.argv.slice(2))
  } catch (erreur) {
    console.error(erreur.message)
    process.exitCode = 1
  }
}
