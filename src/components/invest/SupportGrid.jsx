// 🗂 Le portefeuille en grille — le premier écran de l'onglet Investissements.
//
// Avant, la page s'ouvrait sur une barre de pastilles qui débordait dès le
// cinquième support : il fallait la faire glisser de côté pour atteindre le
// bouton « Ajouter », et pour savoir combien valait son ETH, il fallait ouvrir
// l'onglet ETH. Une barre d'onglets répond à « lequel j'ouvre ? », jamais à
// « où j'en suis ? ».
//
// La grille répond aux deux : chaque support montre sa valeur et sa performance
// sans qu'on ait rien à ouvrir, la tuile « Ajouter » est toujours à sa place, et
// rien ne défile sur le côté — deux colonnes sur téléphone, trois au large.
import { Plus } from 'lucide-react'
import SupportIcon from './SupportIcon'
import { couleurMarque } from '../../utils/couleurSupport'
import { formatEUR, formatPct } from '../../utils/format'

export default function SupportGrid({ supports, onOuvrir, onAjouter }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
      {supports.map((s) => {
        const couleur = couleurMarque(s)
        return (
          <button
            key={s.key}
            onClick={() => onOuvrir(s.key)}
            className="text-left rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.04] p-3 hover:border-blue-500/50 transition"
          >
            <div className="flex items-center gap-2 mb-1.5 min-w-0">
              {/* La pastille teintée porte l'identité de l'actif : on reconnaît
                  son bitcoin à l'orange avant même d'avoir lu « BTC ». Teinte
                  DOUCE et non aplat : le vrai logo se pose dessus sans qu'on
                  empile deux disques de couleur. */}
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                // Teinte + liseré : assez pour reconnaître l'actif d'un coup
                // d'œil, assez discret pour que le vrai logo reste le sujet.
                style={{ background: `${couleur}33`, boxShadow: `inset 0 0 0 1px ${couleur}66` }}
              >
                <SupportIcon type={s.type} symbole={s.symbole} emoji={s.emoji} size={14} couleur={couleur} />
              </span>
              <span className="text-xs font-bold truncate" title={s.nomComplet || s.nom}>
                {s.nom}
              </span>
            </div>
            <p className="text-base font-bold tabular">{formatEUR(s.valeur)}</p>
            {/* Sans opération, il n'y a pas de performance à montrer — et un
                « +0,0 % » ferait croire à un placement qui stagne. */}
            {s.nbOperations > 0 ? (
              <p
                className={`text-[11px] font-semibold tabular ${
                  s.pnl > 0 ? 'text-emerald-500' : s.pnl < 0 ? 'text-red-500' : 'text-gray-400 dark:text-zinc-500'
                }`}
              >
                {formatPct(s.pnlPct, { sign: true })}
              </p>
            ) : (
              <p className="text-[11px] text-gray-400 dark:text-zinc-500">rien de saisi</p>
            )}
          </button>
        )
      })}

      <button
        onClick={onAjouter}
        className="rounded-2xl border border-dashed border-blue-500/40 text-blue-500 p-3 text-xs font-semibold flex flex-col items-center justify-center gap-1 hover:border-blue-500 hover:bg-blue-500/5 transition min-h-[86px]"
      >
        <Plus size={16} />
        Ajouter
      </button>
    </div>
  )
}
