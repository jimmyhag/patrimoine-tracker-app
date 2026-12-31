// 📅 Jours fériés français et jours ouvrés.
//
// Une paie réglée un samedi, un dimanche ou un jour férié tombe en pratique le
// jour ouvré d'avant : c'est ce que font les employeurs. Sans cette avance,
// l'app croyait la paie du 1er janvier encore à venir alors qu'elle était sur
// le compte depuis le 31 décembre — et proposait de placer le salaire.

/**
 * Dimanche de Pâques d'une année (algorithme anonyme grégorien, dit de
 * Meeus/Jones/Butcher) : trois fériés en dépendent.
 * @param {number} an
 * @returns {Date} à minuit, heure locale
 */
function paques(an) {
  const a = an % 19
  const b = Math.floor(an / 100)
  const c = an % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mois = Math.floor((h + l - 7 * m + 114) / 31) // 3 = mars, 4 = avril
  const jour = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(an, mois - 1, jour)
}

// Fériés à date fixe, en « mois-jour » (mois de 1 à 12)
const FIXES = new Set(['1-1', '5-1', '5-8', '7-14', '8-15', '11-1', '11-11', '12-25'])
// Fériés mobiles, en jours après le dimanche de Pâques : lundi de Pâques,
// Ascension, lundi de Pentecôte
const APRES_PAQUES = [1, 39, 50]

/**
 * @param {Date} date
 * @returns {boolean} vrai pour l'un des onze jours fériés français
 */
function estJourFerie(date) {
  if (FIXES.has(`${date.getMonth() + 1}-${date.getDate()}`)) return true
  const p = paques(date.getFullYear())
  return APRES_PAQUES.some((n) => {
    // Construit par le jour du mois, pas en millisecondes : le passage à
    // l'heure d'été tombe entre Pâques et l'Ascension.
    const ferie = new Date(p.getFullYear(), p.getMonth(), p.getDate() + n)
    return ferie.getMonth() === date.getMonth() && ferie.getDate() === date.getDate()
  })
}

/**
 * Le jour ouvré le plus proche, en reculant : la date elle-même si c'est un
 * jour de semaine non férié, sinon le dernier jour ouvré d'avant.
 * @param {Date} date
 * @returns {Date} à minuit, heure locale
 */
export function reculerAuJourOuvre(date) {
  let d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  while (d.getDay() === 0 || d.getDay() === 6 || estJourFerie(d)) {
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1)
  }
  return d
}
