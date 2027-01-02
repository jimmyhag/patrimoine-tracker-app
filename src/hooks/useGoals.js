// Objectifs patrimoniaux (data.objectifs)
import { useData } from '../contexts/DataContext'
import { currentMonthKey, todayISO, uuid } from '../utils/format'

export function useGoals() {
  const { data, patch, modifier } = useData()
  const objectifs = data?.objectifs || {}
  // Des champs simples, sans liste : patch les fusionne dans la section
  const saveGoals = (next) => patch({ objectifs: next })
  // Paie reçue aujourd'hui (recueLe : date ISO), ou déclaration annulée (null).
  // Elle touche aussi la photo du mois, donc une liste : une opération nommée.
  const declarerPaie = (recueLe, montant = null) =>
    modifier('declarerPaie', { recueLe, montant, mois: currentMonthKey(), entree: { id: uuid(), date: todayISO() } })
  return { objectifs, saveGoals, declarerPaie }
}
