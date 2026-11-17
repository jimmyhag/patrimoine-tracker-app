// 📈 Les séries empilées de la courbe d'évolution — fonctions PURES, testées.
//
// Même système que le donut : un interrupteur Total / Détail, et le mode Détail
// descend au niveau des lignes détenues.
//
// Le passé se détaille comme le présent : un snapshot ne retient que des
// totaux de poche, mais le JOURNAL D'ACHATS dit ce qu'on détenait à chaque
// date. Le découpage vient donc de données réelles (voir detailHistorique),
// pas d'une extrapolation des positions d'aujourd'hui.
import { currentMonthKey, toNum } from './format'
import { POCKET_COLORS } from './constants'
import { couleurDansLaPoche } from './couleurSupport'
import { detailParMois } from './detailHistorique'

const LIBELLE_POCHE = {
  liquidites: 'Liquidités',
  bourse: 'ETF & fonds',
  actions: 'Actions en direct',
  crypto: 'Crypto',
  trading: 'Trading',
}
// Poches sans « lignes » dedans : en mode Détail, elles restent elles-mêmes.
const SANS_LIGNES = ['liquidites', 'trading']
// Ordre d'empilement : le sûr en bas, le volatil en haut. La courbe se lit
// alors comme le donut, du plus stable au plus mouvant.
const ORDRE = ['liquidites', 'bourse', 'actions', 'crypto', 'trading']

/** Les montants par poche d'un mois — `bourse` porte fonds + actions en direct. */
export function pochesDuMois(h) {
  const actions = toNum(h.actions)
  return {
    liquidites: toNum(h.liquidites),
    // Les vieux mois ne savaient pas séparer : tout leur marché actions reste
    // du côté des fonds, ce qui est exactement ce qu'ils affirmaient.
    bourse: Math.max(0, toNum(h.bourse) - actions),
    actions,
    crypto: toNum(h.crypto),
    // La colonne v1 reprend du service avec le carnet de trading : sa poche
    // à elle, plus fondue dans la crypto.
    trading: toNum(h.trading),
  }
}

/**
 * Séries + points de la courbe.
 *
 * @param {Array} entries  historique traité (processHistory)
 * @param {'poches'|'detail'} niveau
 * @param {Array} supports  [{ id, nom, poche, symbole, items }] — le journal
 *                            d'achats, qui permet de détailler les mois passés
 * @returns {{series: Array<{key,label,color,poche}>, data: Array}}
 */
export function seriesEvolution(entries = [], niveau = 'poches', supports = [], moisActuel = currentMonthKey()) {
  const parMois = entries.map((h) => ({ h, poches: pochesDuMois(h) }))

  if (niveau !== 'detail') {
    const series = ORDRE.filter((k) => parMois.some(({ poches }) => poches[k] > 0)).map((k) => ({
      key: k,
      label: LIBELLE_POCHE[k],
      color: POCKET_COLORS[k],
      poche: k,
    }))
    return { series, data: parMois.map(({ h, poches }) => ({ h, valeurs: poches })) }
  }

  // Détail : une série par ligne détenue. Le passé se détaille lui aussi —
  // le journal d'achats dit ce qu'on possédait chaque mois, il n'y a rien à
  // attendre ni à inventer (voir utils/detailHistorique).
  const parLigne = detailParMois(entries, supports, moisActuel)
  const vues = new Map()
  const rangs = {}
  for (const { lignes } of parLigne)
    for (const d of lignes) {
      if (vues.has(d.id)) continue
      rangs[d.poche] = (rangs[d.poche] || 0) + 1
      vues.set(d.id, {
        key: d.id,
        label: d.nom,
        color: couleurDansLaPoche(d, rangs[d.poche] - 1, POCKET_COLORS[d.poche]),
        poche: d.poche,
      })
    }
  // Les poches sans « lignes » (cash, trading) restent des séries de poche.
  const pochesPleines = SANS_LIGNES.filter((k) => parMois.some(({ poches }) => poches[k] > 0))
  const series = [
    ...pochesPleines.map((k) => ({ key: k, label: LIBELLE_POCHE[k], color: POCKET_COLORS[k], poche: k })),
    ...[...vues.values()].sort((a, b) => ORDRE.indexOf(a.poche) - ORDRE.indexOf(b.poche)),
  ]

  // ⚠️ TOUTES les séries reçoivent une valeur à CHAQUE mois, quitte à ce que ce
  // soit zéro. Une clé absente coupe l'aire empilée : la courbe se fendait en
  // deux et donnait à lire une chute qui n'a jamais eu lieu.
  const cles = series.map((s) => s.key)
  const data = parLigne.map(({ h, lignes }, i) => {
    const valeurs = Object.fromEntries(cles.map((k) => [k, 0]))
    for (const k of pochesPleines) valeurs[k] = parMois[i].poches[k]
    for (const d of lignes) valeurs[d.id] = (valeurs[d.id] || 0) + d.montant
    return { h, valeurs }
  })

  return { series, data }
}
