import { readFileSync } from 'node:fs'
import { parse } from 'yaml'

export const contratPrevu = parse(readFileSync(new URL('../attentes/contrat-prevu.yaml', import.meta.url), 'utf8'))

function operation(nom) {
  const [methode, chemin] = nom.split(' ')
  return contratPrevu.paths[chemin]?.[methode.toLowerCase()]
}

function lire(nom) {
  return readFileSync(new URL('../attentes/' + nom, import.meta.url), 'utf8')
}
const textes = [lire('ATTENTES.md'), lire('PAGES.md')]
const texte = textes.join('\n')
const identifiant = /^([A-Z]{1,3}[0-9]{2,})(?:\s|$)/
// Une règle compte où qu'elle soit écrite : une ligne de tableau qui commence par un identifiant.
// Dans la partie Exemples, toute autre ligne de tableau est une erreur, jamais un oubli silencieux.
let partie = ''
const lignes = texte.split('\n').flatMap(ligne => {
  partie = ligne.match(/^## +(.+?)\s*$/)?.[1] ?? partie
  const brute = ligne.trim()
  if (!brute.startsWith('|') && !(partie === 'Exemples' && brute.includes('|'))) return []
  const cellules = brute.replace(/^\||\|$/g, '').split('|').map(c => c.trim())
  const id = cellules[0].match(identifiant)?.[1]
  if (id && cellules.length > 1) {
    const liee = cellules[0].match(/<!-- contrat: ([A-Z]+ \/[^ ]+) -->/)?.[1]
    const prevue = liee && operation(liee)
    return [{
      id,
      horsContrat: liee && !prevue ? liee : undefined,
      aVenir: (!liee || prevue !== undefined) &&
        (prevue?.['x-stability-level'] === 'draft' || cellules.some(c => c.includes('**à venir**'))),
    }]
  }
  if (partie !== 'Exemples' || cellules[0] === 'ID' || cellules.every(c => /^:?-+:?$/.test(c))) return []
  throw new Error('ATTENTES.md · ligne d’exemple invalide · ' + brute)
})
export const ids = lignes.map(({ id }) => id)
export const horsContrat = new Map(lignes.filter(ligne => ligne.horsContrat).map(ligne => [ligne.id, ligne.horsContrat]))
export const aVenir = lignes.filter(ligne => ligne.aVenir).map(({ id }) => id)

// Les opérations ouvertes sont nommées, chacune avec son exemple : jamais un oubli.
export function ouvertes(titre) {
  const sections = textes.flatMap(texte => texte.split(new RegExp(`^## ${titre}\\s*$`, 'm'))[1]?.split(/^## /m)[0] ?? '')
  const lignes = sections.flatMap(section => section.trim().split('\n').filter(ligne => ligne.startsWith('- ')))
  return lignes.flatMap(ligne => {
    const entree = ligne.match(/^- `([A-Z]+ \/[^`]+)` \(([A-Z]{1,3}[0-9]{2,})(?:, \*\*à venir\*\*)?\)$/)
    if (!entree || !ids.includes(entree[2])) {
      throw new Error('ATTENTE MANQUÉE · ' + titre + ' · opération sans cas HTTP dans ATTENTES.md · ' + ligne)
    }
    if (horsContrat.get(entree[2]) === entree[1]) return []
    return [entree[1]]
  }).sort()
}
