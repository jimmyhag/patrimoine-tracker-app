// Navigation : bottom bar 5 entrées + feuille « Plus ».
//
// Pourquoi 5 et pas 7 : au-delà de 5, chaque onglet tombe sous ~55 px de large
// et le label sous 10 px — l'œil ne scanne plus, il cherche. Les onglets
// visibles sont ceux du quotidien (Accueil, Comptes, Invest) et du rituel
// mensuel (Histo, avec son rappel). Projets, Objectifs et Réglages — consultés
// occasionnellement — vivent dans la feuille « Plus », avec le thème et la
// déconnexion évacués du header. Toutes les pages restent adressables par
// l'URL (#objectifs…) : la feuille est un raccourci, pas un routeur.
import { useEffect, useState } from 'react'
import {
  BarChart3, CalendarDays, Home, LineChart, LogOut, MoreHorizontal, Moon, PiggyBank, Receipt, Settings, Sun, Target, Wallet,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useTheme } from '../../contexts/ThemeContext'

// Onglets toujours visibles
const TABS = [
  { key: 'dashboard', label: 'Accueil', icon: Home },
  { key: 'comptes', label: 'Comptes', icon: Wallet },
  { key: 'invest', label: 'Invest', icon: BarChart3 },
  { key: 'historique', label: 'Historique', icon: CalendarDays },
]

// Pages rangées sous « Plus »
const MORE_TABS = [
  { key: 'depenses', label: 'Dépenses', icon: Receipt, desc: 'Ce que tu dépenses ce mois-ci, fixe et loisir' },
  { key: 'projets', label: 'De côté', icon: PiggyBank, desc: "Factures à venir et projets — l'argent déjà promis" },
  { key: 'objectifs', label: 'Objectifs', icon: Target, desc: 'Revenu, budgets, argent de secours, allocation' },
  { key: 'trading', label: 'Trading', icon: LineChart, desc: 'Ta balance et tes résultats réalisés, jour par jour' },
  { key: 'parametres', label: 'Réglages', icon: Settings, desc: 'Allocation cible, données, guides' },
]

export default function BottomNav({ tab, onChange, histoBadge = false }) {
  const [sheet, setSheet] = useState(false)
  const { logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const dansPlus = MORE_TABS.some((t) => t.key === tab)

  // Échap et bouton retour ferment la feuille, comme une modale
  useEffect(() => {
    if (!sheet) return
    let parRetour = false
    const onKey = (e) => e.key === 'Escape' && setSheet(false)
    const onPop = () => {
      parRetour = true
      setSheet(false)
    }
    document.addEventListener('keydown', onKey)
    window.history.pushState({ ptSheet: true }, '')
    window.addEventListener('popstate', onPop)
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('popstate', onPop)
      if (!parRetour && window.history.state?.ptSheet) window.history.back()
    }
  }, [sheet])

  const naviguer = (key) => {
    setSheet(false)
    onChange(key)
  }

  const itemClass = (active) =>
    `relative flex flex-col items-center gap-0.5 py-2 px-0.5 text-[11px] font-medium transition ${
      active ? 'text-blue-500' : 'text-gray-500 dark:text-zinc-400'
    }`

  return (
    <>
      {/* Feuille « Plus » : au-dessus de la barre, sous le reste */}
      {sheet && (
        <div className="fixed inset-0 z-40" role="dialog" aria-label="Plus">
          <div className="absolute inset-0 bg-black/40 animate-backdrop" onClick={() => setSheet(false)} />
          <div className="absolute inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] px-3 pb-2 animate-sheet">
            <div className="max-w-3xl mx-auto rounded-2xl bg-white dark:bg-[#16181d] border border-gray-200 dark:border-white/10 shadow-xl overflow-hidden">
              {MORE_TABS.map(({ key, label, icon: Icon, desc }) => (
                <button
                  key={key}
                  onClick={() => naviguer(key)}
                  aria-current={tab === key ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left border-b border-gray-100 dark:border-white/5 transition hover:bg-gray-50 dark:hover:bg-white/5 ${
                    tab === key ? 'text-blue-500' : ''
                  }`}
                >
                  <Icon size={19} className="shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className="block text-[11px] text-gray-500 dark:text-zinc-400 truncate">{desc}</span>
                  </span>
                </button>
              ))}
              {/* Actions rares, évacuées du header */}
              <div className="flex divide-x divide-gray-100 dark:divide-white/5">
                <button
                  onClick={() => {
                    toggleTheme()
                    setSheet(false)
                  }}
                  className="flex-1 flex items-center justify-center gap-2 py-3 text-[13px] font-medium text-gray-500 dark:text-zinc-400 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                  {theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
                </button>
                <button
                  onClick={logout}
                  className="flex-1 flex items-center justify-center gap-2 py-3 text-[13px] font-medium text-gray-500 dark:text-zinc-400 hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <LogOut size={16} /> Déconnexion
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <nav className="fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0f1013]/95 backdrop-blur border-t border-gray-200 dark:border-white/5 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-3xl mx-auto grid grid-cols-5">
          {TABS.map(({ key, label, icon: Icon }) => {
            const active = tab === key && !sheet
            return (
              <button
                key={key}
                onClick={() => naviguer(key)}
                aria-current={active ? 'page' : undefined}
                className={itemClass(active)}
              >
                <Icon size={19} strokeWidth={active ? 2.4 : 2} />
                <span className="w-full truncate text-center">{label}</span>
                {key === 'historique' && histoBadge && (
                  <span className="absolute top-1 right-1/2 translate-x-4 w-2 h-2 rounded-full bg-amber-500">
                    <span className="sr-only">Snapshot du mois manquant</span>
                  </span>
                )}
              </button>
            )
          })}
          <button
            onClick={() => setSheet((s) => !s)}
            aria-expanded={sheet}
            aria-haspopup="dialog"
            className={itemClass(sheet || dansPlus)}
          >
            <MoreHorizontal size={19} strokeWidth={sheet || dansPlus ? 2.4 : 2} />
            <span className="w-full truncate text-center">Plus</span>
          </button>
        </div>
      </nav>
    </>
  )
}
