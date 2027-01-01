import { writeFile } from 'node:fs/promises'

const [version, revision] = process.argv.slice(2)
if (!/^\d+\.\d+\.\d+$/.test(version) || !/^[0-9a-f]{40}$/.test(revision)) {
  throw new Error('Usage : node rassembler-divkit.mjs <version SDK> <commit DivKit complet>')
}

const paquet = new URL('./divkit/', import.meta.url)
const source = `https://raw.githubusercontent.com/divkit/divkit/${revision}/`

async function lire(chemin) {
  const reponse = await fetch(source + chemin)
  if (!reponse.ok) throw new Error(`${chemin} : HTTP ${reponse.status}`)
  return reponse
}

function references(v, noms) {
  if (typeof v?.$ref === 'string') {
    const nom = v.$ref.split('#')[0]
    if (nom && !/^[\w-]+\.json$/.test(nom)) throw new Error(`Référence inattendue : ${nom}`)
    if (nom) noms.add(nom)
  }
  if (v && typeof v === 'object') for (const enfant of Object.values(v)) references(enfant, noms)
}

const schemas = {}
const licence = await (await lire('LICENSE')).text()
let suivants = new Set(['div-data.json'])
while (suivants.size) {
  const lot = [...suivants].filter(nom => !Object.hasOwn(schemas, nom))
  suivants = new Set()
  while (lot.length) {
    await Promise.all(lot.splice(0, 12).map(async nom => {
      const schema = await (await lire('schema/' + nom)).json()
      schemas[nom] = schema
      references(schema, suivants)
    }))
  }
}
const tries = Object.fromEntries(Object.keys(schemas).sort().map(nom => [nom, schemas[nom]]))
await writeFile(new URL('schema.json', paquet), JSON.stringify({ version, revision, schemas: tries }) + '\n')
await writeFile(new URL('LICENSE', paquet), licence)
