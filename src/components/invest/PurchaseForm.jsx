// Formulaire d'opération (achat ou vente).
//
// ACHAT : DEUX CHAMPS, ET ON CHOISIT LESQUELS. Le montant et la quantité sont
// liés par le prix — en saisir un suffit, l'autre se calcule. Un troisième
// champ « facultatif » n'apportait que du doute (« dois-je le remplir ? ») ;
// un sélecteur Montant / Quantité pose la question une fois, clairement.
//
// Quand c'est la QUANTITÉ qui est saisie, elle fait foi et les frais s'en
// déduisent (utils/achatSaisi.js) : c'est ce qui rend impossible l'erreur du
// « 1 » tapé pour un euro dans un champ réglé sur les pourcents, qui retirait
// un dixième de titre sans rien signaler.
// Vente : brut = qté × prix de vente ; PnL réalisé estimé vs PRU actuel.
// Frais saisissables en % ou en € (stockés en ratio fraisPct, comme le schéma v1).
import { useState } from 'react'
import Modal from '../ui/Modal'
import { Button, Field, Input, NumberInput, Select } from '../ui/Form'
import { formatEUR, formatQty, toNum, todayISO } from '../../utils/format'
import { resoudreAchat } from '../../utils/achatSaisi'
import SegmentedToggle from '../ui/SegmentedToggle'

// Dernier compte débité/crédité choisi (ou 'none'), mémorisé entre deux saisies
const DEBIT_KEY = 'pt:lastDebitCompte'

export default function PurchaseForm({ config, initial, pru = 0, qteDetenue = null, cours = 0, comptes = [], onSave, onClose }) {
  const [form, setForm] = useState(
    initial || {
      type: 'achat',
      date: todayISO(),
      plateforme: config.platforms[0],
      montantBrut: '',
      // ⏱ Le prix du jour est DÉJÀ connu de l'app — le laisser vide obligeait à
      // aller le chercher ailleurs pour le recopier, alors qu'un achat noté
      // aujourd'hui se fait au cours d'aujourd'hui. Pré-rempli et modifiable :
      // celui qui a payé un autre prix le corrige, les autres ne tapent rien.
      prixAchat: cours > 0 ? String(cours) : '',
      qte: '',
      prixVente: '',
      fraisPct: '', // saisi en % (0,49), stocké en décimal (0.0049)
    }
  )
  // Mode de saisie des frais : pourcentage ou montant en euros
  const [fraisMode, setFraisMode] = useState('pct')
  // Ce qu'on saisit pour un achat : le montant débité, ou la quantité reçue.
  // Le montant reste le défaut — il a deux décimales là où une quantité en a
  // sept, et se recopie donc bien plus sûrement au pouce.
  const [saisieAchat, setSaisieAchat] = useState(() => (initial?.qte > 0 ? 'qte' : 'montant'))
  // Compte à débiter (achat) / créditer (vente) — 'none' = ne pas toucher
  const [compteId, setCompteId] = useState(() => {
    const saved = localStorage.getItem(DEBIT_KEY)
    if (saved === 'none') return 'none'
    if (saved && comptes.some((c) => c.id === saved)) return saved
    return comptes.find((c) => c.type === 'Courant')?.id || comptes[0]?.id || 'none'
  })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const isSale = form.type === 'vente'
  const isGift = form.type === 'don'
  const editing = !!initial?.id // le type d'une opération existante n'est pas modifiable

  const prix = toNum(isSale ? form.prixVente : form.prixAchat)
  const qteSaisie = toNum(form.qte)
  const parQuantite = !isSale && !isGift && saisieAchat === 'qte'
  // Brut : saisi, ou reconstitué (qté × prix + frais) quand on saisit la
  // quantité. Dérivé pour une vente, nul pour un cadeau.
  // En mode quantité, les frais sont forcément un MONTANT : un pourcentage
  // s'appliquerait au brut, qu'on est justement en train de reconstituer.
  const uniteFrais = parQuantite ? 'eur' : fraisMode
  const fraisSaisisEur = parQuantite ? toNum(form.fraisPct) : 0
  const brut = isGift
    ? 0
    : isSale
      ? qteSaisie * prix
      : parQuantite
        ? qteSaisie * prix + fraisSaisisEur
        : toNum(form.montantBrut)
  // Achat au montant : la quantité se déduit des frais. Achat à la quantité :
  // elle fait foi et ce sont les frais qui s'en déduisent.
  const achat = resoudreAchat({ brut, prix, qte: parQuantite ? form.qte : '', frais: form.fraisPct, unite: uniteFrais })
  // Vente et cadeau gardent leur calcul : la quantité y est toujours saisie.
  const fraisRatio =
    isSale || isGift
      ? fraisMode === 'eur'
        ? brut > 0
          ? Math.min(1, toNum(form.fraisPct) / brut)
          : 0
        : toNum(form.fraisPct) / 100
      : achat.fraisRatio
  const fraisEur = isSale || isGift ? brut * fraisRatio : achat.fraisEur
  const net = brut - fraisEur
  const qte = isSale || isGift ? qteSaisie : achat.qte
  // Quantité imposée par la saisie : les frais deviennent une conséquence
  const qteImposee = parQuantite && achat.source === 'qte'
  const pnlEstime = isSale && pru > 0 ? net - qteSaisie * pru : null

  // Mouvement de trésorerie : l'achat sort le brut du compte, la vente y rentre le net
  const debitActif = !editing && !isGift && compteId !== 'none'
  const compte = debitActif ? comptes.find((c) => c.id === compteId) : null
  const mouvement = isSale ? net : -brut
  const soldeApres = compte ? toNum(compte.solde) + mouvement : null

  const switchMode = (mode) => {
    if (mode === fraisMode) return
    // convertit la valeur affichée pour garder les mêmes frais
    const v = toNum(form.fraisPct)
    if (v > 0 && brut > 0) {
      set('fraisPct', mode === 'eur' ? String(Math.round(brut * (v / 100) * 100) / 100) : String(Math.round((v / brut) * 10000) / 100))
    }
    setFraisMode(mode)
  }

  const submit = (e) => {
    e.preventDefault()
    if (!form.date) return
    // Mémorise le choix de compte pour la prochaine saisie
    if (!editing && !isGift) localStorage.setItem(DEBIT_KEY, compteId)
    const action = compte ? { compteId: compte.id } : null
    if (isGift) {
      if (qteSaisie <= 0) return
      onSave({
        ...(initial?.id ? { id: initial.id } : {}),
        type: 'don',
        date: form.date,
        plateforme: form.plateforme,
        montantBrut: 0,
        prixAchat: 0,
        fraisPct: 0,
        qte: qteSaisie,
      }, null)
    } else if (isSale) {
      if (prix <= 0 || qteSaisie <= 0) return
      onSave({
        ...(initial?.id ? { id: initial.id } : {}),
        type: 'vente',
        date: form.date,
        plateforme: form.plateforme,
        qte: qteSaisie,
        prixVente: prix,
        fraisPct: fraisRatio,
      }, action)
    } else {
      if (prix <= 0 || brut <= 0) return
      // Des titres qui vaudraient plus que le montant débité : on n'enregistre
      // pas une opération dont on sait qu'elle est fausse.
      if (qteImposee && achat.fraisEur === 0 && achat.alerte) return
      onSave({
        ...(initial?.id ? { id: initial.id } : {}),
        date: form.date,
        plateforme: form.plateforme,
        montantBrut: brut,
        prixAchat: prix,
        fraisPct: fraisRatio,
        // Quantité exacte : saisie ici, ou héritée d'un import CSV à l'édition
        ...(qteSaisie > 0 ? { qte: qteSaisie } : {}),
      }, action)
    }
    onClose()
  }

  const title = editing
    ? isGift ? 'Modifier le cadeau' : isSale ? 'Modifier la vente' : "Modifier l'achat"
    : `Nouvelle opération ${config.short}`

  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" form="purchase-form">Enregistrer</Button>
        </>
      }
    >
      <form id="purchase-form" onSubmit={submit} className="space-y-4">
        {!editing && (
          <SegmentedToggle
            value={form.type || 'achat'}
            onChange={(v) => set('type', v)}
            options={[
              { value: 'achat', label: 'Achat' },
              { value: 'vente', label: 'Vente' },
              { value: 'don', label: '🎁 Cadeau' },
            ]}
          />
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} required />
          </Field>
          <Field label="Plateforme">
            <Select value={form.plateforme} onChange={(e) => set('plateforme', e.target.value)}>
              {config.platforms.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </Select>
          </Field>
        </div>
        {isGift ? (
          <Field label={`${config.qtyLabel} reçue`} hint="Reçu sans payer : parrainage, récompense…">
            <NumberInput value={form.qte} onChange={(e) => set('qte', e.target.value)} autoFocus required />
          </Field>
        ) : isSale ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`${config.qtyLabel} vendue`}>
                <NumberInput value={form.qte} onChange={(e) => set('qte', e.target.value)} autoFocus required />
              </Field>
              <Field label="Prix de vente (€)">
                <NumberInput value={form.prixVente} onChange={(e) => set('prixVente', e.target.value)} required />
              </Field>
            </div>
            {qteDetenue != null && qteSaisie > qteDetenue + 1e-9 && (
              <p className="text-xs font-semibold text-amber-500">
                ⚠ Tu ne détiens que {formatQty(qteDetenue, config.qtyDecimals)} {config.unit} — vérifie la
                quantité (le PnL serait faussé).
              </p>
            )}
          </>
        ) : (
          <>
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-gray-500 dark:text-zinc-400">Je saisis</span>
            <SegmentedToggle
              taille="compact"
              value={saisieAchat}
              onChange={setSaisieAchat}
              options={[
                { value: 'montant', label: 'Le montant' },
                { value: 'qte', label: `${config.qtyLabel}` },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field
              label={parQuantite ? `${config.qtyLabel} reçue` : 'Montant brut (€)'}
              hint={parQuantite ? 'Le chiffre exact de ton courtier' : undefined}
            >
              <NumberInput
                value={parQuantite ? form.qte : form.montantBrut}
                onChange={(e) => set(parQuantite ? 'qte' : 'montantBrut', e.target.value)}
                placeholder={parQuantite ? '0,00' : '100'}
                autoFocus
                required
              />
            </Field>
            <Field
              label={config.priceLabel}
              hint={!initial && cours > 0 && toNum(form.prixAchat) === toNum(cours) ? 'Cours du jour — corrige si tu as payé autre chose' : undefined}
            >
              <NumberInput
                value={form.prixAchat}
                onChange={(e) => set('prixAchat', e.target.value)}
                onFocus={(e) => e.target.select()}
                required
              />
            </Field>
          </div>
          </>
        )}
        {!isGift && (
        <div>
          <div className="flex items-center justify-between mb-1.5 gap-3">
            <span className="text-xs font-medium text-gray-500 dark:text-zinc-400">
              {parQuantite ? 'Frais (€)' : 'Frais'}
            </span>
            {/* En mode quantité, l'unité ne se choisit plus : un pourcentage
                s'appliquerait au montant qu'on est en train de reconstituer. */}
            {!parQuantite && (
              <SegmentedToggle
                taille="compact"
                value={fraisMode}
                onChange={switchMode}
                options={[
                  { value: 'pct', label: '%' },
                  { value: 'eur', label: '€' },
                ]}
              />
            )}
          </div>
          {/* Le seul champ de l'app hors <Field> : son intitulé est porté par
              l'en-tête au-dessus, avec le sélecteur % / €. Il lui faut donc un
              nom accessible explicite — sans quoi un lecteur d'écran (et la
              commande vocale) annonce « champ de saisie », sans plus. */}
          <NumberInput
            value={form.fraisPct}
            onChange={(e) => set('fraisPct', e.target.value)}
            aria-label={uniteFrais === 'pct' ? 'Frais en pourcentage du montant' : 'Frais en euros'}
            placeholder={uniteFrais === 'pct' ? '0,49' : '1,00'}
          />
          <span className="block text-[11px] text-gray-500 dark:text-zinc-400 mt-1">
            {uniteFrais === 'pct'
              ? `Commission en % du brut — soit ${formatEUR(fraisEur, 2)}`
              : `Commission en € — soit ${formatQty(fraisRatio * 100, 2)} % du brut`}
          </span>
        </div>
        )}
        {achat.alerte && !isSale && !isGift && (
          <p className="text-xs font-semibold text-amber-500">⚠ {achat.alerte}</p>
        )}
        {/* 💳 Mouvement de trésorerie : garde les liquidités synchronisées avec l'opération */}
        {!editing && !isGift && comptes.length > 0 && (
          <div>
            <Field
              label={isSale ? 'Créditer le montant encaissé sur' : 'Débiter le montant de'}
              hint="Choisis « ne pas toucher » si c'est un achat ancien, déjà déduit de tes soldes"
            >
              <Select value={compteId} onChange={(e) => setCompteId(e.target.value)}>
                <option value="none">Ne pas toucher aux comptes</option>
                {comptes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom} — {formatEUR(toNum(c.solde))}
                  </option>
                ))}
              </Select>
            </Field>
            {compte && (soldeApres !== toNum(compte.solde)) && (
              <p className={`text-[11px] mt-1 tabular ${soldeApres < 0 ? 'text-amber-500 font-semibold' : 'text-gray-500 dark:text-zinc-400'}`}>
                Solde après : {formatEUR(soldeApres, 2)}
                {soldeApres < 0 && ' ⚠ compte à découvert'}
              </p>
            )}
          </div>
        )}

        {isGift ? (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            🎁 <span className="font-semibold text-gray-900 dark:text-white">{formatQty(qte, config.qtyDecimals)} {config.unit}</span>
            {' '}reçus pour 0 € — ton PRU va baisser d'autant
          </p>
        ) : isSale ? (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            ≈ <span className="font-semibold text-gray-900 dark:text-white">{formatEUR(net, 2)} nets encaissés</span>
            {pnlEstime != null && (
              <>
                {' '}· PnL réalisé estimé{' '}
                <span className={`font-semibold ${pnlEstime >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                  {formatEUR(pnlEstime, 2)}
                </span>{' '}
                <span className="text-[11px]">(vs PRU {formatEUR(pru, 2)})</span>
              </>
            )}
          </p>
        ) : parQuantite ? (
          // 🔍 En mode quantité, le TOTAL est ce qu'on a calculé — c'est donc
          // lui qu'il faut pouvoir confronter au relevé du courtier. Sans ce
          // chiffre, la saisie n'est vérifiable par rien : on saurait combien
          // de titres on a dit avoir, pas si on l'a dit juste.
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            ≈ <span className="font-semibold text-gray-900 dark:text-white">{formatEUR(brut, 2)} débités</span>
            {' '}— {formatQty(qte, config.qtyDecimals)} × {formatEUR(prix, 2)}
            {fraisEur > 0 && ` + ${formatEUR(fraisEur, 2)} de frais`}
            <span className="block text-[11px] mt-0.5">
              Compare ce total avec celui de ton courtier : s'il tombe juste, la ligne est bonne.
            </span>
          </p>
        ) : (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            ≈ <span className="font-semibold text-gray-900 dark:text-white">{formatQty(qte, config.qtyDecimals)} {config.unit}</span>
            {' '}pour {formatEUR(net, 2)} nets
          </p>
        )}
      </form>
    </Modal>
  )
}
