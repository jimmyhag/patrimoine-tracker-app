// 🔬 Le troisième niveau de lecture du patrimoine — fonctions PURES, testées.
//
//   1. le TOTAL          → « combien j'ai »        (héro)
//   2. les POCHES        → « réparti comment »     (donut, allocation)
//   3. les SUPPORTS ici  → « et dans le détail ? » (chaque ligne détenue)
//
// ⚠️ Ce module COMPTE, il ne juge pas. Il a remplacé un module de concentration
// qui signalait « cette ligne pèse trop lourd » : décider qu'une part est trop
// grosse n'appartient pas à l'app. Quelqu'un qui vise 45 % de crypto et met 43
// points sur ETH a fait un choix, pas une erreur — la cible de la poche est SA
// décision, sa composition aussi. L'app montre les parts, avec assez de
// précision pour qu'on voie ce qu'on fait ; c'est tout ce dont on a besoin
// pour trancher soi-même.
import { toNum } from './format'

/**
 * Toutes les lignes détenues, à plat, avec leur part.
 *
 * @param {Array} lignes        [{ id, nom, poche, type, symbole, montant, investi }]
 * @param {number} base         total (valeur) sur lequel `poids` est rapporté
 * @param {number} [baseInvesti] total (argent mis) sur lequel `poidsInvesti` est
 *                               rapporté — le donut lit l'un ou l'autre selon
 *                               son interrupteur Valeur / Investi.
 * @returns {Array<{id, nom, poche, type, symbole, montant, poids, poidsInvesti, poidsPoche, poidsPocheInvesti}>}
 *          triées par montant décroissant. `poids` et `poidsInvesti` se
 *          rapportent au TOUT (le donut entier) ; `poidsPoche` et
 *          `poidsPocheInvesti` à la seule poche du support — les questions ne
 *          se répondent pas pareil : « ETH pèse 12 % de tout ce que j'ai » et
 *          « ETH, c'est 43 % de ma crypto » ne disent pas la même chose.
 */
export function detailSupports(lignes = [], base = 0, baseInvesti = 0) {
  const gardees = lignes
    .filter((l) => l && toNum(l.montant) > 0)
    .map((l) => ({
      id: l.id || `${l.poche}:${l.nom}`,
      nom: l.nom || '—',
      poche: l.poche,
      type: l.type || '',
      symbole: l.symbole || '',
      montant: toNum(l.montant),
      // Le prix payé pour cette ligne (valeur − gains/pertes latents) : la
      // lecture « Investi » a besoin des deux chiffres côte à côte.
      investi: toNum(l.investi),
    }))
  const total = toNum(base) > 0 ? toNum(base) : gardees.reduce((s, l) => s + l.montant, 0)
  const totalInvesti = toNum(baseInvesti) > 0 ? toNum(baseInvesti) : gardees.reduce((s, l) => s + l.investi, 0)
  const parPoche = {}
  const parPocheInvesti = {}
  for (const l of gardees) {
    parPoche[l.poche] = (parPoche[l.poche] || 0) + l.montant
    parPocheInvesti[l.poche] = (parPocheInvesti[l.poche] || 0) + l.investi
  }
  return gardees
    .map((l) => ({
      ...l,
      poids: total > 0 ? l.montant / total : 0,
      // Part de CE SUPPORT dans le donut ENTIER, lue sur l'argent mis — pas à
      // confondre avec poidsPocheInvesti, relative à la seule poche.
      poidsInvesti: totalInvesti > 0 ? l.investi / totalInvesti : 0,
      poidsPoche: parPoche[l.poche] > 0 ? l.montant / parPoche[l.poche] : 0,
      // Même part, calculée sur le prix payé : « ETH, c'est 86 % de ma crypto
      // aujourd'hui — mais 70 % de ce que j'y ai mis ».
      poidsPocheInvesti: parPocheInvesti[l.poche] > 0 ? l.investi / parPocheInvesti[l.poche] : 0,
    }))
    .sort((a, b) => b.montant - a.montant)
}

/** Les lignes d'une poche donnée, dans le même ordre. */
export const supportsDeLaPoche = (details = [], poche) => details.filter((d) => d.poche === poche)
