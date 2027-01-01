import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const executer = promisify(execFile)
export const donnees = JSON.parse(readFileSync(new URL('../attentes/donnees.json', import.meta.url), 'utf8'))
export const etat = () => JSON.parse(readFileSync(process.env.SERVICE_ETAT, 'utf8'))

export async function commande(programme, args, options = {}) {
  try {
    return (await executer(programme, args, { timeout: 25000, killSignal: 'SIGKILL', ...options })).stdout
  } catch (e) {
    throw new Error(`PANNE DU BANC · ${programme} ${args[0]} · ${e.stderr?.trim() || e.code || e.message}`)
  }
}

export async function banc(...args) {
  const fichier = process.env.SERVICE_BANC
  const sortie = await commande(fichier, args, { cwd: dirname(fichier),
    timeout: args[0] === 'demarrer' ? 120000 : 25000 })
  try {
    return sortie.trim() ? JSON.parse(sortie) : undefined
  } catch {
    throw new Error(`PANNE DU BANC · JSON invalide pour ${args[0]}`)
  }
}

export async function service(action, duree) {
  const description = await banc(action, ...(action === 'demarrer' ? ['--session', String(duree)] : []))
  if (description?.adresses?.length !== 2 ||
      !description.adresses.every(a => /^https?:\/\/[^?#]+[^/?#]$/.test(a)) ||
      !description.tables || !description.lectures ||
      !Object.keys(description.tables).every(cle => typeof description.lectures[cle] === 'string' &&
        description.lectures[cle].trim() && typeof description.tables[cle] === 'string') ||
      Object.keys(description.tables).length !== Object.keys(description.lectures).length) {
    throw new Error('PANNE DU BANC · description du service incomplète')
  }
  writeFileSync(process.env.SERVICE_ETAT, JSON.stringify({ ...description, duree }))
  return description
}
