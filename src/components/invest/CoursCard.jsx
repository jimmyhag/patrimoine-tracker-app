// Carte cours : input éditable + bouton 🔄 + valeur actuelle + PnL
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import Card from '../ui/Card'
import Delta from '../ui/Delta'
import { NumberInput } from '../ui/Form'
import { formatEUR, formatQty, heureDuCours, timeAgo, toNum } from '../../utils/format'

const ACCENT_TEXT = { blue: 'text-blue-500', violet: 'text-violet-500', amber: 'text-amber-500' }

export default function CoursCard({ config, cours, coursAt, onCoursChange, onRefresh, refreshing, lastRefresh, agg }) {
  const ago = timeAgo(lastRefresh)
  // L'heure de la cotation à côté de celle de la vérification : un cours de la
  // veille vérifié il y a une minute ne se lit plus comme frais.
  const heure = heureDuCours(coursAt, new Date())
  // Saisie locale, persistée au blur/Entrée : sinon chaque frappe = une écriture
  // Firestore, avec des cours intermédiaires (« 5 », « 51 »…) enregistrés
  const [local, setLocal] = useState(cours ? String(cours) : '')
  // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronisation de la saisie locale depuis la prop (pattern documenté dans eslint.config.js)
  useEffect(() => setLocal(cours ? String(cours) : ''), [cours])
  const commit = () => {
    const v = toNum(local)
    if (v !== toNum(cours)) onCoursChange(v)
  }
  return (
    <Card className="p-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex-1">
          <label className="block text-xs font-medium text-gray-500 dark:text-zinc-400 mb-1.5">
            {config.coursLabel}
          </label>
          <div className="flex gap-2">
            <NumberInput
              value={local}
              onChange={(e) => setLocal(e.target.value)}
              // Le <label> au-dessus n'englobe pas le champ (le bouton « Cours »
              // est sur la même ligne) : sans `aria-label`, il n'est donc relié
              // à rien.
              aria-label={config.coursLabel}
              onBlur={commit}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
            <button
              onClick={onRefresh}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/15 text-sm font-semibold"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> Cours
            </button>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-zinc-400 mt-1">
            {config.coursHint}
            {heure && <> · {heure}</>}
            {ago && <> · màj {ago}</>}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">
            Valeur actuelle
          </p>
          {/* Sans cours, « 0 € » et « −100 % » seraient deux mensonges affichés
              avec l'aplomb d'un chiffre juste. On dit ce qu'on sait, et ce qu'on
              ne sait pas. */}
          {agg.coursInconnu ? (
            <>
              <p className="text-2xl font-extrabold tabular text-gray-500 dark:text-zinc-400">—</p>
              <p className="text-xs text-amber-500 font-semibold">
                Cours inconnu : non valorisé. Touche « Cours », ou saisis-le à la main.
              </p>
              <p className="text-[11px] text-gray-500 dark:text-zinc-400 tabular">
                Tu détiens {formatQty(agg.qte, config.qtyDecimals)} {config.unit} · investi{' '}
                {formatEUR(agg.investiBrut)}
              </p>
            </>
          ) : (
            <>
              <p className={`text-2xl font-extrabold tabular ${ACCENT_TEXT[config.accent]}`}>
                {formatEUR(agg.valeur)}
              </p>
              <Delta value={agg.pnlNet} pct={agg.pnlPct} className="text-sm" />
            </>
          )}
        </div>
      </div>
    </Card>
  )
}
