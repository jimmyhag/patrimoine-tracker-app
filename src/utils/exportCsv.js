// Export CSV du journal d'opérations — format Excel FR : séparateur « ; »,
// décimales à virgule, BOM UTF-8. La construction est pure (testée), le
// téléchargement est un simple wrapper navigateur.
import { isGift, isSale } from './calculations'
import { downloadFile } from './dataTransfer'
import { todayISO, toNum } from './format'

// 1234.5 → "1234,50" (chaîne, pas de séparateur de milliers : Excel les gère)
const num = (v, dec = 2) => toNum(v).toFixed(dec).replace('.', ',')

// Champ CSV sûr : entouré de guillemets si séparateur/guillemet/saut de ligne
const field = (v) => {
  const s = String(v ?? '')
  return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

// rows = lignes enrichies d'aggregatePurchases (ordre du journal conservé en
// chronologique) ; config = section de constants.js (unit, qtyDecimals…)
export function buildJournalCsv(rows = [], config = {}) {
  const header = [
    'Date', 'Type', 'Plateforme', `Quantité (${config.unit || 'u'})`, 'Prix (€)',
    'Montant brut (€)', 'Frais (€)', 'Montant net (€)', 'Valeur actuelle (€)', 'PnL (€)', 'PnL (%)',
  ]
  const lines = [...rows]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((r) => {
      const vente = isSale(r)
      const don = isGift(r)
      return [
        r.date,
        vente ? 'Vente' : don ? 'Cadeau' : 'Achat',
        field(r.plateforme),
        num(vente ? -r.qte : r.qte, config.qtyDecimals ?? 6),
        num(vente ? r.prixVente : r.prixAchat),
        num(r.montantBrut),
        num(r.frais),
        num(r.montantNet),
        vente ? '' : num(r.valeur), // une vente n'a plus de valeur en portefeuille
        num(r.pnl),
        num(toNum(r.pnlPct) * 100, 1),
      ].join(';')
    })
  return '\ufeff' + [header.join(';'), ...lines].join('\r\n')
}

// Télécharge le journal d'une section : journal-bourse-2026-08-09.csv
export function downloadJournalCsv(rows, config) {
  downloadFile(`journal-${config.key || 'operations'}-${todayISO()}.csv`, buildJournalCsv(rows, config), 'text/csv;charset=utf-8')
}
