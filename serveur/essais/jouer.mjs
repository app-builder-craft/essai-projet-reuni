import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { banc, commande, donnees, service } from './banc.mjs'
import { aVenir, horsContrat, ids } from './attentes.mjs'
import { droitsExiges } from './preuves.mjs'

const debut = performance.now()
const dossier = fileURLToPath(new URL('.', import.meta.url))
const travail = await mkdtemp('/tmp/service-http-')
const rapport = travail + '/bilan.json'
let postgres, demarre, processus, interruption
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    interruption = signal
    if (processus?.pid && processus.exitCode === null && processus.signalCode === null) {
      try { process.kill(-processus.pid, signal) } catch (e) {
        if (e.code !== 'ESRCH') erreur(e.message)
      }
    }
  })
}

function erreur(message) {
  process.exitCode = 1
  console.error(message)
}

async function bilan(attendus) {
  const resultat = JSON.parse(await readFile(rapport, 'utf8'))
  const essais = []
  function lire(suite) {
    essais.push(...(suite.specs ?? []))
    suite.suites?.forEach(lire)
  }
  resultat.suites.forEach(lire)
  const declares = new Map()
  for (const spec of essais) {
    const id = spec.title.match(/^([A-Z]{1,3}[0-9]{2,})\s/)?.[1]
    if (!attendus.includes(id)) erreur(`BILAN INVALIDE · essai inattendu · ${spec.title}`)
    declares.set(id, [...(declares.get(id) ?? []), ...spec.tests])
  }
  let joues = 0, reussis = 0
  const refus = new Set(), succes = new Set()
  for (const id of attendus) {
    const cas = declares.get(id) ?? []
    const essai = cas[0]
    const passage = essai?.results[0]
    let anomalie
    if (!essai) anomalie = 'absent'
    else if (cas.length !== 1) anomalie = 'en double'
    else if (essai.results.length > 1 || passage?.retry > 0) anomalie = 'rejoué'
    else if (horsContrat.has(id) && essai.expectedStatus === 'skipped' && passage?.status === 'skipped') {
      console.log(`${id} · sans objet · ${horsContrat.get(id)} absent du contrat prévu`)
      continue
    } else if (horsContrat.has(id)) anomalie = 'joué malgré son absence du contrat prévu'
    else if (essai.expectedStatus === 'skipped' || passage?.status === 'skipped') anomalie = 'sauté'
    else if (essai.expectedStatus !== 'passed' || !['passed', 'failed'].includes(passage?.status)) anomalie = 'interrompu ou marqué en échec'
    if (anomalie) {
      erreur(`BILAN INVALIDE · ${id} · ${anomalie}`)
      continue
    }
    const messages = passage.errors.map(e => e.message).filter(Boolean)
    if (messages.some(m => m.includes('PANNE DU BANC'))) {
      erreur(`${id} · ${messages.join('\n')}`)
      continue
    }
    const appels = (passage.annotations ?? []).filter(a => a.type === 'appel HTTP')
    if (!appels.length) {
      erreur(`BILAN INVALIDE · ${id} · aucun appel HTTP`)
      continue
    }
    const reussi = passage.status === 'passed' && essai.status === 'expected'
    if (reussi) {
      for (const { description } of appels) {
        const [nom, statut, connectee] = JSON.parse(description)
        if (statut === 403 && connectee) refus.add(nom)
        if (statut >= 200 && statut < 300) succes.add(nom)
      }
    }
    if (aVenir.includes(id)) {
      console.log(`${id} · à venir · ${reussi ? 'déjà tenue : retirez la marque dans une PR de règles' : 'pas encore tenue'}`)
      continue
    }
    joues++
    for (const a of passage.annotations ?? []) {
      if (a.type === 'preuve') {
        console.log(`${id} · ${a.description}`)
      }
    }
    if (reussi) reussis++
    else erreur(`${id} · ${messages.some(m => m.includes('REFUS MANQUÉ')) ? 'REFUS MANQUÉ' : 'ATTENTE MANQUÉE'}\n${messages.join('\n')}`)
  }
  for (const e of resultat.errors) erreur(`PANNE DU BANC · ${e.message}`)
  const exiges = attendus.length - aVenir.length - horsContrat.size
  console.log(`${joues}/${exiges} joués, ${reussis} réussis sur ${exiges}${aVenir.length ? ` · ${aVenir.length} à venir` : ''}`)
  for (const nom of droitsExiges) {
    if (!refus.has(nom)) erreur(`DROIT NON ÉPROUVÉ · ${nom} · aucun 403 avec une session valide`)
    if (!succes.has(nom)) erreur(`DROIT NON ÉPROUVÉ · ${nom} · aucun succès HTTP`)
  }
  if (aVenir.length && process.env.GITHUB_ACTIONS === 'true') console.log(`::warning::${aVenir.length} règle(s) à venir`)
}

try {
  if (process.argv.length !== 2) throw new Error('Usage : bun run test')
  if (!ids.length || ids.length !== new Set(ids).size) throw new Error('ATTENTES.md · liste vide ou doublon')
  process.env.SERVICE_BANC = fileURLToPath(new URL('../banc', import.meta.url))
  process.env.SERVICE_ETAT = travail + '/service.json'
  if (!process.env.PGHOST) {
    if (!/PostgreSQL\) 19\./.test(await commande('initdb', ['--version']))) {
      throw new Error('Placer les binaires PostgreSQL 19 dans le PATH')
    }
    const data = travail + '/data'
    Object.assign(process.env, { PGHOST: travail, PGPORT: '55432', PGUSER: 'studio', PGDATABASE: 'postgres' })
    await commande('initdb', ['-D', data, '-U', 'studio', '-E', 'UTF8', '--locale=C', '--auth-local=trust', '--auth-host=reject'])
    postgres = data
    await commande('pg_ctl', ['-D', data, '-l', travail + '/postgres.log', '-t', '15', '-w',
      '-o', `-k ${travail} -p ${process.env.PGPORT} -c listen_addresses=`, 'start'])
  }
  const candidat = fileURLToPath(new URL('../pages/candidat.json', import.meta.url))
  const pages = await access(candidat).then(() => true, erreur => {
    if (erreur.code === 'ENOENT') return false
    throw erreur
  })
  if (pages) {
    const { publier } = await import('./publier-pages.mjs')
    process.env.PAGES_PUBLIEES = travail + '/pages.json'
    await publier(candidat, process.env.PAGES_PUBLIEES, new URL('../pages/politique.json', import.meta.url))
  }
  if (interruption) throw new Error(interruption)
  demarre = true
  await service('demarrer', donnees.dureeSessionSecondes)
  if (interruption) throw new Error(interruption)
  processus = spawn(process.execPath, ['node_modules/@playwright/test/cli.js', 'test'], {
    cwd: dossier, detached: true, stdio: 'inherit',
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: rapport },
  })
  const [code] = await once(processus, 'exit')
  await bilan(ids)
  if (code !== 0 && !aVenir.length) process.exitCode = 1
} catch (e) {
  erreur(e.message.startsWith('PANNE DU BANC') ? e.message : `PANNE DU BANC · ${e.message}`)
} finally {
  let arrete = true
  if (demarre) await banc('arreter').catch(e => erreur(e.message))
  if (postgres) await commande('pg_ctl', ['-D', postgres, '-t', '15', '-m', 'fast', '-w', 'stop']).catch(e => {
    arrete = false
    erreur(e.message)
  })
  if (arrete) await rm(travail, { recursive: true, force: true })
  if (interruption) erreur(`Interrompu par ${interruption}`)
  console.log(`Durée totale ${((performance.now() - debut) / 1000).toFixed(2)} s`)
}
