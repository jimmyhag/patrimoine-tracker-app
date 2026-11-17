// 🎯 Mises de côté — UNE liste pour tout l'argent déjà promis à quelque chose.
// Une seule question sépare les deux comportements, et elle ne parle pas de
// date : « cet argent sortira de toute façon » → facture, la date impose la
// mensualité ; « c'est un projet, c'est moi qui décide » → projet, il avance au
// rythme que tu choisis, et sa date n'est qu'une cible. Le moteur est dans
// utils/misesDeCote.
import { useState, useMemo } from 'react'
import { ArrowDown, ArrowUp, CalendarClock, Check, CheckCheck, Pencil, PiggyBank, Plus, Trash2, Undo2 } from 'lucide-react'
import PageHelp from '../components/help/PageHelp'
import Card from '../components/ui/Card'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import ProgressBar from '../components/ui/ProgressBar'
import { Button, Field, Input, NumberInput, Select } from '../components/ui/Form'
import { useData } from '../contexts/DataContext'
import { useMisesDeCote } from '../hooks/useMisesDeCote'
import { useSettings } from '../hooks/useSettings'
import { useToast } from '../contexts/ToastContext'
import { computeGlobal } from '../utils/calculations'
import { apercuVersement, PROFILS } from '../utils/misesDeCote'
import { formatDate, formatEUR, monthLabel, monthLabelIn, todayISO, toNum } from '../utils/format'
import IconButton from '../components/ui/IconButton'

const EMOJIS = ['🎯', '✈️', '🚗', '🏠', '💍', '🎓', '💻', '🏝️', '🎸', '🚲', '👶', '🗓️']
const VIDE = { emoji: '🎯', nom: '', montantCible: '', montantActuel: '', imposee: false, echeance: '', financeAilleurs: false }

// 24 prochains mois — un Select natif marche partout, contrairement à
// <input type="month"> (champ texte libre sur Safari/Firefox)
const MOIS = (() => {
  const out = []
  const d = new Date()
  d.setDate(1)
  for (let i = 0; i < 24; i++) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    d.setMonth(d.getMonth() + 1)
  }
  return out
})()

function FormulaireMiseDeCote({ initial, livret, onSave, onClose }) {
  const [form, setForm] = useState(initial)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const cible = toNum(form.montantCible)
  const actuel = toNum(form.montantActuel)
  // Avec un livret des projets, un projet est suivi par lui : son « déjà mis
  // de côté » se calcule, la saisie n'a plus d'effet et disparaît. Elle revient
  // pour une facture, ou pour un projet « financé ailleurs ».
  const suiviPossible = !!livret && !form.imposee
  const saisieVisible = !suiviPossible || !!form.financeAilleurs

  const submit = (e) => {
    e.preventDefault()
    if (!form.nom.trim() || cible <= 0) return
    if (form.imposee && !form.echeance) return
    onSave({
      emoji: form.emoji,
      nom: form.nom.trim(),
      montantCible: cible,
      // Saisie masquée : on n'écrit rien, l'ancienne saisie reste intacte dans
      // le document et réapparaît si le livret disparaît.
      ...(saisieVisible ? { montantActuel: actuel } : {}),
      ...(suiviPossible ? { financeAilleurs: !!form.financeAilleurs } : {}),
      imposee: !!form.imposee,
      dateCible: form.echeance || '',
    })
    onClose()
  }

  return (
    <Modal
      open
      title={initial.id ? 'Modifier' : 'Mettre de côté pour…'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="mdc-form">Enregistrer</Button>
        </>
      }
    >
      <form id="mdc-form" onSubmit={submit} className="space-y-4">
        <Field label="C'est pour quoi ?">
          <Input
            value={form.nom}
            onChange={(e) => set('nom', e.target.value)}
            placeholder={form.imposee ? 'Impôts' : 'Voyage au Japon'}
            required
            autoFocus
          />
        </Field>

        <div>
          <span className="block text-xs font-medium text-gray-500 dark:text-zinc-400 mb-1.5">Icône</span>
          <div className="flex flex-wrap gap-1.5">
            {EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => set('emoji', e)}
                aria-pressed={form.emoji === e}
                aria-label={`Icône ${e}`}
                className={`w-10 h-10 rounded-xl text-lg transition ${
                  form.emoji === e
                    ? 'bg-blue-500/15 ring-2 ring-blue-500'
                    : 'bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10'
                }`}
              >
                {e}
              </button>
            ))}
          </div>
        </div>

        <div className={saisieVisible ? 'grid grid-cols-2 gap-3' : ''}>
          <Field label="Combien ça coûte (€)">
            <NumberInput value={form.montantCible} onChange={(e) => set('montantCible', e.target.value)} placeholder="800" required />
          </Field>
          {saisieVisible && (
            <Field label="Déjà mis de côté (€)">
              <NumberInput value={form.montantActuel} onChange={(e) => set('montantActuel', e.target.value)} placeholder="0" />
            </Field>
          )}
        </div>

        {/* LA question qui décide de tout le comportement. Elle ne parle pas de
            date : demander « tu dois payer à une date précise ? » envoyait vers
            la facture quiconque voulait juste une date — et le projet passait
            alors devant les placements. */}
        <div>
          <span className="block text-xs font-medium text-gray-500 dark:text-zinc-400 mb-1.5">
            C'est quel genre d'argent ?
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => set('imposee', false)}
              aria-pressed={!form.imposee}
              className={`px-3 py-2.5 rounded-xl text-sm font-semibold border transition ${
                !form.imposee
                  ? 'bg-blue-500 text-white border-blue-500'
                  : 'border-gray-300 dark:border-white/15 text-gray-600 dark:text-zinc-300'
              }`}
            >
              C'est un projet, c'est moi qui décide
            </button>
            <button
              type="button"
              onClick={() => set('imposee', true)}
              aria-pressed={!!form.imposee}
              className={`px-3 py-2.5 rounded-xl text-sm font-semibold border transition ${
                form.imposee
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'border-gray-300 dark:border-white/15 text-gray-600 dark:text-zinc-300'
              }`}
            >
              Cet argent sortira de toute façon
            </button>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-zinc-400 mt-1.5 leading-relaxed">
            {form.imposee ? (
              <>
                Une <b>facture</b> : impôts, assurance, vacances réservées. L'app calcule ce qu'il faut
                mettre de côté chaque mois pour être prêt à temps, et met cet argent à l'abri.
              </>
            ) : (
              <>
                Un <b>projet</b> : il avance avec une part de ce qui te reste chaque mois, jamais devant
                tes placements. Mets une date si tu en as une en tête : l'app te dira si ton rythme suffit.
              </>
            )}
          </p>
        </div>

        {/* Après la question du genre : la case n'existe que pour un projet */}
        {suiviPossible && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!form.financeAilleurs}
              onChange={(e) => set('financeAilleurs', e.target.checked)}
              className="w-4 h-4 accent-blue-500"
            />
            Je le finance ailleurs (je note à la main)
          </label>
        )}

        {form.imposee ? (
          <Field label="À payer en" hint="La mensualité en découle">
            <Select value={form.echeance || MOIS[0]} onChange={(e) => set('echeance', e.target.value)}>
              {MOIS.map((m) => (
                <option key={m} value={m}>{monthLabel(m)}</option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Je le veux pour… (optionnel)" hint="Une cible, pas une contrainte : l'app te dira si ton rythme suffit.">
            <Input type="date" value={form.echeance || ''} min={todayISO()} onChange={(e) => set('echeance', e.target.value)} />
          </Field>
        )}

        {cible > 0 && saisieVisible && (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Reste à trouver :{' '}
            <span className="font-semibold text-gray-900 dark:text-white">{formatEUR(Math.max(0, cible - actuel))}</span>
          </p>
        )}
      </form>
    </Modal>
  )
}

// Verdict d'un projet daté : la date est une cible, pas une priorité. On dit
// de combien on la manque et quel rythme suffirait — le bouton de rythme est
// sur la page, l'utilisateur décide. Les deux chiffres viennent du domaine
// (`retardMois`, `rythmePourEtreALHeure`), rien n'est calculé ici.
function VerdictDate({ ligne }) {
  if (!ligne.enRetard) return null
  const rythme = ligne.rythmePourEtreALHeure ? PROFILS[ligne.rythmePourEtreALHeure] : null
  return (
    <>
      {ligne.retardMois != null && (
        <>
          <br />
          <span className="text-amber-500 font-semibold">En retard de {ligne.retardMois} mois sur ta date</span>
        </>
      )}
      <br />
      <span className="text-amber-500">
        {rythme
          ? `Passe au rythme ${rythme.emoji} ${rythme.label} pour être à l'heure`
          : ligne.suiviPar
            ? // Projet suivi : on ne note plus de versement, on verse sur le livret
              `Aucun rythme ne suffit : repousse la date ou verse sur ton ${ligne.suiviPar.nom}`
            : 'Aucun rythme ne suffit : repousse la date ou note un versement'}
      </span>
    </>
  )
}

// ✅ Règlement : la dépense est payée pour de bon. C'est LE moment où l'argent
// sort des comptes — jusque-là il était seulement promis.
function PaiementModal({ ligne, comptes, onConfirm, onClose }) {
  const [montant, setMontant] = useState(String(Math.round(ligne.montantCible)))
  // On paie depuis le quotidien : les livrets sont proposés ensuite, au cas où
  const ordonnes = [...comptes].sort((a, b) => (a.type === 'Épargne' ? 1 : 0) - (b.type === 'Épargne' ? 1 : 0))
  // …mais l'argent d'un gros projet dort souvent sur un livret : proposer par
  // défaut un compte qui peut vraiment absorber la somme évite de suggérer un
  // découvert à quelqu'un qui n'a rien fait de mal.
  // Un projet suivi par le livret des projets : c'est de là que l'argent sort.
  const [compteId, setCompteId] = useState(
    () =>
      comptes.find((c) => c.id === ligne.suiviPar?.id)?.id ||
      (ordonnes.find((c) => toNum(c.solde) >= ligne.montantCible) || ordonnes[0])?.id ||
      ''
  )
  const paye = Math.max(0, toNum(montant))
  const compte = comptes.find((c) => c.id === compteId)

  const submit = (e) => {
    e.preventDefault()
    onConfirm({ montant: paye, compteId: compteId || null })
    onClose()
  }

  // Une facture se « paie », un projet s'« achète » : les mêmes mots que dans
  // la tête de l'utilisateur, sinon il doute d'être au bon endroit.
  const verbe = ligne.imposee ? 'payé' : 'acheté'

  return (
    <Modal
      open
      title={`${ligne.emoji} ${ligne.nom} — c'est ${verbe} ?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="paiement-form">C'est {verbe}</Button>
        </>
      }
    >
      <form id="paiement-form" onSubmit={submit} className="space-y-3">
        <Field
          label={ligne.imposee ? 'Montant réellement payé (€)' : "Combien ça t'a coûté ? (€)"}
          hint={
            ligne.imposee
              ? "Corrige-le si la facture n'était pas du montant prévu"
              : 'Corrige-le si le prix final était différent'
          }
        >
          <NumberInput value={montant} onChange={(e) => setMontant(e.target.value)} autoFocus />
        </Field>
        <Field label="Depuis quel compte ?" hint="Son solde baisse d'autant : l'argent est vraiment sorti">
          <Select value={compteId} onChange={(e) => setCompteId(e.target.value)}>
            {ordonnes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom} — {formatEUR(c.solde)}
              </option>
            ))}
            <option value="">Ne pas toucher à mes soldes</option>
          </Select>
        </Field>
        <p className="text-sm text-gray-500 dark:text-zinc-400 tabular">
          {compte ? (
            <>
              {compte.nom} : <b className="text-gray-900 dark:text-white">{formatEUR(compte.solde)}</b> →{' '}
              <b className={compte.solde - paye < 0 ? 'text-red-500' : 'text-gray-900 dark:text-white'}>
                {formatEUR(compte.solde - paye)}
              </b>
            </>
          ) : (
            <>Aucun solde ne sera modifié — pense à mettre tes comptes à jour toi-même.</>
          )}
        </p>
        <p className="text-xs text-gray-500 dark:text-zinc-400">
          La ligne quittera tes mises de côté : cet argent n'a plus à être réservé, et le Conseiller
          arrêtera de le retenir.
          {toNum(montant) > ligne.montantActuel + 0.5 && !ligne.imposee && (
            <>
              {' '}
              Tu n'avais mis de côté que {formatEUR(ligne.montantActuel)} : la différence sort de ton
              compte comme le reste.
            </>
          )}
        </p>
      </form>
    </Modal>
  )
}

// Versement rapide : noter ce qu'on vient de mettre de côté
function DepotModal({ ligne, onSave, onClose }) {
  const suggestion = Math.round(Math.min(ligne.mensualite || ligne.partMensuelle || 0, ligne.reste) || 0)
  const [montant, setMontant] = useState(suggestion > 0 ? String(suggestion) : '')
  const ajout = Math.max(0, toNum(montant))
  // Le versement s'ajoute à la saisie ; l'aperçu montre ce que le plan
  // affichera ensuite (une facture couverte en partie compris)
  const { saisie, montantActuel: nouveau } = apercuVersement(ligne, ajout)

  const submit = (e) => {
    e.preventDefault()
    if (ajout <= 0) return
    onSave(saisie)
    onClose()
  }

  return (
    <Modal
      open
      title={`${ligne.emoji} ${ligne.nom}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="depot-form">Ajouter</Button>
        </>
      }
    >
      <form id="depot-form" onSubmit={submit} className="space-y-3">
        <Field
          label="Combien viens-tu de mettre de côté ? (€)"
          hint="L'argent reste sur tes comptes — on note juste qu'il est réservé"
        >
          <NumberInput value={montant} onChange={(e) => setMontant(e.target.value)} autoFocus />
        </Field>
        {suggestion > 0 && ajout !== suggestion && (
          <Button variant="soft" onClick={() => setMontant(String(suggestion))}>
            Mettre {formatEUR(suggestion)} (la part prévue ce mois-ci)
          </Button>
        )}
        <p className="text-sm text-gray-500 dark:text-zinc-400 tabular">
          {formatEUR(ligne.montantActuel)} → <b className="text-gray-900 dark:text-white">{formatEUR(nouveau)}</b> sur{' '}
          {formatEUR(ligne.montantCible)}
          {nouveau >= ligne.montantCible && <span className="text-emerald-500 font-semibold"> · au complet 🎉</span>}
        </p>
      </form>
    </Modal>
  )
}

export default function Savings({ onNavigate }) {
  const { data } = useData()
  const { ajouter, modifier, supprimer, deposer, deplacer, marquerPaye, annulerPaiement } = useMisesDeCote()
  const { saveSettings } = useSettings()
  const toast = useToast()
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [depot, setDepot] = useState(null)
  const [paiement, setPaiement] = useState(null)
  // « Pas encore payé » : on n'écrit rien dans les données, on range juste la
  // question jusqu'au prochain passage sur la page.
  const [reportes, setReportes] = useState([])
  const plan = useMemo(() => computeGlobal(data).misesDeCote, [data])
  const comptes = data?.comptes || []
  // Le livret des projets se choisit parmi les livrets ; le domaine dit lequel
  // est en vigueur (un livret supprimé ou devenu courant vaut « Aucun »).
  const livretsEpargne = comptes.filter((c) => c.type === 'Épargne')
  const choisirLivret = (id) => {
    // Le seul champ changé : le reste des réglages a pu bouger ailleurs (Q14)
    saveSettings({ livretProjetsId: id })
    const livret = livretsEpargne.find((c) => c.id === id)
    toast(livret ? `Livret des projets : ${livret.nom}` : 'Tes projets se notent à la main', 'success')
  }

  const save = (valeurs) => {
    if (editing?.id) {
      modifier(editing, valeurs)
      toast('Modifié', 'success')
    } else {
      ajouter(valeurs)
      toast(valeurs.imposee ? 'Dépense prévue ajoutée 🗓️' : 'Projet ajouté 🎯', 'success')
    }
  }

  const setProfil = (key) => {
    saveSettings({ profilProjets: key })
    toast(`Rythme ${PROFILS[key].label.toLowerCase()} appliqué`, 'success')
  }

  const souples = plan.souples
  // Les seuls projets que les flèches ↑↓ réordonnent (Q13)
  const sansDate = souples.filter((m) => !m.echeance)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">🎯 Mises de côté</h2>
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Tout l'argent déjà promis : factures à venir et projets
          </p>
        </div>
        <Button onClick={() => setEditing({ ...VIDE })}>
          <Plus size={16} /> Ajouter
        </Button>
      </div>

      <PageHelp page="misesDeCote" />

      <Card className="p-4">
        <Field label="Livret des projets" hint="L'argent posé dessus au-delà du secours remplit tes projets tout seul">
          <Select value={plan.livretProjets?.id || ''} onChange={(e) => choisirLivret(e.target.value)}>
            <option value="">Aucun — je note à la main</option>
            {livretsEpargne.map((c) => (
              <option key={c.id} value={c.id}>{c.nom}</option>
            ))}
          </Select>
        </Field>
      </Card>

      {/* LE compteur : c'est lui qui monte à chaque versement. Il passe avant le
          budget mensuel, qui ne bouge pas quand on met de l'argent de côté et
          se lisait à tort comme un total. */}
      {plan.lignes.length > 0 && (
        <Card className="p-4">
          <div className="flex justify-between text-sm mb-1.5">
            <span className="font-semibold">Déjà mis de côté</span>
            <span className="tabular text-gray-500 dark:text-zinc-400">
              {formatEUR(plan.totalActuel)} / {formatEUR(plan.totalCible)}
            </span>
          </div>
          <ProgressBar value={plan.progression} color="bg-blue-500" />
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2 tabular">
            {plan.totalReste > 0 ? (
              <>
                Reste <b>{formatEUR(plan.totalReste)}</b> à trouver. Cet argent dort sur tes comptes mais il
                est <b>promis</b> : le Conseiller ne te proposera pas de l'investir.
              </>
            ) : (
              <span className="text-emerald-500 font-semibold">Tout est provisionné 🎉</span>
            )}
          </p>
        </Card>
      )}

      {/* Ce que ça coûte chaque mois : d'abord les factures, puis les projets */}
      {plan.lignes.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold">Ce que ça te coûte chaque mois</h3>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mb-3">
            Un rythme mensuel, pas un total — le total est juste au-dessus.
          </p>
          <div className="space-y-2 text-sm">
            {plan.mensualiteImposee > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-gray-500 dark:text-zinc-400">
                  <CalendarClock size={15} className="text-amber-500" /> Factures à provisionner
                </span>
                <span className="font-bold tabular text-amber-500">{formatEUR(plan.mensualiteImposee)}</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-gray-500 dark:text-zinc-400">
                <PiggyBank size={15} className="text-blue-500" /> Budget projets
              </span>
              <span className="font-bold tabular text-blue-500">{formatEUR(plan.budgetMensuel)}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 mt-3">
            {Object.values(PROFILS).map((p) => (
              <button
                key={p.key}
                onClick={() => setProfil(p.key)}
                aria-pressed={plan.profil.key === p.key}
                className={`px-2 py-2.5 rounded-xl text-sm font-bold border transition ${
                  plan.profil.key === p.key
                    ? 'bg-blue-500 text-white border-blue-500'
                    : 'border-gray-300 dark:border-white/15 text-gray-600 dark:text-zinc-300 hover:border-blue-400'
                }`}
              >
                <span className="block text-base leading-tight">{p.emoji}</span>
                {p.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2 leading-relaxed">
            {plan.profil.description} Les factures, elles, passent toujours en premier : leur date commande.
          </p>

          {plan.budgetMensuel <= 0 && plan.matelasOk && souples.some((s) => !s.finance) && (
            <p className="text-xs mt-2 text-gray-500 dark:text-zinc-400">
              Renseigne ton revenu et ton coût de la vie dans{' '}
              <button onClick={() => onNavigate('objectifs')} className="text-blue-500 font-semibold underline underline-offset-2">
                Objectifs
              </button>{' '}
              pour calculer ce budget.
            </p>
          )}
          {!plan.matelasOk && souples.length > 0 && (
            <div className="mt-3 rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
              🛟 Argent de secours incomplet — il manque{' '}
              <span className="font-bold tabular">{formatEUR(plan.matelasManquant)}</span>. {plan.profil.regleMatelas}{' '}
              {plan.budgetMensuel <= 0 ? (
                <>Passe en <b>Équilibré</b> ou <b>Agressif</b> pour les financer quand même.</>
              ) : (
                plan.budgetSiMatelasPlein > plan.budgetMensuel + 0.5 && (
                  <>Il passera à <b className="tabular">{formatEUR(plan.budgetSiMatelasPlein)}/mois</b> une fois plein.</>
                )
              )}
            </div>
          )}
          {plan.depasseLiquidites && (
            <div className="mt-2 rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-600 dark:text-amber-400">
              ⚠ Tu as mis de côté {formatEUR(plan.totalNote)}, soit plus que tes liquidités disponibles
              au-delà de ton argent de secours. Vérifie les montants « déjà mis de côté ».
            </div>
          )}
        </Card>
      )}

      {plan.lignes.length === 0 ? (
        <Card>
          <EmptyState
            emoji="🎯"
            title="Rien de côté pour l'instant"
            message={
              "Note ici tout l'argent déjà promis : une facture qui tombe (impôts, assurance, vacances) " +
              "ou un projet qui te tient à cœur (voyage, matériel). L'app calcule combien mettre de côté " +
              "chaque mois, et le Conseiller arrête de te proposer d'investir cet argent-là."
            }
            action={
              <Button onClick={() => setEditing({ ...VIDE })}>
                <Plus size={16} /> Ajouter
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <ul className="space-y-3">
            {plan.lignes.map((m) => (
              <li key={m.source + m.id}>
                <Card className={`p-4 ${m.echue ? 'border-red-500/40' : m.finance ? 'border-emerald-500/40' : ''}`}>
                  <div className="flex items-start gap-3">
                    <span className="text-2xl leading-none shrink-0" aria-hidden="true">{m.emoji}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold truncate">{m.nom}</span>
                        {m.imposee && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-500/10 text-amber-500 whitespace-nowrap">
                            📅 {monthLabel(String(m.echeance).slice(0, 7))}
                          </span>
                        )}
                        {/* Une facture échue reste à régler, même couverte : l'état
                            échu passe avant « au complet » */}
                        {m.finance && !m.echue && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-500">
                            <Check size={10} className="inline -mt-0.5" /> Au complet
                          </span>
                        )}
                        {m.echue && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-red-500/10 text-red-500">
                            À régler
                          </span>
                        )}
                        {m.enRetard && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-500/10 text-amber-500">
                            En retard
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 dark:text-zinc-400 tabular mt-0.5">
                        {formatEUR(m.montantActuel)} / {formatEUR(m.montantCible)}
                        {!m.finance && <> · reste {formatEUR(m.reste)}</>}
                      </p>
                      {/* Le montant bouge sans qu'on l'ait touché : on dit pourquoi */}
                      {m.suiviPar && (
                        <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5">pris sur ton {m.suiviPar.nom}</p>
                      )}
                      {/* Échue, elle garde l'affichage d'une facture échue (Q16) */}
                      {m.couvertParComptes > 0 && !m.echue && (
                        <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5">couvert par tes comptes</p>
                      )}
                    </div>
                    {/* Réordonner n'a de sens que pour un projet SANS date : un projet
                        daté prend sa place par échéance (Q13), une flèche qui ne
                        changerait rien à l'écran serait un mensonge. Les butées se
                        jugent dans la liste des projets sans date, pas à l'index affiché. */}
                    {!m.imposee && !m.echeance && (
                      <div className="flex flex-col gap-0.5 shrink-0">
                        <IconButton ton="neutre" label="Financer plus tôt" onClick={() => deplacer(m, -1)} disabled={sansDate.indexOf(m) === 0} className="disabled:opacity-25">
                          <ArrowUp size={14} />
                        </IconButton>
                        <IconButton ton="neutre" label="Financer plus tard" onClick={() => deplacer(m, 1)} disabled={sansDate.indexOf(m) === sansDate.length - 1} className="disabled:opacity-25">
                          <ArrowDown size={14} />
                        </IconButton>
                      </div>
                    )}
                  </div>

                  <div className="mt-2.5">
                    <ProgressBar
                      value={m.progression}
                      color={m.finance && !m.echue ? 'bg-emerald-500' : m.imposee ? 'bg-amber-500' : 'bg-blue-500'}
                    />
                  </div>

                  {/* On est dans le mois de l'échéance : la seule question qui
                      vaille. Tant qu'on n'a pas répondu, l'argent reste réservé —
                      c'est le règlement qui le fait sortir des comptes. */}
                  {m.aRegler && !reportes.includes(m.id) && (
                    <div
                      className={`mt-2.5 rounded-xl border px-3 py-2.5 ${
                        m.imposee
                          ? 'bg-amber-500/10 border-amber-500/30'
                          : 'bg-emerald-500/10 border-emerald-500/30'
                      }`}
                    >
                      <p
                        className={`text-xs font-semibold ${
                          m.imposee ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {m.imposee ? (
                          <>📅 C'est {monthLabel(String(m.echeance).slice(0, 7))} — tu l'as payé ?</>
                        ) : (
                          <>🎉 Tu as réuni les {formatEUR(m.montantCible)} — tu l'as acheté ?</>
                        )}
                      </p>
                      <div className="flex gap-2 mt-2">
                        <Button onClick={() => setPaiement(m)}>
                          <Check size={15} /> {m.imposee ? "Oui, c'est payé" : "Oui, c'est acheté"}
                        </Button>
                        <Button variant="ghost" onClick={() => setReportes((r) => [...r, m.id])}>
                          Pas encore
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Les actions passent SOUS le texte quand l'écran est étroit :
                      quatre cibles de 44 px + une phrase sur 320 px, et la phrase
                      se réduisait à un mot par ligne. Côte à côte dès qu'il y a
                      la place. */}
                  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-1 sm:gap-3 mt-2.5">
                    <p className="text-xs text-gray-500 dark:text-zinc-400 leading-relaxed">
                      {m.echue ? (
                        <span className="text-red-500">Échéance passée — à régler, ou change la date.</span>
                      ) : m.couvertEntier ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          Déjà couvert par l'argent de tes comptes — rien à mettre de côté chaque mois.
                        </span>
                      ) : m.finance ? (
                        <span className="text-emerald-500 font-semibold">C'est bon, tu as tout 🎉</span>
                      ) : m.imposee ? (
                        <>
                          <span className="font-semibold tabular">{formatEUR(m.mensualite)}</span> à mettre de côté
                          chaque mois pendant {m.moisAvantEcheance} mois — c'est ta date qui commande.
                        </>
                      ) : m.moisRestants == null ? (
                        <>
                          Aucun budget mensuel : ce projet n'avance pas pour l'instant.
                          <VerdictDate ligne={m} />
                        </>
                      ) : (
                        <>
                          {m.partMensuelle > 0 ? (
                            <>Reçoit <span className="font-semibold tabular">{formatEUR(m.partMensuelle)}</span> ce mois-ci</>
                          ) : (
                            <>En file d'attente — le budget finance d'abord ce qui est au-dessus</>
                          )}{' '}
                          · bouclé dans ~<span className="font-semibold">{Math.ceil(m.moisRestants)} mois</span> (vers{' '}
                          {monthLabelIn(m.moisRestants)})
                          <VerdictDate ligne={m} />
                        </>
                      )}
                    </p>
                    <div className="flex gap-0.5 shrink-0 self-end -mr-2">
                      {/* Sur un projet suivi, le livret fait foi : un versement noté
                          à la main n'aurait aucun effet. */}
                      {(!m.finance || m.echue) && !m.suiviPar && (
                        <IconButton ton="succes" label="J'ai mis de côté" onClick={() => setDepot(m)}>
                          <PiggyBank size={15} />
                        </IconButton>
                      )}
                      {/* Clore quand on veut : on peut acheter avant d'avoir
                          tout réuni, ou payer une facture en avance. */}
                      <IconButton ton="succes" label={m.imposee ? "C'est payé" : "C'est acheté"} onClick={() => setPaiement(m)}>
                        <CheckCheck size={15} />
                      </IconButton>
                      <IconButton ton="neutre" label="Modifier" onClick={() => setEditing({ ...m, montantCible: String(m.montantCible), montantActuel: String(m.suiviPar || m.imposee ? m.montantSaisi : m.montantActuel), echeance: m.echeance || '', })}>
                        <Pencil size={15} />
                      </IconButton>
                      <IconButton ton="danger" label="Supprimer" onClick={() => setDeleting(m)}>
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* Réglé : l'argent est sorti, la ligne ne pèse plus sur rien. Gardée à
          part pour se souvenir de ce qui a été payé — et pouvoir se corriger. */}
      {plan.payees.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold mb-2">✅ Réglé</h3>
          <ul className="space-y-1.5">
            {plan.payees.map((m) => (
              <li key={m.source + m.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2 min-w-0">
                  <span aria-hidden="true">{m.emoji}</span>
                  <span className="truncate">
                    {m.nom}
                    <span className="block text-[11px] text-gray-500 dark:text-zinc-400">
                      payé le {formatDate(m.payeLe)}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  <span className="font-semibold tabular">{formatEUR(m.montantPaye)}</span>
                  <IconButton
                    ton="neutre"
                    label="Ce n’était pas payé"
                    onClick={() => {
                      annulerPaiement(m)
                      toast('Remis dans tes mises de côté — ton solde, lui, n’a pas bougé')
                    }}
                  >
                    <Undo2 size={14} />
                  </IconButton>
                  <IconButton ton="danger" label="Supprimer" onClick={() => setDeleting(m)}>
                    <Trash2 size={14} />
                  </IconButton>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}


      {editing && (
        <FormulaireMiseDeCote initial={editing} livret={plan.livretProjets} onSave={save} onClose={() => setEditing(null)} />
      )}
      {paiement && (
        <PaiementModal
          ligne={paiement}
          comptes={comptes}
          onConfirm={({ montant, compteId }) => {
            marquerPaye(paiement, { montant, compteId })
            const verbe = paiement.imposee ? 'réglé' : 'acheté'
            toast(
              compteId ? `${paiement.nom} ${verbe} — solde mis à jour ✅` : `${paiement.nom} ${verbe} ✅`,
              'success'
            )
          }}
          onClose={() => setPaiement(null)}
        />
      )}
      {depot && (
        <DepotModal
          ligne={depot}
          onSave={(montant) => {
            deposer(depot, montant)
            toast('Mis de côté 🐷', 'success')
          }}
          onClose={() => setDepot(null)}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title="Supprimer"
        message={
          deleting?.payeLe
            ? `Supprimer « ${deleting?.nom} » de ton historique ? Le solde de ton compte ne bouge pas.`
            : `Supprimer « ${deleting?.nom} » ? L'argent déjà mis de côté n'est pas perdu : il reste dans tes liquidités.`
        }
        confirmLabel="Supprimer"
        onConfirm={() => {
          supprimer(deleting)
          toast('Supprimé')
        }}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
