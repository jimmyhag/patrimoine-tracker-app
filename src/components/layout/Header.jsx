// Header fixe, réduit à l'essentiel : le titre, la fraîcheur des cours, et la
// SEULE action fréquente — rafraîchir les cours. Le snapshot est automatique
// (et disponible sur l'accueil comme dans Histo), le thème et la déconnexion
// vivent dans la feuille « Plus » : des actions rares ne méritent pas une
// place permanente à l'écran.
import { RefreshCw, WifiOff } from 'lucide-react'
import { timeAgo } from '../../utils/format'
import { useEnLigne } from '../../hooks/useEnLigne'
import { useData } from '../../contexts/DataContext'

export default function Header({ prices }) {
  const ago = timeAgo(prices.lastRefresh)
  const enLigne = useEnLigne()
  const { lectureSeule } = useData()

  return (
    <header className="fixed top-0 inset-x-0 z-40 bg-white/85 dark:bg-[#0a0a0a]/85 backdrop-blur border-b border-gray-200 dark:border-white/5 pt-[env(safe-area-inset-top)]">
      <div className="max-w-3xl mx-auto flex items-center justify-between px-4 h-14">
        <h1 className="text-lg font-extrabold tracking-tight whitespace-nowrap">💎 Patrimoine</h1>
        {/* 📶 Hors connexion, les cours affichés sont ceux du dernier passage —
            et tes soldes restent justes, eux, puisqu'ils viennent de toi. Le
            dire évite de prendre une valorisation figée pour la valeur du jour. */}
        {!enLigne ? (
          <span
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-semibold text-amber-500 bg-amber-500/10"
            title={
              lectureSeule
                ? 'Session rouverte depuis cet appareil : tes données sont là, mais elles ne peuvent pas être modifiées tant que ton identité n’a pas été revérifiée.'
                : undefined
            }
          >
            <WifiOff size={15} /> {lectureSeule ? 'lecture seule' : 'hors connexion'}
          </span>
        ) : (
          <button
            onClick={() => prices.refreshAll()}
            title="Rafraîchir les cours"
            aria-label="Rafraîchir les cours"
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-gray-500 dark:text-zinc-400 hover:bg-gray-100 dark:hover:bg-white/10 transition"
          >
            {ago && <span className="text-[11px] text-gray-500 dark:text-zinc-400">màj {ago}</span>}
            <RefreshCw size={18} className={prices.refreshing ? 'animate-spin' : ''} />
          </button>
        )}
      </div>
    </header>
  )
}
