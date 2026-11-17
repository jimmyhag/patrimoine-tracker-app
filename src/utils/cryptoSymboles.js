// 🪙 Identité visuelle d'une crypto : son VRAI symbole, pas un jeton générique.
// Trois niveaux, du plus reconnaissable au plus sûr :
//   1. le logo officiel de la pièce (image, déduite du code : sol → sol@2x.png)
//   2. le caractère du symbole quand il en existe un (₿, Ξ, Ł…)
//   3. 🪙 en dernier recours (crypto confidentielle, ou appareil hors ligne)
// Rien n'est stocké : tout se déduit du code déjà enregistré avec le support
// (data.investissements[].symbole), donc aucune migration de données.

// Un code de crypto : lettres et chiffres uniquement (SOL, ETH, 1INCH…).
// Ce filtre évite de fabriquer une URL avec une saisie libre farfelue.
const CODE_VALIDE = /^[A-Za-z0-9]{2,10}$/

// Symboles monétaires réellement employés par ces cryptos (caractères Unicode).
// Volontairement court : mieux vaut le logo que d'inventer un signe.
const SYMBOLES_UNICODE = {
  BTC: '₿',
  ETH: 'Ξ',
  LTC: 'Ł',
  DOGE: 'Ð',
  ADA: '₳',
  USDT: '₮',
  XMR: 'ɱ',
  DASH: 'Đ',
}

/** Symbole Unicode de la crypto, ou '' si elle n'en a pas. */
export function symboleUnicode(code) {
  return SYMBOLES_UNICODE[String(code || '').trim().toUpperCase()] || ''
}

/**
 * URL du logo de la crypto, ou '' si le code n'a pas la bonne tête.
 * Le CDN sert une image par code ; s'il ne connaît pas la pièce, l'image
 * échoue et l'affichage retombe sur le symbole (voir SupportIcon).
 */
export function logoCrypto(code) {
  const c = String(code || '').trim()
  return CODE_VALIDE.test(c) ? `https://assets.coincap.io/assets/icons/${c.toLowerCase()}@2x.png` : ''
}
