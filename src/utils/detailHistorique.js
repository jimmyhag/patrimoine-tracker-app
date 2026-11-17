// 🧾 Le détail d'un mois passé, ligne par ligne — fonctions PURES, testées.
//
// Un snapshot ne retient que des totaux de poche : « bourse 9 000, crypto
// 4 800 ». Mais l'app possède le JOURNAL D'ACHATS, qui dit à quelle date
// chaque ligne a été achetée et pour combien. Elle sait donc parfaitement ce
// qu'on détenait en mars dernier — il n'y a rien à inventer, juste à répartir
// le total de la poche entre les lignes qui existaient à ce moment-là.
//
// CE QUE L'APP SAIT VRAIMENT, ligne par ligne :
//
//   • la QUANTITÉ détenue à n'importe quelle date — exacte, c'est la somme des
//     achats moins les ventes jusque-là ;
//   • le PRIX à chaque date d'opération (`prixAchat`, `prixVente`) et le prix
//     d'aujourd'hui (`cours`) — autant de points réellement observés.
//
// Ce qui manque, et c'est tout ce qui manque : le prix ENTRE deux observations.
// Personne n'a relevé le cours de l'ETH le 30 septembre s'il n'y a eu ni achat
// ni vente ce mois-là. On interpole donc entre les deux points connus qui
// l'encadrent — jamais au-delà : avant la première observation on garde la
// première, après la dernière on garde la dernière.
//
// Reste que le TOTAL de chaque mois est exact au centime : c'est celui du
// snapshot. Les valeurs estimées ne servent qu'à le RÉPARTIR entre les lignes,
// puis sont renormalisées dessus. L'erreur possible porte donc uniquement sur
// le partage entre deux lignes d'une même poche, entre deux dates d'opération.
//
// Quand un snapshot porte SES PROPRES détails (les mois photographiés depuis
// que l'app les enregistre), ils font foi : ils sont exacts, pas estimés.
import { toNum } from './format'

const VENTE = 'vente'
// Fin du mois d'une date ISO : « 2026-03-14 » → « 2026-03-31 » (comparaison
// lexicale, donc un simple préfixe suffit).
const finDuMois = (dateISO) => String(dateISO || '').slice(0, 7)

/**
 * Argent net investi dans une ligne à la fin d'un mois donné.
 * Les ventes se retranchent : une ligne soldée en janvier ne pèse plus rien
 * en février, et ne doit donc plus recevoir de part.
 */
export function investiAu(items = [], mois) {
  let net = 0
  for (const it of items) {
    if (!it || finDuMois(it.date) > mois) continue
    const brut = toNum(it.montantBrut)
    const frais = brut * toNum(it.fraisPct)
    net += it.type === VENTE ? -brut : brut - frais
  }
  return Math.max(0, net)
}

/** Quantité détenue à la fin d'un mois — exacte, achats moins ventes. */
export function quantiteAu(items = [], mois) {
  let q = 0
  for (const it of items) {
    if (!it || finDuMois(it.date) > mois) continue
    const prix = toNum(it.prixAchat)
    const brut = toNum(it.montantBrut)
    const net = brut - brut * toNum(it.fraisPct)
    // La quantité saisie fait foi ; sinon on la déduit du montant et du prix.
    const qte = it.qte != null && it.qte !== '' ? toNum(it.qte) : prix > 0 ? net / prix : 0
    q += it.type === VENTE ? -qte : qte
  }
  return Math.max(0, q)
}

/**
 * Les prix RÉELLEMENT observés pour une ligne, par mois croissant : un point
 * par opération, plus le cours d'aujourd'hui. Rien d'autre n'est connu.
 */
export function prixObserves({ items = [], cours = 0 } = {}, moisActuel = '9999-12') {
  const points = []
  for (const it of items) {
    if (!it) continue
    const prix = it.type === VENTE ? toNum(it.prixVente) : toNum(it.prixAchat)
    if (prix > 0) points.push({ mois: finDuMois(it.date), prix })
  }
  if (toNum(cours) > 0) points.push({ mois: moisActuel, prix: toNum(cours) })
  points.sort((a, b) => a.mois.localeCompare(b.mois))
  return points
}

/**
 * Prix estimé à un mois donné : interpolation linéaire entre les deux
 * observations qui l'encadrent. Hors de l'intervalle observé, on tient le
 * point le plus proche — extrapoler une tendance serait inventer une hausse
 * ou une baisse que personne n'a vue.
 * @returns {number} 0 si aucun prix n'a jamais été observé
 */
export function prixEstime(points = [], mois) {
  if (!points.length) return 0
  if (mois <= points[0].mois) return points[0].prix
  const dernier = points[points.length - 1]
  if (mois >= dernier.mois) return dernier.prix
  let i = 0
  while (i < points.length - 1 && points[i + 1].mois <= mois) i++
  const a = points[i]
  const b = points[i + 1]
  const enMois = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7))
  const total = enMois(b.mois) - enMois(a.mois)
  if (total <= 0) return b.prix
  return a.prix + ((b.prix - a.prix) * (enMois(mois) - enMois(a.mois))) / total
}

/**
 * Ce que valait une ligne à la fin d'un mois : quantité exacte × prix estimé.
 * Repli sur l'argent investi quand aucun prix n'est connu (support saisi sans
 * prix unitaire) — c'est la seule information dont on dispose alors.
 */
export function valeurAu(support, mois, moisActuel) {
  const points = prixObserves(support, moisActuel)
  const prix = prixEstime(points, mois)
  if (!(prix > 0)) return investiAu(support.items, mois)
  return quantiteAu(support.items, mois) * prix
}

// Ce que chaque poche de l'historique contient comme lignes. La poche `bourse`
// d'un vieux snapshot portait fonds ET actions en direct : à cette époque
// l'app ne les séparait pas, donc les deux s'y partagent le total.
const LIGNES_DE = { bourse: ['bourse'], actions: ['actions'], crypto: ['crypto'] }

/** Répartit un montant entre des lignes, au prorata de leurs poids. */
function repartir(montant, lignes) {
  const total = lignes.reduce((s, l) => s + l.poids, 0)
  if (!(montant > 0)) return []
  // Aucune ligne connue (ou toutes à zéro) : on ne découpe pas au hasard, la
  // poche reste entière. Mieux vaut un total juste qu'un détail inventé.
  if (!lignes.length || total <= 0) return []
  return lignes.map((l) => ({ ...l, montant: (montant * l.poids) / total }))
}

/**
 * Le détail d'UN mois.
 *
 * @param {object} entry     une entrée d'historique (processHistory)
 * @param {Array} supports   [{ id, nom, poche, symbole, items }]
 * @returns {Array<{id, nom, poche, symbole, montant}>} trié par montant
 */
export function detailDuMois(entry, supports = [], moisActuel = '9999-12') {
  // Le snapshot connaît son propre détail : il est exact, il gagne.
  const enregistre = (entry?.details || []).filter((d) => toNum(d.montant) > 0)
  if (enregistre.length)
    return [...enregistre].map((d) => ({ ...d, montant: toNum(d.montant) })).sort((a, b) => b.montant - a.montant)

  const mois = finDuMois(entry?.date)
  const poids = supports.map((s) => ({
    id: s.id,
    nom: s.nom,
    poche: s.poche,
    symbole: s.symbole || '',
    poids: valeurAu(s, mois, moisActuel),
  }))
  const de = (poches) => poids.filter((p) => poches.includes(p.poche) && p.poids > 0)

  const marche = toNum(entry?.bourse)
  const actionsConnues = toNum(entry?.actions)
  const out = []
  if (actionsConnues > 0) {
    // Le mois sait séparer fonds et actions : on respecte ses deux totaux.
    out.push(...repartir(marche - actionsConnues, de(LIGNES_DE.bourse)))
    out.push(...repartir(actionsConnues, de(LIGNES_DE.actions)))
  } else {
    // Sinon la poche « bourse » du schéma v1 porte les deux à la fois.
    out.push(...repartir(marche, de([...LIGNES_DE.bourse, ...LIGNES_DE.actions])))
  }
  // La colonne `trading` ne se découpe pas : c'est la balance d'un carnet,
  // pas une poche de lignes — et elle n'est plus fondue dans la crypto.
  out.push(...repartir(toNum(entry?.crypto), de(LIGNES_DE.crypto)))
  return out
    .map(({ poids: _p, ...l }) => l)
    .filter((l) => l.montant > 0)
    .sort((a, b) => b.montant - a.montant)
}

/** Le détail de chaque mois, dans l'ordre de l'historique. */
export const detailParMois = (entries = [], supports = [], moisActuel = '9999-12') =>
  entries.map((h) => ({ h, lignes: detailDuMois(h, supports, moisActuel) }))
