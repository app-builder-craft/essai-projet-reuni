import { readFileSync } from 'node:fs'
import Ajv from 'ajv'
import addFormats from 'ajv-formats'
import { budgetPage } from '../pages-a2ui.mjs'

const { version, schemas } = JSON.parse(readFileSync(new URL('./schema.json', import.meta.url)))
const racine = `https://divkit.tech/schema/${version}/`
const ajv = addFormats(new Ajv({ strict: false }))
ajv.addFormat('color', /^#(?:[a-f0-9]{6}|[a-f0-9]{8})$/i)
ajv.removeKeyword('id') // common.json expose ses fragments sous leurs noms DivKit.

// Le schéma DivKit décrit les valeurs littérales. Le profil ci-dessous borne les expressions admises.
function expressions(schema, parent) {
  if (Array.isArray(schema)) return schema.map(v => expressions(v, parent))
  if (!schema || typeof schema !== 'object') return schema
  const literal = Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, expressions(v, k)]))
  if (literal.type === 'dict') literal.type = 'object'
  if (literal.format === 'uri') literal.format = 'uri-reference'
  return parent === 'properties' ? Object.fromEntries(Object.entries(literal).map(([k, v]) => [
    k, v.supports_expressions !== false && ['visibility', 'text_color', 'hint_color', 'font_size', 'color'].includes(k)
      ? { anyOf: [v, { type: 'string', pattern: '^@\\{[^{}]+\\}$' }] } : v,
  ])) : literal
}

for (const [nom, schema] of Object.entries(schemas)) {
  ajv.addSchema(expressions(schema), racine + nom)
}
let schemaDivKit
const identifiant = /^[A-Za-z][A-Za-z0-9_]{0,47}$/
const chemin = /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/
const png = /^\/pages\/images\/[A-Za-z0-9_-]{1,64}\.png$/
const propriete = new Set((
  'log_id states state_id div variables type value name id items orientation ' +
  'text text_color font_size font_size_unit hint_color hint_text keyboard_type max_length ' +
  'max_visible_lines text_variable mask raw_text_variable pattern pattern_elements key regex ' +
  'width height unit margins paddings left top right bottom background color ' +
  'visibility actions typed payload url context accessibility description state_description mode image_url scale'
).split(' '))
const types = new Set(['container', 'text', 'input', 'image', 'string', 'fixed_length',
  'fixed', 'match_parent', 'wrap_content', 'solid', 'custom'])
const couleurs = /^@\{atelier(Encre|Fond|Accent|SurAccent|Erreur|Contour)\}$/
const liaison = /^@\{([A-Za-z][A-Za-z0-9_]{0,47})\}$/
const condition = /^@\{([A-Za-z][A-Za-z0-9_]{0,47}) == '[A-Za-z0-9 ]{1,32}' \? 'visible' : 'gone'\}$/
const calcul = /^@\{toString\(\(toInteger\((\w+)\) !: 0\) ([+*<>-]) \(toInteger\((\w+)\) !: 0\)\)\}$/

function exiger(ok, message) {
  if (!ok) throw new Error(message)
}

export function verifierDivkit(divkit, surface, regle, besoin, raison) {
  const admis = ['montrer-cacher', 'calculer-comparer', 'masque-de-saisie']
  exiger(admis.includes(besoin), 'Besoin DivKit attendu. Dessin tactile en Compose natif')
  exiger(typeof raison === 'string' && raison.trim().split(/\s+/).length >= 3 &&
    raison.length <= 240, 'Une phrase de raison est requise')
  exiger(divkit && Buffer.byteLength(JSON.stringify(divkit)) <= budgetPage, 'Page trop volumineuse')
  let blocs = 0
  const champs = new Set()
  const variables = new Set()
  const temoins = new Map()
  const images = new Set()
  const boutons = []
  const mesures = new Set(['text', 'image'])
  const menus = regle.menu ?? []

  function visiter(v, profondeur, cle, emplacement) {
    if (v === null || typeof v !== 'object') return
    exiger(profondeur < 24, 'Profondeur JSON hors limite')
    if (Array.isArray(v)) {
      v.forEach(n => visiter(n, profondeur + 1, cle, emplacement))
      return
    }
    if (Object.hasOwn(v, 'type')) exiger(++blocs <= 128, 'Nombre de blocs hors limite')
    if (cle === 'context') return
    exiger(Object.keys(v).every(k => propriete.has(k)), 'Propriété DivKit hors profil')
    exiger(!Object.hasOwn(v, 'type') || types.has(v.type) ||
      (cle === 'accessibility' && ['button', 'text', 'image', 'edit_text', 'header', 'auto'].includes(v.type)),
    'Type DivKit hors profil')
    const bloc = ['container', 'text', 'input', 'image'].includes(v.type) && cle !== 'accessibility'
    if (bloc) {
      exiger(emplacement === 'bloc', 'Emplacement de bloc invalide')
    }
    if (v.type === 'string') {
      exiger(cle === 'variables' && identifiant.test(v.name) && typeof v.value === 'string' &&
        !v.name.startsWith('atelier') && !v.name.endsWith('Erreur') && !variables.has(v.name) &&
        !v.value.includes('@{'), 'Variable DivKit invalide')
      variables.add(v.name)
    }
    if (bloc && v.type === 'input') {
      exiger(identifiant.test(v.text_variable) && !champs.has(v.text_variable) &&
        ['single_line_text', 'number', 'phone'].includes(v.keyboard_type) &&
        typeof v.accessibility?.description === 'string' && v.accessibility.description.trim() &&
        Number.isInteger(v.max_length) && v.max_length >= 1 && v.max_length <= 240, 'Champ DivKit invalide')
      champs.add(v.text_variable)
      if (v.mask) {
        const { pattern, raw_text_variable: brut, pattern_elements: elements } = v.mask
        exiger(v.mask.type === 'fixed_length' && /^(?=.{3,24}$)9+(?:[ -]9+)+$/.test(pattern) &&
          brut !== v.text_variable && elements?.length === 1 && elements[0].key === '9' &&
          elements[0].regex === '[0-9]', 'Masque de chiffres attendu')
        champs.add(brut)
        temoins.set('masque-de-saisie', () => variables.has(brut))
      }
      const regle = condition.exec(v.visibility)
      if (regle) temoins.set('montrer-cacher', () => regle[1] !== v.text_variable && champs.has(regle[1]))
    }
    if (bloc && v.type === 'text' && typeof v.text === 'string') {
      const regle = calcul.exec(v.text)
      if (regle) temoins.set('calculer-comparer', () => regle[1] !== regle[3] &&
        champs.has(regle[1]) && champs.has(regle[3]))
    }
    if (Object.hasOwn(v, 'image_url')) {
      exiger(v.type === 'image' && png.test(v.image_url) && v.accessibility?.description?.trim(),
        'Adresse ou description image refusée')
      images.add(v.image_url)
    }
    if (Object.hasOwn(v, 'actions')) {
      exiger(bloc && mesures.has(v.type) && Array.isArray(v.actions) && v.actions.length === 1,
        'Un seul effet par geste explicite')
      boutons.push(v)
    }
    for (const [k, n] of Object.entries(v)) {
      if (k === 'url') exiger(cle === 'actions' && chemin.test(n) && menus.includes(n), 'Adresse DivKit refusée')
      if (k === 'variables') exiger(v === divkit, 'Variables locales hors profil')
      if (typeof n === 'number') exiger(n >= 0 && n <= 2048, 'Nombre DivKit hors limite')
      if (typeof n === 'string' && n.includes('@{')) {
        exiger((k === 'visibility' && condition.test(n)) ||
          (['state_description', 'text'].includes(k) && liaison.test(n)) ||
          (k === 'text' && calcul.test(n)) ||
          (['text_color', 'color', 'hint_color'].includes(k) && couleurs.test(n)) ||
          (k === 'font_size' && /^@\{atelier(Corps|Titre)\}$/.test(n)), 'Expression DivKit hors profil')
      }
      const enfant = v === divkit && k === 'states' ? 'etat'
        : (emplacement === 'etat' && k === 'div') || (bloc && v.type === 'container' && k === 'items')
          ? 'bloc' : undefined
      visiter(n, profondeur + 1, k, enfant)
    }
  }
  visiter(divkit, 0)
  exiger(divkit.log_id === surface && divkit.states?.length === 1, 'Une seule surface DivKit attendue')
  exiger([...champs].every(nom => variables.has(nom)), 'Variable de saisie absente')
  schemaDivKit ??= ajv.getSchema(racine + 'div-data.json')
  exiger(schemaDivKit(divkit), ajv.errorsText(schemaDivKit.errors))
  exiger(temoins.get(besoin)?.(), 'A2UI suffit')
  const envoyees = new Set()
  for (const { id, actions: [action] } of boutons) {
    if (Object.hasOwn(action, 'url')) {
      exiger(Object.keys(action).every(cle => ['log_id', 'url'].includes(cle)), 'Lien DivKit invalide')
      continue
    }
    const { typed, payload } = action
    const nom = payload?.name
    const attendu = Object.hasOwn(regle.actions, nom) && regle.actions[nom]
    exiger(typed?.type === 'custom' && Object.keys(typed).length === 1 && attendu &&
      id === attendu.source && action.log_id === id && Object.keys(action).length === 3 &&
      Object.keys(payload).length === 2 && payload.context && !Array.isArray(payload.context) &&
      Object.keys(payload.context).length === attendu.champs.length, 'Geste DivKit inconnu')
    for (const champ of attendu.champs) {
      exiger(champs.has(champ) && payload.context[champ] === '@{' + champ + '}', 'Liaison du geste invalide')
    }
    envoyees.add(nom)
  }
  exiger(Object.keys(regle.actions).every(nom => envoyees.has(nom)), 'Geste DivKit absent')
  return { images, variables }
}
