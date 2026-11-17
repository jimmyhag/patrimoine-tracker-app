// ⚙️ Paramètres — allocation cible, seuil d'alerte crypto, devise, données
import { useEffect, useRef, useState, useMemo } from 'react'
import { Compass, Database, Download, GraduationCap, Lightbulb, Save, Scale, Send, Trash2, Upload } from 'lucide-react'
import PageHelp from '../components/help/PageHelp'
import Card from '../components/ui/Card'
import { openWizard } from '../components/SetupWizard'
import { openFeatureTour } from '../components/FeatureTour'
import PlanModal from '../components/PlanModal'
import DiagnosticHorsLigne from '../components/DiagnosticHorsLigne'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import { Button, Field, NumberInput, Select } from '../components/ui/Form'
import { useData } from '../contexts/DataContext'
import { useSettings } from '../hooks/useSettings'
import { useToast } from '../contexts/ToastContext'
import { cibleCrypto, computeGlobal } from '../utils/calculations'
import { DEFAULT_DATA } from '../utils/constants'
import { pochePresente, sectionsPresentes } from '../utils/investSections'
import { ecartsAvecLePlan } from '../utils/investmentPlan'
import { PROFILS } from '../utils/investmentPlan'
import { exportData, sanitizeImport } from '../utils/dataTransfer'
import { formatEUR, formatPct, toNum } from '../utils/format'

// Clés d'allocation cible (stockées en décimal, saisies en %).
// Une ligne n'apparaît que pour une poche que l'utilisateur possède vraiment
// (`poche`) ; l'épargne n'a pas de condition, tout le monde a des comptes.
//
// ⚠️ Le COMPTE COURANT n'est plus là, et c'est voulu : son besoin se calcule
// (de quoi vivre jusqu'à la paie + la marge choisie), il ne se choisit pas en
// pourcentage. Ces trois cibles portent donc sur ce qui reste une fois la
// trésorerie du quotidien mise de côté — elles doivent faire 100 % entre elles.
const ALLOC_KEYS = [
  // 🛟 L'argent de secours n'est PAS dans cette liste : c'est un montant en
  // euros calculé sur les dépenses (page Objectifs), pas un pourcentage. Cette
  // ligne-ci ne vise que les livrets qu'on veut EN PLUS du secours.
  { key: 'cibleEpargne', label: 'Livrets au-delà du secours' },
  { key: 'cibleBourse', label: 'ETF & fonds', poche: 'bourse' },
  // 🎯 Les actions en direct ont leur cible depuis qu'on les distingue des
  // fonds : détenir un indice large et détenir une société ne se pilotent pas
  // avec le même pourcentage.
  { key: 'cibleActions', label: 'Actions en direct', poche: 'actions' },
  { key: 'cibleCrypto', label: 'Crypto', poche: 'crypto' },
]

// Décimal stocké → % saisissable, sans artefact flottant (0.07 → "7", pas "7.000000000000001")
const pctStr = (v) => String(Math.round(toNum(v) * 10000) / 100)

// Convertit les décimaux stockés en % affichables
const toFormValues = (parametres) => ({
  ...parametres,
  ...Object.fromEntries(ALLOC_KEYS.map(({ key }) => [key, pctStr(parametres[key])])),
  // Comptes existants : leur cible crypto était éclatée en ETH/BTC/ajoutées
  cibleCrypto: pctStr(cibleCrypto(parametres)),
  // Docs antérieurs au champ : 5 points par défaut (même repli que computeGlobal)
  seuilRebalancement: pctStr(toNum(parametres.seuilRebalancement) || 0.05),
  // Le coussin est un MONTANT en euros, ni un % ni des mois : aucune conversion
  margeCourantEuros: String(toNum(parametres.margeCourantEuros) || 0),
})

export default function Settings() {
  const { data, save: saveData } = useData()
  const { parametres, saveSettings } = useSettings()
  const toast = useToast()
  const [form, setForm] = useState(toFormValues(parametres))
  const [confirmReset, setConfirmReset] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [importPending, setImportPending] = useState(null) // données validées en attente de confirmation
  const fileRef = useRef(null)
  // Ne resynchronise le formulaire que si les paramètres ont VRAIMENT changé :
  // chaque snapshot Firestore (ex. refresh des cours toutes les 60 s) recrée
  // l'objet parametres à contenu identique et effacerait la saisie en cours.
  const syncedRef = useRef(JSON.stringify(parametres))
  useEffect(() => {
    const s = JSON.stringify(parametres)
    if (s === syncedRef.current) return
    syncedRef.current = s
    setForm(toFormValues(parametres))
  }, [parametres])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // Une poche s'affiche si on la détient OU si on lui a fixé une cible (à la
  // main ou via son plan) — voir pochePresente. Reste le tout premier geste :
  // vouloir une poche qu'on n'a pas encore ET qui n'a pas encore de cible. Sans
  // ce bouton, c'était une impasse — pas de ligne pour saisir la cible, donc
  // pas de cible, donc pas de ligne.
  const [pochesOuvertes, setPochesOuvertes] = useState([])
  const estVisible = ({ poche }) =>
    !poche || pochePresente(data, poche) || pochesOuvertes.includes(poche)
  const allocVisibles = ALLOC_KEYS.filter(estVisible)
  const allocAAjouter = ALLOC_KEYS.filter((a) => !estVisible(a))
  const totalAlloc = allocVisibles.reduce((s, { key }) => s + toNum(form[key]), 0)

  // Point de départ proposé : la répartition que l'utilisateur a DÉJÀ. Bien plus
  // honnête qu'un préréglage inventé — à lui de l'ajuster ensuite.
  const g = useMemo(() => computeGlobal(data), [data])
  // Poids en ARGENT MIS, comme tout le pilotage : les cibles portent sur ce
  // qu'on verse, pas sur ce que les cours en ont fait.
  const poids = Object.fromEntries(g.allocation.map((a) => [a.key, a.poidsInvesti]))
  const CLE_POCHE = {
    cibleEpargne: 'epargne',
    cibleBourse: 'bourse',
    cibleActions: 'actions',
    cibleCrypto: 'crypto',
  }
  // g.allocation est déjà exprimée sur le patrimoine allocable (hors réserve de
  // trésorerie) : les poids sont donc directement comparables aux cibles saisies.
  // Reste l'argent « à placer », qui n'a pas de cible : on répartit sa part sur
  // les poches choisies, sinon le total démarrerait sous 100 %.
  const partPlacee = Math.max(0.01, 1 - (poids.liquidites || 0))
  const partirDeLExistant = () => {
    setForm((f) => ({
      ...f,
      ...Object.fromEntries(
        allocVisibles.map(({ key }) => [
          key,
          String(Math.round(((poids[CLE_POCHE[key]] || 0) / partPlacee) * 1000) / 10),
        ])
      ),
    }))
    toast('Répartition reprise de ce que tu as aujourd’hui — ajuste-la si tu veux', 'success')
  }

  // 🧭 Le plan et les réglages ont-ils divergé ? Le plan écrit les réglages
  // quand on l'APPLIQUE, jamais après : les retoucher est un droit. Mais un
  // plan appliqué avant qu'une poche existe (les actions en direct) laissait un
  // écart muet — le plan affichait 5 %, les réglages disaient 0, et c'est les
  // réglages qui commandent. On le nomme, et c’est l’utilisateur qui tranche.
  const ecartsPlan = useMemo(() => ecartsAvecLePlan(data?.plan, parametres), [data?.plan, parametres])
  const reprendreLePlan = () => {
    setForm((f) => ({
      ...f,
      ...Object.fromEntries(ecartsPlan.map((e) => [e.cle, pctStr(e.duPlan)])),
    }))
    // Une poche du plan encore vide doit rester à l'écran le temps d'enregistrer
    setPochesOuvertes((p) => [...new Set([...p, ...ALLOC_KEYS.filter((a) => a.poche && ecartsPlan.some((e) => e.cle === a.key)).map((a) => a.poche)])])
    toast('Cibles du plan reprises — enregistre pour les appliquer', 'success')
  }
  // Aucun placement déclaré (ni section historique, ni support ajouté)
  const sansPlacement =
    sectionsPresentes(data).length === 0 && (data?.investissements?.length || 0) === 0
  const alloc100 = Math.abs(totalAlloc - 100) < 0.05

  const save = () => {
    const champs = {
      devise: form.devise || 'EUR',
      // Cible d'une poche absente forcée à zéro : sinon le total afficherait
      // 100 % à l'écran tout en valant autre chose dans les calculs.
      //
      // ⚠️ On enregistre exactement CE QUI EST AFFICHÉ (estVisible), pas ce qui
      // existait avant d'ouvrir l'écran. La nuance était un piège circulaire :
      // une poche qu'on venait d'ouvrir au bouton « + » se voyait remise à zéro
      // à l'enregistrement, parce qu'elle n'existait pas encore — et elle ne
      // pouvait pas exister sans cette cible. On la saisissait, elle
      // disparaissait, et rien ne disait pourquoi.
      ...Object.fromEntries(
        ALLOC_KEYS.map(({ key, ...a }) => [key, estVisible(a) ? toNum(form[key]) / 100 : 0])
      ),
      // La cible crypto est unique désormais : on neutralise les trois anciennes
      // pour qu'aucune valeur fantôme ne subsiste dans le document.
      cibleCryptoEth: 0,
      cibleCryptoBtc: 0,
      cibleCryptoAutres: 0,
      seuilRebalancement: toNum(form.seuilRebalancement) / 100,
      margeCourantEuros: Math.max(0, toNum(form.margeCourantEuros)),
    }
    // Seuls les champs que l'écran a changés partent (Q14) : un réglage fait
    // sur un autre appareil depuis l'ouverture de l'écran n'est pas remis à
    // son ancienne valeur.
    const changes = Object.fromEntries(Object.entries(champs).filter(([k, v]) => v !== parametres[k]))
    if (Object.keys(changes).length) saveSettings(changes)
    toast('Paramètres enregistrés', 'success')
  }

  // 🗑️ Réinitialisation : export automatique AVANT suppression, puis remise à zéro
  const resetAll = () => {
    exportData(data)
    saveData({ ...DEFAULT_DATA, theme: data.theme })
    toast('Données réinitialisées (export téléchargé)', 'success')
  }

  // 📥 Import : lecture + validation du fichier, puis confirmation avant remplacement
  const onImportFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permet de re-sélectionner le même fichier
    if (!file) return
    try {
      const clean = sanitizeImport(JSON.parse(await file.text()))
      if (!clean) throw new Error('structure inattendue')
      setImportPending(clean)
    } catch (err) {
      toast('Fichier invalide : ' + err.message, 'error')
    }
  }

  const confirmImport = () => {
    exportData(data) // sauvegarde de l'état actuel avant remplacement
    saveData(importPending)
    setImportPending(null)
    toast('Données importées (sauvegarde de l’ancien état téléchargée)', 'success')
  }

  const importSummary = importPending
    ? [
        `${importPending.comptes.length} compte${importPending.comptes.length > 1 ? 's' : ''}`,
        `${importPending.bourse.items.length} opérations bourse`,
        `${importPending.cryptoEth.items.length} ETH`,
        `${importPending.cryptoBtc.items.length} BTC`,
        `${importPending.historique.length} mois d'historique`,
      ].join(' · ')
    : ''

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">⚙️ Paramètres</h2>
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Ta répartition idéale, tes alertes et tes sauvegardes
          </p>
        </div>

      <PageHelp page="parametres" />
        <Button onClick={save}>
          <Save size={16} /> Enregistrer
        </Button>
      </div>

      {/* 🏦 Trésorerie du compte courant — calculée, pas choisie en pourcentage.
          Un % du patrimoine ne pouvait que geler trop de cash : le besoin
          dépend des DÉPENSES, pas de la richesse. */}
      <Card className="p-4 space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Ce qu’on laisse sur ton compte courant</h3>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">
            L'app ne te proposera jamais de placer cet argent-là.
          </p>
        </div>

        {/* Le calcul, en clair : deux lignes et un total, pour que le chiffre du
            Conseiller ne sorte jamais de nulle part. */}
        <div className="rounded-xl bg-gray-50 dark:bg-white/5 p-3 space-y-1 text-sm tabular">
          <div className="flex justify-between gap-3">
            <span className="text-gray-500 dark:text-zinc-400">
              De quoi vivre jusqu'à ta paie
              <span className="block text-xs">
                calculé sur tes dépenses — il reste {g.joursAvantPaie} jour
                {g.joursAvantPaie > 1 ? 's' : ''} à tenir
              </span>
            </span>
            <span className="font-semibold shrink-0">{formatEUR(g.budgetJusquaPaie)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-gray-500 dark:text-zinc-400">+ ton coussin (ci-dessous)</span>
            <span className="font-semibold shrink-0">{formatEUR(g.margeCourant)}</span>
          </div>
          <div className="flex justify-between gap-3 border-t border-gray-200 dark:border-white/10 pt-1 mt-1">
            <span className="font-semibold">= gardé sur ton courant</span>
            <span className="font-bold shrink-0">{formatEUR(g.reserveCourant)}</span>
          </div>
        </div>

        <Field
          label="Ton coussin en plus (€)"
          hint="Laisse 0 si tu n'en veux pas. Mets une somme si tu préfères garder une marge pour les imprévus — une dépense qui tombe sans prévenir, un mois où tu dépasses un peu."
        >
          <NumberInput
            value={form.margeCourantEuros ?? ''}
            onChange={(e) => set('margeCourantEuros', e.target.value)}
          />
        </Field>
      </Card>

      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold">Ta répartition souhaitée</h3>
          {/* Tant que rien n'est placé, un « ⚠ » rouge n'a rien à reprocher :
              ces pourcentages ne veulent dire quelque chose qu'une fois les
              placements ajoutés. */}
          <span
            className={`text-xs font-bold tabular ${
              sansPlacement ? 'text-gray-500 dark:text-zinc-400' : alloc100 ? 'text-emerald-500' : 'text-red-500'
            }`}
          >
            {sansPlacement ? '' : alloc100 ? '✓ ' : '⚠ '}Total {formatPct(totalAlloc / 100, { dec: 1 })}
          </span>
        </div>
        {/* 🛟 Ce que ces pourcentages NE partagent pas. L'argent de secours est
            un montant en euros dicté par les dépenses : trois mois font la même
            somme qu'on ait 20 000 € ou 200 000 €. Le mettre en pourcentage le
            ferait gonfler avec la richesse et ordonnerait de le démonter dès
            qu'un marché monte. Il se règle en MOIS, page Objectifs. */}
        {g.matelasReserve > 0 && (
          <p className="text-xs rounded-lg bg-blue-500/5 border border-blue-500/15 px-2.5 py-2 mb-3">
            🛟 <b>{formatEUR(g.matelasReserve)}</b> d'argent de secours sont mis de côté avant tout
            partage — {g.fondsCibleMois} mois de dépenses, un montant en euros, pas un pourcentage.
            Il se règle page <b>Objectifs</b> et ne bouge que si ton niveau de vie bouge. Les
            pourcentages ci-dessous portent sur les {formatEUR(g.totalAllocableInvesti)} restants —
            comptés en argent mis, sans les gains ou pertes latents.
          </p>
        )}
        {ecartsPlan.length > 0 && (
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/40 px-2.5 py-2 mb-3">
            <p className="text-xs">
              🧭 <b>Ton plan ne dit pas la même chose que ces réglages.</b> Ce sont les réglages
              qui commandent l'app — le plan n'y touche qu'au moment où tu l'appliques.
            </p>
            <ul className="text-xs mt-1.5 space-y-0.5">
              {ecartsPlan.map((e) => (
                <li key={e.cle} className="flex justify-between gap-2 tabular">
                  <span className="truncate">{e.label}</span>
                  <span className="shrink-0">
                    <span className="text-gray-500 dark:text-zinc-400">{formatPct(e.actuel, { dec: 0 })}</span>
                    {' → '}
                    <b className="text-amber-600 dark:text-amber-400">{formatPct(e.duPlan, { dec: 0 })}</b>
                  </span>
                </li>
              ))}
            </ul>
            <Button variant="soft" onClick={reprendreLePlan} className="w-full justify-center mt-2">
              <Compass size={15} /> Reprendre les cibles de mon plan
            </Button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {allocVisibles.map(({ key, label }) => (
            <Field key={key} label={`${label} (%)`}>
              <NumberInput value={form[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
            </Field>
          ))}
        </div>
        {allocAAjouter.length > 0 && (
          <div className="mt-3">
            <span className="block text-xs text-gray-500 dark:text-zinc-400 mb-1.5">
              Viser une poche que tu n'as pas encore :
            </span>
            <div className="flex flex-wrap gap-2">
              {allocAAjouter.map(({ key, label, poche }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPochesOuvertes((p) => [...p, poche])}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/10 hover:border-blue-500/50 hover:bg-blue-500/10"
                >
                  + {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {sansPlacement ? (
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-3">
            Tu n'as pas encore de placement : ces pourcentages prendront leur sens quand tu en
            auras ajouté dans l'onglet <b>Invest</b>. Ils indiquent où tu <b>veux</b> aller, pas où
            tu en es.
          </p>
        ) : (
          <>
            {totalAlloc === 0 && (
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-3">
                Rien n'est décidé à ta place : tant que tu n'as pas fixé ta répartition, le
                Conseiller se contente de remplir ton argent de secours.
              </p>
            )}
            <Button variant="soft" onClick={partirDeLExistant} className="w-full justify-center mt-3">
              <Scale size={15} /> Partir de ma répartition actuelle
            </Button>
          </>
        )}
      </Card>

      <Card className="p-4 space-y-4">
        <Field
          label="Seuil de rééquilibrage (points de %)"
          hint="Écart toléré avant que l'app propose de rééquilibrer (5 points = raisonnable)"
        >
          <NumberInput value={form.seuilRebalancement ?? ''} onChange={(e) => set('seuilRebalancement', e.target.value)} />
        </Field>
      </Card>

      <Card className="p-4">
        <Field label="Devise de référence">
          <Select value={form.devise || 'EUR'} onChange={(e) => set('devise', e.target.value)}>
            <option value="EUR">EUR (€)</option>
          </Select>
        </Field>
      </Card>

      <Button onClick={save} className="w-full justify-center">
        <Save size={16} /> Enregistrer les paramètres
      </Button>

      <Card className="p-4 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <GraduationCap size={16} /> Guide de configuration
          </div>
          <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1">
            Reprends le questionnaire de départ : revenus, dépenses, argent de secours, objectifs.
          </p>
        </div>
        <Button variant="soft" onClick={openWizard}>Ouvrir</Button>
      </Card>

      <Card className="p-4 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Compass size={16} /> Ton plan d’investissement
          </div>
          <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1">
            {data?.plan
              ? `${PROFILS[data.plan.profil]?.label || data.plan.profil} sur ${data.plan.horizon} ans. À refaire quand ton salaire, ton horizon ou ton envie de risque changent.`
              : "Par où commencer quand on n'a rien investi : l'ordre des étapes, la répartition, les comptes à ouvrir."}
          </p>
        </div>
        <Button variant="soft" onClick={() => setPlanOpen(true)}>
          {data?.plan ? 'Revoir' : 'Ouvrir'}
        </Button>
      </Card>

      <Card className="p-4 flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Lightbulb size={16} /> Les fonctions à connaître
          </div>
          <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1">
            Relevés bancaires, import CSV ou PDF, historique reconstitué, mises de côté… le tour de
            ce qui ne saute pas aux yeux.
          </p>
        </div>
        <Button variant="soft" onClick={openFeatureTour}>Ouvrir</Button>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Database size={16} /> Données &amp; synchronisation
        </div>
        <p className="text-sm text-gray-500 dark:text-zinc-400">
          Connecté à Firebase : tes données sont synchronisées et privées sur tous tes appareils.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="soft" onClick={() => { exportData(data); toast('Export téléchargé', 'success') }}>
            <Download size={16} /> Exporter (JSON)
          </Button>
          <Button variant="soft" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Importer (JSON)
          </Button>
          <Button variant="danger" onClick={() => setConfirmReset(true)}>
            <Trash2 size={16} /> Tout réinitialiser
          </Button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" onChange={onImportFile} className="hidden" />
      </Card>

      <DiagnosticHorsLigne />

      {/* 📮 Le seul envoi que l'app fasse en dehors de tes propres données.
          Il mérite donc d'être visible et révocable ailleurs qu'au milieu d'un
          import raté — c'est-à-dire ici, à froid. */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Send size={16} /> Aider à lire les documents refusés
        </div>
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={parametres.rapportsAuto === true}
            onChange={(e) => {
              saveSettings({ rapportsAuto: e.target.checked })
              toast(e.target.checked ? 'Rapports anonymes activés' : 'Rapports anonymes désactivés', 'success')
            }}
            className="mt-0.5 h-4 w-4 shrink-0 rounded accent-blue-500"
          />
          <span className="text-sm leading-snug">
            Quand un relevé ou un import est refusé, envoyer un rapport anonyme
            <span className="block text-[12px] text-gray-500 dark:text-zinc-400 mt-0.5">
              Il contient la <strong>disposition</strong> du document et les montants. Ton nom, ton
              adresse, ton IBAN et les noms des commerçants sont remplacés par des X — c'est ce qu'il
              faut pour reproduire le problème, et ça ne dit ni qui tu es, ni chez qui tu achètes.
              {parametres.rapportsAuto == null && ' La question te sera posée au premier refus.'}
            </span>
          </span>
        </label>
      </Card>

      {planOpen && <PlanModal onClose={() => setPlanOpen(false)} />}

      <ConfirmDialog
        open={!!importPending}
        title="📥 Importer les données"
        message={`Remplacer toutes les données actuelles par le contenu du fichier ? (${importSummary}). Une sauvegarde JSON de l'état actuel sera téléchargée automatiquement avant l'import.`}
        confirmLabel="Importer"
        onConfirm={confirmImport}
        onClose={() => setImportPending(null)}
      />
      <ConfirmDialog
        open={confirmReset}
        title="⚠️ Tout réinitialiser"
        message="Cette action supprime définitivement toutes tes données (comptes, achats, historique, objectifs) dans Firebase. Un export JSON sera téléchargé automatiquement avant la suppression."
        confirmLabel="Réinitialiser"
        confirmWord="SUPPRIMER"
        onConfirm={resetAll}
        onClose={() => setConfirmReset(false)}
      />
    </div>
  )
}
