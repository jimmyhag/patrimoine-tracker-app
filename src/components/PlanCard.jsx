// 🧭 Le plan, une fois qu'il existe.
//
// Avant, un plan appliqué se repliait en une ligne de texte grise : on ne
// pouvait plus le relire, seulement le refaire. C'est pourtant un document de
// référence — la répartition qu'on s'est fixée, la durée sur laquelle on s'est
// engagé — et un document, ça se consulte. La carte le remet à hauteur d'œil :
// ce qu'on a choisi, en une barre et trois chiffres, et un bouton pour rouvrir
// le détail.
//
// Elle reste plus sobre que la carte « Par où je commence ? » qui la précède :
// celle-ci appelle à agir, celle-là rappelle une décision déjà prise.
import { Compass, RotateCcw } from 'lucide-react'
import Card from './ui/Card'
import { POCKET_COLORS } from '../utils/constants'
import { resumePlan } from '../utils/investmentPlan'
import { formatPct } from '../utils/format'

// Mêmes teintes que partout ailleurs : « sécurisé » = livrets, donc teal.
const COULEURS = {
  epargne: POCKET_COLORS.epargne,
  bourse: POCKET_COLORS.bourse,
  actions: POCKET_COLORS.actions,
  crypto: POCKET_COLORS.crypto,
}

export default function PlanCard({ plan, onOuvrir }) {
  const r = resumePlan(plan)
  if (!r) return null

  return (
    // Toute la carte ouvre le plan : viser un lien de 50 px au pouce, sur
    // mobile, n'a jamais été une bonne idée.
    <Card
      role="button"
      tabIndex={0}
      onClick={onOuvrir}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOuvrir())}
      className={`p-4 text-left cursor-pointer transition hover:border-blue-500/50 ${
        r.aRevoir ? 'border-amber-500/50 bg-amber-500/5' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Compass size={17} className="text-blue-500 shrink-0" />
          <h3 className="text-sm font-semibold truncate">
            Ton plan · {r.profil.emoji} {r.profil.label}
          </h3>
        </div>
        <span className="flex items-center gap-1.5 text-xs font-semibold text-blue-500 shrink-0">
          <RotateCcw size={13} /> Revoir
        </span>
      </div>

      {/* La répartition choisie, en une barre : c'est LE contenu du plan, et
          c'est ce qu'on vient revérifier — « je visais combien en crypto ? » */}
      <div className="flex h-2 rounded-full overflow-hidden mb-2">
        {r.parts.map((p) => (
          <div key={p.key} style={{ width: p.part * 100 + '%', background: COULEURS[p.key] }} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {r.parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: COULEURS[p.key] }} />
            <span className="text-gray-500 dark:text-zinc-400">{p.label}</span>
            <span className="font-semibold tabular">{formatPct(p.part, { dec: 0 })}</span>
          </li>
        ))}
      </ul>

      <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2.5">
        Sur <b className="text-gray-700 dark:text-zinc-200">{r.horizon} ans</b>, cœur du portefeuille{' '}
        <b className="text-gray-700 dark:text-zinc-200">{r.coeur.recherche}</b>.
        {r.moisDepuis != null && (
          <>
            {' '}
            {r.moisDepuis === 0
              ? 'Établi ce mois-ci.'
              : `Établi il y a ${r.moisDepuis} mois.`}
          </>
        )}
      </p>

      {/* Un plan ne se périme pas tout seul : c'est la vie qui change autour.
          Sans ce rappel, l'app conseillerait longtemps selon des règles fixées
          à une époque où le salaire et l'horizon étaient autres. */}
      {r.aRevoir && (
        <p className="text-xs text-amber-500 font-semibold mt-1.5">
          Ton salaire, ton horizon ou ton envie de risque ont peut-être changé depuis — ça vaut le
          coup de le refaire.
        </p>
      )}
    </Card>
  )
}
