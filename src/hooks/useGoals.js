// Objectifs patrimoniaux (data.objectifs)
import { useData } from '../contexts/DataContext'

export function useGoals() {
  const { data, patch } = useData()
  const objectifs = data?.objectifs || {}
  // Des champs simples, sans liste : patch les fusionne dans la section
  const saveGoals = (next) => patch({ objectifs: next })
  return { objectifs, saveGoals }
}
