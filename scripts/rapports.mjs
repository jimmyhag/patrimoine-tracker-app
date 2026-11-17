#!/usr/bin/env node
// 📮 Relève la boîte aux lettres des rapports d'échec de lecture.
//
// L'app dépose dans la collection Firestore `rapports` la géométrie ANONYMISÉE
// des documents qu'elle a refusés (relevé PDF, import d'achats) — voir
// src/services/rapports.js. Personne ne peut relire cette collection depuis
// l'app : seules les clés d'administration du projet y accèdent, et c'est ce
// script qui s'en sert.
//
// Ce qu'il fait, à chaque passage :
//   1. lit les rapports déposés ;
//   2. en fait des CAS DE TEST versionnés dans rapports/ — un fichier par
//      document refusé, rejouable tel quel :
//         parseStatement(rapport.items)        (relevé, source « releve »)
//         parsePdfAchats(rapport.items)        (PDF de courtier, « achats »)
//         parsePurchasesText(entetes + lignes) (CSV, « achats-csv »)
//   3. SUPPRIME le document de Firestore — la boîte se vide, les rapports
//      vivent désormais dans le dépôt, où ils sont lisibles et diffables ;
//   4. écrit un résumé de la fournée dans rapports/_derniers.md (non versionné,
//      il sert de corps d'issue au workflow).
//
// L'uid du déposant n'est JAMAIS recopié dans le dépôt : il ne sert qu'à
// regrouper les envois d'une même personne le temps de la relève.
//
// Identification : GOOGLE_APPLICATION_CREDENTIALS ou FIREBASE_SERVICE_ACCOUNT
// (le JSON du compte de service, celui du CI). Le compte doit avoir accès aux
// données Firestore — rôle roles/datastore.user. Sans ce rôle, l'API répond
// 403 et le script le dit clairement plutôt que de finir en trace de pile.
import { mkdirSync, writeFileSync } from 'node:fs'
import { jeton, lister, supprimer, valeur } from './firestore-admin.mjs'
import { resumeRapport, signature } from '../src/utils/rapportEnvoi.js'

const RACINE = new URL('..', import.meta.url).pathname
const DOSSIER = `${RACINE}rapports`

// ---------------------------------------------------------------------------

const slug = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'inconnu'

async function main() {
  const token = await jeton()
  const docs = await lister(token, 'rapports', { taille: 100 })
  mkdirSync(DOSSIER, { recursive: true })
  if (!docs.length) {
    console.log('Aucun rapport en attente.')
    writeFileSync(`${DOSSIER}/_derniers.md`, '', 'utf8')
    return
  }

  const lignes = []
  const vus = new Map() // signature → nombre de rapports, pour ne pas croire à N bogues

  for (const d of docs) {
    const id = d.name.split('/').pop()
    const champs = d.fields || {}
    let rapport
    try {
      rapport = JSON.parse(valeur(champs.json) || '{}')
    } catch {
      console.warn(`⚠ ${id} : JSON illisible, laissé en place`)
      continue
    }
    const recu = valeur(champs.cree) || d.createTime
    const sig = signature(rapport)
    vus.set(sig, (vus.get(sig) || 0) + 1)

    const nom = `${String(recu).slice(0, 10)}-${slug(resumeRapport(rapport))}-${id.slice(0, 6)}.json`
    // L'uid ne suit pas dans le dépôt : il n'a servi qu'à la relève.
    writeFileSync(
      `${DOSSIER}/${nom}`,
      JSON.stringify({ recu, app: valeur(champs.app), tronque: valeur(champs.tronque), ...rapport }, null, 1),
      'utf8'
    )
    await supprimer(token, d.name)
    lignes.push(`- \`rapports/${nom}\` — ${resumeRapport(rapport)}`)
    console.log(`NOUVEAU rapports/${nom} :: ${resumeRapport(rapport)}`)
  }

  const groupes = [...vus.entries()].sort((a, b) => b[1] - a[1])
  const resume = [
    `${lignes.length} rapport${lignes.length > 1 ? 's' : ''} de lecture refusée relevé${lignes.length > 1 ? 's' : ''}.`,
    '',
    ...lignes,
    '',
    '**Regroupés par gabarit** (même producteur de PDF + même banque + même façon d’échouer) :',
    ...groupes.map(([sig, n]) => `- ${n}× \`${sig}\``),
    '',
    'Chaque fichier est un cas de test : `parseStatement(rapport.items)` pour un relevé, `parsePdfAchats(rapport.items)` pour un PDF d’achats, `parsePurchasesText([entetes, ...echantillon].join("\\n"))` pour un CSV.',
  ].join('\n')
  writeFileSync(`${DOSSIER}/_derniers.md`, resume, 'utf8')
  console.log(`\n${lignes.length} rapport(s) écrit(s) dans rapports/ et retiré(s) de Firestore.`)
}

main().catch((e) => {
  console.error(`❌ ${e.message}`)
  process.exit(1)
})
