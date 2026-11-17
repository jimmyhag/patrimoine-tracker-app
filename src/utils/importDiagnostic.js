// Que faire quand un import d'achats n'est pas lu ? — fonctions PURES, testées.
//
// Le pendant de statementDiagnostic.js, pour l'autre porte d'entrée : les
// fichiers d'achats (export CSV d'une plateforme, copier-coller d'un tableur).
// Un PDF de courtier, lui, passe par la même géométrie que les relevés et
// utilise rapportAnonyme() — c'est le même lecteur d'items.
//
// UN CSV N'A PAS DE GÉOMÉTRIE, et il n'en a pas besoin : neuf refus sur dix
// sont un intitulé de colonne jamais vu (« Quantity Transacted », « Montant
// de l'ordre »…). La correction tient alors en une ligne d'alias. Ce qu'il
// faut donc rapporter, c'est LA LIGNE D'EN-TÊTES TELLE QUELLE — elle ne
// contient jamais de données personnelles, seulement des noms de colonnes —
// plus quelques lignes de données pour vérifier les formats de nombre et de
// date.
//
// Ce qui est masqué dans les lignes de données : tout ce qui pourrait
// identifier (adresse de portefeuille, hash de transaction, identifiant de
// compte, e-mail). Ce qui reste : les nombres, les dates, et le vocabulaire
// court (« BUY », « Rewards », « Trade Republic ») — sans lui, impossible de
// corriger la reconnaissance des ventes et des dépôts.
import { masquerTexte } from './statementDiagnostic'

const LIGNES_ECHANTILLON = 6
const MAX_MOT = 20

// Un mot court, fait de lettres et d'espaces, est du vocabulaire : un sens
// d'opération ou un nom de plateforme. Dès qu'il mélange lettres et chiffres,
// ou qu'il s'allonge, c'est une référence — donc potentiellement identifiant.
const VOCABULAIRE = /^[\p{L}][\p{L} .&'-]{0,19}$/u

export function masquerCellule(cell) {
  const s = String(cell ?? '').trim()
  if (!s) return s
  if (s.includes('@')) return masquerTexte(s) // e-mail
  if (s.length <= MAX_MOT && VOCABULAIRE.test(s)) return s
  return masquerTexte(s)
}

const decouper = (ligne, sep) => ligne.split(sep).map((c) => c.trim())

const separateur = (ligne) =>
  ['\t', ';', ','].reduce((best, c) =>
    ligne.split(c).length > ligne.split(best).length ? c : best
  , ',')

/**
 * Ce que l'app a compris du fichier, en clair — même contrat que
 * diagnostiquer() pour les relevés : chaque point est acquis ou manquant.
 * @returns {Array<{ok: boolean, libelle: string}>}
 */
export function diagnostiquerImport(texte, parsed) {
  const lignes = String(texte || '').replace(/\r/g, '').split('\n').filter((l) => l.trim())
  const champs = parsed?.headerFields || []
  const points = []
  points.push({
    ok: lignes.length > 1,
    libelle: lignes.length > 1 ? `${lignes.length - 1} ligne${lignes.length > 2 ? 's' : ''} de données` : 'Fichier vide ou réduit à ses en-têtes',
  })
  points.push({
    ok: champs.includes('date'),
    libelle: champs.includes('date') ? 'Colonne de date reconnue' : 'Aucune colonne de date reconnue',
  })
  points.push({
    ok: champs.includes('montantBrut'),
    libelle: champs.includes('montantBrut') ? 'Colonne de montant reconnue' : 'Aucune colonne de montant reconnue',
  })
  points.push({
    ok: champs.includes('prixAchat') || champs.includes('qte'),
    libelle:
      champs.includes('prixAchat') || champs.includes('qte')
        ? 'Prix unitaire ou quantité reconnu'
        : 'Ni prix unitaire ni quantité : impossible de calculer le PRU',
  })
  points.push({
    ok: (parsed?.purchases?.length || 0) > 0,
    libelle: `${parsed?.purchases?.length || 0} achat${(parsed?.purchases?.length || 0) > 1 ? 's' : ''} reconnu${(parsed?.purchases?.length || 0) > 1 ? 's' : ''}`,
  })
  return points
}

/**
 * Rapport anonyme d'un import d'achats refusé.
 *
 * Rejouable tel quel : `parsePurchasesText(rapport.entetes + '\n' +
 * rapport.echantillon.join('\n'))` reproduit le refus.
 */
export function rapportAnonymeCsv(texte, parsed, contexte = {}) {
  const lignes = String(texte || '').replace(/\r/g, '').split('\n').filter((l) => l.trim())
  const sep = lignes.length ? separateur(lignes[0]) : ';'
  const echantillon = lignes.slice(1, 1 + LIGNES_ECHANTILLON).map((l) =>
    decouper(l, sep).map(masquerCellule).join(sep)
  )
  return {
    version: 2,
    source: 'achats-csv',
    app: contexte.app || null,
    // Verbatim : des noms de colonnes, jamais des données. C'est la ligne qui
    // répare le bogue dans la quasi-totalité des cas.
    entetes: lignes[0] || '',
    separateur: sep === '\t' ? '\\t' : sep,
    champsReconnus: parsed?.headerFields || [],
    lignes: Math.max(0, lignes.length - 1),
    achatsReconnus: parsed?.purchases?.length || 0,
    ventes: parsed?.ventes || 0,
    autres: parsed?.autres || 0,
    // Les messages d'erreur sont fabriqués par le parseur (« Ligne 12 ignorée :
    // date invalide ») — sauf celui des en-têtes, qui recopie la ligne d'en-tête.
    erreurs: (parsed?.errors || []).slice(0, 10),
    echantillon,
  }
}
