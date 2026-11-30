// Cours : refresh manuel + refresh automatique (option auto, une seule instance — le Shell) :
//  - à chaque ouverture de l'app et à chaque retour au premier plan (ouvrir
//    l'app, c'est vouloir le cours du moment)
//  - puis toutes les 60 s pour la crypto, toutes les 5 min pour la bourse,
//    uniquement quand l'onglet est visible.
// Les cours récupérés sont persistés dans le document Firestore, avec l'heure
// de leur cotation (`coursAt`).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useData } from '../contexts/DataContext'
import { useToast } from '../contexts/ToastContext'
import {
  fetchAllPrices,
  fetchCryptoQuote,
  fetchStockPrice,
  getLastRefresh,
  markRefreshed,
} from '../services/prices'
import { isDemoMode } from '../utils/demoData'
import { coursAEcrire as aEcrire } from '../utils/operations'

const TICK_MS = 60 * 1000 // crypto : 1 min
const BOURSE_EVERY = 5 // bourse : 1 tick sur 5 (5 min)

export function usePrices({ auto = false } = {}) {
  const { data, patch, modifier } = useData()
  const toast = useToast()
  const [refreshing, setRefreshing] = useState(false)
  const [lastRefresh, setLastRefresh] = useState(getLastRefresh())
  const autoDone = useRef(false)
  const busyRef = useRef(false)

  // Rafraîchit et persiste les cours ; silencieux en mode auto.
  // Écriture PARTIELLE (seuls les champs cours) : un fetch lent ne peut plus
  // écraser des données modifiées pendant qu'il tournait.
  const refreshAll = useCallback(
    async ({ silent = false, includeBourse = true } = {}) => {
      // Démo : cours fictifs cohérents, pas d'appels marché
      if (isDemoMode() || !data || busyRef.current) return
      busyRef.current = true
      if (!silent) setRefreshing(true)
      try {
        const prices = await fetchAllPrices({
          bourseTicker: data.bourse?.ticker || 'ESE.PA',
          includeBourse,
        })
        // Le compteur `nb` compte les cours REÇUS : « 3/3 récupérés » reste
        // vrai même si rien n'a bougé (et donc rien n'est écrit).
        const partial = {}
        let nb = 0
        for (const key of ['bourse', 'cryptoEth', 'cryptoBtc']) {
          if (prices[key] == null) continue
          nb++
          const ecriture = aEcrire(data[key], prices[key], { suivreHeure: key === 'bourse' })
          if (ecriture) partial[key] = ecriture
        }

        // Supports personnalisés : crypto via Coinbase, action/ETF via Yahoo
        // (bourse seulement quand includeBourse — mêmes limites de fragilité).
        // Chaque échec est silencieux : le cours connu est conservé.
        const investissements = data.investissements || []
        const coursCustoms = await Promise.all(
          investissements.map(async (inv) => {
            try {
              if (inv.type === 'crypto' && inv.symbole) return await fetchCryptoQuote(inv.symbole)
              if (inv.type !== 'crypto' && inv.ticker && includeBourse) return await fetchStockPrice(inv.ticker)
            } catch {
              /* cours conservé */
            }
            return null
          })
        )
        nb += coursCustoms.filter((c) => c != null).length
        const ecritCustom = (inv, recu) => aEcrire(inv, recu, { suivreHeure: inv.type !== 'crypto' })
        const aEcrireCustoms = investissements.some((inv, i) => ecritCustom(inv, coursCustoms[i]))

        const total = 3 + investissements.filter((i) => (i.type === 'crypto' ? i.symbole : i.ticker)).length
        // L'horodatage se met à jour dès qu'une source a RÉPONDU, même sans
        // changement : « màj il y a 2 min » parle de la dernière vérification.
        if (Object.keys(partial).length > 0) patch(partial)
        // Les supports personnalisés vivent dans une liste : leurs cours
        // s'écrivent par une opération, confrontés au support du serveur (un autre appareil a pu l'ajouter, le modifier, ou y
        // écrire un cours plus récent entre-temps).
        if (aEcrireCustoms) {
          modifier('coursSupports', {
            recus: Object.fromEntries(investissements.map((inv, i) => [inv.id, coursCustoms[i]])),
          })
        }
        if (nb > 0) {
          markRefreshed()
          setLastRefresh(getLastRefresh())
        }
        if (!silent)
          toast(
            nb
              ? `Cours mis à jour (${nb}/${total})`
              : 'Cours indisponibles pour le moment — tes valeurs actuelles sont conservées, tu peux aussi les saisir à la main',
            nb ? 'success' : 'error'
          )
      } finally {
        busyRef.current = false
        if (!silent) setRefreshing(false)
      }
    },
    [data, patch, modifier, toast]
  )

  // Rafraîchit et persiste un seul cours (bouton « 🔄 Cours » d'une page) :
  // rend { price, at } (at : heure de la cotation) s'il a été reçu, ou null.
  // Même règle d'écriture que refreshAll : un cours coté avant le cours connu
  // n'écrit rien (le bouton écrivait sans ce contrôle, et la clôture du
  // vendredi remplaçait le cours du lundi matin).
  const refreshOne = useCallback(
    async (sectionKey) => {
      if (isDemoMode() || !data) return null
      try {
        let quote = null
        if (sectionKey === 'bourse') quote = await fetchStockPrice(data.bourse?.ticker || 'ESE.PA')
        else if (sectionKey === 'cryptoEth') quote = await fetchCryptoQuote('ETH')
        else if (sectionKey === 'cryptoBtc') quote = await fetchCryptoQuote('BTC')
        else if (String(sectionKey).startsWith('inv:')) {
          // Support personnalisé : Coinbase (crypto) ou Yahoo (action/ETF)
          const inv = (data.investissements || []).find((i) => 'inv:' + i.id === sectionKey)
          if (!inv) return null
          if (inv.type === 'crypto' && inv.symbole) quote = await fetchCryptoQuote(inv.symbole)
          else if (inv.type !== 'crypto' && inv.ticker) quote = await fetchStockPrice(inv.ticker)
          else {
            toast('Pas de symbole/ticker renseigné pour ce support — saisis le cours à la main', 'error')
            return null
          }
          // Confronté au support du serveur, comme dans refreshAll
          if (quote != null && aEcrire(inv, quote, { suivreHeure: inv.type !== 'crypto' })) {
            modifier('coursSupports', { recus: { [inv.id]: quote } })
          }
        }
        if (quote != null && !String(sectionKey).startsWith('inv:')) {
          const ecriture = aEcrire(data[sectionKey], quote, { suivreHeure: sectionKey === 'bourse' })
          if (ecriture) patch({ [sectionKey]: ecriture })
        }
        if (quote != null) {
          // Horodatage « màj il y a X » : un refresh unitaire compte aussi
          markRefreshed()
          setLastRefresh(getLastRefresh())
        }
        return quote
      } catch (e) {
        toast('Cours indisponible : ' + e.message, 'error')
      }
      return null
    },
    [data, patch, modifier, toast]
  )

  // Toujours pointer sur la dernière version de refreshAll sans réarmer l'intervalle
  const refreshRef = useRef(refreshAll)
  // eslint-disable-next-line react-hooks/refs -- la ref suit refreshAll sans réarmer l'intervalle (voir ci-dessus)
  refreshRef.current = refreshAll

  // §8.1 — cours automatiques à chaque ouverture de l'app, sans délai : un
  // refresh de moins de 15 min ne bloque plus le cours du moment.
  useEffect(() => {
    if (auto && data && !autoDone.current) {
      autoDone.current = true
      refreshAll({ silent: true })
    }
  }, [auto, data, refreshAll])

  // Refresh périodique tant que l'onglet est visible ; revenir sur l'app restée
  // en arrière-plan compte comme une ouverture (sur téléphone, c'est le geste
  // réel « je rouvre l'app pour voir le cours ») : tout est actualisé, bourse
  // comprise, et le rythme repart de zéro.
  useEffect(() => {
    if (!auto) return
    let tick = 0
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      tick++
      refreshRef.current({ silent: true, includeBourse: tick % BOURSE_EVERY === 0 })
    }, TICK_MS)
    const auRetour = () => {
      if (document.visibilityState !== 'visible') return
      tick = 0
      refreshRef.current({ silent: true })
    }
    document.addEventListener('visibilitychange', auRetour)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', auRetour)
    }
  }, [auto])

  return { refreshing, lastRefresh, refreshAll, refreshOne }
}
