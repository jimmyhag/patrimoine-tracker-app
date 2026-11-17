// Import d'achats en masse : fichier CSV, PDF de courtier, ou copier-coller
// depuis Excel/Numbers. Aperçu + validation ligne par ligne avant d'écrire
// quoi que ce soit. Un PDF est lu dans le navigateur (rien n'est envoyé — hors
// rapport anonyme d'un fichier refusé, s'il est accepté : RapportEchec.jsx),
// converti en CSV visible dans la zone de texte — corrigeable à la main —
// puis passe par le même pipeline d'aperçu que le CSV.
import { useEffect, useState } from 'react'
import { Download, FileUp } from 'lucide-react'
import Modal from '../ui/Modal'
import { Button } from '../ui/Form'
import { parsePurchasesText, TEMPLATE_CSV } from '../../utils/importPurchases'
import { achatsVersCsv, parsePdfAchats, parseTexteAchats } from '../../utils/importPdfAchats'
import { enrichPurchase, isGift, isSale } from '../../utils/calculations'
import { diagnostiquerImport, rapportAnonymeCsv } from '../../utils/importDiagnostic'
import { rapportAnonyme } from '../../utils/statementDiagnostic'
import RapportEchec from '../RapportEchec'
import { APP_VERSION } from '../../utils/version'
import { downloadFile } from '../../utils/dataTransfer'
import { formatEUR, formatPct, formatQty, toNum } from '../../utils/format'
import SegmentedToggle from '../ui/SegmentedToggle'

// Documentation des colonnes attendues
const COLUMNS_DOC = [
  { name: 'date', required: true, desc: '2026-08-01 ou 01/08/2026' },
  { name: 'montant', required: true, desc: 'montant brut investi en € — vide ou 0 avec une qte = 🎁 cadeau' },
  { name: 'prix', required: 'sauf si qte', desc: "prix unitaire d'achat en €" },
  { name: 'plateforme', required: false, desc: 'Deblock, Bitstack, Trade Republic…' },
  { name: 'frais', required: false, desc: 'en % (ex. 0,49) — ou colonne frais_eur en €' },
  { name: 'qte', required: false, desc: 'quantité exacte reçue (sinon calculée)' },
]

export default function ImportModal({ config, existingItems = [], onImport, onClose }) {
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState(null)
  const [fraisMode, setFraisMode] = useState('pct') // unité de la colonne « frais »
  const [pdfNote, setPdfNote] = useState(null) // résultat de lecture PDF : { nb, ignorees, ventes } ou { erreur }
  const [pdfBusy, setPdfBusy] = useState(false)

  // Lignes décochées par l'utilisateur : elles ne seront pas importées.
  // Réinitialisé dès que le texte change (les index ne veulent plus rien dire).
  const [exclus, setExclus] = useState(() => new Set())
  // eslint-disable-next-line react-hooks/set-state-in-effect -- réinitialisation volontaire des exclusions quand le texte change
  useEffect(() => setExclus(new Set()), [text, fraisMode])

  // 1. Parseur à en-têtes (modèle de l'app, exports connus). 2. S'il ne
  // reconnaît rien, détection générale : sur chaque ligne datée, le triplet
  // quantité × prix ≈ montant — même arbitre que pour les PDF. Un fichier
  // inconnu passe donc quand même, ventes et dépôts écartés en le disant.
  const opts = { defaultPlatform: config.platforms[0], fraisUnit: fraisMode }
  let parsed = null
  let auto = null // résultat de la détection générale, pour l'annoncer
  if (text.trim()) {
    parsed = parsePurchasesText(text, opts)
    if (!parsed.purchases.length) {
      const detection = parseTexteAchats(text)
      if (detection.achats.length) {
        auto = detection
        // Relecture par le pipeline canonique : garde-fous (dates futures…) inclus
        parsed = parsePurchasesText(achatsVersCsv(detection.achats), opts)
      }
    }
  }
  const purchases = parsed?.purchases || []
  const hasFraisCol = parsed?.headerFields.includes('fraisPct') || false

  // Doublons probables : même date + même montant qu'un ACHAT déjà enregistré
  // (ventes et cadeaux exclus : leur montantBrut nul créerait de faux positifs)
  const existingAchats = existingItems.filter((i) => !isSale(i) && !isGift(i))
  const estDoublon = purchases.map((p) =>
    existingAchats.some((i) => i.date === p.date && Math.abs(toNum(i.montantBrut) - p.montantBrut) < 0.005)
  )
  const duplicates = estDoublon.filter((d, i) => d && !exclus.has(i)).length

  const retenus = purchases.filter((_, i) => !exclus.has(i))
  const basculer = (i) =>
    setExclus((prev) => {
      const n = new Set(prev)
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return n
    })
  const decocherDoublons = () =>
    setExclus((prev) => {
      const n = new Set(prev)
      estDoublon.forEach((d, i) => d && n.add(i))
      return n
    })

  const onFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permet de re-sélectionner le même fichier
    if (!file) return
    setFileName(file.name)
    setPdfNote(null)
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      setText(await file.text())
      return
    }
    // PDF de courtier : extraction dans le navigateur, arbitrée par
    // l'invariant qte × prix ≈ montant (voir utils/importPdfAchats.js)
    setPdfBusy(true)
    try {
      const { lirePdf } = await import('../../services/pdfStatement')
      const { items, meta } = await lirePdf(await file.arrayBuffer())
      const res = parsePdfAchats(items)
      if (!res.ok) {
        // Un PDF de courtier refusé, c'est la même matière qu'un relevé refusé :
        // la géométrie masquée suffit à en faire un cas de test.
        setPdfNote({
          erreur: res.erreur,
          rapport: () => rapportAnonyme(items, res, { source: 'achats', app: APP_VERSION, doc: meta }),
        })
        setText('')
      } else {
        setPdfNote({ nb: res.achats.length, ignorees: res.lignesIgnorees, ventes: res.ventesIgnorees, autres: res.autresIgnorees })
        setText(achatsVersCsv(res.achats))
      }
    } catch {
      setPdfNote({ erreur: 'PDF illisible (protégé ou scanné ?). Essaie l\'export CSV de ton courtier, ou copie-colle le tableau ci-dessous.' })
      setText('')
    } finally {
      setPdfBusy(false)
    }
  }

  const downloadTemplate = () =>
    downloadFile(`modele-import-${config.key}.csv`, '\ufeff' + TEMPLATE_CSV, 'text/csv;charset=utf-8')

  // Totaux sur les lignes RETENUES : décocher une ligne se voit tout de suite
  const totalBrut = retenus.reduce((s, p) => s + p.montantBrut, 0)
  const totalQte = retenus.reduce((s, p) => s + enrichPurchase(p, 0).qte, 0)
  const totalFrais = retenus.reduce((s, p) => s + p.montantBrut * p.fraisPct, 0)
  // Période couverte : rend visible d'un coup d'œil une date aberrante
  const dates = retenus.map((p) => p.date).sort()
  const periode = dates.length ? `${dates[0]} → ${dates[dates.length - 1]}` : null

  // Nombre de lignes hors achat écartées (colonne type du CSV, ou détection)
  const ventesEcartees = auto ? auto.ventesIgnorees : parsed?.ventes || 0
  const autresEcartees = auto ? auto.autresIgnorees : parsed?.autres || 0

  // Un fichier déposé dont RIEN n'est sorti : ni les en-têtes connus, ni la
  // détection générale. C'est le seul cas qui mérite un rapport — et il est
  // rattaché au nom du fichier, pour ne partir qu'une fois.
  const echecFichier = !!fileName && !pdfNote && !!parsed && purchases.length === 0
  const rapportCsv = () => rapportAnonymeCsv(text, parsed, { app: APP_VERSION })

  return (
    <Modal
      open
      title={`Importer des achats ${config.short}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button
            disabled={!retenus.length}
            onClick={() => {
              onImport(retenus)
              onClose()
            }}
          >
            Importer {retenus.length ? `${retenus.length} achat${retenus.length > 1 ? 's' : ''}` : ''}
          </Button>
        </>
      }
    >
      {/* Doc des colonnes */}
      <div className="rounded-xl bg-gray-50 dark:bg-white/5 p-3 text-xs space-y-1.5">
        <p className="font-semibold">Colonnes attendues (1ʳᵉ ligne = en-têtes, ordre libre) :</p>
        <ul className="space-y-1">
          {COLUMNS_DOC.map((c) => (
            <li key={c.name} className="flex gap-2">
              <code className="font-bold shrink-0">{c.name}</code>
              <span
                className={`shrink-0 font-semibold ${
                  c.required === true ? 'text-red-500' : c.required ? 'text-amber-500' : 'text-gray-500 dark:text-zinc-400'
                }`}
              >
                {c.required === true ? 'obligatoire' : c.required ? `obligatoire ${c.required}` : 'optionnel'}
              </span>
              <span className="text-gray-500 dark:text-zinc-400">— {c.desc}</span>
            </li>
          ))}
        </ul>
        <p className="text-gray-500 dark:text-zinc-400">
          Séparateurs acceptés : <code>;</code> <code>,</code> ou tabulation. Nombres français OK
          (« 1 234,56 »). Depuis Excel : enregistre en CSV, ou copie-colle directement tes cellules
          ci-dessous.
        </p>
        <p className="text-gray-500 dark:text-zinc-400">
          🔎 <span className="font-semibold">Ton fichier n'a pas ces colonnes ?</span> Dépose-le
          quand même (CSV ou PDF, ex. Boursorama) : l'app détecte les vraies lignes d'achat — celles
          où quantité × prix = montant — et écarte ventes, dépôts et dividendes en te le disant. Tu
          vérifies et décoches ce que tu veux avant d'importer. Tout est lu sur ton appareil ; rien
          n'est envoyé, sauf — si tu l'acceptes — la structure anonymisée d'un fichier
          <span className="font-semibold"> refusé</span>, pour que l'app apprenne à le lire.
        </p>
        <button onClick={downloadTemplate} className="inline-flex items-center gap-1 text-blue-500 font-semibold">
          <Download size={13} /> Télécharger le modèle CSV
        </button>
      </div>

      {/* Sources */}
      <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-gray-300 dark:border-white/15 cursor-pointer text-sm font-semibold text-gray-600 dark:text-zinc-300 hover:border-blue-500">
        <FileUp size={16} />
        {pdfBusy ? 'Lecture du PDF…' : fileName || 'Choisir un fichier CSV ou PDF…'}
        <input type="file" accept=".csv,.tsv,.txt,.pdf" className="hidden" onChange={onFile} />
      </label>

      {/* Résultat de la lecture PDF : dire ce qui a été lu ET ce qui a été écarté */}
      {pdfNote?.erreur && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-500">
          ⚠ {pdfNote.erreur}
          <RapportEchec rapport={pdfNote.rapport} fichier="rapport-achats.json" />
        </div>
      )}
      {pdfNote && !pdfNote.erreur && (
        <div className="rounded-xl bg-blue-500/10 border border-blue-500/30 p-3 text-xs text-blue-600 dark:text-blue-400">
          📄 PDF lu : {pdfNote.nb} achat{pdfNote.nb > 1 ? 's' : ''} détecté{pdfNote.nb > 1 ? 's' : ''}
          {pdfNote.ventes > 0 && <> · {pdfNote.ventes} vente{pdfNote.ventes > 1 ? 's' : ''} écartée{pdfNote.ventes > 1 ? 's' : ''} (à saisir à la main)</>}
          {pdfNote.autres > 0 && <> · {pdfNote.autres} opération{pdfNote.autres > 1 ? 's' : ''} hors achat écartée{pdfNote.autres > 1 ? 's' : ''}</>}
          {pdfNote.ignorees > 0 && <> · {pdfNote.ignorees} ligne{pdfNote.ignorees > 1 ? 's' : ''} illisible{pdfNote.ignorees > 1 ? 's' : ''}</>}
          . Le résultat est dans la zone de texte ci-dessous : vérifie et corrige avant d'importer.
        </div>
      )}
      <textarea
        value={text}
        onChange={(e) => { setText(e.target.value); setFileName(null); setPdfNote(null) }}
        rows={5}
        placeholder={'…ou colle ici depuis Excel / Numbers :\ndate;plateforme;montant;prix;frais\n2026-08-01;Deblock;50;3200,50;0,49'}
        className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-white/10 bg-white dark:bg-white/5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/50"
      />

      {/* Unité de la colonne frais — le total affiché permet de vérifier le bon choix */}
      {hasFraisCol && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 dark:bg-white/5 px-3 py-2">
          <span className="text-xs font-medium text-gray-600 dark:text-zinc-300">
            Ta colonne « frais » est en :
          </span>
          <SegmentedToggle
            taille="compact"
            value={fraisMode}
            onChange={setFraisMode}
            options={[
              { value: 'pct', label: '% du montant' },
              { value: 'eur', label: '€' },
            ]}
          />
        </div>
      )}

      {/* Fichier déposé, rien de reconnu : dire QUOI manque, et faire de ce
          refus un cas de test. On ne le propose que pour un FICHIER — un
          copier-coller en cours de frappe passe forcément par des états
          illisibles, qui n'apprendraient rien. */}
      {echecFichier && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-500">
          <p className="font-bold">⚠ Aucun achat reconnu dans ce fichier.</p>
          <ul className="mt-1.5 space-y-0.5">
            {diagnostiquerImport(text, parsed).map((p, k) => (
              <li key={k} className={p.ok ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                {p.ok ? '✅' : '❌'} {p.libelle}
              </li>
            ))}
          </ul>
          <RapportEchec
            key={fileName}
            rapport={rapportCsv}
            fichier="rapport-import.json"
            explication="Il contient la ligne d'en-têtes de ton fichier (des noms de colonnes) et quelques lignes de données dont les nombres et les dates sont conservés. Les adresses de portefeuille, les identifiants et les références sont remplacés par des X."
          />
        </div>
      )}

      {/* Aperçu + erreurs */}
      {parsed && (
        <div className="space-y-2">
          {auto && (
            <div className="rounded-xl bg-blue-500/10 border border-blue-500/30 p-3 text-xs text-blue-600 dark:text-blue-400">
              🔎 En-têtes non reconnus → détection automatique : sur chaque ligne datée, l'app a
              cherché le triplet <span className="font-semibold">quantité × prix = montant</span>.
              {auto.lignesIgnorees > 0 && (
                <> {auto.lignesIgnorees} ligne{auto.lignesIgnorees > 1 ? 's' : ''} illisible{auto.lignesIgnorees > 1 ? 's' : ''} écartée{auto.lignesIgnorees > 1 ? 's' : ''}.</>
              )}{' '}
              Vérifie l'aperçu ligne par ligne avant d'importer.
            </div>
          )}
          {(ventesEcartees > 0 || autresEcartees > 0) && (
            <div className="rounded-xl bg-gray-100 dark:bg-white/5 p-3 text-xs text-gray-600 dark:text-zinc-300">
              🚫 Écarté automatiquement (pas des achats) :
              {ventesEcartees > 0 && <> {ventesEcartees} vente{ventesEcartees > 1 ? 's' : ''} — à saisir à la main pour garder ton PRU juste</>}
              {ventesEcartees > 0 && autresEcartees > 0 && ' ·'}
              {autresEcartees > 0 && <> {autresEcartees} opération{autresEcartees > 1 ? 's' : ''} (dépôt, retrait, dividende…)</>}
            </div>
          )}
          {parsed.errors.length > 0 && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-500 space-y-0.5 max-h-28 overflow-y-auto">
              <p className="font-bold">
                ⚠ {parsed.errors.length} ligne{parsed.errors.length > 1 ? 's' : ''} NON importée
                {parsed.errors.length > 1 ? 's' : ''} :
              </p>
              {parsed.errors.map((e, i) => (
                <p key={i}>{e}</p>
              ))}
            </div>
          )}
          {duplicates > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-600 dark:text-amber-400 space-y-1">
              <p>
                ⚠ {duplicates} ligne{duplicates > 1 ? 's' : ''} identique{duplicates > 1 ? 's' : ''} à des achats
                déjà enregistrés (même date, même montant) — repérée{duplicates > 1 ? 's' : ''} « doublon ? »
                ci-dessous.
              </p>
              <button onClick={decocherDoublons} className="font-bold underline">
                Décocher ces doublons
              </button>
            </div>
          )}
          {purchases.length > 0 && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs">
              <p className="font-semibold text-emerald-600 dark:text-emerald-400 mb-1">
                ✓ {retenus.length}/{purchases.length} achat{purchases.length > 1 ? 's' : ''} sélectionné
                {retenus.length > 1 ? 's' : ''} — {formatEUR(totalBrut, 2)} · ≈{' '}
                {formatQty(totalQte, config.qtyDecimals)} {config.unit}
                {hasFraisCol && <> · frais totaux {formatEUR(totalFrais, 2)}</>}
                {periode && <> · période {periode}</>}
              </p>
              <p className="text-gray-500 dark:text-zinc-400 mb-1.5">
                Décoche les lignes à ne pas importer.
              </p>
              <div className="max-h-44 overflow-y-auto space-y-0.5 tabular">
                {purchases.slice(0, 200).map((p, i) => (
                  <label
                    key={i}
                    className={`flex items-start gap-2 cursor-pointer rounded px-1 -mx-1 hover:bg-black/5 dark:hover:bg-white/5 ${
                      exclus.has(i) ? 'opacity-40 line-through' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={!exclus.has(i)}
                      onChange={() => basculer(i)}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <span className="text-gray-600 dark:text-zinc-300">
                      {p.type === 'don' ? (
                        <>
                          {p.date} · {p.plateforme} · 🎁 {formatQty(p.qte, config.qtyDecimals)} {config.unit}
                        </>
                      ) : (
                        <>
                          {p.date} · {p.plateforme} · {formatEUR(p.montantBrut, 2)} @ {formatEUR(p.prixAchat, 2)}
                          {p.fraisPct > 0 && <> · frais {formatPct(p.fraisPct, { dec: 2 })}</>}
                        </>
                      )}
                      {estDoublon[i] && (
                        <span className="ml-1 font-bold text-amber-600 dark:text-amber-400">doublon ?</span>
                      )}
                    </span>
                  </label>
                ))}
                {purchases.length > 200 && (
                  <p>… et {purchases.length - 200} autres (toutes importées sauf décochées ci-dessus)</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
