// 📒 Tracker de trading — fonctions PURES, testées.
//
// Le besoin, tel qu'il a été exprimé : « je pose ma balance de départ,
// j'ajoute mes gains/pertes réalisés jour par jour, et je vois la balance
// monter ou descendre avec le pourcentage écrit ». Rien de plus : pas de
// journal par trade, pas de cours, pas de jugement — un carnet de résultats.
//
// Deux listes, deux natures d'argent, jamais confondues :
//   • `mouvements` : dépôts et retraits — l'argent qu'ON déplace. Le premier
//     dépôt EST la balance de départ.
//   • `resultats`  : les gains/pertes RÉALISÉS, un montant signé par jour —
//     l'argent que le trading crée ou détruit.
//
// Le % total se rapporte au TOTAL DÉPOSÉ (tout l'argent mis au travail depuis
// le début), pas à la balance : retirer ses gains ne doit pas gonfler la
// performance affichée. Le % d'un jour se rapporte à la balance au début de
// ce jour — c'est le rendement de la journée sur le capital qui travaillait.
import { toNum } from './format'

const parJour = (date) => String(date || '').slice(0, 10)

/**
 * L'état complet du tracker, calculé d'un seul tenant.
 *
 * @param {object} trading  { mouvements: [{id,date,montant,type}], resultats: [{id,date,montant}] }
 * @returns {{
 *   balance, totalDepose, totalRetire, capitalNet, pnlTotal, pnlPct,
 *   jours: Array<{date, resultats, mouvements, montant, pctDuJour, balanceApres}>,
 *   courbe: Array<{date, balance}>,
 *   joursGagnants, joursPerdants
 * }} `jours` est antichronologique (le journal se lit du plus récent),
 *    `courbe` chronologique (une courbe se lit de gauche à droite).
 */
export function etatTrading(trading = {}) {
  const mouvements = (trading.mouvements || []).filter((m) => m && toNum(m.montant) > 0)
  const resultats = (trading.resultats || []).filter((r) => r && toNum(r.montant) !== 0)

  // Tout est rejoué CHRONOLOGIQUEMENT, les mouvements d'un jour avant ses
  // résultats : un dépôt du matin travaille dès le jour même, et le % du jour
  // se mesure sur la balance une fois le dépôt posé.
  const evenements = [
    ...mouvements.map((m) => ({ ...m, genre: 'mouvement' })),
    ...resultats.map((r) => ({ ...r, genre: 'resultat' })),
  ].sort(
    (a, b) =>
      parJour(a.date).localeCompare(parJour(b.date)) ||
      (a.genre === 'mouvement' ? 0 : 1) - (b.genre === 'mouvement' ? 0 : 1)
  )

  let balance = 0
  let totalDepose = 0
  let totalRetire = 0
  const jours = []
  let courant = null

  for (const e of evenements) {
    const jour = parJour(e.date)
    if (!courant || courant.date !== jour) {
      courant = { date: jour, resultats: [], mouvements: [], montant: 0, balanceDebut: balance }
      jours.push(courant)
    }
    const montant = toNum(e.montant)
    if (e.genre === 'mouvement') {
      const retrait = e.type === 'retrait'
      balance += retrait ? -montant : montant
      if (retrait) totalRetire += montant
      else totalDepose += montant
      // compteId voyage avec l'écriture : le journal dit d'où vient l'argent
      courant.mouvements.push({ id: e.id, type: retrait ? 'retrait' : 'depot', montant, compteId: e.compteId ?? null })
      // La base du % du jour inclut le mouvement : cet argent travaille (ou
      // ne travaille plus) dès aujourd'hui.
      courant.balanceDebut = balance - courant.montant
    } else {
      balance += montant
      courant.montant += montant
      courant.resultats.push({ id: e.id, montant })
    }
    courant.balanceApres = balance
  }

  for (const j of jours) {
    j.pctDuJour = j.balanceDebut > 0 && j.resultats.length ? j.montant / j.balanceDebut : null
    delete j.balanceDebut
  }

  const pnlTotal = resultats.reduce((s, r) => s + toNum(r.montant), 0)
  return {
    balance,
    totalDepose,
    totalRetire,
    capitalNet: totalDepose - totalRetire,
    pnlTotal,
    // Rapporté à TOUT l'argent déposé : retirer ses gains ne gonfle pas le %.
    // null tant que rien n'a été tradé — « 0 % » se lirait comme une
    // performance nulle alors qu'il n'y a encore rien à mesurer.
    pnlPct: totalDepose > 0 && resultats.length ? pnlTotal / totalDepose : null,
    jours: [...jours].reverse(),
    courbe: jours.map((j) => ({ date: j.date, balance: j.balanceApres })),
    joursGagnants: jours.filter((j) => j.resultats.length && j.montant > 0).length,
    joursPerdants: jours.filter((j) => j.resultats.length && j.montant < 0).length,
  }
}
