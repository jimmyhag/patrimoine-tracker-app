// SEULE source de formatage (montants, pourcentages, quantités, dates).
// Reproduit les formats Intl fr-FR de la v1 pour un rendu identique.

const eur0 = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
})
const eur2 = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const eurSigned0 = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
  signDisplay: 'exceptZero',
})
const eurSigned2 = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
})

// Le montant a-t-il des centimes ? C'est ce qui décide du nombre de décimales.
const aDesCentimes = (n) => Math.round(Math.abs(n) * 100) % 100 !== 0

// Coercition numérique sûre (équivalent De() de la v1)
export const toNum = (v) => {
  // Une chaîne peut arriver telle qu'un humain l'écrit — « 1 234,56 » — par
  // l'import CSV, la lecture d'un relevé PDF, un JSON restauré, ou un clavier
  // qui produit une virgule décimale. Number() rendait NaN, donc 0 : un solde
  // disparaissait en silence. On normalise avant d'abandonner : virgule → point,
  // et on retire les séparateurs de milliers (espace, y compris insécable).
  if (typeof v === 'string') {
    const n = Number(v)
    if (Number.isFinite(n)) return n
    const nettoye = v.replace(/[\s  ]/g, '').replace(',', '.')
    const m = Number(nettoye)
    return Number.isFinite(m) ? m : 0
  }
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

// 8 445 € · 8 445,32 € · 3,58 € · 12,50 €
//
// Les centimes s'affichent dès qu'il y en a — et alors TOUJOURS sur deux
// chiffres, parce qu'un montant ne s'écrit pas « 12,5 € ». Arrondir à l'euro
// faisait lire « 4 € » pour une dépense de 3,58 € : une app qui suit un
// patrimoine ne doit jamais falsifier un chiffre, même d'un centime. Un
// montant rond, lui, reste « 1 000 € » : imposer « ,00 » partout ajouterait
// du bruit sans rien apprendre.
//
// dec=2 force les deux décimales (tableaux dont les colonnes doivent s'aligner).
export const formatEUR = (v, dec = 0) => {
  const n = toNum(v)
  return (dec || aDesCentimes(n) ? eur2 : eur0).format(n)
}

// +180 € / −42,16 €
export const formatEURSigned = (v) => {
  const n = toNum(v)
  return (aDesCentimes(n) ? eurSigned2 : eurSigned0).format(n)
}

// 0.081 → "+8,1 %" (v est un ratio décimal)
/**
 * Pourcentages. `court` : une décimale seulement quand elle apporte quelque
 * chose (sous 10 %), et pas de « ,0 » inutile — « 7 % » et « 7,5 % » plutôt que
 * « 7,0 % ». C'était une fonction locale du plan de démarrage ; les taux des
 * comptes et les frais d'import en avaient chacun une troisième et une
 * quatrième. Quatre implémentations d'un même affichage finissent toujours par
 * diverger : elles sont réunies ici, seule source de formatage de l'app.
 */
export function formatPct(v, { sign = false, dec = 1, court = false } = {}) {
  const pct = toNum(v) * 100
  const decimales = court ? (Math.abs(pct) < 10 && pct !== 0 ? 1 : 0) : dec
  let s = pct.toFixed(decimales).replace('.', ',')
  if (court) s = s.replace(/,0$/, '')
  s += ' %'
  return sign && pct > 0 ? '+' + s : s
}

// « 7,8 mois » — durée couverte par l'argent de secours. Écrit à l'identique
// dans deux écrans, donc réuni ici : deux copies finissent par diverger.
export function formatMois(v, dec = 1) {
  return toNum(v).toFixed(dec).replace('.', ',') + ' mois'
}

// Quantités (parts, ETH, BTC)
export function formatQty(v, dec = 4) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: dec }).format(toNum(v))
}

// ---- Dates ----

// "2026-08-08"
// En heure LOCALE : avec toISOString (UTC), une saisie entre minuit et ~2 h du
// matin en France était datée de la veille (snapshots, achats, provisions…).
// `d` injectable : une fonction qui reçoit sa date la passe ainsi à celles
// qui attendent une date ISO, au lieu de laisser l'horloge décider.
export const todayISO = (d = new Date()) => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// "2026-08"
export const currentMonthKey = () => todayISO().slice(0, 7)

// "2026-08-08" → "2026-08"
export const monthKey = (date) => String(date || '').slice(0, 7)

// "2026-12" → "2027-01"
export function nextMonthKey(key) {
  const [an, mois] = key.split('-').map(Number)
  return mois === 12 ? `${an + 1}-01` : `${an}-${String(mois + 1).padStart(2, '0')}`
}

// Mois précédent celui de `from` → "2025-12" si on est en janvier 2026.
// setDate(1) d'abord : sans ça, le 31 mars − 1 mois donnerait le 3 mars.
export function previousMonthKey(from = new Date()) {
  const d = new Date(from)
  d.setDate(1)
  d.setMonth(d.getMonth() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// "2026-07-20" → "20/07/2026" (affichage fr des dates ISO stockées)
export function formatDate(iso) {
  const [y, m, d] = String(iso || '').split('-')
  return y && m && d ? `${d}/${m}/${y}` : String(iso || '')
}

// "2026-08" → "Août 2026"
export function monthLabel(key) {
  const [y, m] = String(key).split('-').map(Number)
  if (!y || !m) return String(key)
  const label = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
  })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

// "2026-08" → "Août 26" (axe des graphes)
export function monthShort(key) {
  const [y, m] = String(key).split('-').map(Number)
  if (!y || !m) return String(key)
  const label = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', {
    month: 'short',
    year: '2-digit',
  })
  return label.charAt(0).toUpperCase() + label.slice(1).replace('.', '')
}

// "2026-04" → "d'avril 2026", "2027-01" → "de janvier 2027"
export function deMois(key) {
  const mois = monthLabel(key).toLowerCase()
  return /^[ao]/.test(mois) ? `d'${mois}` : `de ${mois}`
}

// Mois dans n mois → "Mars 2028" (étiquette de projection)
export function monthLabelIn(months, from = new Date()) {
  const d = new Date(from)
  d.setMonth(d.getMonth() + Math.round(months))
  return monthLabel(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
}

// "à l'instant" / "il y a 3 min" / "il y a 2 h" / "il y a 3 j"
export function timeAgo(ts) {
  if (!ts) return null
  const min = Math.floor((Date.now() - ts) / 60000)
  if (min < 1) return "à l'instant"
  if (min < 60) return `il y a ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `il y a ${h} h`
  return `il y a ${Math.floor(h / 24)} j`
}

// Jour et heure d'un instant à Paris : les marchés suivis cotent à l'heure de
// Paris, et l'heure locale de l'appareil (un voyage) ne doit pas changer le
// sens d'« aujourd'hui ».
const partiesParis = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const aParis = (d) => Object.fromEntries(partiesParis.formatToParts(d).map((p) => [p.type, p.value]))

// "cours de 15h42" (coté aujourd'hui) / "cours du 24/10 à 17h35" / null (heure
// inconnue : cours saisi à la main, anciennes données). L'heure de la COTATION,
// pas celle de la vérification : un cours de la veille ne se lit plus comme frais.
export function heureDuCours(at, today = new Date()) {
  if (!at) return null
  const d = new Date(at)
  if (!Number.isFinite(d.getTime())) return null
  const c = aParis(d)
  const j = aParis(today)
  const heure = `${c.hour}h${c.minute}`
  return c.year === j.year && c.month === j.month && c.day === j.day
    ? `cours de ${heure}`
    : `cours du ${c.day}/${c.month} à ${heure}`
}

// Identifiant unique des lignes (comme la v1 : UUID v4)
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}
