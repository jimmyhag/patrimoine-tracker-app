// 🎨 La couleur d'un support — fonctions PURES, testées.
//
// Chaque crypto a une couleur que son détenteur connaît par cœur : le Bitcoin
// est orange, la BNB dorée, Solana violette. Les afficher toutes en fuchsia
// parce qu'elles ne sont « ni BTC ni ETH » efface cette reconnaissance
// immédiate — on ne lit plus une pastille, on la déchiffre.
//
// ⚠️ Ces teintes servent à l'IDENTITÉ d'un support (pastille, carte, pictogramme).
// Elles ne remplacent PAS POCKET_COLORS, qui désigne une POCHE dans le donut de
// répartition : là-bas, le violet veut dire « crypto » en général. Une BNB dorée
// dans le donut se confondrait avec les livrets.

// Teintes officielles des projets. BTC et ETH gardent volontairement celles de
// l'app (POCKET_COLORS) plutôt que leur nuance officielle : ce sont les couleurs
// des sections d'origine, l'utilisateur les reconnaît déjà, et un écart de
// quelques degrés de teinte ne vaut pas de casser cette habitude.
export const COULEURS_MARQUE = {
  BTC: '#f59e0b',
  ETH: '#8b5cf6',
  BNB: '#f3ba2f',
  SOL: '#9945ff',
  ADA: '#0033ad',
  XRP: '#23292f',
  DOGE: '#c2a633',
  DOT: '#e6007a',
  AVAX: '#e84142',
  LINK: '#2a5ada',
  LTC: '#345d9d',
  TRX: '#ff060a',
  ATOM: '#2e3148',
  XLM: '#14b6e7',
  UNI: '#ff007a',
  SHIB: '#ffa409',
  ARB: '#12aaff',
  OP: '#ff0420',
  SUI: '#4da2ff',
  TON: '#0098ea',
  NEAR: '#00c08b',
  APT: '#06b6d4',
  POL: '#8247e5',
  MATIC: '#8247e5',
  USDT: '#26a17b',
  USDC: '#2775ca',
  XMR: '#ff6600',
}

// Repli quand la crypto n'est pas dans la table : la teinte « autres cryptos »
// du donut, pour rester dans la famille.
export const CRYPTO_AUTRE = '#d946ef'
// Actions et ETF : la poche bourse, verte comme dans le donut.
export const BOURSE = '#16a34a'

const canal = (hex, i) => parseInt(hex.slice(i, i + 2), 16) / 255
// Luminance relative (WCAG) — ce que l'œil perçoit, pas la moyenne des canaux :
// un jaune vif est clair, un bleu de même « intensité » est sombre.
const gamma = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
export function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => gamma(canal(hex, i)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Texte lisible sur cette couleur : sombre sur un fond clair, blanc sinon. */
export const texteSur = (hex) => (luminance(hex) > 0.45 ? '#111827' : '#ffffff')

const vers255 = (v) => Math.round(Math.min(255, Math.max(0, v)) * 255)
const hex2 = (v) => v.toString(16).padStart(2, '0')

/**
 * Éclaircit une teinte trop sombre pour se voir sur un fond noir.
 *
 * Le XRP officiel est presque noir (#23292f) : sur le thème sombre de l'app,
 * sa pastille disparaîtrait purement et simplement. On mélange donc avec du
 * blanc jusqu'à ce qu'elle se détache — la teinte reste reconnaissable, elle
 * devient seulement visible.
 */
export function visibleSurFondSombre(hex, plancher = 0.14) {
  let melange = 0
  let c = hex
  while (luminance(c) < plancher && melange < 0.8) {
    melange += 0.1
    const m = (i) => vers255(canal(hex, i) * (1 - melange) + melange)
    c = `#${hex2(m(1))}${hex2(m(3))}${hex2(m(5))}`
  }
  return c
}

/**
 * Teinte d'une ligne DANS sa poche — partagée par le donut et la courbe
 * d'évolution. Deux fonctions séparées auraient fini par diverger, et la même
 * ligne aurait changé de couleur d'un graphe à l'autre.
 *
 * Une crypto garde sa teinte de marque (le BTC orange, la SOL violette : on la
 * reconnaît sans lire). Fonds et actions déclinent la couleur de leur poche,
 * éclaircie ligne à ligne. Pas de 26 points : à 16, deux ETF verts côte à côte
 * étaient indiscernables — deux parts qu'on ne sait pas séparer n'apprennent rien.
 */
export function couleurDansLaPoche({ poche, symbole } = {}, rang = 0, couleurPoche = '#22c55e') {
  if (poche === 'crypto') return couleurMarque({ type: 'crypto', symbole })
  const m = Math.min(0.62, rang * 0.26)
  const c = (i) => Math.round(parseInt(couleurPoche.slice(i, i + 2), 16) * (1 - m) + 255 * m)
  return `#${[1, 3, 5].map((i) => c(i).toString(16).padStart(2, '0')).join('')}`
}

/** Teinte d'identité d'un support ({ type, symbole }). */
export function couleurMarque(inv = {}) {
  if (inv.type !== 'crypto') return BOURSE
  const code = String(inv.symbole || '').trim().toUpperCase()
  return visibleSurFondSombre(COULEURS_MARQUE[code] || CRYPTO_AUTRE)
}
