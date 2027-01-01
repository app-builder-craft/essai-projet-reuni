import { readFileSync } from 'node:fs'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

const origine = 'https://a2ui.org/specification/v0_9/'
const schema = nom => JSON.parse(readFileSync(new URL(`a2ui-v0.9/${nom}.json`, import.meta.url)))
const ajv = addFormats(new Ajv2020({ strict: false }))
const catalogue = schema('catalog')
// Le protocole de l’atelier emploie un chemin du menu pour openUrl.
catalogue.functions.openUrl.properties.args.properties.url.format = 'uri-reference'
ajv.addSchema(catalogue, origine + 'catalog.json')
for (const nom of ['common_types', 'server_to_client', 'server_to_client_list']) ajv.addSchema(schema(nom))
const liste = ajv.getSchema(origine + 'server_to_client_list.json')
const action = ajv.compile(schema('client_to_server'))

export const mediaPage = 'application/a2ui+json'
export const budgetPage = 16 * 1024
export const octetsImage = 256 * 1024
const navigation = /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/
const image = /^\/pages\/images\/[A-Za-z0-9_-]{1,64}\.png$/
const controles = new Set(['required', 'length', 'numeric', 'email'])

function exiger(valide, message) {
  if (!valide) throw new Error(message)
}

export function verifierGeste(corps) {
  exiger(action(corps) && corps.action, 'Message d’action A2UI attendu')
}

export function verifierPng(octets) {
  exiger(octets.length >= 33 && octets.length <= octetsImage, 'Octets image hors limite')
  exiger(octets.subarray(0, 16).equals(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')), 'Image PNG attendue')
  const largeur = octets.readUInt32BE(16)
  const hauteur = octets.readUInt32BE(20)
  exiger(largeur > 0 && hauteur > 0 && largeur <= 2048 && hauteur <= 2048 &&
    largeur * hauteur <= 2_097_152, 'Dimensions image hors limite')
}

function borner(v, profondeur = 0) {
  if (v === null || typeof v !== 'object') return
  exiger(profondeur < 24, 'Profondeur JSON hors limite')
  Object.values(v).forEach(enfant => borner(enfant, profondeur + 1))
}

function lire(modele, chemin) {
  return chemin.split('/').slice(1).reduce((v, cle) => {
    const nom = cle.replaceAll('~1', '/').replaceAll('~0', '~')
    return v != null && Object.hasOwn(v, nom) ? v[nom] : undefined
  }, modele)
}

export function verifierPage(messages, surface, actions, menu = []) {
  exiger(Array.isArray(messages) && messages.length >= 2 && messages.length <= 3, 'Enveloppe de page invalide')
  borner(messages)
  exiger(Buffer.byteLength(JSON.stringify(messages)) <= budgetPage, 'Page trop volumineuse')
  const { version, createSurface } = messages[0]
  const catalogue091 = 'https://a2ui.org/specification/v0_9_1/catalogs/basic/catalog.json'
  exiger(messages.every(m => m.version === version) && (version === 'v0.9' || version === 'v0.9.1') &&
    (createSurface?.catalogId === catalogue.$id || (version === 'v0.9.1' && createSurface?.catalogId === catalogue091)),
  'Surface Basic attendue')
  const normalises = messages.map(m => ({ ...m, version: 'v0.9' }))
  normalises[0].createSurface = { ...createSurface, catalogId: catalogue.$id }
  exiger(liste(normalises), ajv.errorsText(liste.errors))
  const dessin = messages.slice(1).find(m => m.updateComponents)?.updateComponents
  const donnees = messages.slice(1).find(m => m.updateDataModel)?.updateDataModel
  exiger(createSurface.surfaceId === surface && !createSurface.sendDataModel && dessin?.surfaceId === surface &&
    (messages.length === 2 || (donnees?.surfaceId === surface && donnees.path === '/')), 'Une surface et un modèle racine attendus')
  const modele = donnees?.value ?? {}
  const parId = new Map(dessin.components.map(c => [c.id, c]))
  exiger(parId.size === dessin.components.length && parId.size <= 128, 'Nombre de composants ou identifiant en double')

  const images = new Set()
  const utilisees = new Set()
  const gestes = new Set()
  const declencheurs = new Set(dessin.components.map(c => c.trigger).filter(Boolean))
  function inspecter(v, appelUrl) {
    if (v === null || typeof v !== 'object') return
    if (typeof v.path === 'string' && v.path.startsWith('/')) utilisees.add(v.path)
    if (Object.hasOwn(v, 'call')) exiger(v === appelUrl || controles.has(v.call), 'Fonction refusée')
    Object.values(v).forEach(enfant => inspecter(enfant, appelUrl))
  }

  for (const c of parId.values()) {
    exiger(!['Video', 'AudioPlayer'].includes(c.component), 'Média refusé')
    exiger(c.variant !== 'obscured' && c.validationRegexp === undefined, 'Champ de secret ou regex refusé')
    exiger(c.weight === undefined || (Math.fround(c.weight) > 0 && Number.isFinite(Math.fround(c.weight))), 'Poids de disposition invalide')
    const pas = c.max - (c.min ?? 0)
    exiger(c.component !== 'Slider' || (Number.isFinite(pas) && pas <= 1_000_000), 'Allocation du curseur hors limite')
    if (c.component === 'Icon') exiger(!c.name?.svgPath, 'Icône du catalogue attendue')
    const appel = c.action?.functionCall
    if (appel) {
      const url = appel.args?.url
      exiger(!declencheurs.has(c.id) && appel.call === 'openUrl' && typeof url === 'string' &&
        (url === '/' || navigation.exec(url)?.[0] === url) && menu.includes(url), 'Chemin du menu attendu')
    }
    inspecter(c, appel)
    if (c.component === 'Image') {
      exiger(typeof c.url === 'string' && image.exec(c.url)?.[0] === c.url &&
        (typeof c.description === 'string' || c.description?.path), 'Image du service avec description attendue')
      images.add(c.url)
    }
    const geste = c.action?.event
    if (geste && !declencheurs.has(c.id) && actions !== undefined) {
      const autorise = Object.hasOwn(actions, geste.name) && actions[geste.name]
      const contexte = geste.context ?? {}
      exiger(autorise?.source === c.id && Object.keys(contexte).length === autorise.champs.length &&
        autorise.champs.every(cle => Object.hasOwn(contexte, cle)), 'Action indisponible sur cette page')
      gestes.add(geste.name)
    }
  }
  exiger(actions === undefined || gestes.size === Object.keys(actions).length, 'Action annoncée absente')
  exiger(images.size <= 4, 'Trop de ressources image')

  let vues = 0
  let nombreImages = 0
  const ancetres = new Set()
  const inactifs = new Set()
  function visiter(id, profondeur, portee, actif) {
    const c = parId.get(id)
    exiger(c && profondeur <= 16 && !ancetres.has(id), 'Arbre trop profond, cyclique ou incomplet')
    if (actif) exiger(++vues <= 128, 'Trop de vues')
    else if (inactifs.has(c)) return
    else inactifs.add(c)
    exiger(c.component !== 'List' || profondeur === 1, 'List doit occuper la racine')
    if (c.component === 'Image' && actif) {
      const d = c.description
      const description = typeof d === 'string' ? d : lire(modele, d.path.startsWith('/') ? d.path : portee + '/' + d.path)
      exiger(typeof description === 'string' && description.trim() && ++nombreImages <= 4, 'Image sans description ou trop d’images')
    }
    ancetres.add(id)
    const enfants = c.children
    for (const enfant of [c.child, c.trigger, c.content, ...(c.tabs ?? []).map(t => t.child)].filter(Boolean)) {
      visiter(enfant, profondeur + 1, portee, actif)
    }
    if (Array.isArray(enfants)) {
      exiger(new Set(enfants).size === enfants.length, 'Deux enfants de même identifiant')
      enfants.forEach(enfant => visiter(enfant, profondeur + 1, portee, actif))
    } else if (enfants) {
      const chemin = enfants.path.startsWith('/') ? enfants.path : portee + '/' + enfants.path
      const elements = actif ? lire(modele, chemin) : []
      exiger(Array.isArray(elements) && elements.length <= 24, 'Gabarit hors limite')
      if (!elements.length) visiter(enfants.componentId, profondeur + 1, chemin + '/0', false)
      elements.forEach((_, i) => visiter(enfants.componentId, profondeur + 1, chemin + '/' + i, true))
    }
    ancetres.delete(id)
  }
  visiter('root', 1, '', true)
  return { images, utilisees }
}
