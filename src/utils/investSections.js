// Quels supports d'investissement existent pour CET utilisateur — fonctions
// PURES, testées.
//
// Règle unique, qui remplace l'ancien masquage : personne n'a de support imposé
// au démarrage. Un nouveau venu arrive avec un onglet Invest vide et ajoute
// lui-même ce qu'il possède (n'importe quelle crypto, action ou ETF).
//
// Les trois sections historiques du schéma v1 (S&P 500, ETH, BTC) ne sont donc
// plus « de départ » : elles n'apparaissent que si elles contiennent des
// opérations — ce qui est le cas des comptes existants, qui ne voient aucun
// changement. Corollaire : une section vide disparaît d'elle-même (rien à
// masquer), et une section qui contient de l'argent ne peut pas disparaître
// (rien ne se cache).
import { SECTIONS } from './constants'
import { toNum } from './format'

const LEGACY_KEYS = Object.keys(SECTIONS) // bourse, cryptoEth, cryptoBtc

/** Une section historique n'existe que si elle porte au moins une opération. */
export function sectionPresente(data, key) {
  return (data?.[key]?.items?.length || 0) > 0
}

/** Les sections historiques réellement utilisées, dans l'ordre du schéma. */
export function sectionsPresentes(data) {
  return LEGACY_KEYS.filter((k) => sectionPresente(data, k))
}

/**
 * Cibles d'allocation effectives : celle d'une section absente vaut zéro.
 * Sans ça, un nouveau venu hériterait d'objectifs (« 65 % de S&P 500 ») pour
 * des supports qu'il n'a pas — et le total des pourcentages afficherait une
 * incohérence impossible à corriger depuis l'écran.
 */
export function cibleEffective(data, key, valeurStockee) {
  return sectionPresente(data, key) ? valeurStockee : 0
}

// Cible crypto : un seul réglage désormais. Les comptes qui avaient réglé ETH,
// BTC et « ajoutées » séparément retrouvent leur total tant qu'ils n'ont pas
// touché aux Réglages (migration douce, aucune donnée réécrite).
// (Vit ici, et non dans calculations, parce que « quelle cible pour quelle
// poche » est précisément le sujet de ce module — et que pochePresente en a
// besoin sans pouvoir importer calculations, qui l'importe déjà.)
export function cibleCrypto(parametres = {}) {
  const unique = toNum(parametres.cibleCrypto)
  if (unique > 0) return unique
  return toNum(parametres.cibleCryptoEth) + toNum(parametres.cibleCryptoBtc) + toNum(parametres.cibleCryptoAutres)
}

// La cible que l'utilisateur a DEMANDÉE pour une poche, quelle que soit sa
// provenance : saisie à la main dans Réglages, ou écrite par son plan.
const CIBLE_DE_LA_POCHE = { bourse: 'cibleBourse', actions: 'cibleActions' }

function cibleChoisie(data, key) {
  const p = data?.parametres || {}
  if (key === 'crypto') return cibleCrypto(p) > 0
  const cle = CIBLE_DE_LA_POCHE[key]
  return cle ? toNum(p[cle]) > 0 : false
}

/**
 * Une POCHE d'allocation existe-t-elle pour cet utilisateur ? Les poches
 * génériques regroupent la section historique correspondante ET les supports
 * ajoutés : inutile de demander une cible « Bourse & ETF » à quelqu'un qui n'a
 * ni ETF ni action.
 *
 * 🎯 …ET une poche qu'il s'est FIXÉE existe aussi, même vide. « Aucun support
 * imposé » veut dire que l'app n'en impose pas — pas qu'elle efface ce que
 * l'utilisateur a demandé. Quelqu'un qui met 5 % d'actions en direct dans son
 * plan n'en détient encore aucune, par définition : c'est justement l'écart
 * qu'il faut voir pour savoir qu'il reste quelque chose à acheter. Sans cette
 * règle, le plan affichait une cible que les Réglages cachaient et que le
 * Conseiller remettait à zéro — la poche disparaissait à l'instant même où
 * elle devenait utile.
 */
export function pochePresente(data, key) {
  if (cibleChoisie(data, key)) return true
  const invs = data?.investissements || []
  // « bourse » désigne désormais les FONDS : la section historique (un ETF
  // S&P 500) et les supports ajoutés qui ne sont ni crypto ni action en direct.
  if (key === 'bourse')
    return sectionPresente(data, 'bourse') || invs.some((i) => i.type !== 'crypto' && i.type !== 'action')
  // Les actions en direct forment leur propre poche : détenir une société et
  // détenir un indice ne se pilotent pas avec la même cible.
  if (key === 'actions') return invs.some((i) => i.type === 'action')
  // Une seule poche crypto : ETH, BTC et tout ce que l'utilisateur a ajouté.
  // On se répartit entre bourse et crypto, pas entre deux cryptos.
  if (key === 'crypto')
    return (
      sectionPresente(data, 'cryptoEth') ||
      sectionPresente(data, 'cryptoBtc') ||
      invs.some((i) => i.type === 'crypto')
    )
  return sectionPresente(data, key)
}
