// Historique mensuel : entrées enrichies (net, Δ) + CRUD + snapshot du mois courant
// (manuel ou automatique à la première ouverture du mois).
import { useEffect, useMemo, useRef } from 'react'
import { useData } from '../contexts/DataContext'
import { useToast } from '../contexts/ToastContext'
import { computeGlobal, processHistory } from '../utils/calculations'
import { currentMonthKey, monthKey, monthLabel, todayISO, uuid } from '../utils/format'
import { memePhoto, valeursDuMois } from '../utils/operations'

export function useHistory() {
  const { data, modifier } = useData()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `|| []` rend un tableau neuf quand la section est vide : un recalcul anodin sur un état vide
  const historique = data?.historique || []
  const entries = useMemo(() => processHistory(historique), [historique])

  const hasCurrentMonthSnapshot = useMemo(
    () => historique.some((h) => monthKey(h.date) === currentMonthKey()),
    [historique]
  )

  // Chaque écriture est une opération nommée : elle s'applique à
  // l'historique du serveur.
  const addEntry = (entry) => modifier('ajouterEntree', { entree: { id: uuid(), ...entry } })
  const updateEntry = (entry) => modifier('modifierEntree', { entree: entry })
  const removeEntry = (id) => modifier('supprimerEntree', { id })

  // Snapshot : remplace l'entrée du mois courant par les valeurs actuelles
  // (arrondies) — comparées à la photo du serveur, rien si elles sont égales (Q6).
  const takeSnapshot = () => {
    if (!data) return null
    const mois = currentMonthKey()
    modifier('photoDuMois', { mois, entree: { id: uuid(), date: todayISO() } })
    return mois
  }

  return { historique, entries, hasCurrentMonthSnapshot, addEntry, updateEntry, removeEntry, takeSnapshot }
}

// Debounce : laisse les cours / saisies se poser avant de re-photographier
const AUTO_SNAPSHOT_DEBOUNCE_MS = 10_000

// §8.2 bis — snapshot « en direct » : l'entrée du mois courant est créée à la
// première ouverture puis resynchronisée après chaque changement de données
// (achat, vente, solde, cours…) ⇒ elle reflète toujours l'état le plus récent
// et contient donc les valeurs de fin de mois quand le mois se termine.
// Les mois passés ne sont jamais touchés. Une seule instance : le Shell.
export function useAutoSnapshot() {
  const { data, loading } = useData()
  const { historique, takeSnapshot } = useHistory()
  const toast = useToast()
  // Refs pour lire l'état frais au tir du timer (le debounce se réarme à chaque save)
  const live = useRef({})
  // eslint-disable-next-line react-hooks/refs -- la ref suit l'état frais pour le timer de debounce (voir ci-dessus)
  live.current = { data, historique, takeSnapshot, toast }

  useEffect(() => {
    if (loading || !data) return
    const t = setTimeout(() => {
      const { data, historique, takeSnapshot, toast } = live.current
      if (!data) return
      const g = computeGlobal(data)
      // Pas de snapshot à zéro (nouveau compte sans données)
      if (g.patrimoineNet <= 0) return
      const month = currentMonthKey()
      const entry = historique.find((h) => monthKey(h.date) === month)
      const values = valeursDuMois(g)
      // Déjà à jour ⇒ pas d'écriture (c'est aussi ce qui stoppe la boucle :
      // l'écriture du snapshot re-déclenche l'effet, qui ne trouve rien à changer).
      // La transaction refait la comparaison sur la photo du serveur.
      if (memePhoto(entry, values)) return
      takeSnapshot()
      if (!entry) toast(`📸 Snapshot ${monthLabel(month)} créé — il restera synchronisé jusqu'à la fin du mois`, 'success')
    }, AUTO_SNAPSHOT_DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [loading, data])
}
