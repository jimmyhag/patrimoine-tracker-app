#!/usr/bin/env node
// Vérification/mise à jour automatique des taux des livrets réglementés.
// Lancé par .github/workflows/taux-livrets.yml aux dates de révision
// (1ᵉʳ février / 1ᵉʳ août + relances). Lit les pages officielles
// service-public.fr, et :
//  - taux confirmés et différents → met à jour SAVINGS_PRODUCTS dans
//    src/utils/constants.js, commit, push, relance le déploiement ;
//  - lecture douteuse ou incohérente → ouvre une issue GitHub (jamais de
//    mise à jour hasardeuse).
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const SOURCES = {
  livretA: 'https://www.service-public.fr/particuliers/vosdroits/F2365',
  ldds: 'https://www.service-public.fr/particuliers/vosdroits/F2368',
  lep: 'https://www.service-public.fr/particuliers/vosdroits/F2367',
}
const CONSTANTS = 'src/utils/constants.js'

const stripHtml = (h) =>
  h
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')

// « Son taux est de 1,70 % » / « Taux annuel : 2,5 % » → 0.017 / 0.025
export function parseRate(text) {
  const m = text.match(/taux[^%]{0,120}?(\d{1,2}(?:[.,]\d{1,2})?)\s*%/i)
  if (!m) return null
  const rate = Number(m[1].replace(',', '.')) / 100
  return rate > 0.001 && rate < 0.1 ? rate : null
}

async function fetchRate(url) {
  // ⚠️ En-tête HTTP = ASCII uniquement (pas d'accents ni de tirets typographiques)
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; patrimoine-tracker-rate-check)' },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return parseRate(stripHtml(await res.text()))
}

const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] }).trim()

function openIssue(title, body) {
  try {
    const open = sh(`gh issue list --state open --search ${JSON.stringify(title + ' in:title')} --json number --jq length`)
    if (open !== '0') {
      console.log('Issue déjà ouverte, rien à faire.')
      return
    }
    execSync(`gh issue create --title ${JSON.stringify(title)} --body-file -`, {
      input: body,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'inherit'],
    })
    console.log('Issue ouverte :', title)
  } catch (e) {
    console.error("Impossible d'ouvrir l'issue :", e.message)
    process.exitCode = 1
  }
}

async function main() {
  const results = {}
  const errors = []
  for (const [key, url] of Object.entries(SOURCES)) {
    try {
      results[key] = await fetchRate(url)
      if (results[key] == null) errors.push(`${key} : taux introuvable dans la page`)
    } catch (e) {
      results[key] = null
      errors.push(`${key} : ${e.message}`)
    }
  }

  // Garde-fous de cohérence avant toute écriture : LA et LDDS toujours alignés,
  // LEP toujours ≥ Livret A. Au moindre doute : issue, pas de mise à jour.
  const { livretA, ldds, lep } = results
  const coherent =
    livretA != null && ldds != null && lep != null && Math.abs(livretA - ldds) < 0.005 && lep >= livretA - 0.001

  let src = readFileSync(CONSTANTS, 'utf8')
  const current = {}
  for (const key of Object.keys(SOURCES)) {
    const m = src.match(new RegExp(`${key}:\\s*\\{[^}]*?taux:\\s*([0-9.]+)`))
    current[key] = m ? Number(m[1]) : null
  }

  if (!coherent) {
    openIssue(
      '⚠️ Réviser les taux des livrets (vérification auto non concluante)',
      `La vérification automatique des taux n'a pas abouti.\n\n` +
        `Lus : ${JSON.stringify(results)}\nErreurs : ${errors.join(' · ') || 'aucune'}\n` +
        `Actuels dans l'app : ${JSON.stringify(current)}\n\n` +
        `→ Vérifier sur info.gouv.fr / service-public.fr et mettre à jour SAVINGS_PRODUCTS dans src/utils/constants.js.`
    )
    return
  }

  const changed = Object.keys(SOURCES).filter((k) => current[k] != null && Math.abs(results[k] - current[k]) > 0.0004)
  if (!changed.length) {
    console.log('Taux inchangés ✓', JSON.stringify(results))
    return
  }

  for (const key of changed) {
    src = src.replace(new RegExp(`(${key}:\\s*\\{[^}]*?taux:\\s*)[0-9.]+`), `$1${results[key]}`)
  }
  const today = new Date().toISOString().slice(0, 10).split('-').reverse().join('/')
  src = src.replace(/Taux en vigueur depuis le [0-9/]+/, `Taux en vigueur depuis le ${today}`)
  writeFileSync(CONSTANTS, src)

  const resume = changed.map((k) => `${k} → ${(results[k] * 100).toFixed(2).replace('.', ',')} %`).join(', ')
  sh('git config user.name "taux-livrets-bot"')
  sh('git config user.email "github-actions[bot]@users.noreply.github.com"')
  sh(`git commit -am ${JSON.stringify(`Taux livrets : mise à jour automatique (${resume})`)}`)
  sh('git push origin main')
  // Un push fait avec GITHUB_TOKEN ne redéclenche pas les workflows :
  // on relance le déploiement explicitement.
  try {
    sh('gh workflow run firebase-deploy.yml --ref main')
  } catch (e) {
    console.error('Relance du déploiement à faire à la main :', e.message)
  }
  console.log('Taux mis à jour et poussés ✓', resume)
}

// Exécution seulement en lancement direct (pas à l'import, ex. pour tester parseRate)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e)
    openIssue('⚠️ Réviser les taux des livrets (script en erreur)', 'Erreur du script update-taux : ' + String(e))
    process.exitCode = 1
  })
}
