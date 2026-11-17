#!/usr/bin/env node
// 👥 Combien de gens utilisent vraiment l'app ?
//
// Un lien partagé ne dit rien : ce qui compte n'est pas qui a cliqué, c'est qui
// est REVENU. Ce script répond à ça, et à rien d'autre.
//
// CE QU'IL LIT, ET C'EST TOUT : pour chaque compte, la date de création du
// document et son champ `lastSync` (l'horodatage de la dernière écriture). Le
// masque de champs est envoyé à Firestore, donc les soldes, les comptes et les
// placements ne quittent même pas la base — ils ne sont ni téléchargés, ni
// affichés, ni écrits nulle part.
//
// CE QU'IL N'AFFICHE JAMAIS : aucun identifiant. Les lignes sont triées par
// date, sans uid ni e-mail. Compter ses utilisateurs ne demande pas de savoir
// qui ils sont, et une trace de CI se lit à plusieurs.
//
// Lancement : npm run utilisateurs (ou le workflow « Qui utilise l'app »).
import { jeton, lister, valeur } from './firestore-admin.mjs'

const JOUR = 86_400_000

const jours = (iso, maintenant) => (iso ? Math.floor((maintenant - Date.parse(iso)) / JOUR) : null)
const leJour = (iso) => (iso ? String(iso).slice(0, 10) : '?')

// « il y a 3 jours » se lit mieux qu'une date quand la question est « est-ce
// qu'il est revenu ? »
const depuis = (n) => (n == null ? 'jamais' : n === 0 ? "aujourd'hui" : n === 1 ? 'hier' : `il y a ${n} j`)

async function main() {
  const token = await jeton()
  const maintenant = Date.now()

  // Les documents users/{uid} n'existent QUE comme parents implicites : le doc
  // réel est users/{uid}/patrimoine/data. D'où showMissing.
  const comptes = await lister(token, 'users', { manquants: true, champs: [] })

  const lignes = []
  for (const c of comptes) {
    const uid = c.name.split('/').pop()
    const [doc] = await lister(token, `users/${uid}/patrimoine`, { champs: ['lastSync'] })
    if (!doc) continue // compte créé, rien enregistré : la connexion n'a rien donné
    const sync = valeur(doc.fields?.lastSync) || doc.updateTime
    lignes.push({ cree: doc.createTime, sync, age: jours(doc.createTime, maintenant), vu: jours(sync, maintenant) })
  }
  lignes.sort((a, b) => String(a.cree).localeCompare(String(b.cree)))

  const nouveaux = lignes.filter((l) => l.age <= 7).length
  const actifs7 = lignes.filter((l) => l.vu <= 7).length
  const actifs30 = lignes.filter((l) => l.vu <= 30).length
  // Revenus = arrivés il y a plus d'une semaine ET actifs depuis. C'est LA
  // seule ligne qui dise si l'app sert à quelque chose ; le reste est du trafic.
  const revenus = lignes.filter((l) => l.age > 7 && l.vu <= 7).length

  console.log(`\n👥 ${lignes.length} compte${lignes.length > 1 ? 's' : ''} avec des données enregistrées`)
  console.log(`   ${comptes.length - lignes.length} connexion(s) sans rien enregistré`)
  console.log(`\n   nouveaux (7 derniers jours) : ${nouveaux}`)
  console.log(`   actifs cette semaine        : ${actifs7}`)
  console.log(`   actifs ce mois              : ${actifs30}`)
  console.log(`   revenus après la 1ʳᵉ semaine: ${revenus}   ← le seul chiffre qui compte`)

  if (lignes.length) {
    console.log('\n   arrivé le    dernière activité')
    for (const l of lignes) console.log(`   ${leJour(l.cree)}   ${depuis(l.vu)}`)
  }
  console.log('')
}

main().catch((e) => {
  console.error(`❌ ${e.message}`)
  process.exit(1)
})
