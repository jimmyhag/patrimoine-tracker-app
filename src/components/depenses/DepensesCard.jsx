// 💸 « Dépenses du mois » sur l'accueil : un RÉSUMÉ cliquable, pas un
// formulaire. Noter un café ne doit pas demander d'empiler des modales par
// dessus le tableau de bord — la saisie a sa page, cette carte y mène.
import { ChevronRight, Receipt } from 'lucide-react'
import ProgressBar from '../ui/ProgressBar'
import { formatEUR } from '../../utils/format'

export default function DepensesCard({ bilan, onNavigate = null }) {
  const plaisir = bilan.postes.find((p) => p.cle === 'plaisir')

  return (
    <button
      onClick={() => onNavigate?.('depenses')}
      className="w-full text-left space-y-3 p-4 bg-white dark:bg-[#16181d] border border-gray-200 dark:border-white/5 rounded-2xl shadow-sm hover:border-blue-500/50 transition"
    >
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
          <Receipt size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold">Dépenses du mois</p>
          <p className="text-xs text-gray-500 dark:text-zinc-400 tabular">
            {bilan.parJour != null ? (
              <>
                {formatEUR(Math.max(0, plaisir.reste))} de loisir pour {bilan.joursAvantPaie} jour
                {bilan.joursAvantPaie > 1 ? 's' : ''} · ~{formatEUR(bilan.parJour)}/jour
              </>
            ) : bilan.noteTotal > 0 ? (
              <>{formatEUR(bilan.noteTotal)} dépensés ce mois-ci</>
            ) : (
              <>Note tes dépenses et vois ce qu'il te reste</>
            )}
          </p>
        </div>
        <ChevronRight size={16} className="text-gray-400 shrink-0" />
      </div>

      <ul className="space-y-2">
        {bilan.postes.map((p) => (
          <li key={p.cle}>
            <div className="flex justify-between text-xs mb-1">
              <span>{p.emoji} {p.label}</span>
              <span className={`tabular ${p.depasse ? 'text-amber-500 font-semibold' : 'text-gray-500 dark:text-zinc-400'}`}>
                {formatEUR(p.depense)}{p.budget > 0 && <> / {formatEUR(p.budget)}</>}
              </span>
            </div>
            <ProgressBar
              value={p.budget > 0 ? Math.min(1, p.depense / p.budget) : 0}
              color={p.depasse ? 'bg-amber-500' : p.cle === 'plaisir' ? 'bg-violet-500' : 'bg-blue-500'}
            />
          </li>
        ))}
      </ul>
    </button>
  )
}
