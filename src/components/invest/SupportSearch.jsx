// 🔎 Recherche d'un support par son NOM RÉEL (« Apple », « Solana », « MSCI
// World ») : l'app retrouve le symbole/ticker et vérifie tout de suite que le
// cours se met bien à jour. Partagé par l'onglet Invest et le guide de
// démarrage — un débutant ne connaît ni les symboles ni les places de cotation.
import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, Search } from 'lucide-react'
import { Field, Input } from '../ui/Form'
import SupportIcon from './SupportIcon'
import { fetchCryptoPrice, fetchStockPrice, searchCrypto, searchStock, searchStockLocal } from '../../services/prices'
import { etfsPeaConnus } from '../../utils/investmentPlan'
import { formatEUR } from '../../utils/format'
import SegmentedToggle from '../ui/SegmentedToggle'

export const TYPES = [
  { value: 'crypto', label: '🪙 Crypto' },
  { value: 'action', label: '📊 Action' },
  { value: 'etf', label: '🧺 ETF' },
]

// Repli quand la pastille n'a pas de logo à montrer (action, ETF, crypto inconnue)
const EMOJIS = { crypto: '🪙', action: '📊', etf: '🧺' }

const PLACEHOLDERS = { crypto: 'Solana', action: 'Apple', etf: 'MSCI World' }
const EXEMPLES = {
  crypto: 'Ex. Solana, Dogecoin, Cardano…',
  action: 'Ex. Apple, LVMH, Tesla…',
  etf: 'Ex. MSCI World, S&P 500, Nasdaq…',
}

/**
 * onChoose(support) — support = { nom, type, symbole, ticker, cours }
 * cours vaut null si aucune source n'a répondu (saisie manuelle plus tard).
 * `choisi` : le support déjà retenu (affiché en confirmation), ou null.
 */
export default function SupportSearch({ choisi, onChoose, autoFocus = false }) {
  const [type, setType] = useState('crypto')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null) // null = pas encore cherché
  const [searching, setSearching] = useState(false)
  const [verif, setVerif] = useState(null) // null | 'checking' | { prix } | { erreur }
  const seq = useRef(0)

  // 🔎 DEUX RECHERCHES, DEUX VITESSES.
  //
  // L'annuaire des 11 000 titres est déjà sur l'appareil : y chercher coûte 3 ms.
  // Interroger Yahoo par proxy coûte des secondes et échoue une fois sur deux.
  // Les traiter pareil imposait au local le délai prévu pour le réseau : on
  // attendait 450 ms pour un calcul de 3 ms.
  //
  // Donc : l'annuaire répond à chaque frappe, sans attendre. Le réseau n'est
  // sollicité que si l'annuaire n'a rien, et seulement une fois la frappe finie.
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- vider les résultats sous deux caractères, avant tout appel réseau
      setResults(null)
      setSearching(false)
      return
    }
    const mySeq = ++seq.current
    let annule = false
    setSearching(true)

    // 1. L'annuaire, tout de suite
    const local = type === 'crypto' ? Promise.resolve(null) : searchStockLocal(q, { type })
    local.then((trouves) => {
      if (annule || seq.current !== mySeq || !trouves?.length) return
      setResults(trouves)
      setSearching(false)
    })

    // 2. Le réseau, seulement si le local n'a rien donné — et après la frappe
    const timer = setTimeout(async () => {
      const trouves = await local.catch(() => null)
      if (annule || seq.current !== mySeq || trouves?.length) return
      try {
        const found = type === 'crypto' ? await searchCrypto(q) : await searchStock(q, { type })
        if (!annule && seq.current === mySeq) setResults(found)
      } catch {
        if (!annule && seq.current === mySeq) setResults([])
      } finally {
        if (!annule && seq.current === mySeq) setSearching(false)
      }
    }, 450)

    return () => {
      annule = true
      clearTimeout(timer)
    }
  }, [query, type])

  // ⏳ POURQUOI DES RÉESSAIS. Pour un titre dont le cours n'est pas publié avec
  // le site, l'app doit passer par des proxys CORS publics, saturés une fois sur
  // deux. La première tentative échoue donc souvent — et le rafraîchissement
  // automatique, lui, ne repasse que toutes les 5 minutes. D'où le « le cours
  // n'arrive pas tout de suite, il arrive plus tard » : ça marchait, mais si
  // tard et si silencieusement qu'on croyait à une panne.
  //
  // On réessaie donc tout de suite, à 3 puis 12 secondes, et on le DIT. Presque
  // toujours, l'un des trois passe.
  const ATTENTES = [0, 3000, 12000]

  const choose = async (r) => {
    const support = { nom: r.nom, type: r.type || type, symbole: r.symbole || '', ticker: r.ticker || '', cours: null }
    setResults(null)
    setQuery('')
    setVerif('checking')
    onChoose(support)
    const mySeq = ++seq.current

    for (let essai = 0; essai < ATTENTES.length; essai++) {
      if (ATTENTES[essai]) {
        setVerif({ reessai: essai })
        await new Promise((r2) => setTimeout(r2, ATTENTES[essai]))
      }
      if (seq.current !== mySeq) return // un autre support a été choisi entre-temps
      try {
        const prix = support.symbole
          ? await fetchCryptoPrice(support.symbole)
          : (await fetchStockPrice(support.ticker)).price
        setVerif({ prix })
        onChoose({ ...support, cours: Math.round(prix * 100) / 100 })
        return
      } catch {
        // on retente ; le dernier échec seul devient une erreur
      }
    }
    if (seq.current === mySeq) setVerif({ erreur: true })
  }

  const switchType = (v) => {
    setType(v)
    setQuery('')
    setResults(null)
    setVerif(null)
    onChoose(null)
  }

  return (
    <div className="space-y-3">
      <div>
        <span className="block text-xs font-medium text-gray-500 dark:text-zinc-400 mb-1.5">Type</span>
        <SegmentedToggle value={type} onChange={switchType} options={TYPES} />
      </div>

      {/* 🧭 Le pont avec le plan. Celui-ci nomme des ETF PEA précis, mais
          « MSCI World » tapé ici sort des dizaines de lignes dont la plupart
          ne sont pas éligibles PEA — le débutant n'a aucun moyen de trancher.
          Un tap remplit la recherche avec le bon ticker. La liste vient de
          investmentPlan : plan et recherche ne peuvent pas diverger. */}
      {type === 'etf' && !query.trim() && !choisi && (
        <div>
          <span className="block text-xs font-medium text-gray-500 dark:text-zinc-400 mb-1.5">
            Les ETF éligibles PEA que le plan recommande
          </span>
          <ul className="rounded-xl border border-blue-500/20 bg-blue-500/5 divide-y divide-blue-500/10 overflow-hidden">
            {etfsPeaConnus().map((e) => (
              <li key={e.isin}>
                <button
                  type="button"
                  // Le symbole de cotation, pas le nom : l'annuaire publié
                  // avec le site le reconnaît immédiatement, et le cours suit.
                  onClick={() => setQuery(e.yahoo || e.ticker || e.nom)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-blue-500/10"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold truncate">{e.nom}</span>
                    <span className="block text-[11px] text-gray-500 dark:text-zinc-400 tabular">{e.isin}</span>
                  </span>
                  {e.ticker && (
                    <span className="text-xs font-semibold text-blue-500 shrink-0 tabular">{e.ticker}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-gray-500 dark:text-zinc-400 mt-1.5">
            Ou cherche n'importe quel autre ETF ci-dessous. Vérifie l'ISIN chez ton courtier : ces
            noms sont des exemples courants, pas une recommandation.
          </p>
        </div>
      )}

      <Field label="Cherche par nom" hint={EXEMPLES[type]}>
        <div className="relative">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={PLACEHOLDERS[type]}
            autoFocus={autoFocus}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
            {searching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          </span>
        </div>
      </Field>

      {results && results.length > 0 && (
        <ul className="rounded-xl border border-gray-200 dark:border-white/10 divide-y divide-gray-100 dark:divide-white/5 overflow-hidden">
          {results.map((r) => (
            <li key={(r.symbole || r.ticker) + r.nom}>
              <button
                type="button"
                onClick={() => choose(r)}
                className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-blue-500/10"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <SupportIcon type={type} symbole={r.symbole} emoji={EMOJIS[type]} size={20} />
                  <span className="font-semibold truncate">{r.nom}</span>
                </span>
                <span className="text-xs text-gray-500 dark:text-zinc-400 shrink-0 tabular">
                  {r.symbole || r.ticker}
                  {r.place && <> · {r.place}</>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {results && results.length === 0 && !searching && (
        <p className="text-xs text-gray-500 dark:text-zinc-400">
          Rien trouvé — vérifie l'orthographe, ou change de type (crypto / action / ETF).
        </p>
      )}

      {choisi && (
        <div className="rounded-xl bg-blue-500/10 border border-blue-500/20 px-3 py-2.5 text-sm">
          <p className="font-semibold flex items-center gap-2">
            <SupportIcon type={choisi.type || type} symbole={choisi.symbole} emoji={EMOJIS[choisi.type || type]} size={20} />
            <span className="truncate">
              {choisi.nom}{' '}
              <span className="font-normal text-gray-500 dark:text-zinc-400 tabular">
                · {choisi.symbole || choisi.ticker}
              </span>
            </span>
          </p>
          <p className="text-xs mt-0.5">
            {verif === 'checking' && (
              <span className="text-gray-500 dark:text-zinc-400">
                <Loader2 size={11} className="inline animate-spin -mt-0.5" /> Vérification du cours…
              </span>
            )}
            {verif?.prix > 0 && (
              <span className="text-emerald-500 font-semibold">
                <Check size={12} className="inline -mt-0.5" /> Cours trouvé : {formatEUR(verif.prix, 2)} — il se
                mettra à jour tout seul
              </span>
            )}
            {verif?.reessai > 0 && (
              <span className="text-gray-500 dark:text-zinc-400">
                <Loader2 size={11} className="inline animate-spin -mt-0.5" /> La source n'a pas répondu, je
                réessaie…
              </span>
            )}
            {verif?.erreur && (
              <span className="text-amber-500">
                Cours indisponible pour le moment. <strong>L'app réessaie toute seule</strong> toutes les
                cinq minutes — tu peux aussi le saisir à la main en attendant.
              </span>
            )}
          </p>
        </div>
      )}
    </div>
  )
}
