// 🏦 Les comptes en grille — même principe que le portefeuille (SupportGrid).
//
// La liste qui précédait n'avait pas le défaut du sélecteur d'investissements
// (elle ne débordait pas), mais elle empilait sur une seule ligne le nom, la
// banque, le taux, le solde, le rendement et deux boutons d'action. Six
// informations et deux cibles tactiles sur la largeur d'un pouce : on tapait
// « supprimer » en voulant ouvrir.
//
// La grille sépare les deux gestes : ici on CHOISIT, la fiche fait le reste.
// L'essentiel reste visible sans rien ouvrir — nom, banque, solde — et la
// couleur dit tout de suite de quel genre de compte il s'agit.
import { Landmark, Lock, Plus, Wallet } from 'lucide-react'
import { SAVINGS_PRODUCTS } from '../../utils/constants'
import { formatEUR } from '../../utils/format'

// Le type se voit avant de se lire : bleu pour le quotidien, teal pour ce qui
// dort à l'abri — les mêmes teintes que le donut de répartition.
const STYLE_TYPE = {
  Courant: { couleur: '#3b82f6', Icone: Wallet },
  Épargne: { couleur: '#14b8a6', Icone: Lock },
  Autre: { couleur: '#a1a1aa', Icone: Landmark },
}
export const styleDuType = (type) => STYLE_TYPE[type] || STYLE_TYPE.Autre

export default function CompteGrid({ comptes, onOuvrir, onAjouter }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
      {comptes.map((c) => {
        const { couleur, Icone } = styleDuType(c.type)
        // Le produit ne se répète pas quand il EST le nom du compte : sur un
        // livret nommé « LDDS », lire « LDDS » en dessous n'apprend rien —
        // autant montrer la banque.
        const produit = c.produit && SAVINGS_PRODUCTS[c.produit]?.label
        const sousTitre = (produit !== c.nom && produit) || c.banque || c.type
        return (
          <button
            key={c.id}
            onClick={() => onOuvrir(c.id)}
            className="text-left rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.04] p-3 hover:border-blue-500/50 transition"
          >
            <div className="flex items-center gap-2 mb-1.5 min-w-0">
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                style={{ background: `${couleur}33`, boxShadow: `inset 0 0 0 1px ${couleur}66`, color: couleur }}
              >
                <Icone size={13} />
              </span>
              <span className="text-xs font-bold truncate" title={c.nom}>
                {c.nom}
              </span>
            </div>
            {/* Un découvert doit sauter aux yeux ici, pas dans la fiche : c'est
                sur la grille qu'on passe, la fiche on l'ouvre exprès. */}
            <p className={`text-base font-bold tabular ${c.solde < 0 ? 'text-red-500' : ''}`}>
              {formatEUR(c.solde)}
            </p>
            <p className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">
              {sousTitre}
              {c.plafondDepasse && <span className="text-amber-500 font-semibold"> · plein</span>}
            </p>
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
