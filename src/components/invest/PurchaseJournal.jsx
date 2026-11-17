// Journal des opérations groupé par mois (§8.3) : en-têtes repliables + sous-totaux
// + totaux d'achats par plateforme en pied. Les ventes apparaissent en qté négative
// avec leur PnL réalisé.
//
// 📱 DEUX PRÉSENTATIONS, PAS DEUX VÉRITÉS. Le tableau fait neuf colonnes : sur un
// téléphone, il fallait le faire glisser latéralement pour voir la moitié des
// informations — donc on ne les voyait pas. Sous `sm`, chaque opération devient
// une carte de trois lignes où tout tient à l'écran.
//
// Ce n'est pas qu'une question de largeur : le journal est une LISTE
// D'ÉVÉNEMENTS hétérogènes. Un achat, une vente et un cadeau ne se lisent pas
// de la même façon, et le tableau les tordait — une vente affichait « — » dans
// trois colonnes, un cadeau dans quatre. La carte dit chaque cas dans ses
// propres mots.
//
// Les deux vues partagent le calcul et le résumé de mois (ResumeMois) : seule
// la mise en forme diffère.
import { useState } from 'react'
import { ChevronDown, ChevronRight, Download, Pencil, Trash2 } from 'lucide-react'
import Card from '../ui/Card'
import EmptyState from '../ui/EmptyState'
import { groupPurchasesByMonth, isGift, isSale, platformTotals } from '../../utils/calculations'
import { downloadJournalCsv } from '../../utils/exportCsv'
import { formatDate, formatEUR, formatPct, formatQty, monthLabel } from '../../utils/format'
import IconButton from '../ui/IconButton'

// Le résumé d'un mois — identique dans les deux vues, donc écrit une fois.
function ResumeMois({ g }) {
  return (
    <span className="font-normal text-gray-500 dark:text-zinc-400">
      —{' '}
      {g.nbAchats > 0 && (
        <>
          {g.nbAchats} achat{g.nbAchats > 1 ? 's' : ''} · total {formatEUR(g.totalBrut)} → vaut{' '}
          {formatEUR(g.totalValeur)}
        </>
      )}
      {g.nbDons > 0 && (
        <>
          {g.nbAchats > 0 && ' · '}
          {g.nbDons} cadeau{g.nbDons > 1 ? 'x' : ''} 🎁
          {g.nbAchats === 0 && <> → vaut {formatEUR(g.totalValeur)}</>}
        </>
      )}
      {g.nbVentes > 0 && (
        <>
          {(g.nbAchats > 0 || g.nbDons > 0) && ' · '}
          {g.nbVentes} vente{g.nbVentes > 1 ? 's' : ''} → {formatEUR(g.totalEncaisse)} encaissés
        </>
      )}
    </span>
  )
}

function Etiquette({ vente, don }) {
  if (vente)
    return (
      <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-rose-500/10 text-rose-500">
        Vente
      </span>
    )
  if (don)
    return (
      <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-500">
        🎁 Cadeau
      </span>
    )
  return null
}

// 📱 Une opération, en entier, sans rien à faire glisser.
// L'ordre suit la question qu'on se pose : quand et combien, puis pour combien
// de titres, puis ça vaut quoi aujourd'hui.
function CarteOperation({ r, config, onEdit, onDelete }) {
  const vente = isSale(r)
  const don = isGift(r)
  return (
    <div className="px-4 py-3 border-t border-gray-50 dark:border-white/5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">
          {formatDate(r.date)}
          <Etiquette vente={vente} don={don} />
        </span>
        <span className="tabular font-semibold shrink-0">
          {don ? '0 €' : formatEUR(r.montantBrut, 2)}
        </span>
      </div>
      <p className="text-[12px] text-gray-500 dark:text-zinc-400 mt-0.5">
        {vente ? '−' : ''}
        {formatQty(r.qte, config.qtyDecimals)} {config.unit}
        {!don && <> à {formatEUR(vente ? r.prixVente : r.prixAchat, 2)}</>}
        {' · '}
        {r.plateforme}
        {!don && r.frais > 0 && <> · {formatEUR(r.frais, 2)} de frais</>}
      </p>
      <div className="flex items-center justify-between gap-2 mt-1">
        <span className="text-[13px]">
          {vente ? (
            <>
              {formatEUR(r.montantNet, 2)} encaissés ·{' '}
              <span className={`font-semibold ${r.pnl >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                {formatEUR(r.pnl, 2)}
              </span>{' '}
              <span className="text-[11px] text-gray-500 dark:text-zinc-400">réalisés</span>
            </>
          ) : (
            <>
              vaut <span className="font-semibold">{formatEUR(r.valeur, 2)}</span>{' '}
              <span className={`font-semibold ${don || r.pnl >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                {don ? '🎁' : formatPct(r.pnlPct, { sign: true })}
              </span>
            </>
          )}
        </span>
        <div className="flex gap-0.5 shrink-0">
          <IconButton ton="neutre" label="Modifier" onClick={() => onEdit(r)}>
            <Pencil size={14} />
          </IconButton>
          <IconButton ton="danger" label="Supprimer" onClick={() => onDelete(r)}>
            <Trash2 size={14} />
          </IconButton>
        </div>
      </div>
    </div>
  )
}

export default function PurchaseJournal({ config, rows, onEdit, onDelete, onClearAll }) {
  const [collapsed, setCollapsed] = useState({})
  const groups = groupPurchasesByMonth(rows)
  const platforms = platformTotals(rows)

  if (!rows.length) {
    return (
      <Card>
        <EmptyState
          emoji={config.emoji}
          title={`Rien en ${config.short} pour l'instant`}
          message={
            "Ici s'inscrit chaque fois que tu achètes (ou revends) : l'app calcule ensuite ton prix moyen et tes gains. " +
            'Deux façons de démarrer — « + Opération » pour saisir un achat, « Import » pour rentrer tout ton historique en une fois. ' +
            "Tu n'as encore rien acheté ? C'est normal : le Conseiller de l'accueil te dira quand et combien, une fois ton argent de secours en place."
          }
        />
      </Card>
    )
  }

  const toggle = (key) => setCollapsed((c) => ({ ...c, [key]: !c[key] }))

  return (
    <Card>
      <div className="px-4 py-3 border-b border-gray-100 dark:border-white/5 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          Journal des opérations <span className="text-gray-500 dark:text-zinc-400">({rows.length})</span>
        </h3>
        <div className="flex items-center gap-3">
          <button
            onClick={() => downloadJournalCsv(rows, config)}
            className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-zinc-400 hover:text-blue-500"
            title="Télécharger le journal en CSV (Excel, LibreOffice…)"
          >
            <Download size={13} /> CSV
          </button>
          {onClearAll && (
            <button
              onClick={onClearAll}
              className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-zinc-400 hover:text-red-500"
              title="Vider tout le journal (pour refaire un import propre)"
            >
              <Trash2 size={13} /> Vider
            </button>
          )}
        </div>
      </div>
      {/* 🖥 Le tableau reste, mais seulement là où il tient : à partir de `sm`.
          En dessous, la liste de cartes ci-dessous prend le relais. */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-sm min-w-[700px]">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-zinc-400">
              <th className="text-left font-medium px-4 py-2 sticky-col">Date</th>
              <th className="text-left font-medium px-2 py-2">Plateforme</th>
              <th className="text-right font-medium px-2 py-2">Brut</th>
              <th className="text-right font-medium px-2 py-2">Frais</th>
              <th className="text-right font-medium px-2 py-2">Prix</th>
              <th className="text-right font-medium px-2 py-2">{config.qtyLabel}</th>
              <th className="text-right font-medium px-2 py-2">Valeur</th>
              <th className="text-right font-medium px-2 py-2">±</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.key}>
              <tr
                className="bg-gray-50 dark:bg-white/5 cursor-pointer select-none"
                onClick={() => toggle(g.key)}
                role="button"
                tabIndex={0}
                aria-expanded={!collapsed[g.key]}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    toggle(g.key)
                  }
                }}
              >
                <td colSpan={9} className="px-4 py-2">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {collapsed[g.key] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    {monthLabel(g.key)}
                    <ResumeMois g={g} />
                  </div>
                </td>
              </tr>
              {!collapsed[g.key] &&
                g.items.map((r) => {
                  const vente = isSale(r)
                  const don = isGift(r)
                  return (
                    <tr key={r.id} className="border-t border-gray-50 dark:border-white/5">
                      <td className="px-4 py-2 whitespace-nowrap tabular sticky-col">
                        {formatDate(r.date)}
                        <Etiquette vente={vente} don={don} />
                      </td>
                      <td className="px-2 py-2 truncate max-w-[110px]">{r.plateforme}</td>
                      <td className="px-2 py-2 text-right tabular">{don ? '—' : formatEUR(r.montantBrut, 2)}</td>
                      <td className="px-2 py-2 text-right tabular text-gray-500 dark:text-zinc-400">
                        {don ? '—' : formatEUR(r.frais, 2)}
                      </td>
                      <td className="px-2 py-2 text-right tabular">
                        {don ? '—' : formatEUR(vente ? r.prixVente : r.prixAchat, 2)}
                      </td>
                      <td className={`px-2 py-2 text-right tabular ${vente ? 'text-rose-500' : 'text-gray-500 dark:text-zinc-400'}`}>
                        {vente ? '−' + formatQty(r.qte, config.qtyDecimals) : formatQty(r.qte, config.qtyDecimals)}
                      </td>
                      <td className="px-2 py-2 text-right tabular font-semibold">
                        {vente ? '—' : formatEUR(r.valeur, 2)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right tabular text-xs font-semibold ${
                          don ? 'text-emerald-500' : r.pnl >= 0 ? 'text-emerald-500' : 'text-red-500'
                        }`}
                        title={vente ? `PnL réalisé : ${formatEUR(r.pnl, 2)}` : don ? 'Gain intégral (0 € investi)' : undefined}
                      >
                        {don ? '🎁' : formatPct(r.pnlPct, { sign: true })}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex justify-end gap-0.5">
                          <IconButton ton="neutre" label="Modifier" onClick={() => onEdit(r)}>
                            <Pencil size={14} />
                          </IconButton>
                          <IconButton ton="danger" label="Supprimer" onClick={() => onDelete(r)}>
                            <Trash2 size={14} />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          ))}
        </table>
      </div>

      {/* 📱 Même contenu, mise en forme qui tient dans la largeur d'un pouce */}
      <div className="sm:hidden">
        {groups.map((g) => (
          <div key={g.key}>
            <button
              type="button"
              onClick={() => toggle(g.key)}
              aria-expanded={!collapsed[g.key]}
              className="w-full text-left bg-gray-50 dark:bg-white/5 px-4 py-2.5"
            >
              <span className="flex items-start gap-2 text-xs font-semibold">
                <span className="mt-0.5 shrink-0">
                  {collapsed[g.key] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </span>
                <span>
                  {monthLabel(g.key)} <ResumeMois g={g} />
                </span>
              </span>
            </button>
            {!collapsed[g.key] &&
              g.items.map((r) => (
                <CarteOperation key={r.id} r={r} config={config} onEdit={onEdit} onDelete={onDelete} />
              ))}
          </div>
        ))}
      </div>

      {platforms.length > 0 && (
        <div className="px-4 py-3 border-t border-gray-100 dark:border-white/5 flex flex-wrap gap-x-4 gap-y-1">
          {platforms.map((p) => (
            <span key={p.label} className="text-xs text-gray-500 dark:text-zinc-400">
              {p.label} : <span className="font-semibold text-gray-700 dark:text-zinc-200 tabular">{formatEUR(p.montant)}</span>
            </span>
          ))}
        </div>
      )}
    </Card>
  )
}
