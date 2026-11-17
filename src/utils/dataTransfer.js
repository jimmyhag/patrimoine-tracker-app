// Sauvegarde / restauration des données (export JSON, import validé) et
// téléchargement de fichiers — logique pure testée, hors composants.
import { DEFAULT_DATA } from './constants'

// Déclenche le téléchargement d'un contenu par le navigateur
export function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

// §8.7 — export JSON horodaté de toutes les données
export function exportData(data) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')
  downloadFile(`patrimoine-tracker-export-${stamp}.json`, JSON.stringify(data, null, 2), 'application/json')
}

// Valide et normalise un export JSON pour la restauration : ne garde que les
// clés connues du schéma v1 et retombe sur les défauts pour le reste.
export function sanitizeImport(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const KNOWN = ['comptes', 'bourse', 'cryptoEth', 'cryptoBtc', 'investissements', 'historique', 'provisions', 'projets', 'reglesDepenses', 'objectifs', 'parametres']
  if (!KNOWN.some((k) => k in raw)) return null
  const section = (key) => ({
    ...DEFAULT_DATA[key],
    ...(raw[key] && typeof raw[key] === 'object' ? raw[key] : {}),
    items: Array.isArray(raw[key]?.items) ? raw[key].items : [],
  })
  return {
    ...DEFAULT_DATA,
    comptes: Array.isArray(raw.comptes) ? raw.comptes : [],
    historique: Array.isArray(raw.historique) ? raw.historique : [],
    provisions: Array.isArray(raw.provisions) ? raw.provisions : [],
    investissements: Array.isArray(raw.investissements) ? raw.investissements : [],
    projets: Array.isArray(raw.projets) ? raw.projets : [],
    reglesDepenses:
      raw.reglesDepenses && typeof raw.reglesDepenses === 'object' && !Array.isArray(raw.reglesDepenses)
        ? raw.reglesDepenses
        : {},
    bourse: section('bourse'),
    cryptoEth: section('cryptoEth'),
    cryptoBtc: section('cryptoBtc'),
    objectifs: { ...DEFAULT_DATA.objectifs, ...(raw.objectifs || {}) },
    parametres: { ...DEFAULT_DATA.parametres, ...(raw.parametres || {}) },
    theme: raw.theme === 'light' ? 'light' : 'dark',
    tourEtapes:
      raw.tourEtapes && typeof raw.tourEtapes === 'object' && !Array.isArray(raw.tourEtapes)
        ? raw.tourEtapes
        : {},
  }
}
