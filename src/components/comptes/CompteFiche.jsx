// 🏦 La fiche d'un compte — le second niveau, après la grille.
//
// Un niveau de plus ne se justifie que s'il APPREND quelque chose : ajouter un
// tap pour réafficher le solde déjà lu sur la carte serait une régression.
// Cette fiche répond donc à ce que la liste ne disait pas :
//
//   • combien ce compte rapporte, et jusqu'où il peut être rempli (plafond) ;
//   • quelle part de mes liquidités il représente ;
//   • d'où vient l'argent de ce livret, ou quels livrets il alimente ;
//   • ce qui en a été débité ce mois-ci — l'info que personne n'avait, et qui
//     explique le solde bien mieux que le solde lui-même.
import { ArrowLeftRight, Pencil, Trash2 } from 'lucide-react'
import Card from '../ui/Card'
import IconButton from '../ui/IconButton'
import ProgressBar from '../ui/ProgressBar'
import { Button } from '../ui/Form'
import { styleDuType } from './CompteGrid'
import { SAVINGS_PRODUCTS } from '../../utils/constants'
import { depensesDuMois } from '../../utils/depensesMois'
import { currentMonthKey, formatDate, formatEUR, formatPct } from '../../utils/format'

const Ligne = ({ label, children }) => (
  <li className="flex items-baseline justify-between gap-3 text-sm py-1.5">
    <span className="text-gray-500 dark:text-zinc-400">{label}</span>
    <span className="font-semibold tabular text-right">{children}</span>
  </li>
)

export default function CompteFiche({ compte, comptes, totalSolde, depenses, onModifier, onSupprimer, onVirement }) {
  const { couleur, Icone } = styleDuType(compte.type)
  const produit = compte.produit ? SAVINGS_PRODUCTS[compte.produit] : null
  const part = totalSolde > 0 ? compte.solde / totalSolde : 0
  const lie = compte.lieId ? comptes.find((c) => c.id === compte.lieId) : null
  // Les livrets que CE compte alimente : la relation inverse du champ lieId,
  // invisible jusqu'ici depuis le compte courant.
  const alimente = comptes.filter((c) => c.lieId === compte.id)
  // Ce qui est sorti de ce compte ce mois-ci. Les dépenses portent le compte
  // débité depuis qu'elles débitent pour de vrai (utils/depensesMois).
  const duMois = depensesDuMois(depenses, currentMonthKey()).filter((d) => d.compteId === compte.id)
  const totalMois = duMois.reduce((s, d) => s + d.montant, 0)

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: `${couleur}26`, boxShadow: `inset 0 0 0 1px ${couleur}59`, color: couleur }}
            >
              <Icone size={20} />
            </span>
            <div className="min-w-0">
              <p className="font-bold truncate">{compte.nom}</p>
              {/* Le produit ne se répète pas quand il EST le nom du compte :
                  « LDDS · LDDS · BNP » n'apprend rien à personne. */}
              <p className="text-xs text-gray-500 dark:text-zinc-400 truncate">
                {(produit?.label !== compte.nom && produit?.label) || compte.type}
                {compte.banque && <> · {compte.banque}</>}
              </p>
            </div>
          </div>
          <span className="flex gap-1 shrink-0">
            <IconButton ton="neutre" label="Modifier le compte" onClick={onModifier}>
              <Pencil size={15} />
            </IconButton>
            <IconButton ton="danger" label="Supprimer le compte" onClick={onSupprimer}>
              <Trash2 size={15} />
            </IconButton>
          </span>
        </div>

        <p className={`text-3xl font-extrabold tabular mt-3 ${compte.solde < 0 ? 'text-red-500' : ''}`}>
          {formatEUR(compte.solde)}
        </p>

        <ul className="mt-2 divide-y divide-gray-100 dark:divide-white/5">
          <Ligne label="Part de tes liquidités">{formatPct(part)}</Ligne>
          {compte.taux > 0 && (
            <Ligne label={`Taux ${compte.tauxAuto ? 'officiel' : 'saisi'}`}>
              {formatPct(compte.taux)}
              {compte.tauxAuto && <span className="text-teal-500 font-normal"> · suivi auto</span>}
            </Ligne>
          )}
          {compte.rendement > 0 && (
            <Ligne label="Intérêts estimés">
              <span className="text-emerald-500">+{formatEUR(compte.rendement)}/an</span>
            </Ligne>
          )}
          {lie && <Ligne label="Alimenté depuis">{lie.nom}</Ligne>}
          {alimente.length > 0 && (
            <Ligne label={alimente.length > 1 ? 'Alimente' : 'Alimente'}>
              {alimente.map((c) => c.nom).join(', ')}
            </Ligne>
          )}
        </ul>

        {/* Le plafond en barre : « 12 000 € » ne dit rien, « il te reste
            3 400 € à y mettre » se comprend sans calcul. */}
        {produit?.plafond != null && (
          <div className="mt-3">
            <div className="flex justify-between text-xs mb-1.5 tabular">
              <span className="text-gray-500 dark:text-zinc-400">Plafond {formatEUR(produit.plafond)}</span>
              <span className={compte.plafondDepasse ? 'text-amber-500 font-semibold' : 'text-gray-500 dark:text-zinc-400'}>
                {compte.plafondDepasse
                  ? 'plein'
                  : `${formatEUR(produit.plafond - compte.solde)} de marge`}
              </span>
            </div>
            <ProgressBar
              value={Math.min(1, Math.max(0, compte.solde / produit.plafond))}
              color={compte.plafondDepasse ? 'bg-amber-500' : 'bg-teal-500'}
            />
            {compte.plafondDepasse && (
              <p className="text-xs text-amber-500 mt-1.5">
                Ce qu'il y a au-dessus du plafond ne rapporte en général plus rien.
              </p>
            )}
          </div>
        )}

        <Button variant="soft" onClick={onVirement} className="w-full justify-center mt-3">
          <ArrowLeftRight size={16} /> Virer de l'argent
        </Button>
      </Card>

      {/* Ce qui explique le solde. Personne n'avait cette vue : les dépenses
          existent par mois, jamais par compte. */}
      <Card className="p-4">
        <div className="flex items-baseline justify-between gap-3 mb-2">
          <h3 className="text-sm font-semibold">Débité de ce compte ce mois-ci</h3>
          {totalMois > 0 && <span className="text-sm font-bold tabular">{formatEUR(totalMois)}</span>}
        </div>
        {duMois.length === 0 ? (
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            Rien pour l'instant. Les dépenses que tu notes — et les corrections de solde — apparaîtront
            ici, avec leur date.
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-white/5">
            {duMois.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0 truncate">
                  {d.libelle || 'Dépense'}
                  {/* 🔄 marque ce que l'app a créé toute seule à partir d'un
                      solde corrigé : sans ce repère, la ligne semble surgir. */}
                  {d.auto && <span className="text-gray-400 dark:text-zinc-500"> 🔄</span>}
                </span>
                <span className="text-xs text-gray-500 dark:text-zinc-400 shrink-0">{formatDate(d.date)}</span>
                <span className="font-semibold tabular shrink-0">−{formatEUR(d.montant)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
