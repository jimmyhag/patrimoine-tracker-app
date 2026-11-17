// Supports d'investissement personnalisés (data.investissements) : CRUD.
// Les journaux/cours de chaque support sont gérés par useInvestSection('inv:<id>').
import { useData } from '../contexts/DataContext'
import { uuid } from '../utils/format'

export function useInvestments() {
  const { data, modifier } = useData()
  const investissements = data?.investissements || []

  // Opérations nommées : chaque écriture part de la liste du serveur.
  const addInvestment = (inv) => {
    const id = uuid()
    modifier('ajouterSupport', { support: { id, cours: 0, items: [], ...inv } })
    return id
  }
  const updateInvestment = (id, partial) => modifier('modifierSupport', { id, partial })
  const removeInvestment = (id) => modifier('supprimerSupport', { id })

  return { investissements, addInvestment, updateInvestment, removeInvestment }
}
