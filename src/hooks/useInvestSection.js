// Section d'investissement générique : les 3 sections historiques du schéma v1
// (bourse / cryptoEth / cryptoBtc) ET les supports personnalisés de
// data.investissements (clés préfixées « inv: »). Même interface pour tous :
// agrégats PRU/PnL + CRUD sur items[] + mise à jour du cours.
import { useMemo } from 'react'
import { useData } from '../contexts/DataContext'
import { aggregatePurchases, cashImpact } from '../utils/calculations'
import { CUSTOM_PREFIX, SECTIONS, customSectionConfig } from '../utils/constants'
import { uuid } from '../utils/format'

export function useInvestSection(sectionKey) {
  const { data, patch, modifier } = useData()
  const isCustom = String(sectionKey).startsWith(CUSTOM_PREFIX)
  const invId = isCustom ? sectionKey.slice(CUSTOM_PREFIX.length) : null
  const investissements = data?.investissements || []
  const inv = isCustom ? investissements.find((i) => i.id === invId) : null

  const config = isCustom
    ? customSectionConfig(inv || { id: invId, nom: '?', type: 'action' })
    : SECTIONS[sectionKey]
  const section = isCustom ? inv || { items: [], cours: 0 } : data?.[sectionKey] || { items: [], cours: 0 }

  const agg = useMemo(
    () => aggregatePurchases(section.items, section.cours),
    [section.items, section.cours]
  )

  // Le journal (items[]) est une liste : chaque écriture est une opération
  // nommée, appliquée au journal du serveur — un achat noté sur un autre
  // appareil n'est pas effacé par celui-ci. Le cours d'une section v1 est un
  // champ simple (patch) ; celui d'un support personnalisé vit dans la liste
  // investissements (opération).
  // `coursAt` : heure de la cotation (ISO). Un cours saisi à la main n'en a
  // pas : l'heure d'un ancien cours récupéré, laissée en place, le daterait à tort.
  const setCours = (cours, coursAt = null) =>
    isCustom ? modifier('coursSupport', { id: invId, cours, coursAt }) : patch({ [sectionKey]: { cours, coursAt } })

  // `compteId` : compte débité (achat) ou crédité (vente) dans la MÊME
  // écriture que l'opération, et seulement si elle y entre à cet instant —
  // rejouée, elle ne débite pas deux fois (Q10). Rend le mouvement du compte,
  // en euros, pour l'écran.
  const addPurchase = (item, { compteId = null } = {}) => {
    modifier('ajouterAchat', { sectionKey, item: { id: uuid(), ...item }, compteId })
    return Math.round(cashImpact(item) * 100) / 100
  }
  // Import en masse : une seule écriture Firestore pour tout le lot
  const addPurchases = (lot) =>
    modifier('ajouterAchats', { sectionKey, items: lot.map((i) => ({ id: uuid(), ...i })) })
  const updatePurchase = (item) => modifier('modifierAchat', { sectionKey, item })
  const removePurchase = (id) => modifier('supprimerAchat', { sectionKey, id })
  // Vider tout le journal (pour refaire un import propre)
  const clearPurchases = () => modifier('viderAchats', { sectionKey })

  return { config, section, agg, addPurchase, addPurchases, updatePurchase, removePurchase, clearPurchases, setCours }
}
