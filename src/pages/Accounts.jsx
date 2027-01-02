// 💵 Comptes & liquidités — soldes, rendements, répartitions
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, ChevronLeft, ChevronRight, FileUp, Plus, Zap } from 'lucide-react'
import PageHelp from '../components/help/PageHelp'
import StatementImportModal from '../components/StatementImportModal'
import CompteFiche from '../components/comptes/CompteFiche'
import CompteGrid from '../components/comptes/CompteGrid'
import { consumeIntent } from '../components/FeatureTour'
import Card from '../components/ui/Card'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import ProgressBar from '../components/ui/ProgressBar'
import { Button, Field, Input, NumberInput, Select } from '../components/ui/Form'
import { useAccounts } from '../hooks/useAccounts'
import { useHistory } from '../hooks/useHistory'
import { STYLE_GLISSEMENT, useGlissement } from '../hooks/useGlissement'
import { useData } from '../contexts/DataContext'
import { useToast } from '../contexts/ToastContext'
import { computeGlobal } from '../utils/calculations'
import { ACCOUNT_TYPES, SAVINGS_PRODUCTS } from '../utils/constants'
import { versementsInexpliques } from '../utils/depensesMois'
import { currentMonthKey, deMois, formatEUR, formatPct, monthKey, monthLabel, previousMonthKey, toNum } from '../utils/format'
import IconButton from '../components/ui/IconButton'

const EMPTY_FORM = { type: 'Courant', nom: '', banque: '', taux: '', solde: '', notes: '', produit: '', lieId: '' }

// Le compte tel que le formulaire `f` l'enregistrerait
function compteSaisi(f) {
  const epargne = f.type === 'Épargne'
  const produitKey = epargne ? f.produit || 'autre' : null
  const tauxAuto = produitKey ? SAVINGS_PRODUCTS[produitKey]?.taux != null : false
  return {
    ...f,
    nom: String(f.nom || '').trim(),
    banque: String(f.banque || '').trim(),
    solde: toNum(f.solde),
    // produit stocké seulement pour l'épargne ; le taux officiel est dérivé au calcul
    produit: epargne ? produitKey : null,
    // Le lien n'a de sens que pour un livret : le retirer si le type change,
    // sinon un compte courant repassé en courant garderait un lien fantôme.
    lieId: epargne ? f.lieId || null : null,
    // le taux est saisi en % (2 → 0.02 stocké, comme la v1) — ignoré si taux officiel
    taux: tauxAuto ? 0 : toNum(f.taux) / 100,
  }
}

function AccountForm({ initial, comptes = [], onSave, onClose }) {
  const [form, setForm] = useState(initial)
  // Q29 : les champs que l'utilisateur a touchés, même pour y remettre la
  // valeur d'ouverture (« ma banque dit 1 240 ») : ceux-là partent toujours.
  const touches = useRef(new Set())
  const set = (k, v) => {
    touches.current.add(k)
    setForm((f) => ({ ...f, [k]: v }))
  }

  // Produit d'épargne réglementée sélectionné → taux officiel automatique
  const isEpargne = form.type === 'Épargne'
  const produitKey = isEpargne ? form.produit || 'autre' : null
  const produit = produitKey ? SAVINGS_PRODUCTS[produitKey] : null
  const tauxAuto = produit?.taux != null
  const plafondDepasse = produit?.plafond != null && toNum(form.solde) > produit.plafond
  // Comptes candidats au lien : tout sauf le livret lui-même (on ne s'alimente
  // pas soi-même), les comptes courants d'abord — c'est de là que vient l'argent.
  const candidats = comptes
    .filter((c) => c.id !== form.id)
    .sort((a, b) => (a.type === 'Courant' ? -1 : 0) - (b.type === 'Courant' ? -1 : 0))
  const lie = candidats.find((c) => c.id === form.lieId)
  const ecart = toNum(form.solde) - toNum(initial.solde)

  const submit = (e) => {
    e.preventDefault()
    if (!form.nom.trim()) return
    const saisi = compteSaisi(form)
    if (!initial.id) {
      onSave(saisi)
    } else {
      // Q25, Q29 : partent les champs touchés, et ceux que la saisie a
      // changés (le type entraîne produit, lien et taux) — jamais un champ
      // non touché : un solde que personne n'a retapé a pu bouger ailleurs
      // (un virement fait sur un autre appareil) depuis l'ouverture.
      const avant = compteSaisi(initial)
      const envoyes = Object.keys(saisi).filter(
        (k) => k !== 'id' && (touches.current.has(k) || JSON.stringify(saisi[k]) !== JSON.stringify(avant[k]))
      )
      onSave({ id: initial.id, ...Object.fromEntries(envoyes.map((k) => [k, saisi[k]])) }, { touches: envoyes })
    }
    onClose()
  }

  return (
    <Modal
      open
      title={initial.id ? 'Modifier le compte' : 'Ajouter un compte'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="account-form">Enregistrer</Button>
        </>
      }
    >
      <form id="account-form" onSubmit={submit} className="space-y-4">
        <Field label="Nom du compte">
          <Input value={form.nom} onChange={(e) => set('nom', e.target.value)} placeholder="Livret A" required autoFocus />
        </Field>
        <Field label="Banque">
          <Input value={form.banque} onChange={(e) => set('banque', e.target.value)} placeholder="Boursorama" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <Select
              value={form.type}
              onChange={(e) => {
                const type = e.target.value
                // Un livret est toujours alimenté depuis quelque part : on
                // propose le compte courant d'office plutôt que d'attendre
                // que l'utilisateur y pense.
                const defaut = candidats.find((c) => c.type === 'Courant')?.id || ''
                setForm((f) => ({ ...f, type, lieId: type === 'Épargne' ? f.lieId || defaut : f.lieId }))
              }}
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="Solde (€)" hint="Mets un montant négatif si tu es à découvert (bouton ±)">
            <NumberInput value={form.solde} onChange={(e) => set('solde', e.target.value)} placeholder="0" allowNegative />
          </Field>
        </div>
        {isEpargne && (
          <Field label="Produit d'épargne" hint="Choisis ton livret : son taux officiel se met tout seul">
            <Select value={produitKey} onChange={(e) => set('produit', e.target.value)}>
              {Object.entries(SAVINGS_PRODUCTS).map(([key, p]) => (
                <option key={key} value={key}>
                  {p.label}
                  {p.taux != null ? ` — ${formatPct(p.taux)}` : ''}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {/* 🔗 D'où vient l'argent. Un livret n'est pas alimenté par magie : il
            l'est depuis un compte courant, presque toujours le même. Le dire
            une fois évite de refaire un virement à la main à chaque dépôt. */}
        {isEpargne && candidats.length > 0 && (
          <Field
            label="Alimenté depuis"
            hint="Quand tu changeras le solde de ce livret, la différence sera prise (ou rendue) sur ce compte"
          >
            <Select value={form.lieId || ''} onChange={(e) => set('lieId', e.target.value)}>
              <option value="">Aucun compte lié</option>
              {candidats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom} — {formatEUR(c.solde)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {/* Ce qui va se passer, dit AVANT de valider : un solde qui bouge tout
            seul sur un autre compte doit avoir été annoncé. */}
        {/* Uniquement à la MODIFICATION : un livret créé avec 3 000 € dedans
            décrit de l'argent qui existait déjà, il ne sort de nulle part. */}
        {isEpargne && initial.id && lie && ecart !== 0 && (
          <p className="text-xs rounded-xl bg-blue-500/10 border border-blue-500/20 px-3 py-2 tabular">
            ↔️ {ecart > 0 ? 'Sera viré depuis' : 'Sera rendu à'}{' '}
            <b>{lie.nom}</b> : {formatEUR(Math.abs(ecart))}. Ton patrimoine total ne bouge pas.
          </p>
        )}
        {tauxAuto ? (
          <p className="text-xs rounded-xl bg-teal-500/10 border border-teal-500/20 px-3 py-2 text-gray-700 dark:text-zinc-200 tabular">
            ✅ Taux officiel de <b>{formatPct(produit.taux)}</b> appliqué
            automatiquement — l'app le met à jour toute seule quand l'État le change.
            {produit.plafond != null && <> Tu peux y mettre jusqu'à {formatEUR(produit.plafond)}.</>}
          </p>
        ) : (
          <Field
            label="Taux d'intérêt annuel (%)"
            hint={isEpargne ? 'Ce livret n\'a pas de taux fixé par l\'État — regarde ta banque' : 'Laisse vide si ce compte ne rapporte rien'}
          >
            <NumberInput value={form.taux} onChange={(e) => set('taux', e.target.value)} placeholder="3" />
          </Field>
        )}
        {plafondDepasse && (
          <p className="text-xs font-semibold text-amber-500">
            ⚠ Ce livret est plein (maximum {formatEUR(produit.plafond)}) : ce qu'il y a au-dessus ne
            rapporte en général plus rien.
          </p>
        )}
      </form>
    </Modal>
  )
}

// ↔️ Virement interne : l'argent change de poche, rien d'autre.
//
// Sans ce geste, poser 500 € sur son livret obligeait à corriger deux soldes à
// la main — et n'en corriger qu'un faisait gonfler ou fondre le patrimoine
// d'une somme qui n'avait jamais bougé. Aucune dépense n'est écrite : ce n'est
// ni un achat ni une perte.
export function TransferModal({ rows, depuisId = null, onSave, onClose }) {
  // Source par défaut : LE COMPTE D'OÙ L'ON VIENT. Ouvrir un virement depuis la
  // fiche du Fortuneo pour le voir proposer le compte SG, c'est refaire à la
  // main un choix qu'on venait de faire — l'écran doit continuer la phrase
  // commencée, pas la recommencer. Depuis la grille (aucun compte ouvert), on
  // retombe sur le premier compte courant.
  const depart = rows.find((c) => c.id === depuisId) || rows.find((c) => c.type === 'Courant') || rows[0]
  const [deId, setDeId] = useState(depart?.id || '')
  // Destination par défaut : le premier compte QUI N'EST PAS la source, sinon
  // le formulaire s'ouvre sur un virement impossible (même compte des deux côtés).
  const [versId, setVersId] = useState(rows.find((c) => c.id !== depart?.id)?.id || '')
  const [montant, setMontant] = useState('')

  const source = rows.find((c) => c.id === deId)
  const somme = toNum(montant)
  const valide = somme > 0 && deId && versId && deId !== versId
  // On n'interdit pas de vider un compte au-delà de son solde : c'est une faute
  // de frappe, pas une fraude. On la montre, on ne la bloque pas.
  const decouvert = source && somme > toNum(source.solde)

  const submit = (e) => {
    e.preventDefault()
    if (!valide) return
    onSave({ deId, versId, montant: somme })
    onClose()
  }

  const options = (exclureId) =>
    rows
      .filter((c) => c.id !== exclureId)
      .map((c) => (
        <option key={c.id} value={c.id}>
          {c.nom} — {formatEUR(c.solde)}
        </option>
      ))

  return (
    <Modal
      open
      title="↔️ Virement entre comptes"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button onClick={submit} disabled={!valide}>Virer</Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="Depuis">
          <Select value={deId} onChange={(e) => setDeId(e.target.value)}>
            {options(versId)}
          </Select>
        </Field>
        <Field label="Vers">
          <Select value={versId} onChange={(e) => setVersId(e.target.value)}>
            {options(deId)}
          </Select>
        </Field>
        <Field label="Montant (€)">
          <NumberInput value={montant} onChange={(e) => setMontant(e.target.value)} autoFocus />
        </Field>
        <p className="text-xs text-gray-500 dark:text-zinc-400">
          Ton patrimoine ne bouge pas : l'argent change juste de poche. Rien n'est enregistré en
          dépense.
        </p>
        {decouvert && (
          <p className="text-xs text-amber-500 font-semibold tabular">
            Attention : {source.nom} n'a que {formatEUR(source.solde)} — il passerait à{' '}
            {formatEUR(toNum(source.solde) - somme)}.
          </p>
        )}
      </form>
    </Modal>
  )
}

// ⚡ Màj rapide : tous les soldes en une fois (le rituel mensuel en 30 secondes).
// moisPrecedent { label, revenu } : proposé en début de mois pour rattraper un mois
// oublié — l'app suggère le solde de fin de mois (saisie − salaire du mois entamé),
// mais c'est l'utilisateur qui valide le chiffre : rien d'approximatif n'entre seul
// dans l'historique.
export function QuickUpdateModal({ rows, moisPrecedent, onSave, onClose }) {
  const [soldes, setSoldes] = useState(Object.fromEntries(rows.map((c) => [c.id, String(c.solde)])))
  const [rattrapage, setRattrapage] = useState(false)
  const [soldeFinMois, setSoldeFinMois] = useState('')
  const ancien = rows.reduce((s, c) => s + c.solde, 0)
  const nouveau = rows.reduce((s, c) => s + toNum(soldes[c.id]), 0)
  const delta = nouveau - ancien
  const revenu = moisPrecedent?.revenu || 0
  const suggestion = Math.max(0, Math.round(nouveau - revenu))
  // Livrets qui montent sans que leur compte lié baisse : signalés, jamais
  // corrigés d'office. Ici les chiffres viennent de la banque.
  const inexpliques = versementsInexpliques(rows, soldes)

  const toggleRattrapage = (on) => {
    setRattrapage(on)
    if (on && soldeFinMois === '') setSoldeFinMois(String(suggestion))
  }

  const submit = (e) => {
    e.preventDefault()
    onSave(soldes, rattrapage ? toNum(soldeFinMois) : null)
    onClose()
  }

  return (
    <Modal
      open
      title="⚡ Mise à jour rapide des soldes"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="quick-update-form">Tout enregistrer</Button>
        </>
      }
    >
      <form id="quick-update-form" onSubmit={submit} className="space-y-3">
        {/* Dit une fois, calmement, ce que fait cet écran — et surtout ce
            qu'il ne fait pas. Toujours vrai, donc jamais du bruit. */}
        <p className="text-xs text-gray-500 dark:text-zinc-400">
          Recopie les soldes de ta banque. Chaque chiffre est pris tel quel :{' '}
          <b>aucun virement n'est fait entre tes comptes ici.</b>
        </p>
        {rows.map((c, i) => (
          <div key={c.id} className="flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{c.nom}</p>
              <p className="text-xs text-gray-500 dark:text-zinc-400 truncate">{c.banque || c.type}</p>
            </div>
            <div className="w-36">
              <NumberInput
                value={soldes[c.id]}
                onChange={(e) => setSoldes((s) => ({ ...s, [c.id]: e.target.value }))}
                // Le nom du compte est affiché à gauche, mais rien ne le RELIE
                // au champ : un lecteur d'écran annonçait « champ de saisie »
                // sur les trois lignes d'affilée.
                aria-label={`Solde de ${c.nom}`}
                autoFocus={i === 0}
                // Le champ contient l'ANCIEN solde : on vient le remplacer, pas
                // le compléter. Sans sélection, il fallait d'abord l'effacer
                // chiffre par chiffre — quatre gestes de plus par compte.
                onFocus={(e) => e.target.select()}
                allowNegative
              />
            </div>
          </div>
        ))}
        {/* L'alerte n'apparaît qu'au moment précis où quelque chose cloche, et
            propose une correction sans l'imposer : le bouton remplit le champ
            à l'écran, qui reste modifiable avant l'enregistrement. */}
        {inexpliques.map((a) => (
          <div
            key={a.livretId}
            className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2.5 text-xs"
          >
            <p className="text-gray-700 dark:text-zinc-200 tabular">
              ⚠️ <b>{a.livretNom}</b> monte de {formatEUR(a.montant)} alors que{' '}
              <b>{a.lieNom}</b> n'a pas baissé d'autant. D'où vient cet argent ?
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <Button
                type="button"
                variant="soft"
                className="!py-1.5 !text-xs"
                onClick={() => setSoldes((s) => ({ ...s, [a.lieId]: String(a.soldeLiePropose) }))}
              >
                Le prendre sur {a.lieNom}
              </Button>
              <span className="text-gray-500 dark:text-zinc-400">
                Sinon ce sont des intérêts ou un versement extérieur : ignore.
              </span>
            </div>
          </div>
        ))}
        {moisPrecedent && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2.5 space-y-2">
            <label className="flex gap-2.5 items-start cursor-pointer">
              <input
                type="checkbox"
                checked={rattrapage}
                onChange={(e) => toggleRattrapage(e.target.checked)}
                className="mt-0.5 w-4 h-4 shrink-0 accent-amber-500"
              />
              <span className="text-xs text-gray-700 dark:text-zinc-200">
                <b>J'ai oublié de relever fin {moisPrecedent.label.toLowerCase()}</b>
                <span className="block text-gray-500 dark:text-zinc-400 mt-0.5">
                  Sinon l'argent de {moisPrecedent.label.toLowerCase()} serait compté sur ce mois-ci.
                </span>
              </span>
            </label>
            {rattrapage && (
              <div className="pl-6 space-y-1">
                <Field label={`Solde total à fin ${moisPrecedent.label.toLowerCase()} (€)`}>
                  <NumberInput
                    value={soldeFinMois}
                    onChange={(e) => setSoldeFinMois(e.target.value)}
                    allowNegative
                  />
                </Field>
                <p className="text-[11px] text-gray-500 dark:text-zinc-400 tabular">
                  {revenu > 0 ? (
                    <>
                      Suggestion : {formatEUR(nouveau)} saisis − {formatEUR(revenu)} de salaire ≈{' '}
                      {formatEUR(suggestion)}.
                    </>
                  ) : (
                    <>Renseigne ton revenu dans Objectifs pour avoir une suggestion.</>
                  )}{' '}
                  Corrige si besoin : ton appli bancaire affiche ton solde au dernier jour du mois.
                  {moisPrecedent.paieMiseAPart > 0 && (
                    <b className="block">
                      N'y compte pas ta paie {deMois(currentMonthKey())} reçue en avance (
                      {formatEUR(moisPrecedent.paieMiseAPart)}) : elle appartient à ce mois-ci.
                    </b>
                  )}
                </p>
              </div>
            )}
          </div>
        )}
        <div className="flex justify-between text-sm pt-2 border-t border-gray-100 dark:border-white/5 tabular">
          <span className="text-gray-500 dark:text-zinc-400">Total liquidités</span>
          <span className="font-bold">
            {formatEUR(nouveau)}
            {delta !== 0 && (
              <span className={`ml-1.5 text-xs font-semibold ${delta > 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                ({delta > 0 ? '+' : ''}{formatEUR(delta)})
              </span>
            )}
          </span>
        </div>
      </form>
    </Modal>
  )
}

function Distribution({ title, rows }) {
  if (!rows.length) return null
  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold mb-3">{title}</h3>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="flex justify-between text-sm mb-1">
              <span className="truncate">{r.label}</span>
              <span className="text-gray-500 dark:text-zinc-400 tabular">
                {formatEUR(r.montant)} · {formatPct(r.poids)}
              </span>
            </div>
            <ProgressBar value={r.poids} />
          </li>
        ))}
      </ul>
    </Card>
  )
}

export default function Accounts() {
  const { agg, addAccount, updateAccount, removeAccount, updateBalances, transferer } = useAccounts()
  const { data, patch, modifier } = useData()
  const { historique, updateEntry } = useHistory()
  const toast = useToast()
  // Rattrapage proposé les 10 premiers jours du mois, si le mois passé a une photo
  const prevKey = previousMonthKey()
  const prevEntry =
    new Date().getDate() <= 10 ? historique.find((h) => monthKey(h.date) === prevKey) : null
  const [editing, setEditing] = useState(null) // objet formulaire ou null
  const [deleting, setDeleting] = useState(null)
  // null = la grille des comptes. Un id = la fiche de ce compte.
  // Même principe que l'onglet Investissements : on choisit, puis on consulte.
  const [ouvert, setOuvert] = useState(null)
  const [quickUpdate, setQuickUpdate] = useState(false)
  const [virementOuvert, setVirementOuvert] = useState(false)
  const [releveOuvert, setReleveOuvert] = useState(false)
  // Argent déjà promis à une facture ou à un projet (utils/misesDeCote)
  const promis = useMemo(() => computeGlobal(data).misesDeCote.reserve, [data])
  // « M'y emmener » du tour des fonctions : ouvrir l'écran en arrivant
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intention « M'y emmener » consommée une fois au montage
    if (consumeIntent('releve')) setReleveOuvert(true)
  }, [])

  // Une baisse de solde saisie à la main devient une dépense : le dire, sinon
  // une ligne apparaîtrait toute seule dans le budget du mois.
  const direRegularisation = (montant, base) =>
    toast(montant > 0 ? `${base} · ${formatEUR(montant)} notés en dépenses` : base, 'success')

  const index = agg.rows.findIndex((c) => c.id === ouvert)
  const compteOuvert = index >= 0 ? agg.rows[index] : null
  const aller = (pas) => {
    if (agg.rows.length < 2 || index < 0) return
    setOuvert(agg.rows[(index + pas + agg.rows.length) % agg.rows.length].id)
  }
  const glissement = useGlissement(aller)
  const editer = (c) =>
    setEditing({ ...EMPTY_FORM, ...c, taux: c.taux ? String(Math.round(c.taux * 10000) / 100) : '' })

  const save = (compte, options) => {
    if (compte.id) {
      direRegularisation(updateAccount(compte, options), 'Compte modifié')
    } else {
      addAccount(compte)
      toast('Compte ajouté', 'success')
    }
  }

  // Les modales servent aux DEUX niveaux : ajouter un compte depuis la grille,
  // virer de l'argent depuis une fiche, supprimer depuis l'une ou l'autre. On
  // les monte donc une fois, rendues par le niveau affiché.
  const modales = (
    <>
    {editing && (
      <AccountForm initial={editing} comptes={agg.rows} onSave={save} onClose={() => setEditing(null)} />
    )}
    {virementOuvert && (
      <TransferModal
        rows={agg.rows}
        depuisId={ouvert}
        onSave={(v) => {
          const nom = (id) => agg.rows.find((c) => c.id === id)?.nom || 'compte'
          if (transferer(v))
            toast(`${formatEUR(v.montant)} virés de ${nom(v.deId)} vers ${nom(v.versId)}`, 'success')
        }}
        onClose={() => setVirementOuvert(false)}
      />
    )}
    {quickUpdate && (
      <QuickUpdateModal
        rows={agg.rows}
        moisPrecedent={
          prevEntry
            ? {
                label: monthLabel(prevKey),
                revenu: toNum(data?.objectifs?.revenuMensuel),
                paieMiseAPart: toNum(prevEntry.paieMiseAPart),
              }
            : null
        }
        onSave={(soldes, soldeFinMoisPrecedent) => {
          const regularise = updateBalances(soldes)
          if (soldeFinMoisPrecedent != null && prevEntry) {
            // Le mois passé n'avait pas été relevé : on corrige ses liquidités
            // avec le montant validé par l'utilisateur (placements inchangés).
            updateEntry({ ...prevEntry, liquidites: Math.round(soldeFinMoisPrecedent) })
            direRegularisation(regularise, `Soldes mis à jour ⚡ · ${monthLabel(prevKey)} corrigé`)
          } else {
            direRegularisation(regularise, 'Soldes mis à jour ⚡')
          }
        }}
        onClose={() => setQuickUpdate(false)}
      />
    )}
    {releveOuvert && (
      <StatementImportModal
        reglesInitiales={data?.reglesDepenses || {}}
        comptes={agg.rows}
        data={data}
        onRebuild={(entrees, nbMois) => {
          // Réécriture de mois PASSÉS uniquement : preparerReconstitution
          // exclut le mois en cours, et les mois qu'on ne sait pas reconstituer
          // exactement sont conservés à l'identique — dans l'historique le
          // plus récent, celui du serveur.
          modifier('reconstituerHistorique', { entrees })
          toast(`Historique reconstitué 🕰 · ${nbMois} mois réécrits`, 'success')
        }}
        onApply={({ revenuMensuel, coutVieMensuel, budgetLoisirs, epargneMensuelle, regles }) => {
          // Le relevé ne renseigne QUE les objectifs (revenu / coût de la vie /
          // budget plaisir) : les soldes et l'historique restent pilotés à la
          // main tant qu'on n'a pas de quoi les recaler sans risque.
          const objectifs = {}
          if (revenuMensuel != null) objectifs.revenuMensuel = revenuMensuel
          if (coutVieMensuel != null) objectifs.coutVieMensuel = coutVieMensuel
          if (budgetLoisirs != null) objectifs.budgetLoisirs = budgetLoisirs
          if (epargneMensuelle != null) objectifs.epargneMensuelle = epargneMensuelle
          const partial = { reglesDepenses: regles }
          if (Object.keys(objectifs).length) partial.objectifs = objectifs
          patch(partial)
          toast('Relevé lu 🏦 · revenus et dépenses mis à jour', 'success')
        }}
        onClose={() => setReleveOuvert(false)}
      />
    )}
    <ConfirmDialog
      open={!!deleting}
      title="Supprimer le compte"
      message={`Supprimer « ${deleting?.nom} » (${formatEUR(deleting?.solde)}) ? Cette action est définitive.`}
      confirmLabel="Supprimer"
      onConfirm={() => {
        removeAccount(deleting.id)
        toast('Compte supprimé')
      }}
      onClose={() => setDeleting(null)}
    />
    </>
  )

  // NIVEAU 2 — la fiche. Elle prend toute la page : superposer la grille, les
  // totaux et les répartitions au-dessus obligerait à faire défiler pour lire
  // ce qu'on vient d'ouvrir.
  if (compteOuvert)
    return (
      <div className="space-y-4" ref={glissement} style={STYLE_GLISSEMENT}>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setOuvert(null)}
            className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-sm font-semibold text-gray-600 dark:text-zinc-300 hover:bg-gray-200 dark:hover:bg-white/10 transition"
            aria-label="Revenir à mes comptes"
          >
            <ChevronLeft size={18} /> Comptes
          </button>
          <span className="flex-1" />
          {agg.rows.length > 1 && (
            <span className="flex items-center gap-1">
              <IconButton ton="neutre" label="Compte précédent" onClick={() => aller(-1)}>
                <ChevronLeft size={16} />
              </IconButton>
              <span className="text-xs text-gray-500 dark:text-zinc-400 tabular px-1">
                {index + 1}/{agg.rows.length}
              </span>
              <IconButton ton="neutre" label="Compte suivant" onClick={() => aller(1)}>
                <ChevronRight size={16} />
              </IconButton>
            </span>
          )}
        </div>

        <CompteFiche
          compte={compteOuvert}
          comptes={agg.rows}
          totalSolde={agg.totalSolde}
          depenses={data?.depenses}
          onModifier={() => editer(compteOuvert)}
          onSupprimer={() => setDeleting(compteOuvert)}
          onVirement={() => setVirementOuvert(true)}
        />

        {modales}
      </div>
    )

  return (
    <div className="space-y-4">
      {/* 📱 En-tête pensée pour le pouce : le titre garde le seul bouton qui
          crée quelque chose (+), les trois actions passent sur leur propre
          ligne. Alignées sur une seule rangée, elles débordaient de l'écran
          d'un mobile et poussaient le + hors du champ — il fallait faire
          glisser la page de côté pour ajouter un compte. */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold">💵 Comptes &amp; liquidités</h2>
          <p className="text-sm text-gray-500 dark:text-zinc-400">Soldes, rendements et répartition par banque</p>
        </div>
        <Button
          variant={agg.rows.length > 0 ? 'soft' : 'primary'}
          onClick={() => setEditing(EMPTY_FORM)}
          aria-label="Ajouter un compte"
          title="Ajouter un compte"
          className="shrink-0"
        >
          <Plus size={16} />
          {agg.rows.length === 0 && ' Ajouter'}
        </Button>
      </div>

      {/* Les boutons se partagent la largeur et passent à la ligne sous 9 rem :
          la rangée ne déborde jamais, quel qu'en soit le nombre, et chacun
          reste une cible confortable au pouce. Le geste du mois (Màj rapide)
          garde l'accent. */}
      {agg.rows.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => setQuickUpdate(true)}
            title="Mettre à jour tous les soldes d'un coup"
            className="flex-1 min-w-[9rem] justify-center"
          >
            <Zap size={16} /> Màj rapide
          </Button>
          {/* Le virement n'a de sens qu'à partir de deux comptes. */}
          {agg.rows.length > 1 && (
            <Button
              variant="soft"
              onClick={() => setVirementOuvert(true)}
              title="Déplacer de l'argent d'un compte à l'autre"
              className="flex-1 min-w-[9rem] justify-center"
            >
              <ArrowLeftRight size={16} /> Virement
            </Button>
          )}
          <Button
            variant="soft"
            onClick={() => setReleveOuvert(true)}
            title="Lire le relevé PDF de ta banque"
            className="flex-1 min-w-[9rem] justify-center"
          >
            <FileUp size={16} /> Relevé
          </Button>
        </div>
      )}
      {/* Sans aucun compte, seul le relevé a du sens : il peut en créer. */}
      {agg.rows.length === 0 && (
        <Button variant="soft" onClick={() => setReleveOuvert(true)} className="w-full justify-center">
          <FileUp size={16} /> Importer un relevé
        </Button>
      )}

      <PageHelp page="comptes" />

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">Total liquidités</p>
          <p className="mt-1 text-xl font-bold text-blue-500 tabular">{formatEUR(agg.totalSolde)}</p>
          {/* Une partie de cet argent est déjà promise (facture qui tombe,
              projet en cours) : le total seul le laisse croire disponible. */}
          {promis > 0 && (
            <p className="text-[11px] text-amber-500 font-medium tabular">
              dont {formatEUR(promis)} promis, pas encore payé 🎯
            </p>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">🔒 Épargne (livrets)</p>
          <p className="mt-1 text-xl font-bold text-teal-500 tabular">{formatEUR(agg.totalEpargne)}</p>
          <p className="text-[11px] text-gray-500 dark:text-zinc-400">
            {agg.totalSolde > 0
              ? `${formatPct(agg.totalEpargne / agg.totalSolde, { dec: 0 })} des liquidités · comptes type Épargne`
              : 'Comptes de type Épargne'}
          </p>
        </Card>
        <Card className="p-4 col-span-2 sm:col-span-1">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">Rendement annuel</p>
          <p className="mt-1 text-xl font-bold text-emerald-500 tabular">{formatEUR(agg.totalRendement)}</p>
          <p className="text-[11px] text-gray-500 dark:text-zinc-400">Intérêts estimés / an</p>
        </Card>
      </div>

      {/* NIVEAU 1 — la grille. Le total et les répartitions l'encadrent :
          ils parlent de l'ensemble, ils n'ont rien à faire dans une fiche. */}
      {agg.rows.length === 0 ? (
        <Card>
          <EmptyState
            emoji="🏦"
            title="Aucun compte"
            message="Ajoute tes comptes bancaires pour suivre tes liquidités."
            action={<Button onClick={() => setEditing(EMPTY_FORM)}><Plus size={16} /> Ajouter un compte</Button>}
          />
        </Card>
      ) : (
        <CompteGrid comptes={agg.rows} onOuvrir={setOuvert} onAjouter={() => setEditing(EMPTY_FORM)} />
      )}

      <Distribution title="Répartition par banque" rows={agg.parBanque} />
      <Distribution title="Répartition par type" rows={agg.parType} />


      {modales}
    </div>
  )
}
