// Dépenses ponctuelles (data.depenses) et dépenses fixes (data.recurrentes).
//
// Toute dépense DÉBITE un compte, comme un achat d'investissement : c'est ce
// qui permet au solde de rester juste sans connexion bancaire. Noter une
// dépense ou corriger son solde à la main mènent au même chiffre.
//
// Chaque écriture est une opération nommée (utils/operations.js) : la dépense
// s'ajoute à la liste du serveur, et non à celle que cet appareil avait sous
// les yeux.
import { useEffect, useRef } from 'react'
import { useData } from '../contexts/DataContext'
import { todayISO, uuid } from '../utils/format'
import { ajouterDepense, compteParDefaut, echeancesAAppliquer } from '../utils/depensesMois'

export function useDepenses() {
  const { data, modifier } = useData()
  const depenses = data?.depenses || []
  const recurrentes = data?.recurrentes || []
  const recurrentesAppliquees = data?.recurrentesAppliquees || []
  const comptes = data?.comptes || []
  const compteDefaut = compteParDefaut(comptes)

  // Identifiants et dates fixés ici : identiques à chaque rejeu (Q10, Q15).
  const addDepense = ({ montant, libelle, compteId }) => {
    if (!ajouterDepense([], { montant })) return false // montant nul ou invalide
    const maintenant = new Date()
    modifier('ajouterDepense', {
      id: uuid(),
      date: todayISO(maintenant),
      montant,
      libelle,
      compteId: compteId || null,
      today: maintenant.toISOString(),
    })
    return true
  }

  // Supprimer une dépense REND l'argent au compte : sinon une faute de frappe
  // corrigée laisserait le solde faux pour toujours.
  //
  // Exception : une régularisation (auto: true) peut aussi être annulée SANS
  // recréditer, si l'utilisateur a déjà remis le bon solde à la main (ex. un
  // découvert saisi par erreur, corrigé ensuite dans Comptes). Recréditer dans
  // ce cas doublerait l'argent — voir la question posée dans pages/Depenses.
  const removeDepense = (id, { recrediter = true } = {}) => modifier('supprimerDepense', { id, recrediter })

  const addRecurrente = (r) =>
    modifier('ajouterRecurrente', { recurrente: { id: uuid(), ...r }, today: new Date().toISOString() })
  const updateRecurrente = (id, partial) =>
    modifier('modifierRecurrente', { id, partial, today: new Date().toISOString() })
  const removeRecurrente = (id) => modifier('supprimerRecurrente', { id })

  return {
    depenses,
    recurrentes,
    recurrentesAppliquees,
    compteDefaut,
    addDepense,
    removeDepense,
    addRecurrente,
    updateRecurrente,
    removeRecurrente,
  }
}

/**
 * Prélèvement automatique des dépenses fixes échues, à l'ouverture de l'app.
 *
 * Un navigateur n'a pas de tâche planifiée : le seul moment où l'app peut agir
 * est celui où on l'ouvre. L'opération (`prelevement`) relit `dernierApplique`
 * sur le serveur : l'app peut être ouverte dix fois dans la journée, ou sur
 * deux appareils à la fois, le loyer n'est débité qu'une fois (Q5).
 */
export function useRecurrentesAuto() {
  const { data, modifier } = useData()
  const enCours = useRef(false)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `|| []` rend un tableau neuf quand la section est vide : un recalcul anodin sur un état vide
  const recurrentes = data?.recurrentes || []

  useEffect(() => {
    if (enCours.current || !recurrentes.length) return
    // La copie de l'appareil ne sert qu'à savoir s'il vaut la peine d'écrire :
    // ce qui est débité se décide sur le serveur.
    if (!echeancesAAppliquer(recurrentes).length) return
    enCours.current = true
    modifier('prelevement', { today: new Date().toISOString() })
    // Réarmé au prochain changement de données : une échéance qui tombe
    // pendant que l'app est ouverte sera prise au prochain rendu utile.
    const t = setTimeout(() => { enCours.current = false }, 3000)
    return () => clearTimeout(t)
  }, [recurrentes, modifier])
}
