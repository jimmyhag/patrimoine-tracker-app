// 🏦 Import de relevés bancaires PDF.
//
// ⚠️ PÉRIMÈTRE VOLONTAIREMENT LIMITÉ : les relevés servent UNIQUEMENT à mesurer
// les revenus et les dépenses réelles (Objectifs → Conseiller). Ils ne touchent
// NI aux soldes des comptes, NI à l'historique mensuel, NI aux achats
// bourse/crypto. Un relevé arrive avec des semaines de retard et ne couvre
// qu'un seul compte : il n'a pas de quoi dire ce que valent les liquidités
// aujourd'hui, alors qu'il est parfaitement légitime pour mesurer des moyennes.
//
// On accepte PLUSIEURS relevés d'un coup, et c'est tout l'intérêt : un mois
// isolé ment (prime, vacances, mois à deux salaires). Deux relevés qui se
// suivent couvrent un mois de calendrier entier — voir utils/statementAggregate.
//
// Les relevés sont lus SUR LE TÉLÉPHONE : rien n'est envoyé, rien n'est
// conservé. Seuls les chiffres cochés à la fin sont enregistrés.
//
// UNE SEULE EXCEPTION, et seulement avec l'accord explicite de l'utilisateur :
// un relevé REFUSÉ peut donner lieu à l'envoi de sa mise en page ANONYMISÉE
// (voir components/RapportEchec.jsx et utils/statementDiagnostic.js). C'est ce
// qui permet de corriger le lecteur pour la banque en question — sans ça, un
// gabarit inconnu le reste indéfiniment.
import { useMemo, useState } from 'react'
import { AlertTriangle, Check, ChevronLeft, FileUp, Loader2, ShieldCheck, Trash2 } from 'lucide-react'
import Modal from './ui/Modal'
import SegmentedToggle from './ui/SegmentedToggle'
import { Button, NumberInput, Select } from './ui/Form'
import { parseStatement } from '../utils/statementParser'
import { CATEGORIES } from '../utils/statementCategories'
import { agreger, ajusterLoisirs, alertesEnregistrement, epargneParDefaut, retenir } from '../utils/statementAggregate'
import { preparerReconstitution } from '../utils/historyRebuild'
import { diagnostiquer, rapportAnonyme } from '../utils/statementDiagnostic'
import RapportEchec from './RapportEchec'
import { APP_VERSION } from '../utils/version'
import { formatEUR, formatEURSigned, formatDate, monthLabel, monthShort } from '../utils/format'

const CAT_KEYS = Object.keys(CATEGORIES)

function Row({ label, value, color = '', hint = null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-sm">{label}</p>
        {hint && <p className="text-[11px] text-gray-500 dark:text-zinc-400">{hint}</p>}
      </div>
      <p className={`shrink-0 font-semibold tabular ${color}`}>{value}</p>
    </div>
  )
}

// D'où sort le chiffre : le montant de chaque mois retenu, écrit en clair.
// Une moyenne qu'on ne peut pas décomposer, c'est une moyenne qu'on ne peut
// pas contester — et c'est exactement là que les erreurs se cachent.
//
// ⚠️ Défini ICI, pas dans le rendu du parent : un composant recréé à chaque
// rendu est un TYPE nouveau pour React, qui démonte et remonte tout son
// sous-arbre à chaque frappe — état perdu, focus perdu, DOM refait pour rien.
function Detail({ poste, analyse, prudent }) {
  if (analyse.base !== 'mois') {
    return (
      <span className="block text-[11px] text-gray-500 dark:text-zinc-400">
        un seul relevé, ramené à un mois complet
      </span>
    )
  }
  const retenus = analyse.mois.filter((m) => m.complet)
  return (
    <span className="block text-[11px] text-gray-500 dark:text-zinc-400">
      {prudent ? 'le pire de' : 'moyenne de'} {retenus.length} mois :{' '}
      {retenus.map((m) => `${monthShort(m.mois)} ${formatEUR(m[poste])}`).join(' · ')}
    </span>
  )
}

function Check1({ checked, onChange, children }) {
  return (
    <label className="flex items-start gap-2.5 py-2 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-blue-500"
      />
      <span className="text-sm leading-snug">{children}</span>
    </label>
  )
}

const RAISONS = {
  doublon: 'déjà déposé',
  chevauchement: 'chevauche un autre relevé — il serait compté deux fois',
}

export default function StatementImportModal({
  reglesInitiales = {},
  comptes = [],
  data = null,
  onApply,
  onRebuild,
  onClose,
}) {
  const [etape, setEtape] = useState('depot')
  const [chargement, setChargement] = useState(false)
  const [erreurs, setErreurs] = useState([]) // [{ nom, message, diagnostic, rapport }]
  const [releves, setReleves] = useState([])
  const [regles, setRegles] = useState(reglesInitiales)
  const [prudent, setPrudent] = useState(false)
  const [actions, setActions] = useState({ revenu: true, obligatoire: true, loisirs: true })
  // Arbitrage : ramener le budget plaisir à ce qui reste une fois mis de côté
  // ce qu'on veut placer. Vide = pas encore renseigné, on prend le défaut.
  const [epargneVoulue, setEpargneVoulue] = useState('')
  const [arbitrer, setArbitrer] = useState(true)
  const setAction = (k, v) => setActions((a) => ({ ...a, [k]: v }))
  // Reconstitution de l'historique (écran séparé, données chargées à la demande)
  const [coursHisto, setCoursHisto] = useState(null)
  const [histoErreur, setHistoErreur] = useState(null)
  // Quels comptes de l'app sont couverts par les relevés déposés ? Les autres
  // ne peuvent être qu'approximés (leur solde d'aujourd'hui).
  const [couverts, setCouverts] = useState(() => new Set())
  const [inclureAutres, setInclureAutres] = useState(true)
  // Relecture : par défaut du plus gros au plus petit — c'est une grosse ligne
  // mal rangée qui fait dérailler une moyenne, jamais un café à 2 €.
  const [tri, setTri] = useState('montant')
  const [filtreMois, setFiltreMois] = useState(null)
  const [filtreCat, setFiltreCat] = useState(null)

  // Les comptes déclarés par l'utilisateur servent à reconnaître SES virements
  // internes — la version générale d'une liste de courtiers écrite en dur.
  const mesComptes = useMemo(
    () => comptes.flatMap((c) => [c.nom, c.banque]).filter(Boolean),
    [comptes]
  )
  const analyse = useMemo(() => agreger(releves, regles, mesComptes), [releves, regles, mesComptes])

  const lignesVues = useMemo(() => {
    const l = analyse.lignes.filter(
      (x) =>
        (!filtreMois || String(x.date).startsWith(filtreMois)) &&
        (!filtreCat || x.categorie === filtreCat)
    )
    return [...l].sort((a, b) =>
      tri === 'montant' ? Math.abs(b.montant) - Math.abs(a.montant) : String(a.date).localeCompare(String(b.date))
    )
  }, [analyse, filtreMois, filtreCat, tri])

  const aVerifier = analyse.lignes.filter((l) => l.categorie === 'aVerifier')
  const montantAVerifier = aVerifier.reduce((s, l) => s + Math.abs(l.montant), 0)
  const ouvrirRelecture = (mois = null, cat = null) => {
    setFiltreMois(mois)
    setFiltreCat(cat)
    setTri('montant')
    setEtape('relecture')
  }

  // Mois dont les revenus s'écartent trop du milieu : presque toujours une
  // grosse entrée mal classée (un virement qu'on s'est fait à soi-même), pas
  // un vrai mois exceptionnel. On le signale au lieu de le noyer.
  const moisSuspects = useMemo(() => {
    const vals = analyse.mois.filter((m) => m.complet).map((m) => m.revenus).sort((a, b) => a - b)
    if (vals.length < 3) return new Set()
    const median = vals[Math.floor(vals.length / 2)]
    if (median <= 0) return new Set()
    return new Set(analyse.mois.filter((m) => m.complet && m.revenus > median * 1.8).map((m) => m.mois))
  }, [analyse])
  const mesures = retenir(analyse.stats, prudent)
  const cibleEpargne =
    epargneVoulue === '' ? epargneParDefaut(data?.objectifs, mesures.revenus) : Math.max(0, Number(epargneVoulue) || 0)
  const arbitrage = ajusterLoisirs({ ...mesures, epargneVoulue: cibleEpargne })
  // Le budget plaisir enregistré est le seul chiffre qui puisse s'écarter du
  // constaté : c'est une décision, pas une mesure.
  const valeurs = { ...mesures, loisirs: arbitrer ? arbitrage.recommande : arbitrage.constate }
  // Sans plusieurs mois complets, parler de « mois le plus bas » n'a aucun sens.
  const varie = analyse.base === 'mois' && analyse.moisComplets.length > 1

  // Rien n'est conservé d'un import à l'autre : déposer un seul compte
  // remplacerait des chiffres établis sur tous. On le dit AVANT d'écrire.
  const alertes = alertesEnregistrement({
    valeurs,
    objectifs: data?.objectifs,
    nbComptesApp: comptes.length,
    nbComptesReleves: analyse.comptes.length,
  })

  const lire = async (files) => {
    setErreurs([])
    setChargement(true)
    const nouveaux = []
    const soucis = []
    try {
      const { lirePdf } = await import('../services/pdfStatement')
      for (const file of files) {
        try {
          const { items, meta } = await lirePdf(await file.arrayBuffer())
          const parsed = parseStatement(items)
          if (parsed.ok) nouveaux.push(parsed)
          else
            soucis.push({
              nom: file.name,
              message: parsed.erreur,
              diagnostic: diagnostiquer(parsed, items.length),
              rapport: () => rapportAnonyme(items, parsed, { source: 'releve', app: APP_VERSION, doc: meta }),
            })
        } catch (e) {
          soucis.push({ nom: file.name, message: `impossible d'ouvrir ce PDF (${e?.message || 'erreur inconnue'})` })
        }
      }
    } finally {
      setChargement(false)
    }
    setErreurs(soucis)
    if (nouveaux.length) setReleves((r) => [...r, ...nouveaux])
  }

  const onFile = (e) => {
    const files = [...(e.target.files || [])]
    e.target.value = '' // permet de re-déposer le même fichier
    if (files.length) lire(files)
  }

  // Chaque relevé imprime le solde du dernier jour des mois qu'il traverse.
  // Avec plusieurs comptes, on ADDITIONNE — mais seulement pour les mois où
  // CHAQUE compte donne son solde : sommer un mois où il en manque un
  // afficherait un patrimoine amputé, sans rien pour le signaler.
  const soldesParMois = useMemo(() => {
    const parCompte = new Map()
    for (const r of analyse.gardes) {
      const k = r.compte || '?'
      if (!parCompte.has(k)) parCompte.set(k, new Map())
      for (const s of r.soldesFinMois) parCompte.get(k).set(s.mois, s.montant)
    }
    const comptes = [...parCompte.values()]
    if (!comptes.length) return {}
    const out = {}
    for (const mois of comptes[0].keys()) {
      if (comptes.every((c) => c.has(mois))) {
        out[mois] = comptes.reduce((somme, c) => somme + c.get(mois), 0)
      }
    }
    return out
  }, [analyse])

  const autresComptes = comptes.filter((c) => !couverts.has(c.id))
  const totalAutres = autresComptes.reduce((s, c) => s + (c.solde || 0), 0)

  const reconstitution = useMemo(
    () =>
      preparerReconstitution({
        data,
        soldesParMois,
        coursHistorique: coursHisto,
        autresComptes: inclureAutres ? totalAutres : 0,
      }),
    [data, soldesParMois, coursHisto, inclureAutres, totalAutres]
  )

  const ouvrirHistorique = async () => {
    setEtape('histo')
    if (coursHisto || histoErreur) return
    try {
      const { fetchCoursHistorique } = await import('../services/prices')
      setCoursHisto(await fetchCoursHistorique())
    } catch (e) {
      setHistoErreur(
        `Les cours des mois passés ne sont pas disponibles (${e?.message || 'erreur'}). Sans eux, impossible de savoir ce que valaient tes placements à l'époque — réessaie plus tard.`
      )
    }
  }

  const reecrire = () => {
    onRebuild(reconstitution.pretes, reconstitution.pretes.length)
    onClose()
  }

  const appliquer = () => {
    onApply({
      revenuMensuel: actions.revenu ? valeurs.revenus : null,
      coutVieMensuel: actions.obligatoire ? valeurs.obligatoire : null,
      budgetLoisirs: actions.loisirs ? valeurs.loisirs : null,
      // L'objectif d'épargne est ce qui JUSTIFIE le budget plaisir retenu :
      // l'enregistrer à part garde les deux cohérents (et le tableau de bord
      // peut alors mesurer si l'objectif est tenu).
      epargneMensuelle: actions.loisirs ? cibleEpargne : null,
      regles,
    })
    onClose()
  }

  // ---------- écran 1 : dépôt ----------
  if (etape === 'depot') {
    return (
      <Modal
        open
        title="🏦 Importer tes relevés"
        onClose={onClose}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>Fermer</Button>
            <Button disabled={!analyse.gardes.length} onClick={() => setEtape('resume')}>
              Analyser {analyse.gardes.length > 1 ? `les ${analyse.gardes.length} relevés` : 'le relevé'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-600 dark:text-zinc-300">
          Télécharge tes relevés PDF depuis l'appli de ta banque et dépose-les ici. L'app compte ce
          que tu gagnes et ce que tu dépenses vraiment, pour que le <strong>Conseiller</strong>{' '}
          arrête de travailler sur des estimations.
        </p>
        <div className="rounded-xl bg-blue-500/10 p-3 text-[13px] text-blue-700 dark:text-blue-300">
          💡 <strong>Mets tout d'un coup — toutes tes banques, tous les mois.</strong> L'app ne
          garde aucun relevé d'une fois sur l'autre (c'est le prix du « rien n'est enregistré ») :
          chaque import repart de zéro et remplace les chiffres précédents.
        </div>
        <div className="rounded-xl bg-blue-500/10 p-3 text-[13px] text-blue-700 dark:text-blue-300">
          💡 <strong>Mets-en 3 ou 4 d'un coup.</strong> Un seul mois ment : une prime, des vacances
          ou un mois calme donnent une image fausse. Avec plusieurs relevés qui se suivent, l'app
          reconstitue de vrais mois entiers et te montre ton mois le plus bas comme le plus haut.
        </div>

        {analyse.gardes.length > 0 && (
          <div className="rounded-xl border border-gray-100 dark:border-white/5 p-3 space-y-1">
            {analyse.gardes.map((r, i) => (
              <div key={i} className="flex items-center justify-between gap-2 text-[13px]">
                <span className="truncate">
                  ✅ {formatDate(r.periode.du)} → {formatDate(r.periode.au)}{' '}
                  <span className="text-gray-500 dark:text-zinc-400">· {r.operations.length} opérations</span>
                </span>
                <button
                  onClick={() => setReleves((list) => list.filter((x) => x !== r))}
                  aria-label="Retirer ce relevé"
                  className="shrink-0 p-1 text-gray-400 hover:text-red-500"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {analyse.rejets.map((rj, i) => (
              <p key={`r${i}`} className="text-[12px] text-amber-600 dark:text-amber-400">
                ⚠ {formatDate(rj.releve.periode.du)} → {formatDate(rj.releve.periode.au)} ignoré :{' '}
                {RAISONS[rj.raison]}
              </p>
            ))}
            {analyse.base === 'mois' ? (
              <p className="pt-1 text-[12px] text-emerald-600 dark:text-emerald-400">
                ✅ {analyse.moisComplets.length} mois entier
                {analyse.moisComplets.length > 1 ? 's' : ''} reconstitué
                {analyse.moisComplets.length > 1 ? 's' : ''} :{' '}
                {analyse.moisComplets.map(monthLabel).join(', ')}
              </p>
            ) : (
              <p className="pt-1 text-[12px] text-amber-600 dark:text-amber-400">
                Aucun mois de calendrier n'est couvert en entier (un relevé va du 21 au 21). Ajoute
                le relevé d'avant et celui d'après pour obtenir de vrais mois.
              </p>
            )}
          </div>
        )}

        <label className="block cursor-pointer rounded-xl border-2 border-dashed border-gray-300 dark:border-white/15 p-6 text-center hover:border-blue-400">
          <input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={onFile} disabled={chargement} />
          {chargement ? (
            <span className="inline-flex items-center gap-2 text-sm text-gray-500">
              <Loader2 size={16} className="animate-spin" /> Lecture des relevés…
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 text-sm font-medium">
              <FileUp size={18} /> {releves.length ? "Ajouter d'autres relevés" : 'Choisir tes relevés PDF'}
            </span>
          )}
        </label>

        {erreurs.map((e, i) => (
          <div key={i} className="rounded-xl bg-red-500/10 p-3 text-[13px] text-red-600 dark:text-red-300">
            <div className="flex items-start gap-2">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>
                <strong>{e.nom}</strong> — {e.message}
              </span>
            </div>
            {/* Dire ce qui a été compris : « ça ne marche pas » n'aide personne */}
            {e.diagnostic && (
              <ul className="mt-2 space-y-0.5 pl-6">
                {e.diagnostic.map((p, k) => (
                  <li key={k} className={p.ok ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                    {p.ok ? '✅' : '❌'} {p.libelle}
                  </li>
                ))}
              </ul>
            )}
            <div className="pl-6">
              <RapportEchec rapport={e.rapport} fichier={`rapport-releve-${i + 1}.json`} />
            </div>
          </div>
        ))}

        <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 p-3 text-[13px] text-emerald-700 dark:text-emerald-300">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" />
          <span>
            Tes relevés sont lus <strong>sur ton téléphone</strong> : ils ne sont envoyés à personne
            et ne sont pas conservés. Ils ne modifient que tes objectifs — soldes, historique et
            placements ne sont pas touchés. Seule exception, et seulement si tu l'acceptes : quand un
            relevé est <strong>refusé</strong>, sa mise en page anonymisée (sans ton nom, ton adresse
            ni ton IBAN) part pour que l'app apprenne à le lire.
          </span>
        </div>
        <p className="text-[11px] text-gray-500 dark:text-zinc-400">
          Toutes les banques françaises sont censées passer : l'app essaie plusieurs façons de lire
          le document et ne garde que celle dont les opérations retombent <strong>exactement</strong>{' '}
          sur le solde imprimé. Si aucune ne tombe juste, elle refuse et ne modifie rien — plutôt
          qu'un chiffre approximatif.
        </p>
      </Modal>
    )
  }

  // ---------- écran 3 : relecture ligne à ligne ----------
  if (etape === 'relecture') {
    return (
      <Modal open title="Vérifier le classement" onClose={onClose}
        footer={<Button onClick={() => setEtape('resume')}><Check size={16} /> Terminé</Button>}>
        <button onClick={() => setEtape('resume')} className="inline-flex items-center gap-1 text-sm text-blue-500">
          <ChevronLeft size={14} /> Retour à l'analyse
        </button>
        <p className="text-[13px] text-gray-500 dark:text-zinc-400">
          Corrige ce qui est mal rangé. Chaque correction est mémorisée : au prochain relevé, ce
          commerçant sera classé tout seul au bon endroit.
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => { setFiltreMois(null); setFiltreCat(null) }}
            className={`rounded-lg px-2 py-1 text-[12px] font-medium ${!filtreMois && !filtreCat ? 'bg-blue-500 text-white' : 'bg-gray-100 dark:bg-white/10'}`}
          >
            Tout
          </button>
          {aVerifier.length > 0 && (
            <button
              onClick={() => setFiltreCat((c) => (c === 'aVerifier' ? null : 'aVerifier'))}
              className={`rounded-lg px-2 py-1 text-[12px] font-medium ${filtreCat === 'aVerifier' ? 'bg-amber-500 text-white' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'}`}
            >
              ❓ À vérifier ({aVerifier.length})
            </button>
          )}
          {analyse.mois.map((m) => (
            <button
              key={m.mois}
              onClick={() => setFiltreMois(m.mois)}
              className={`rounded-lg px-2 py-1 text-[12px] font-medium ${filtreMois === m.mois ? 'bg-blue-500 text-white' : 'bg-gray-100 dark:bg-white/10'}`}
            >
              {monthShort(m.mois)}{moisSuspects.has(m.mois) ? ' ⚠' : ''}
            </button>
          ))}
          <button
            onClick={() => setTri((t) => (t === 'montant' ? 'date' : 'montant'))}
            className="ml-auto rounded-lg bg-gray-100 dark:bg-white/10 px-2 py-1 text-[12px] font-medium"
          >
            {tri === 'montant' ? '↓ Montant' : '↓ Date'}
          </button>
        </div>
        <p className="-mt-2 text-[11px] text-gray-500 dark:text-zinc-400">
          {lignesVues.length} opération{lignesVues.length > 1 ? 's' : ''}
          {tri === 'montant' ? ', de la plus grosse à la plus petite' : ', par date'}.
        </p>

        <div className="space-y-1">
          {lignesVues.slice(0, 120).map((l, i) => (
            <div key={i} className="rounded-lg border border-gray-100 dark:border-white/5 p-2">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-[13px]" title={l.libelle}>{l.cle || l.libelle}</p>
                <p className={`shrink-0 text-[13px] font-semibold tabular ${l.montant > 0 ? 'text-emerald-500' : ''}`}>
                  {formatEUR(l.montant, 2)}
                </p>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="text-[11px] text-gray-500 dark:text-zinc-400 tabular">{formatDate(l.date)}</span>
                {l.recurrence > 1 && (
                  <span
                    title="Revient chaque mois : plutôt un salaire ou une charge fixe qu'une opération exceptionnelle"
                    className="shrink-0 rounded bg-gray-100 dark:bg-white/10 px-1.5 text-[11px] text-gray-500 dark:text-zinc-400"
                  >
                    {l.recurrence} mois
                  </span>
                )}
                <Select
                  value={l.categorie}
                  onChange={(e) => setRegles((r) => ({ ...r, [l.cle]: e.target.value }))}
                >
                  {CAT_KEYS.map((k) => (
                    <option key={k} value={k}>{CATEGORIES[k].emoji} {CATEGORIES[k].label}</option>
                  ))}
                </Select>
                {!l.auto && <span className="text-[11px] text-blue-500 shrink-0">ta règle</span>}
              </div>
            </div>
          ))}
        </div>
        {lignesVues.length > 120 && (
          <p className="text-[11px] text-gray-500 dark:text-zinc-400">
            {lignesVues.length - 120} opérations plus petites ne sont pas affichées. Filtre par mois
            pour les voir — elles pèsent de toute façon peu dans les totaux.
          </p>
        )}
      </Modal>
    )
  }

  // ---------- écran 4 : reconstitution de l'historique ----------
  if (etape === 'histo') {
    const pretes = reconstitution.pretes.length
    const bloques = reconstitution.mois.filter((m) => !m.ok)
    return (
      <Modal
        open
        title="Reconstituer ton historique"
        onClose={onClose}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEtape('resume')}>Retour</Button>
            <Button disabled={!pretes} onClick={reecrire}>
              <Check size={16} /> Réécrire {pretes} mois
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-gray-600 dark:text-zinc-300">
          Tes relevés donnent le solde exact du dernier jour de chaque mois. Et comme tu as saisi la
          date de chacun de tes achats, l'app sait combien de parts et de crypto tu détenais à ces
          dates : il ne manquait que le cours de l'époque, qu'elle vient de récupérer.
        </p>
        <p className="rounded-xl bg-amber-500/10 p-3 text-[13px] text-amber-700 dark:text-amber-300">
          ⚠ Le <strong>mois en cours n'est jamais touché</strong> : il n'est pas fini, sa photo se
          complète toute seule jusqu'au dernier jour.
        </p>

        {!coursHisto && !histoErreur && (
          <p className="inline-flex items-center gap-2 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" /> Récupération des cours des mois passés…
          </p>
        )}
        {histoErreur && (
          <div className="flex items-start gap-2 rounded-xl bg-red-500/10 p-3 text-[13px] text-red-600 dark:text-red-300">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{histoErreur}</span>
          </div>
        )}

        {comptes.length > 0 && (
          <div className="rounded-xl border border-gray-100 dark:border-white/5 p-3 space-y-1">
            <p className="text-xs font-medium text-gray-500 dark:text-zinc-400">
              Quels comptes de l'app tes {analyse.comptes.length} relevé
              {analyse.comptes.length > 1 ? 's couvrent-ils' : ' couvre-t-il'} ?
            </p>
            {comptes.map((c) => (
              <Check1
                key={c.id}
                checked={couverts.has(c.id)}
                onChange={(v) =>
                  setCouverts((prev) => {
                    const n = new Set(prev)
                    if (v) n.add(c.id)
                    else n.delete(c.id)
                    return n
                  })
                }
              >
                {c.nom}
                {c.banque ? ` — ${c.banque}` : ''}
              </Check1>
            ))}
            {autresComptes.length > 0 && (
              <>
                <div className="border-t border-gray-100 dark:border-white/5 pt-1">
                  <Check1 checked={inclureAutres} onChange={setInclureAutres}>
                    Pour les {autresComptes.length} compte{autresComptes.length > 1 ? 's' : ''} restant
                    {autresComptes.length > 1 ? 's' : ''}, ajouter leur solde d'aujourd'hui :{' '}
                    <strong>{formatEUR(totalAutres)}</strong>
                  </Check1>
                </div>
                <p className="pl-7 -mt-1 text-[11px] text-amber-600 dark:text-amber-400">
                  ⚠ C'est une <strong>approximation</strong> : l'app suppose que ces comptes-là n'ont
                  pas bougé depuis. Juste pour un livret qui dort, faux pour un compte actif.
                </p>
              </>
            )}
          </div>
        )}

        {reconstitution.mois.length > 0 && (
          <div className="rounded-xl border border-gray-100 dark:border-white/5 p-3">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] tabular">
                <thead>
                  <tr className="text-gray-500 dark:text-zinc-400">
                    <th className="text-left font-medium pb-1">Mois</th>
                    <th className="text-right font-medium pb-1">Liquidités</th>
                    <th className="text-right font-medium pb-1">Placements</th>
                    <th className="text-right font-medium pb-1">Écart</th>
                  </tr>
                </thead>
                <tbody>
                  {reconstitution.mois.map((m) => (
                    <tr key={m.mois} className={m.ok ? '' : 'text-gray-500 dark:text-zinc-400'}>
                      <td className="py-0.5 whitespace-nowrap">{monthShort(m.mois)}</td>
                      <td className="text-right">{m.ok ? formatEUR(m.liquidites) : '—'}</td>
                      <td className="text-right">{m.ok ? formatEUR(m.bourse + m.crypto) : '—'}</td>
                      <td className={`text-right font-semibold ${m.ecart > 0 ? 'text-emerald-500' : m.ecart < 0 ? 'text-red-500' : ''}`}>
                        {!m.ok ? '—' : m.ecart == null ? 'nouveau' : formatEURSigned(m.ecart)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="pt-2 text-[11px] text-gray-500 dark:text-zinc-400">
              « Écart » = la différence avec ce qui était enregistré jusqu'ici. « nouveau » = ce mois
              n'existait pas encore dans ton historique.
            </p>
            {bloques.length > 0 && (
              <p className="pt-1 text-[11px] text-amber-600 dark:text-amber-400">
                {bloques.length} mois laissé{bloques.length > 1 ? 's' : ''} tel
                {bloques.length > 1 ? 's' : ''} quel{bloques.length > 1 ? 's' : ''}, il manque :{' '}
                {[...new Set(bloques.flatMap((m) => m.manque))].join(', ')}.
              </p>
            )}
          </div>
        )}

        {coursHisto && !reconstitution.mois.length && (
          <p className="rounded-xl bg-amber-500/10 p-3 text-[13px] text-amber-700 dark:text-amber-300">
            Aucun mois passé à reconstituer. Un relevé ne donne le solde de fin de mois que pour les
            mois qu'il traverse — dépose des relevés plus anciens pour remonter plus loin.
          </p>
        )}
      </Modal>
    )
  }

  // ---------- écran 2 : analyse ----------

  const totalOps = analyse.gardes.reduce((s, r) => s + r.operations.length, 0)
  const couv = analyse.couverture.map((iv) => `${formatDate(iv.du)} → ${formatDate(iv.au)}`).join(' · ')

  return (
    <Modal open title="Ce que disent tes relevés" onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={() => setEtape('depot')}>Retour</Button>
          <Button onClick={appliquer}><Check size={16} /> Enregistrer</Button>
        </>
      }>
      <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 p-3 text-[13px] text-emerald-700 dark:text-emerald-300">
        <ShieldCheck size={16} className="mt-0.5 shrink-0" />
        <span>
          {analyse.gardes[0]?.banque ? `${analyse.gardes[0].banque} · ` : ''}
          {analyse.gardes.length} relevé{analyse.gardes.length > 1 ? 's' : ''} · {couv} · {totalOps}{' '}
          opérations. <strong>Tout est vérifié au centime</strong> : chaque relevé retombe
          exactement sur son solde de fin.
        </span>
      </div>

      {aVerifier.length > 0 && (
        <div className="rounded-xl bg-amber-500/10 p-3 text-[13px] text-amber-700 dark:text-amber-300">
          <p>
            ❓ <strong>{formatEUR(montantAVerifier)}</strong> sur {aVerifier.length} opération
            {aVerifier.length > 1 ? 's' : ''} que l'app <strong>ne sait pas classer</strong> —
            surtout des virements. Ils ne sont comptés ni dans tes revenus ni dans tes dépenses
            tant que tu ne les as pas rangés : mieux vaut un chiffre incomplet qu'un chiffre faux.
          </p>
          <button onClick={() => ouvrirRelecture(null, 'aVerifier')} className="mt-1.5 font-semibold underline">
            Les ranger maintenant →
          </button>
        </div>
      )}

      {/* Mois par mois : c'est là qu'on VOIT la variation */}
      <div className="rounded-xl border border-gray-100 dark:border-white/5 p-3">
        <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">
          Mois par mois
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] tabular">
            <thead>
              <tr className="text-gray-500 dark:text-zinc-400">
                <th className="text-left font-medium pb-1">Mois</th>
                <th className="text-right font-medium pb-1">Reçu</th>
                <th className="text-right font-medium pb-1">🏠</th>
                <th className="text-right font-medium pb-1">🎉</th>
                <th className="text-right font-medium pb-1">Reste</th>
              </tr>
            </thead>
            <tbody>
              {analyse.mois.map((m) => (
                <tr
                  key={m.mois}
                  onClick={() => ouvrirRelecture(m.mois)}
                  title="Voir les opérations de ce mois"
                  className={`cursor-pointer ${m.complet ? '' : 'text-gray-500 dark:text-zinc-400'}`}
                >
                  <td className="py-0.5 whitespace-nowrap">
                    {monthShort(m.mois)}
                    {!m.complet && <span title="mois partiellement couvert"> ·</span>}
                  </td>
                  <td className={`text-right ${moisSuspects.has(m.mois) ? 'text-amber-500 font-semibold' : ''}`}>
                    {formatEUR(m.revenus)}{moisSuspects.has(m.mois) ? ' ⚠' : ''}
                  </td>
                  <td className="text-right">{formatEUR(m.obligatoire)}</td>
                  <td className="text-right">{formatEUR(m.loisirs)}</td>
                  <td className="text-right font-semibold">{formatEUR(m.reste)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {analyse.mois.some((m) => !m.complet) && (
          <p className="pt-2 text-[11px] text-gray-500 dark:text-zinc-400">
            Les mois en gris (·) ne sont couverts qu'en partie par tes relevés : ils sont affichés
            mais <strong>pas comptés</strong> dans les moyennes, sinon ils les fausseraient.
          </p>
        )}
        {moisSuspects.size > 0 && (
          <p className="pt-2 rounded-xl bg-amber-500/10 p-2 text-[12px] text-amber-700 dark:text-amber-300">
            ⚠ {[...moisSuspects].map(monthLabel).join(', ')} : les entrées d'argent y sont bien plus
            hautes que les autres mois. Neuf fois sur dix c'est un virement que tu t'es fait à
            toi-même, pris pour un revenu. <strong>Touche le mois</strong> pour voir la ligne en
            cause et la reclasser en « Vers mes comptes ».
          </p>
        )}
        <button onClick={() => ouvrirRelecture()} className="mt-2 text-[13px] text-blue-500">
          Vérifier le classement des {analyse.lignes.length} opérations →
        </button>
      </div>

      {varie && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 dark:border-white/5 p-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Sur quoi compter ?</p>
            <p className="text-[11px] text-gray-500 dark:text-zinc-400">
              {prudent
                ? 'Ton pire mois : le moins gagné, le plus dépensé.'
                : 'La moyenne de tes mois entiers.'}
            </p>
          </div>
          <SegmentedToggle
            value={prudent ? 'prudent' : 'moyenne'}
            onChange={(v) => setPrudent(v === 'prudent')}
            options={[
              { value: 'moyenne', label: 'Moyenne' },
              { value: 'prudent', label: 'Prudent' },
            ]}
          />
        </div>
      )}

      <div className="rounded-xl border border-gray-100 dark:border-white/5 p-3">
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">
          {analyse.base === 'mois'
            ? `Ce qu'on retient — sur ${analyse.moisComplets.length} mois entier${analyse.moisComplets.length > 1 ? 's' : ''}`
            : "Ce qu'on retient — un seul relevé, ramené à un mois complet"}
        </p>
        <Check1 checked={actions.revenu} onChange={(v) => setAction('revenu', v)}>
          💰 Revenu mensuel : <strong>{formatEUR(valeurs.revenus)}</strong>
          <Detail poste="revenus" analyse={analyse} prudent={prudent} />
        </Check1>
        <Check1 checked={actions.obligatoire} onChange={(v) => setAction('obligatoire', v)}>
          🏠 Coût de la vie (obligatoire) : <strong>{formatEUR(valeurs.obligatoire)}</strong>
          <Detail poste="obligatoire" analyse={analyse} prudent={prudent} />
        </Check1>
        <Check1 checked={actions.loisirs} onChange={(v) => setAction('loisirs', v)}>
          🎉 Budget plaisir : <strong>{formatEUR(valeurs.loisirs)}</strong>
          {arbitrer && !arbitrage.suffisant ? (
            <span className="block text-[11px] text-amber-600 dark:text-amber-400">
              tu en dépenses {formatEUR(arbitrage.constate)} : il faudrait couper{' '}
              {formatEUR(arbitrage.effort)} par mois pour pouvoir placer {formatEUR(cibleEpargne)}
            </span>
          ) : (
            <Detail poste="loisirs" analyse={analyse} prudent={prudent} />
          )}
        </Check1>

        <div className="mt-1 rounded-xl bg-blue-500/10 p-2.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-medium">🎯 Je veux placer chaque mois</p>
            <div className="w-28 shrink-0">
              <NumberInput
                value={epargneVoulue === '' ? String(cibleEpargne) : epargneVoulue}
                onChange={(e) => setEpargneVoulue(e.target.value)}
              />
            </div>
          </div>
          <p className="mt-1 text-[11px] text-gray-500 dark:text-zinc-400">
            Enregistré comme ton objectif d'épargne mensuelle si tu gardes le budget plaisir coché.
          </p>
          {arbitrage.suffisant ? (
            <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              ✅ Ça passe : tes dépenses actuelles te laissent déjà{' '}
              {formatEUR(arbitrage.epargneActuelle)} par mois. Ton budget plaisir n'est pas touché —
              dépenser moins que prévu n'est pas une raison de s'autoriser à dépenser plus.
            </p>
          ) : (
            <Check1 checked={arbitrer} onChange={setArbitrer}>
              <span className="text-[13px]">
                Ramener mon budget plaisir à <strong>{formatEUR(arbitrage.recommande)}</strong> pour y
                arriver
                <span className="block text-[11px] text-gray-500 dark:text-zinc-400">
                  Décoche pour enregistrer ce que tu dépenses vraiment ({formatEUR(arbitrage.constate)}).
                  Baisser le budget ne fait pas baisser les dépenses : c'est un objectif. Le tableau de
                  bord te préviendra si tes dépenses réelles s'en écartent.
                </span>
              </span>
            </Check1>
          )}
        </div>
        <div className="mt-1 border-t border-gray-100 dark:border-white/5 pt-1">
          <Row
            label="🔁 Envoyé vers tes placements"
            hint="ce n'est pas une dépense, l'argent reste à toi"
            value={formatEUR(Math.round(analyse.stats.versInvest.moy))}
            color="text-blue-500"
          />
        </div>
        <p className="pt-1 text-[11px] text-gray-500 dark:text-zinc-400">
          Ces trois chiffres remplacent ceux de la page Objectifs et nourrissent le Conseiller.
          Rien d'autre n'est modifié : soldes, historique et placements restent intacts.
        </p>

        {alertes.map((a, i) => (
          <div key={i} className="mt-2 rounded-xl bg-amber-500/10 p-2.5 text-[12px] text-amber-700 dark:text-amber-300">
            <p className="font-semibold">⚠ {a.titre}</p>
            <p className="mt-0.5">{a.detail}</p>
          </div>
        ))}
      </div>

      {/* Reconstitution de l'historique : action séparée, jamais mêlée à
          l'enregistrement des objectifs — elle réécrit des mois passés. */}
      {onRebuild && Object.keys(soldesParMois).length > 0 && (
        <button
          onClick={ouvrirHistorique}
          className="w-full rounded-xl border border-gray-200 dark:border-white/10 p-3 text-left hover:border-blue-400"
        >
          <p className="text-sm font-semibold">🕰 Reconstituer ton historique →</p>
          <p className="text-[12px] text-gray-500 dark:text-zinc-400">
            Tes relevés donnent le solde exact de fin de{' '}
            {Object.keys(soldesParMois).sort().map(monthLabel).join(', ')}. Combiné aux dates de tes
            achats, l'app peut réécrire ces mois avec les vrais chiffres — le mois en cours n'est pas
            touché.
          </p>
        </button>
      )}
    </Modal>
  )
}
