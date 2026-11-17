// Paramètres (allocation cible, seuil d'alerte crypto, devise)
import { useData } from '../contexts/DataContext'

export function useSettings() {
  const { data, modifier } = useData()
  const parametres = data?.parametres || {}
  // La section porte une liste (sectionsMasquees, conservée pour les anciens
  // documents) : elle s'écrit par une opération, pas par patch.
  // `changes` : les seuls champs changés, fusionnés avec les réglages du
  // serveur (Q14).
  const saveSettings = (changes) => modifier('modifierParametres', { changes })
  return { parametres, saveSettings }
}
