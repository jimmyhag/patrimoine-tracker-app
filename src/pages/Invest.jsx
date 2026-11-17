// 📈 Investissements — tous les supports : les 3 historiques (S&P 500, ETH,
// BTC) + ceux que l'utilisateur ajoute (n'importe quelle crypto, action ou ETF).
//
// DEUX NIVEAUX, et non une barre d'onglets :
//   1. la GRILLE — le portefeuille, valeur et performance de chaque support
//      visibles sans rien ouvrir (SupportGrid) ;
//   2. le DÉTAIL — cours, journal, graphes, import (InvestSectionView), avec
//      glissement latéral et flèches pour enchaîner les supports.
//
// La barre de pastilles qui précédait débordait de l'écran dès le cinquième
// support : il fallait la faire glisser de côté pour atteindre « Ajouter », et
// connaître la valeur d'un support imposait de l'ouvrir. Une barre d'onglets
// répond à « lequel j'ouvre ? », jamais à « où j'en suis ? ».
import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import { consumeIntent } from '../components/FeatureTour'
import InvestSectionView from '../components/invest/InvestSectionView'
import PageHelp from '../components/help/PageHelp'
import SupportGrid from '../components/invest/SupportGrid'
import SupportSearch, { TYPES } from '../components/invest/SupportSearch'
import Card from '../components/ui/Card'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import EmptyState from '../components/ui/EmptyState'
import Modal from '../components/ui/Modal'
import { Button, Field, Input } from '../components/ui/Form'
import { useInvestments } from '../hooks/useInvestments'
import { useData } from '../contexts/DataContext'
import { sectionsPresentes } from '../utils/investSections'
import { aggregatePurchases } from '../utils/calculations'
import { STYLE_GLISSEMENT, useGlissement } from '../hooks/useGlissement'
import { useToast } from '../contexts/ToastContext'
import { CUSTOM_PREFIX, customSectionConfig } from '../utils/constants'
import { nomCourt } from '../utils/nomSupport'
import IconButton from '../components/ui/IconButton'
import SegmentedToggle from '../components/ui/SegmentedToggle'

// L'onglet s'ouvre sur la bonne section selon le hash (#bourse et #crypto
// restent des alias valides — vieux liens, tour des fonctions, habitudes)
// Les alias #bourse / #crypto (vieux liens, tour des fonctions) ciblent la
// section correspondante SI elle existe ; sinon la page prend le premier support.
const initialKey = () => {
  const h = window.location.hash.replace('#', '')
  if (h === 'crypto') return 'cryptoEth'
  if (h === 'bourse') return 'bourse'
  return null
}

// Formulaire d'ajout : recherche par nom (composant partagé avec le guide),
// avec repli sur la saisie manuelle pour qui connaît déjà son symbole/ticker.
function InvestmentForm({ initial, onSave, onClose }) {
  const [form, setForm] = useState(initial || { nom: '', type: 'crypto', symbole: '', ticker: '', cours: null })
  const [manuel, setManuel] = useState(!!initial) // édition : champs directs
  const [support, setSupport] = useState(null)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const crypto = form.type === 'crypto'

  const choisir = (s) => {
    setSupport(s)
    if (s) setForm({ nom: s.nom, type: s.type, symbole: s.symbole, ticker: s.ticker, cours: s.cours })
  }

  const submit = (e) => {
    e.preventDefault()
    if (!form.nom.trim()) return
    onSave({
      nom: form.nom.trim(),
      type: form.type,
      symbole: crypto ? (form.symbole || '').trim().toUpperCase() : '',
      ticker: crypto ? '' : (form.ticker || '').trim().toUpperCase(),
      // Cours vérifié pendant la recherche : autant démarrer juste
      ...(form.cours > 0 ? { cours: form.cours } : {}),
    })
    onClose()
  }

  return (
    <Modal
      open
      title={initial ? 'Modifier le support' : 'Nouveau support'}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="investment-form" disabled={!form.nom.trim()}>
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="investment-form" onSubmit={submit} className="space-y-4">
        {!manuel && (
          <>
            <SupportSearch choisi={support} onChoose={choisir} autoFocus />
            <button
              type="button"
              onClick={() => setManuel(true)}
              className="text-xs text-gray-500 dark:text-zinc-400 underline underline-offset-2 hover:text-blue-500"
            >
              Saisie manuelle (je connais déjà le symbole/ticker)
            </button>
          </>
        )}

        {manuel && (
          <>
            <div>
              <span className="block text-xs font-medium text-gray-500 dark:text-zinc-400 mb-1.5">Type</span>
              <SegmentedToggle value={form.type} onChange={(v) => set('type', v)} options={TYPES} />
            </div>
            <Field label="Nom" hint="Comme tu veux le voir dans l'app">
              <Input
                value={form.nom}
                onChange={(e) => set('nom', e.target.value)}
                placeholder={crypto ? 'Solana' : form.type === 'etf' ? 'MSCI World' : 'Apple'}
                required
                autoFocus
              />
            </Field>
            {crypto ? (
              <Field label="Symbole (optionnel)" hint="Symbole Coinbase (SOL, DOGE…) → cours automatique — vide : cours à la main">
                <Input value={form.symbole || ''} onChange={(e) => set('symbole', e.target.value)} placeholder="SOL" />
              </Field>
            ) : (
              <Field label="Ticker (optionnel)" hint="Ticker Yahoo (AAPL, MC.PA, CW8.PA…) → cours automatique si possible — vide : cours à la main">
                <Input value={form.ticker || ''} onChange={(e) => set('ticker', e.target.value)} placeholder={form.type === 'etf' ? 'CW8.PA' : 'AAPL'} />
              </Field>
            )}
            {!initial && (
              <button
                type="button"
                onClick={() => { setManuel(false); setSupport(null) }}
                className="text-xs text-gray-500 dark:text-zinc-400 underline underline-offset-2 hover:text-blue-500"
              >
                ← Revenir à la recherche par nom
              </button>
            )}
          </>
        )}
      </form>
    </Modal>
  )
}

export default function Invest() {
  const { investissements, addInvestment, updateInvestment, removeInvestment } = useInvestments()
  const { data } = useData()
  const toast = useToast()
  // null = la grille (le portefeuille). Une clé = le détail de ce support.
  // Deux niveaux plutôt qu'une barre d'onglets : voir SupportGrid.
  const [selected, setSelected] = useState(initialKey)
  const [adding, setAdding] = useState(false)
  const [editingInv, setEditingInv] = useState(null)
  const [deletingInv, setDeletingInv] = useState(null)

  // Arrivée depuis le plan de démarrage (« Ajouter ces supports ») : le
  // formulaire s'ouvre tout de suite, sinon on retombe sur une page vide où
  // il faut recommencer à chercher le bouton.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intention « M'y emmener » consommée une fois au montage
    if (consumeIntent('ajouter-support')) setAdding(true)
  }, [])

  // Aucun support imposé : on n'affiche QUE ce que l'utilisateur possède.
  // Les 3 sections historiques (S&P 500, ETH, BTC) n'apparaissent donc que si
  // elles contiennent des opérations — vrai pour les comptes existants, faux
  // pour un nouveau venu, qui ajoute lui-même ses supports.
  // Chaque support porte son identité : le logo de la crypto, l'emoji du type
  // pour la bourse (voir SupportIcon).
  const LEGACY_LABELS = {
    bourse: { nom: 'S&P 500', emoji: '📈' },
    cryptoEth: { nom: 'ETH', emoji: 'Ξ', type: 'crypto', symbole: 'ETH' },
    cryptoBtc: { nom: 'BTC', emoji: '₿', type: 'crypto', symbole: 'BTC' },
  }
  // Valeur et performance de chaque support : c'est ce que la grille affiche
  // sans qu'on ait à ouvrir quoi que ce soit.
  const chiffres = (items, cours) => {
    const a = aggregatePurchases(items || [], cours || 0)
    return { valeur: a.valeur, pnl: a.pnlNet, pnlPct: a.pnlPct, nbOperations: a.nb }
  }
  const supports = sectionsPresentes(data)
    .map((key) => ({
      key,
      poche: key === 'bourse' ? 'bourse' : key,
      ...LEGACY_LABELS[key],
      ...chiffres(data?.[key]?.items, data?.[key]?.cours),
    }))
    .concat(
      investissements.map((inv) => {
        const c = customSectionConfig(inv)
        // `c.short` et pas `inv.nom` : les annuaires rendent le nom légal
        // complet (« BNP Paribas Easy S&P 500 hedgé (ESEH) »), qui n'entre
        // ni dans une carte ni dans une pastille.
        return {
          key: c.key,
          nom: c.short,
          nomComplet: inv.nom,
          emoji: c.emoji,
          type: inv.type,
          symbole: inv.symbole,
          poche: c.poche,
          inv,
          ...chiffres(inv.items, inv.cours),
        }
      })
    )

  const index = supports.findIndex((c) => c.key === selected)
  const current = index >= 0 ? supports[index] : null
  // Passer au support suivant / précédent, en boucle : arrivé au dernier, on
  // revient au premier plutôt que de buter dans le vide.
  const aller = (pas) => {
    if (supports.length < 2 || index < 0) return
    setSelected(supports[(index + pas + supports.length) % supports.length].key)
  }
  const glissement = useGlissement(aller)

  const saveInvestment = (values) => {
    if (editingInv) {
      updateInvestment(editingInv.id, values)
      toast('Support modifié', 'success')
    } else {
      const id = addInvestment(values)
      setSelected(CUSTOM_PREFIX + id)
      toast(`${nomCourt(values.nom, { type: values.type })} ajouté — saisis ou importe tes opérations`, 'success')
    }
  }

  return (
    <div className="space-y-4">
      {/* NIVEAU 1 — le portefeuille. On n'y arrive pas par défaut si un support
          était déjà ouvert (lien du tour des fonctions, hash #bourse). */}
      {!current && supports.length > 0 && (
        <>
          <div>
            <h2 className="text-xl font-extrabold">📈 Mes placements</h2>
            <p className="text-sm text-gray-500 dark:text-zinc-400">
              Touche un support pour voir le détail et saisir tes opérations
            </p>
          </div>
          <PageHelp page="invest" />
          <SupportGrid supports={supports} onOuvrir={setSelected} onAjouter={() => setAdding(true)} />
        </>
      )}

      {/* Aucun support : on n'impose rien, on explique et on invite à ajouter */}
      {supports.length === 0 && (
        <Card>
          <EmptyState
            emoji="📈"
            title="Aucun placement pour l'instant"
            message={
              "C'est ici que tu suis ce que tu possèdes : actions, ETF, crypto… Ajoute ce que tu as vraiment — " +
              "tape simplement son nom (« Apple », « MSCI World », « Solana »), l'app retrouve son cours et le " +
              "suivra toute seule. Tu n'as encore rien acheté ? Rien à faire ici : le Conseiller de l'accueil te " +
              'dira quand et combien, une fois ton argent de secours en place.'
            }
            action={
              <Button onClick={() => setAdding(true)}>
                <Plus size={16} /> Ajouter un placement
              </Button>
            }
          />
        </Card>
      )}

      {/* NIVEAU 2 — le détail d'un support. Le glissement latéral enchaîne les
          supports sans repasser par la grille ; les flèches font la même chose
          au doigt près, et sur ordinateur où l'on ne glisse pas. */}
      {current && (
        <div ref={glissement} style={STYLE_GLISSEMENT}>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelected(null)}
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-sm font-semibold text-gray-600 dark:text-zinc-300 hover:bg-gray-200 dark:hover:bg-white/10 transition"
              aria-label="Revenir à mes placements"
            >
              <ChevronLeft size={18} /> Placements
            </button>
            <span className="flex-1" />
            {supports.length > 1 && (
              <span className="flex items-center gap-1">
                <IconButton ton="neutre" label="Support précédent" onClick={() => aller(-1)}>
                  <ChevronLeft size={16} />
                </IconButton>
                <span className="text-xs text-gray-500 dark:text-zinc-400 tabular px-1">
                  {index + 1}/{supports.length}
                </span>
                <IconButton ton="neutre" label="Support suivant" onClick={() => aller(1)}>
                  <ChevronRight size={16} />
                </IconButton>
              </span>
            )}
          </div>

          {/* Support ajouté : renommer / supprimer */}
          {current.inv && (
            <div className="flex items-center justify-between gap-3 px-4 py-2 mt-2 rounded-xl bg-gray-100 dark:bg-white/5 text-xs text-gray-500 dark:text-zinc-400">
              {/* La seule ligne où le nom complet a de la place : c'est ici qu'on
                  vérifie qu'on suit bien le bon fonds, une fois la carte et le
                  titre raccourcis. */}
              <span className="min-w-0">
                {current.nomComplet && current.nomComplet !== current.nom ? current.nomComplet : 'Support ajouté par toi'}
                {current.inv.symbole && <> · symbole {current.inv.symbole}</>}
                {current.inv.ticker && <> · ticker {current.inv.ticker}</>}
              </span>
              <span className="flex gap-1 shrink-0">
                <IconButton ton="neutre" label="Modifier le support" onClick={() => setEditingInv(current.inv)}>
                  <Pencil size={14} />
                </IconButton>
                <IconButton ton="danger" label="Supprimer le support" onClick={() => setDeletingInv(current.inv)}>
                  <Trash2 size={14} />
                </IconButton>
              </span>
            </div>
          )}

          <div className="mt-4 space-y-4">
            <InvestSectionView key={current.key} sectionKey={current.key} />
          </div>
        </div>
      )}

      {(adding || editingInv) && (
        <InvestmentForm
          initial={editingInv ? { nom: editingInv.nom, type: editingInv.type, symbole: editingInv.symbole || '', ticker: editingInv.ticker || '' } : null}
          onSave={saveInvestment}
          onClose={() => { setAdding(false); setEditingInv(null) }}
        />
      )}
      <ConfirmDialog
        open={!!deletingInv}
        title={`⚠️ Supprimer ${deletingInv?.nom}`}
        message={`Supprimer le support « ${deletingInv?.nom} » et ses ${deletingInv?.items?.length || 0} opérations ? Sa valeur sortira de ton patrimoine. Pense à exporter tes données (Paramètres) avant si tu veux une sauvegarde.`}
        confirmLabel="Supprimer"
        confirmWord={deletingInv?.items?.length ? 'SUPPRIMER' : null}
        onConfirm={() => {
          removeInvestment(deletingInv.id)
          setSelected('bourse')
          toast(`${deletingInv.nom} supprimé`)
        }}
        onClose={() => setDeletingInv(null)}
      />
    </div>
  )
}
