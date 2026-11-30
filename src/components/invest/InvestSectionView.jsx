// Vue complète d'une section d'investissement (Bourse, ETH ou BTC) :
// en-tête PRU/quantité, carte cours, 4 KPI, journal groupé, tranches de prix.
import { useEffect, useState } from 'react'
import { FileUp, Plus } from 'lucide-react'
import PageHelp from '../help/PageHelp'
import StatCard from '../ui/StatCard'
import ConfirmDialog from '../ui/ConfirmDialog'
import { Button } from '../ui/Form'
import BucketChart from './BucketChart'
import CoursCard from './CoursCard'
import ImportModal from './ImportModal'
import { consumeIntent } from '../FeatureTour'
import PurchaseForm from './PurchaseForm'
import PurchaseJournal from './PurchaseJournal'
import SupportIcon from './SupportIcon'
import { useInvestSection } from '../../hooks/useInvestSection'
import { usePrices } from '../../hooks/usePrices'
import { useData } from '../../contexts/DataContext'
import { useToast } from '../../contexts/ToastContext'
import { formatDate, formatEUR, formatEURSigned, formatQty } from '../../utils/format'

// Ratio stocké → % saisissable sans artefact flottant (0.0049 → "0,49")
const pctStr = (v) => String(Math.round(v * 10000) / 100)

export default function InvestSectionView({ sectionKey }) {
  const { config, section, agg, addPurchase, addPurchases, updatePurchase, removePurchase, clearPurchases, setCours } =
    useInvestSection(sectionKey)
  const prices = usePrices()
  const { data } = useData()
  const comptes = data?.comptes || []
  const toast = useToast()
  const [editing, setEditing] = useState(null) // false=fermé, null=fermé, objet=édition, 'new'=ajout
  const [importing, setImporting] = useState(false)
  // « M'y emmener » du tour des fonctions : ouvrir l'import en arrivant
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intention « M'y emmener » consommée une fois au montage
    if (consumeIntent('import-achats')) setImporting(true)
  }, [])
  const [deleting, setDeleting] = useState(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [refreshingOne, setRefreshingOne] = useState(false)

  const refresh = async () => {
    setRefreshingOne(true)
    // Le hook écrit le cours reçu, sauf s'il est coté avant le cours connu
    const quote = await prices.refreshOne(sectionKey)
    setRefreshingOne(false)
    if (quote != null) toast('Cours mis à jour', 'success')
  }

  // action.compteId : compte à débiter (achat) / créditer (vente) pour garder
  // les liquidités synchronisées — dans la même écriture que l'opération.
  const save = (item, action) => {
    const label = item.type === 'vente' ? 'Vente' : item.type === 'don' ? 'Cadeau' : 'Achat'
    const e = item.type === 'vente' ? 'e' : ''
    if (item.id) {
      updatePurchase(item)
      toast(`${label} modifié${e}`, 'success')
      return
    }
    const compte = action?.compteId ? comptes.find((c) => c.id === action.compteId) : null
    // L'opération et le mouvement du compte : une seule écriture
    const delta = addPurchase(item, { compteId: compte?.id || null })
    if (compte) {
      toast(`${label} ajouté${e} · ${compte.nom} : ${formatEURSigned(delta)}`, 'success')
    } else {
      toast(`${label} ajouté${e}`, 'success')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold flex items-center gap-2">
            <SupportIcon type={config.kind} symbole={config.symbol} emoji={config.emoji} size={22} />
            {config.title}
          </h2>
          <p className="text-sm text-gray-500 dark:text-zinc-400 tabular">
            PRU {formatEUR(agg.pru, 2)} · {formatQty(agg.qte, config.qtyDecimals)} {config.unit}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="soft" onClick={() => setImporting(true)} title="Importer un CSV ou un PDF">
            <FileUp size={16} /> Import
          </Button>
          <Button onClick={() => setEditing('new')}>
            <Plus size={16} /> Opération
          </Button>
        </div>
      </div>

      <CoursCard
        config={config}
        cours={section.cours}
        coursAt={section.coursAt}
        onCoursChange={setCours}
        onRefresh={refresh}
        refreshing={refreshingOne}
        lastRefresh={prices.lastRefresh}
        agg={agg}
      />

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Investi brut" value={formatEUR(agg.investiBrut, 2)} />
        <StatCard label="Frais cumulés" value={formatEUR(agg.frais, 2)} />
        <StatCard label="Investi net" value={formatEUR(agg.investiNet, 2)} />
        <StatCard label={`Quantité (${config.unit})`} value={formatQty(agg.qte, config.qtyDecimals)} />
      </div>

      {/* Visible dès qu'une vente existe : réalisé + encaissé */}
      {agg.nbVentes > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="PnL réalisé"
            value={formatEUR(agg.pnlRealise, 2)}
            sub={`${agg.nbVentes} vente${agg.nbVentes > 1 ? 's' : ''}`}
            subClass={agg.pnlRealise >= 0 ? 'text-emerald-500' : 'text-red-500'}
          />
          <StatCard label="Encaissé (net)" value={formatEUR(agg.encaisse, 2)} />
        </div>
      )}

      <PurchaseJournal
        config={config}
        rows={agg.rows}
        onEdit={(r) => {
          // Item BRUT du document : un achat importé peut porter une quantité
          // exacte (celle du courtier) qu'il ne faut pas perdre en éditant
          const raw = (section.items || []).find((i) => i.id === r.id)
          setEditing(
            r.type === 'vente'
              ? {
                  id: r.id,
                  type: 'vente',
                  date: r.date,
                  plateforme: r.plateforme,
                  qte: String(r.qte),
                  prixVente: String(r.prixVente),
                  fraisPct: r.fraisPct ? pctStr(r.fraisPct) : '',
                }
              : r.type === 'don'
                ? {
                    id: r.id,
                    type: 'don',
                    date: r.date,
                    plateforme: r.plateforme,
                    qte: String(r.qte),
                  }
                : {
                    id: r.id,
                    type: 'achat',
                    date: r.date,
                    plateforme: r.plateforme,
                    montantBrut: String(r.montantBrut),
                    prixAchat: String(r.prixAchat),
                    fraisPct: r.fraisPct ? pctStr(r.fraisPct) : '',
                    qte: raw?.qte != null && raw.qte !== '' ? String(raw.qte) : '',
                  }
          )
        }}
        onDelete={(r) => setDeleting(r)}
        onClearAll={() => setConfirmClear(true)}
      />

      <BucketChart config={config} rows={agg.rows} />

      <PageHelp page="invest" />

      {importing && (
        <ImportModal
          config={config}
          existingItems={section.items || []}
          onImport={(purchases) => {
            addPurchases(purchases)
            toast(`${purchases.length} opération${purchases.length > 1 ? 's' : ''} importée${purchases.length > 1 ? 's' : ''}`, 'success')
          }}
          onClose={() => setImporting(false)}
        />
      )}
      {editing && (
        <PurchaseForm
          config={config}
          initial={editing === 'new' ? null : editing}
          pru={agg.pru}
          qteDetenue={agg.qte}
          cours={agg.cours}
          comptes={comptes}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={confirmClear}
        title={`⚠️ Vider le journal ${config.short}`}
        message={`Supprimer les ${agg.nb} opérations du journal ${config.short} ? Utile pour refaire un import propre. Pense à exporter tes données (Paramètres) avant si tu veux une sauvegarde.`}
        confirmLabel="Tout supprimer"
        confirmWord="SUPPRIMER"
        onConfirm={() => {
          clearPurchases()
          toast(`Journal ${config.short} vidé`)
        }}
        onClose={() => setConfirmClear(false)}
      />
      <ConfirmDialog
        open={!!deleting}
        title={
          deleting?.type === 'vente' ? 'Supprimer la vente'
          : deleting?.type === 'don' ? 'Supprimer le cadeau'
          : "Supprimer l'achat"
        }
        message={
          deleting?.type === 'don'
            ? `Supprimer le cadeau du ${formatDate(deleting?.date)} (${formatQty(deleting?.qte, config.qtyDecimals)} ${config.unit}) ?`
            : `Supprimer ${deleting?.type === 'vente' ? 'la vente' : "l'achat"} du ${formatDate(deleting?.date)} (${formatEUR(deleting?.montantBrut, 2)}) ?`
        }
        confirmLabel="Supprimer"
        onConfirm={() => {
          removePurchase(deleting.id)
          toast(
            deleting.type === 'vente' ? 'Vente supprimée'
            : deleting.type === 'don' ? 'Cadeau supprimé'
            : 'Achat supprimé'
          )
        }}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}
