// 💸 Dépenses du mois — une page, deux natures de dépense.
//
// On choisit d'abord CE QU'ON FAIT, et la catégorie en découle :
//
//   🏠 Obligatoire = ça revient tous les mois → déclaré une fois, prélevé tout
//      seul ensuite. On ne le ressaisit jamais.
//   🍿 Loisir      = c'est l'instant → noté maintenant, retiré du compte.
//
// Chaque section porte son formulaire EN HAUT, avant sa liste : on vient ici
// pour ajouter, pas pour lire. Et rien n'est en modale — empiler des fenêtres
// pour noter un café était le défaut de la version précédente.
import { useEffect, useRef, useState, useMemo } from 'react'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import Card from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import PageHelp from '../components/help/PageHelp'
import ProgressBar from '../components/ui/ProgressBar'
import { Button, Field, Input, NumberInput, Select } from '../components/ui/Form'
import { useData } from '../contexts/DataContext'
import { useToast } from '../contexts/ToastContext'
import { useDepenses } from '../hooks/useDepenses'
import { consumeIntent } from '../components/FeatureTour'
import { computeGlobal } from '../utils/calculations'
import { recurrentesParMois } from '../utils/depensesMois'
import { formatEUR, monthLabel, toNum } from '../utils/format'

const NATURES = [
  { cle: 'obligatoire', emoji: '🏠', label: 'Obligatoire', aide: 'Ça revient tous les mois' },
  { cle: 'plaisir', emoji: '🍿', label: 'Loisir', aide: 'Une fois, maintenant' },
]

export default function Depenses() {
  const { data } = useData()
  const g = useMemo(() => computeGlobal(data), [data])
  const bilan = g.bilanMois
  const [nature, setNature] = useState('plaisir')

  // Arrivée depuis l'accueil ou le tour : on ouvre directement la bonne section
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intention « M'y emmener » consommée une fois au montage
    if (consumeIntent('depense-fixe')) setNature('obligatoire')
  }, [])

  const plaisir = bilan.postes.find((p) => p.cle === 'plaisir')

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold">💸 Dépenses du mois</h2>
        <p className="text-sm text-gray-500 dark:text-zinc-400">
          Ce que tu as dépensé, et ce qu'il te reste
        </p>
      </div>

      <PageHelp page="depenses" />

      {/* Le chiffre qui fait agir, avant tout le reste */}
      {bilan.parJour != null && (
        <div className="rounded-2xl bg-blue-500/10 border border-blue-500/30 px-4 py-3">
          <p className="text-sm">
            Il te reste{' '}
            <span className="font-bold text-blue-500 tabular">{formatEUR(Math.max(0, plaisir.reste))}</span>{' '}
            de loisir pour {bilan.joursAvantPaie} jour{bilan.joursAvantPaie > 1 ? 's' : ''} —{' '}
            <span className="font-bold tabular">~{formatEUR(bilan.parJour)}/jour</span>
          </p>
          {plaisir.reste < 0 && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
              Budget dépassé de {formatEUR(-plaisir.reste)} : ce qui suit viendra de ton épargne du mois.
            </p>
          )}
        </div>
      )}

      {/* Les deux jauges, toujours visibles : on veut voir l'effet de ce qu'on saisit */}
      <Card className="p-4">
        <ul className="space-y-3">
          {bilan.postes.map((p) => (
            <li key={p.cle}>
              <div className="flex justify-between text-sm mb-1">
                <span>{p.emoji} {p.label}</span>
                <span className={`tabular ${p.depasse ? 'text-amber-500 font-semibold' : 'text-gray-500 dark:text-zinc-400'}`}>
                  {formatEUR(p.depense)}{p.budget > 0 && <> / {formatEUR(p.budget)}</>}
                </span>
              </div>
              <ProgressBar
                value={p.budget > 0 ? Math.min(1, p.depense / p.budget) : 0}
                color={p.depasse ? 'bg-amber-500' : p.cle === 'plaisir' ? 'bg-violet-500' : 'bg-blue-500'}
              />
              {p.aVenir > 0 && (
                <p className="text-[11px] text-gray-500 dark:text-zinc-400 mt-1">
                  + {formatEUR(p.aVenir)} encore à tomber ce mois-ci
                </p>
              )}
            </li>
          ))}
        </ul>
        {bilan.budgetTotal === 0 && (
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-3">
            Renseigne ton coût de la vie et ton budget loisir dans <b>Objectifs</b> : sans eux, l'app
            compte tes dépenses mais ne peut pas te dire si tu tiens le cap.
          </p>
        )}
      </Card>

      {/* Le choix de la nature : deux gros boutons, pas une liste déroulante */}
      <div className="grid grid-cols-2 gap-3">
        {NATURES.map((n) => (
          <button
            key={n.cle}
            onClick={() => setNature(n.cle)}
            aria-pressed={nature === n.cle}
            className={`rounded-2xl border-2 p-3 text-center transition ${
              nature === n.cle
                ? 'border-blue-500 bg-blue-500/10'
                : 'border-gray-200 dark:border-white/10 hover:border-blue-500/50'
            }`}
          >
            <span className="block text-2xl">{n.emoji}</span>
            <span className="block text-sm font-bold mt-1">{n.label}</span>
            <span className="block text-[11px] text-gray-500 dark:text-zinc-400">{n.aide}</span>
          </button>
        ))}
      </div>

      {nature === 'obligatoire' ? <SectionObligatoire /> : <SectionLoisir bilan={bilan} />}

    </div>
  )
}

// ---------------------------------------------------------------------------

export function SectionLoisir({ bilan }) {
  const { addDepense, removeDepense, compteDefaut } = useDepenses()
  const { data } = useData()
  const toast = useToast()
  const comptes = data?.comptes || []
  const [montant, setMontant] = useState('')
  const [libelle, setLibelle] = useState('')
  const [compteId, setCompteId] = useState(compteDefaut)
  const champ = useRef(null)
  // Une régularisation (🔄) peut venir d'une VRAIE dépense découverte en
  // corrigeant le solde, ou d'une simple erreur de saisie (ex. le bouton ±
  // cliqué par erreur) déjà réparée à la main dans Comptes. Seul
  // l'utilisateur sait laquelle — voir la question posée juste en dessous.
  const [aSupprimer, setASupprimer] = useState(null)

  const valeur = toNum(String(montant).replace(',', '.'))
  const compte = comptes.find((c) => c.id === compteId)

  const enregistrer = (e) => {
    e.preventDefault()
    if (valeur <= 0) return
    if (!addDepense({ montant: valeur, libelle, compteId })) return
    toast(compte ? `${formatEUR(valeur)} retirés de ${compte.nom}` : `${formatEUR(valeur)} noté`, 'success')
    setMontant('')
    setLibelle('')
    champ.current?.focus()
  }

  return (
    <>
      <Card className="p-4">
        <form onSubmit={enregistrer} className="space-y-3">
          <p className="text-sm font-semibold">Noter une dépense</p>
          {/* Le montant en grand : c'est la seule chose obligatoire */}
          <input
            ref={champ}
            value={montant}
            onChange={(e) => setMontant(e.target.value.replace(/[^\d.,]/g, ''))}
            inputMode="decimal"
            placeholder="0"
            aria-label="Montant en euros"
            className="w-full text-center text-4xl font-extrabold tabular bg-transparent border-b-2 border-gray-200 dark:border-white/10 focus:border-violet-500 focus:outline-none py-2"
          />
          <Input value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder="Quoi ? (facultatif)" maxLength={60} />
          {comptes.length > 1 && (
            <Select value={compteId || ''} onChange={(e) => setCompteId(e.target.value)} aria-label="Compte à débiter">
              {comptes.map((c) => (
                <option key={c.id} value={c.id}>Retirer de : {c.nom}</option>
              ))}
            </Select>
          )}
          <Button type="submit" disabled={valeur <= 0} className="w-full justify-center">
            <Plus size={16} /> Enregistrer
          </Button>
          <p className="text-xs text-gray-500 dark:text-zinc-400 text-center">
            Retiré du compte choisi : ton solde reste à jour.
          </p>
        </form>
      </Card>

      <Card className="p-4">
        <p className="text-sm font-semibold mb-2">
          Ce mois-ci {bilan.saisies.length > 0 && <span className="text-gray-500 dark:text-zinc-400">({bilan.saisies.length})</span>}
        </p>
        {bilan.saisies.length === 0 ? (
          <EmptyState emoji="🍿" title="Rien de noté ce mois-ci" message="Note ta prochaine dépense au moment où tu la fais : c'est le seul moment où on s'en souvient." />
        ) : (
          <ul className="space-y-1">
            {bilan.saisies.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-white/5">
                {/* Une régularisation vient d'un solde corrigé, pas d'un achat noté */}
                <span className="shrink-0">{d.auto ? '🔄' : '🍿'}</span>
                <span className="flex-1 min-w-0 truncate">
                  {d.libelle || 'Loisir'}
                  <span className="text-gray-500 dark:text-zinc-400 text-xs"> · {d.date.slice(8)}/{d.date.slice(5, 7)}</span>
                </span>
                <span className="font-semibold tabular shrink-0">{formatEUR(d.montant)}</span>
                <button
                  onClick={() => (d.auto ? setASupprimer(d) : removeDepense(d.id))}
                  className="text-gray-400 hover:text-red-500 shrink-0"
                  aria-label={`Supprimer ${d.libelle || 'la dépense'}`}
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {aSupprimer && (
        <Modal
          open
          title="Supprimer cette régularisation ?"
          onClose={() => setASupprimer(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setASupprimer(null)}>
                Annuler
              </Button>
              <Button
                variant="soft"
                onClick={() => {
                  removeDepense(aSupprimer.id, { recrediter: false })
                  setASupprimer(null)
                }}
              >
                Mon solde est déjà bon
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  removeDepense(aSupprimer.id)
                  setASupprimer(null)
                }}
              >
                Recréditer {formatEUR(aSupprimer.montant)}
              </Button>
            </>
          }
        >
          <p className="text-sm text-gray-600 dark:text-zinc-300">
            Cette ligne vient d'une baisse de solde constatée, pas d'une dépense notée à la main — deux cas
            possibles, et toi seul sais lequel :
          </p>
          <ul className="text-sm mt-2 space-y-1.5 list-disc pl-4 text-gray-600 dark:text-zinc-300">
            <li>
              <b>L'argent a vraiment quitté le compte</b> (grosse facture, achat…) → en supprimant cette ligne,
              le solde doit remonter de {formatEUR(aSupprimer.montant)}.
            </li>
            <li>
              <b>C'était une erreur de saisie</b> (ex. le bouton ± cliqué par erreur), et tu as déjà remis le bon
              solde dans Comptes → ne touche pas au solde, enlève juste cette ligne.
            </li>
          </ul>
        </Modal>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------

const VIDE = { libelle: '', montant: '', jour: '1' }

export function SectionObligatoire({ today = new Date() } = {}) {
  const { recurrentes, recurrentesAppliquees, compteDefaut, addRecurrente, updateRecurrente, removeRecurrente } =
    useDepenses()
  const { data } = useData()
  const toast = useToast()
  const comptes = data?.comptes || []
  const [form, setForm] = useState(VIDE)
  const [compteId, setCompteId] = useState(compteDefaut)
  const [voirDetail, setVoirDetail] = useState(false)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const total = recurrentes.filter((r) => r.actif !== false).reduce((s, r) => s + toNum(r.montant), 0)
  // Groupé par mois, le plus récent d'abord : la preuve que chaque échéance
  // est bien partie, pas seulement une promesse programmée. Distinct de la
  // liste au-dessus, qui liste les DÉFINITIONS, pas ce qui a vraiment été pris.
  const journal = useMemo(() => recurrentesParMois(recurrentesAppliquees), [recurrentesAppliquees])
  // Le mois en cours à part, TOUJOURS visible — même principe que « Ce mois-ci »
  // côté Loisir. La jauge du haut ne dit qu'une somme ; c'est ici qu'on relit
  // QUOI a été débité. Les mois d'avant restent groupés plus bas, repliés.
  const moisCourant = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
  const journalMoisCourant = journal.find((m) => m.mois === moisCourant)?.lignes || []
  const journalMoisPrecedents = journal.filter((m) => m.mois !== moisCourant)

  const ajouter = (e) => {
    e.preventDefault()
    const montant = toNum(form.montant)
    if (!form.libelle.trim() || montant <= 0) return
    addRecurrente({
      libelle: form.libelle.trim(),
      montant,
      jour: Math.min(31, Math.max(1, Math.round(toNum(form.jour)) || 1)),
      compteId,
    })
    setForm(VIDE)
    toast('Dépense fixe ajoutée — prélevée chaque mois', 'success')
  }

  return (
    <>
      <Card className="p-4">
        <form onSubmit={ajouter} className="space-y-3">
          <div>
            <p className="text-sm font-semibold">Ajouter une dépense fixe</p>
            <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">
              Loyer, forfait, assurance, abonnements. Déclarée une fois, l'app la retire de ton
              compte toute seule le jour dit — tu ne la retaperas jamais.
            </p>
          </div>
          <Field label="Quoi ?">
            <Input value={form.libelle} onChange={(e) => set('libelle', e.target.value)} placeholder="Loyer" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Combien (€)">
              <NumberInput value={form.montant} onChange={(e) => set('montant', e.target.value)} placeholder="750" />
            </Field>
            <Field label="Quel jour du mois">
              <NumberInput value={form.jour} onChange={(e) => set('jour', e.target.value)} />
            </Field>
          </div>
          {comptes.length > 1 && (
            <Field label="Retirer de quel compte">
              <Select value={compteId || ''} onChange={(e) => setCompteId(e.target.value)}>
                {comptes.map((c) => (
                  <option key={c.id} value={c.id}>{c.nom}</option>
                ))}
              </Select>
            </Field>
          )}
          <Button type="submit" disabled={!form.libelle.trim() || toNum(form.montant) <= 0} className="w-full justify-center">
            <Plus size={16} /> Ajouter
          </Button>
        </form>
      </Card>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-semibold">Tes dépenses fixes</p>
          {total > 0 && <p className="text-sm font-bold tabular">{formatEUR(total)} / mois</p>}
        </div>
        {recurrentes.length === 0 ? (
          <EmptyState emoji="🔁" title="Aucune dépense fixe" message="Commence par ton loyer : c'est presque toujours la plus grosse, et la plus facile à oublier dans un budget." />
        ) : (
          <ul className="space-y-1.5">
            {recurrentes.map((r) => {
              const actif = r.actif !== false
              return (
                <li key={r.id} className={`flex items-center gap-2 px-3 py-2 rounded-xl bg-gray-50 dark:bg-white/5 ${actif ? '' : 'opacity-50'}`}>
                  {/* Désactiver plutôt que supprimer : un abonnement résilié en
                      mars ne doit pas effacer les mois où il a bien été payé. */}
                  <input
                    type="checkbox"
                    checked={actif}
                    onChange={() => updateRecurrente(r.id, { actif: !actif })}
                    className="accent-blue-500 shrink-0"
                    aria-label={`${r.libelle} — ${actif ? 'désactiver' : 'réactiver'}`}
                  />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold truncate">🏠 {r.libelle}</span>
                    <span className="block text-xs text-gray-500 dark:text-zinc-400">le {r.jour} de chaque mois</span>
                  </span>
                  <span className="text-sm font-bold tabular shrink-0">{formatEUR(toNum(r.montant))}</span>
                  <button onClick={() => removeRecurrente(r.id)} className="text-gray-400 hover:text-red-500 shrink-0" aria-label={`Supprimer ${r.libelle}`}>
                    <Trash2 size={15} />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      {/* Même carte, même titre que côté Loisir : la jauge du haut ne dit
          qu'une somme, ici on relit QUOI a été débité — toujours visible,
          jamais repliée, exactement comme « Ce mois-ci » pour les loisirs.
          Visible aussi si une récurrente supprimée a laissé une trace : le
          journal ne dépend pas des définitions encore actives. */}
      {(recurrentes.length > 0 || journalMoisCourant.length > 0) && (
        <Card className="p-4">
          <p className="text-sm font-semibold mb-2">
            Ce mois-ci{' '}
            {journalMoisCourant.length > 0 && (
              <span className="text-gray-500 dark:text-zinc-400">({journalMoisCourant.length})</span>
            )}
          </p>
          {journalMoisCourant.length === 0 ? (
            <EmptyState
              emoji="🏠"
              title="Rien d'appliqué pour l'instant"
              message="Chaque dépense fixe se débite toute seule le jour dit : elle apparaîtra ici, avec sa date."
            />
          ) : (
            <ul className="space-y-1">
              {journalMoisCourant.map((l) => (
                <li key={l.id} className="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-white/5">
                  <span className="shrink-0">🏠</span>
                  <span className="flex-1 min-w-0 truncate">
                    {l.libelle || 'Dépense fixe'}
                    <span className="text-gray-500 dark:text-zinc-400 text-xs"> · {l.date.slice(8)}/{l.date.slice(5, 7)}</span>
                  </span>
                  <span className="font-semibold tabular shrink-0">{formatEUR(l.montant)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {/* La preuve, pas la promesse, pour les mois D'AVANT — le mois en cours
          est déjà couvert par la carte au-dessus. Repliée par défaut : cette
          page sert à ajouter, pas à lire (voir l'en-tête du fichier). */}
      {journalMoisPrecedents.length > 0 && (
        <Card className="p-4">
          <button
            onClick={() => setVoirDetail((v) => !v)}
            className="w-full flex items-center justify-between gap-2"
            aria-expanded={voirDetail}
          >
            <span className="text-sm font-semibold">Mois précédents</span>
            <span className="text-xs text-gray-500 dark:text-zinc-400 flex items-center gap-1">
              {voirDetail ? 'Masquer' : 'Voir le détail'}
              <ChevronDown size={14} className={`transition-transform ${voirDetail ? 'rotate-180' : ''}`} />
            </span>
          </button>
          {voirDetail && (
            <div className="mt-3 space-y-4">
              {journalMoisPrecedents.map((m) => (
                <div key={m.mois}>
                  <div className="flex items-center justify-between text-xs font-semibold text-gray-500 dark:text-zinc-400 mb-1.5">
                    <span>{monthLabel(m.mois)}</span>
                    <span className="tabular">{formatEUR(m.total)}</span>
                  </div>
                  <ul className="space-y-1">
                    {m.lignes.map((l) => (
                      <li key={l.id} className="flex items-center gap-2 text-sm px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-white/5">
                        <span className="shrink-0">🏠</span>
                        <span className="flex-1 min-w-0 truncate">
                          {l.libelle || 'Dépense fixe'}
                          <span className="text-gray-500 dark:text-zinc-400 text-xs"> · {l.date.slice(8)}/{l.date.slice(5, 7)}</span>
                        </span>
                        <span className="font-semibold tabular shrink-0">{formatEUR(l.montant)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </>
  )
}
