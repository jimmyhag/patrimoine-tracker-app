// Import d'achats en masse depuis CSV / TSV (export Excel, Numbers, exchanges…).
// Fonctions pures : parsing tolérant (séparateurs ; , tab — nombres français — dates FR/ISO).
//
// Colonnes reconnues (l'ordre n'importe pas, la casse et les accents non plus) :
//   date       ✅ obligatoire — "2026-08-08", "08/08/2026"…
//   montant    ✅ obligatoire — montant brut investi en €
//   prix       ✅ obligatoire (sauf si qte fournie) — prix unitaire d'achat en €
//   plateforme    optionnel  — ex. Deblock, Bitstack, Trade Republic
//   frais         optionnel  — en % (ex. 0,49) ; variante frais_eur en €
//   qte           optionnel  — quantité exacte reçue (sinon calculée (montant−frais)÷prix)

import { todayISO } from './format'
import { estHorsAchat, estVente } from './importPdfAchats'

// Alias d'en-têtes → champ canonique (y compris les intitulés d'exports réels :
// Coinbase « Timestamp / Quantity Transacted », Binance « Date(UTC) / Side »…)
const HEADER_ALIASES = {
  date: 'date', timestamp: 'date', dateutc: 'date', datetime: 'date',
  plateforme: 'plateforme', platform: 'plateforme', exchange: 'plateforme', broker: 'plateforme',
  montant: 'montantBrut', montantbrut: 'montantBrut', brut: 'montantBrut', amount: 'montantBrut', montanteur: 'montantBrut', total: 'montantBrut',
  prix: 'prixAchat', prixachat: 'prixAchat', prixdachat: 'prixAchat', price: 'prixAchat', cours: 'prixAchat', prixunitaire: 'prixAchat', spotpriceattransaction: 'prixAchat',
  frais: 'fraisPct', fraispct: 'fraisPct', fee: 'fraisPct', fees: 'fraisPct', commission: 'fraisPct',
  fraiseur: 'fraisEur', fraiseuros: 'fraisEur', feeeur: 'fraisEur',
  qte: 'qte', quantite: 'qte', qty: 'qte', quantity: 'qte', parts: 'qte', quantitytransacted: 'qte',
  // Nature de l'opération : sert à ne garder que les VRAIS achats
  type: 'type', side: 'type', operation: 'type', sens: 'type', transactiontype: 'type',
}

// "Prix d'achat (€)" → "prixdachat"
const normHeader = (h) =>
  String(h)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '')

// Nombre au format FR ou EN : "1 234,56", "1.234,56", "1234.56", "0,49 %", "12 €"
export function parseNumber(raw) {
  if (raw == null) return null
  let s = String(raw).trim().replace(/[€%\s  ]/g, '')
  if (!s) return null
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma > -1 && lastDot > -1) {
    // les deux présents : le dernier est le séparateur décimal
    s = lastComma > lastDot
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '')
  } else if (lastComma > -1) {
    s = s.replace(',', '.')
  }
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

// Date ISO ("2026-08-08") ou française ("08/08/2026", "8-8-2026", "8/8/26") → "YYYY-MM-DD"
export function parseDate(raw) {
  const s = String(raw ?? '').trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/)
  if (m) {
    const [, d, mo, y] = m
    const dd = d.padStart(2, '0')
    const mm = mo.padStart(2, '0')
    const yyyy = y.length === 2 ? '20' + y : y // Excel FR affiche souvent l'année sur 2 chiffres
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31)
      return `${yyyy}-${mm}-${dd}`
  }
  return null
}

// Découpe une ligne CSV en gérant les guillemets
function splitLine(line, sep) {
  const out = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ }
      else inQuotes = !inQuotes
    } else if (ch === sep && !inQuotes) {
      out.push(cur); cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((c) => c.trim())
}

// Détecte le séparateur dominant de la première ligne
function detectSep(line) {
  const candidates = ['\t', ';', ',']
  let best = ','
  let bestCount = -1
  for (const c of candidates) {
    const count = line.split(c).length - 1
    if (count > bestCount) { best = c; bestCount = count }
  }
  return best
}

// Parse le texte complet → { purchases, errors, headerFields }
// Chaque achat rendu : { date, plateforme, montantBrut, prixAchat, fraisPct, qte? }
// fraisUnit : unité de la colonne « frais » — 'pct' (défaut) ou 'eur' si le fichier
// contient des frais en euros sous un en-tête sans « € » (choix exposé dans l'UI).
export function parsePurchasesText(text, { defaultPlatform = 'Import', fraisUnit = 'pct' } = {}) {
  const lines = String(text).replace(/\r/g, '').split('\n').filter((l) => l.trim())
  if (lines.length < 2) return { purchases: [], errors: ['Fichier vide (il faut une ligne d\'en-têtes + des lignes de données).'], headerFields: [], ventes: 0, autres: 0 }

  const sep = detectSep(lines[0])
  const headers = splitLine(lines[0], sep).map((h) => {
    let field = HEADER_ALIASES[normHeader(h)] || null
    // « Frais (€) » : le € est éliminé par la normalisation ⇒ sans ce garde,
    // des frais en euros seraient interprétés comme des pourcents
    if (field === 'fraisPct' && /€|eur/i.test(h)) field = 'fraisEur'
    return field
  })

  if (!headers.includes('date') || !headers.includes('montantBrut'))
    return {
      purchases: [],
      errors: ['En-têtes non reconnus : il faut au minimum les colonnes "date" et "montant". Colonnes lues : ' + lines[0]],
      headerFields: headers.filter(Boolean),
      ventes: 0,
      autres: 0,
    }

  const purchases = []
  const errors = []
  let ventes = 0 // lignes « vente » écartées (les importer fausserait le PRU)
  let autres = 0 // dépôts, retraits, dividendes… — pas des achats non plus
  for (let i = 1; i < lines.length; i++) {
    const cells = splitLine(lines[i], sep)
    const row = {}
    headers.forEach((field, idx) => {
      if (field && cells[idx] !== undefined && cells[idx] !== '') row[field] = cells[idx]
    })
    if (!Object.keys(row).length) continue

    // Colonne type/side/opération : seuls les achats passent. Une valeur
    // inconnue (« Market », vide…) passe aussi — dans le doute, l'aperçu tranche.
    if (row.type) {
      if (estVente(row.type)) { ventes++; continue }
      if (estHorsAchat(row.type)) { autres++; continue }
    }

    const date = parseDate(row.date)
    const montantBrut = parseNumber(row.montantBrut)
    const prixAchat = parseNumber(row.prixAchat)
    const qte = row.qte != null ? parseNumber(row.qte) : null
    const fraisEur = row.fraisEur != null ? parseNumber(row.fraisEur) : null
    let fraisPct = row.fraisPct != null ? parseNumber(row.fraisPct) : null

    const lineErrors = []
    if (!date) lineErrors.push('date invalide')
    // Garde-fou anti-typo (ex. « 2028 ») : un achat ne peut pas être dans le futur
    else if (date > todayISO()) lineErrors.push(`date dans le futur (${date})`)
    else if (date < '2000-01-01') lineErrors.push(`date aberrante (${date})`)

    // 🎁 Cadeau/récompense : quantité sans montant (ou montant 0) ⇒ 0 € investi
    const isGiftRow = (montantBrut == null || montantBrut === 0) && qte != null && qte > 0
    if (isGiftRow) {
      if (lineErrors.length) {
        errors.push(`Ligne ${i + 1} ignorée : ${lineErrors.join(', ')}`)
        continue
      }
      purchases.push({
        type: 'don',
        date,
        plateforme: row.plateforme || defaultPlatform,
        montantBrut: 0,
        prixAchat: 0,
        fraisPct: 0,
        qte,
      })
      continue
    }

    if (montantBrut == null || montantBrut <= 0) lineErrors.push('montant invalide')
    if ((prixAchat == null || prixAchat <= 0) && (qte == null || qte <= 0))
      lineErrors.push('prix (ou qte) manquant')
    if (lineErrors.length) {
      errors.push(`Ligne ${i + 1} ignorée : ${lineErrors.join(', ')}`)
      continue
    }

    // frais : saisis en % (0,49) ou en € — toujours stockés en ratio du brut
    let fraisRatio = 0
    if (fraisPct != null)
      fraisRatio =
        fraisUnit === 'eur' ? (montantBrut > 0 ? fraisPct / montantBrut : 0) : fraisPct / 100
    else if (fraisEur != null && montantBrut > 0) fraisRatio = fraisEur / montantBrut
    fraisRatio = Math.min(1, Math.max(0, fraisRatio))

    const net = montantBrut * (1 - fraisRatio)
    const purchase = {
      date,
      plateforme: row.plateforme || defaultPlatform,
      montantBrut,
      // prix dérivé de la quantité si absent
      prixAchat: prixAchat != null && prixAchat > 0 ? prixAchat : net / qte,
      fraisPct: fraisRatio,
    }
    if (qte != null && qte > 0) purchase.qte = qte
    purchases.push(purchase)
  }
  return { purchases, errors, headerFields: headers.filter(Boolean), ventes, autres }
}

// Modèle CSV téléchargeable
export const TEMPLATE_CSV =
  'date;plateforme;montant;prix;frais\n' +
  '2026-08-01;Deblock;50;3200,50;0,49\n' +
  '08/08/2026;Bitstack;25;3185;1\n'
