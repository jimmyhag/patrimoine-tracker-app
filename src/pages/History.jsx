// 📅 Historique mensuel — snapshots + saisie manuelle, Δ vs mois précédent (§8.6)
// décomposé en épargne réelle (argent frais) vs effet marché (variation des cours)
import { Fragment, useMemo, useState } from 'react'
import { Camera, ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import PageHelp from '../components/help/PageHelp'
import Card from '../components/ui/Card'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import Delta from '../components/ui/Delta'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import { Button, Field, Input, NumberInput } from '../components/ui/Form'
import { useData } from '../contexts/DataContext'
import { useHistory } from '../hooks/useHistory'
import { useToast } from '../contexts/ToastContext'
import { computeGlobal, monthlyInvestFlows, splitSavings } from '../utils/calculations'
import { detailDuMois } from '../utils/detailHistorique'
import { POCKET_COLORS } from '../utils/constants'
import { couleurDansLaPoche } from '../utils/couleurSupport'
import { currentMonthKey, deMois, formatEUR, monthLabel, monthKey, nextMonthKey, todayISO, toNum } from '../utils/format'
import IconButton from '../components/ui/IconButton'

function EntryForm({ initial, onSave, onClose }) {
  const [form, setForm] = useState(
    initial || { date: todayISO(), liquidites: '', bourse: '', crypto: '', trading: '' }
  )
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const total = ['liquidites', 'bourse', 'crypto', 'trading'].reduce((s, k) => s + toNum(form[k]), 0)

  const submit = (e) => {
    e.preventDefault()
    if (!form.date) return
    onSave({
      ...form,
      liquidites: toNum(form.liquidites),
      bourse: toNum(form.bourse),
      crypto: toNum(form.crypto),
      trading: toNum(form.trading),
    })
    onClose()
  }

  return (
    <Modal
      open
      title="Mois d'historique"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="history-form">Enregistrer</Button>
        </>
      }
    >
      <form id="history-form" onSubmit={submit} className="space-y-4">
        <Field label="Date">
          <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Liquidités (€)">
            <NumberInput value={form.liquidites} onChange={(e) => set('liquidites', e.target.value)} allowNegative />
          </Field>
          <Field label="Bourse (€)">
            <NumberInput value={form.bourse} onChange={(e) => set('bourse', e.target.value)} />
          </Field>
          <Field label="Crypto (€)">
            <NumberInput value={form.crypto} onChange={(e) => set('crypto', e.target.value)} />
          </Field>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-gray-500 dark:text-zinc-400">Patrimoine net du mois</span>
          <span className="font-bold tabular">{formatEUR(total)}</span>
        </div>
      </form>
    </Modal>
  )
}

const LIBELLE_POCHE = { bourse: 'ETF & fonds', actions: 'Actions en direct', crypto: 'Crypto' }

/** La paie du mois suivant reçue en avance, retirée des liquidités de ce mois. */
function PaieMiseAPart({ h }) {
  if (!(h.paieMiseAPart > 0)) return null
  return (
    <div className="flex justify-between gap-2 text-[13px] text-gray-500 dark:text-zinc-400">
      <span>hors paie {deMois(nextMonthKey(monthKey(h.date)))}</span>
      <span className="tabular shrink-0">{formatEUR(h.paieMiseAPart)}</span>
    </div>
  )
}

/** Les lignes détenues ce mois-là — mêmes noms et mêmes couleurs que le donut. */
function LignesDuMois({ lignes }) {
  if (!lignes?.length) return null
  const rangs = {}
  return (
    <ul className="space-y-0.5 pt-1 mt-1 border-t border-gray-100 dark:border-white/5">
      {lignes.map((l) => {
        rangs[l.poche] = (rangs[l.poche] || 0) + 1
        const couleur = couleurDansLaPoche(l, rangs[l.poche] - 1, POCKET_COLORS[l.poche])
        return (
          <li key={l.id} className="flex items-center gap-2 text-[13px]">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: couleur }} />
            <span className="min-w-0 flex-1 truncate text-gray-500 dark:text-zinc-400">
              {l.nom}
              <span className="text-[11px] opacity-70"> · {LIBELLE_POCHE[l.poche] || l.poche}</span>
            </span>
            <span className="tabular shrink-0">{formatEUR(l.montant)}</span>
          </li>
        )
      })}
    </ul>
  )
}

export default function History() {
  const { data } = useData()
  const { entries, addEntry, updateEntry, removeEntry, takeSnapshot } = useHistory()
  const toast = useToast()
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  // Ligne dépliée sur téléphone (une seule à la fois : on compare des mois,
  // pas des détails)
  const [deplie, setDeplie] = useState(null)
  // Flux investis mensuels (journal des opérations) pour décomposer le Δ
  const flows = useMemo(
    () =>
      monthlyInvestFlows([
        data?.bourse?.items,
        data?.cryptoEth?.items,
        data?.cryptoBtc?.items,
        ...(data?.investissements || []).map((i) => i.items),
      ]),
    [data]
  )
  const rows = useMemo(() => splitSavings(entries, flows).reverse(), [entries, flows]) // antichronologique

  // 🧾 Le détail de chaque mois, ligne par ligne. Un snapshot ne retient que
  // des totaux de poche, mais le journal d'achats dit ce qu'on détenait à
  // chaque date : le passé se détaille sans rien inventer (detailHistorique).
  const supports = useMemo(() => computeGlobal(data).supports || [], [data])
  const detailDe = useMemo(() => {
    const m = {}
    for (const h of rows) m[h.id] = detailDuMois(h, supports, currentMonthKey())
    return m
  }, [rows, supports])

  const aDuDetail = (h) => detailDe[h.id]?.length > 0 || h.paieMiseAPart > 0

  const onSnapshot = () => {
    const month = takeSnapshot()
    if (month) toast(`Snapshot ${monthLabel(month)} enregistré`, 'success')
  }

  const save = (entry) => {
    if (entry.id) {
      updateEntry(entry)
      toast('Mois modifié', 'success')
    } else if (entries.some((h) => monthKey(h.date) === monthKey(entry.date))) {
      // Deux entrées du même mois fausseraient les Δ : on refuse le doublon
      toast(`${monthLabel(monthKey(entry.date))} existe déjà — modifie la ligne existante`, 'error')
    } else {
      addEntry(entry)
      toast('Mois ajouté', 'success')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">📅 Historique mensuel</h2>
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Photographie ton patrimoine chaque mois pour suivre l'évolution
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="soft" onClick={onSnapshot}>
            <Camera size={16} /> Snapshot
          </Button>
          <Button onClick={() => setEditing('new')}>
            <Plus size={16} /> Mois
          </Button>
        </div>
      </div>

      <PageHelp page="historique" />

      <Card>
        {rows.length === 0 ? (
          <EmptyState
            emoji="📷"
            title="Aucun snapshot"
            message="Utilise 📷 Snapshot pour enregistrer le mois courant avec les valeurs actuelles."
            action={<Button variant="soft" onClick={onSnapshot}><Camera size={16} /> Snapshot</Button>}
          />
        ) : (
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-zinc-400">
                  <th className="text-left font-medium px-4 py-2.5 sticky-col">Mois</th>
                  <th className="text-right font-medium px-2 py-2.5">Liquidités</th>
                  <th className="text-right font-medium px-2 py-2.5">Bourse</th>
                  <th className="text-right font-medium px-2 py-2.5">Crypto</th>
                  <th className="text-right font-medium px-2 py-2.5">Total</th>
                  <th className="text-right font-medium px-2 py-2.5">Δ mois</th>
                  <th className="text-right font-medium px-2 py-2.5" title="Argent frais ajouté ce mois-ci : variation des liquidités + investissements du journal">
                    dont épargne
                  </th>
                  <th className="text-right font-medium px-2 py-2.5" title="Part du Δ due à la variation des cours (bourse, crypto)">
                    dont marché
                  </th>
                  <th className="px-2 py-2.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((h) => (
                  <Fragment key={h.id}>
                  <tr className="border-t border-gray-50 dark:border-white/5">
                    <td className="px-4 py-2.5 font-semibold whitespace-nowrap sticky-col">
                      {/* Le détail se déplie SOUS la ligne : le tableau reste
                          une matrice qu'on compare mois par mois, et le détail
                          n'apparaît que pour celui qu'on regarde. */}
                      {aDuDetail(h) && (
                        <button
                          type="button"
                          onClick={() => setDeplie(deplie === h.id ? null : h.id)}
                          aria-expanded={deplie === h.id}
                          aria-label={`Détail de ${monthLabel(monthKey(h.date))}`}
                          className="align-middle mr-1 text-gray-400 hover:text-blue-500"
                        >
                          {deplie === h.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      )}
                      {monthLabel(monthKey(h.date))}
                      {monthKey(h.date) === currentMonthKey() && (
                        <span
                          className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-500/10 text-blue-500"
                          title="Mois en cours : resynchronisé automatiquement avec tes valeurs à chaque changement, jusqu'à la fin du mois."
                        >
                          en direct
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular">{formatEUR(h.liquidites)}</td>
                    <td className="px-2 py-2.5 text-right tabular">{formatEUR(h.bourse)}</td>
                    <td className="px-2 py-2.5 text-right tabular">{formatEUR(h.crypto)}</td>
                    <td className="px-2 py-2.5 text-right font-bold tabular">{formatEUR(h.net)}</td>
                    <td className="px-2 py-2.5 text-right">
                      <Delta value={h.epargne} className="text-xs" />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <Delta value={h.epargneReelle} className="text-xs" />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <Delta value={h.effetMarche} className="text-xs" />
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex justify-end gap-0.5">
                        <IconButton ton="neutre" label="Modifier" onClick={() => setEditing({ id: h.id, date: h.date, liquidites: String(h.liquidites), bourse: String(h.bourse), crypto: String(h.crypto), trading: String(h.trading), })}>
                          <Pencil size={14} />
                        </IconButton>
                        <IconButton ton="danger" label="Supprimer" onClick={() => setDeleting(h)}>
                          <Trash2 size={14} />
                        </IconButton>
                      </div>
                    </td>
                  </tr>
                  {deplie === h.id && aDuDetail(h) && (
                    <tr className="bg-gray-50/60 dark:bg-white/[0.02]">
                      <td colSpan={9} className="px-4 pb-3 pt-1">
                        <PaieMiseAPart h={h} />
                        <LignesDuMois lignes={detailDe[h.id]} />
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 0 && (
          <>
            {/* 📱 L'historique est une MATRICE : douze mois de chiffres qu'on
                vient comparer colonne par colonne. En faire des cartes
                détruirait ce qu'on cherche — voir si août dépasse juillet. On
                garde donc le tableau, réduit à ce qui se compare vraiment
                (mois, total, Δ), et le détail se déplie sous la ligne touchée. */}
            <div className="sm:hidden">
              {rows.map((h) => {
                const ouvert = deplie === h.id
                return (
                  <div key={h.id} className="border-t border-gray-50 dark:border-white/5">
                    <button
                      type="button"
                      onClick={() => setDeplie(ouvert ? null : h.id)}
                      aria-expanded={ouvert}
                      className="w-full flex items-center gap-2 px-4 py-2.5 text-left"
                    >
                      <span className="shrink-0 text-gray-400">
                        {ouvert ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </span>
                      <span className="text-sm font-semibold min-w-0 flex-1 truncate">
                        {monthLabel(monthKey(h.date))}
                        {monthKey(h.date) === currentMonthKey() && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-500/10 text-blue-500">
                            en direct
                          </span>
                        )}
                      </span>
                      <span className="tabular font-bold shrink-0">{formatEUR(h.net)}</span>
                      <Delta value={h.epargne} className="text-xs shrink-0 w-[74px] text-right" />
                    </button>
                    {ouvert && (
                      <div className="px-4 pb-3 pl-10 space-y-1">
                        {[
                          ['Liquidités', formatEUR(h.liquidites)],
                          ['Bourse', formatEUR(h.bourse)],
                          ['Crypto', formatEUR(h.crypto)],
                        ].map(([label, valeur]) => (
                          <div key={label} className="flex justify-between text-[13px]">
                            <span className="text-gray-500 dark:text-zinc-400">{label}</span>
                            <span className="tabular">{valeur}</span>
                          </div>
                        ))}
                        <PaieMiseAPart h={h} />
                        <LignesDuMois lignes={detailDe[h.id]} />
                        <div className="flex justify-between text-[13px] pt-1 mt-1 border-t border-gray-100 dark:border-white/5">
                          <span className="text-gray-500 dark:text-zinc-400">dont épargne</span>
                          <Delta value={h.epargneReelle} className="text-xs" />
                        </div>
                        <div className="flex justify-between text-[13px]">
                          <span className="text-gray-500 dark:text-zinc-400">dont marché</span>
                          <Delta value={h.effetMarche} className="text-xs" />
                        </div>
                        <div className="flex justify-end gap-0.5 pt-1">
                          <IconButton
                            ton="neutre"
                            label="Modifier"
                            onClick={() => setEditing({ id: h.id, date: h.date, liquidites: String(h.liquidites), bourse: String(h.bourse), crypto: String(h.crypto), trading: String(h.trading) })}
                          >
                            <Pencil size={14} />
                          </IconButton>
                          <IconButton ton="danger" label="Supprimer" onClick={() => setDeleting(h)}>
                            <Trash2 size={14} />
                          </IconButton>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <p className="px-4 py-3 border-t border-gray-50 dark:border-white/5 text-xs text-gray-500 dark:text-zinc-400">
              Δ mois = <span className="font-semibold">dont épargne</span> (argent frais : liquidités +
              investissements du journal) + <span className="font-semibold">dont marché</span> (variation des
              cours bourse/crypto).
            </p>
          </>
        )}
      </Card>


      {editing && (
        <EntryForm initial={editing === 'new' ? null : editing} onSave={save} onClose={() => setEditing(null)} />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Supprimer le mois"
        message={`Supprimer l'entrée de ${deleting ? monthLabel(monthKey(deleting.date)) : ''} ?`}
        confirmLabel="Supprimer"
        onConfirm={() => {
          removeEntry(deleting.id)
          toast('Mois supprimé')
        }}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
