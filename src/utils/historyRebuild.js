// Reconstitution de l'historique mensuel à partir de données exactes —
// fonctions PURES, testées.
//
// L'idée : l'app connaît déjà la DATE de chaque achat et de chaque vente. On
// sait donc exactement combien de parts d'ETF, d'ETH et de BTC tu détenais au
// dernier jour de n'importe quel mois passé. Ce qui manquait, c'est le PRIX de
// l'époque — il arrive maintenant de /cours-historique.json, publié par le
// robot du CI (voir scripts/fetch-cours.mjs).
//
//     quantité détenue fin mars (exacte)  ×  cours de clôture de mars (exact)
//     = ce que valait ton portefeuille fin mars.
//
// Côté liquidités, le relevé bancaire imprime le solde du dernier jour de
// chaque mois qu'il traverse : c'est également une donnée exacte.
//
// Deux règles de prudence tiennent tout le module :
//   • le MOIS EN COURS n'est jamais touché — il n'est pas fini, sa photo se
//     complète toute seule jusqu'au 31 ;
//   • un mois n'est reconstitué que si on a TOUT ce qu'il faut. À la moindre
//     donnée manquante (cours du mois absent, solde bancaire inconnu), le mois
//     est laissé tel quel et la raison est affichée.

import { enrichPurchase, isSale } from './calculations'
import { currentMonthKey, monthKey, toNum, uuid } from './format'

// Dernier jour du mois « YYYY-MM » → « YYYY-MM-DD »
export const finDeMois = (mois) => {
  const [y, m] = String(mois).split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/**
 * Quantité détenue à une date donnée (incluse) : achats et cadeaux ajoutent,
 * ventes retranchent. Même ordre chronologique que aggregatePurchases (un achat
 * du même jour compte avant la vente : on ne peut vendre que ce qu'on a).
 */
export function quantiteA(items = [], dateISO) {
  const chrono = [...items]
    .filter((i) => String(i.date || '') <= dateISO)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || (isSale(a) ? 1 : 0) - (isSale(b) ? 1 : 0))
  let qte = 0
  for (const item of chrono) {
    if (isSale(item)) qte = Math.max(0, qte - toNum(item.qte))
    else qte += enrichPurchase(item, 0).qte
  }
  return qte
}

// Cours de clôture d'un mois pour une clé de /cours-historique.json
const coursDuMois = (histo, cle, mois) => {
  const v = histo?.[cle]?.mensuel?.[mois]
  return Number.isFinite(v) && v > 0 ? v : null
}

/**
 * Prépare la reconstitution, sans rien écrire.
 *
 * @param {object} p
 * @param {any} p.data                 document complet de l'app (forme : docs/AUDIT_00_INVENTAIRE.md)
 * @param {Record<string,number>} p.soldesParMois   { 'YYYY-MM': solde du compte relevé }
 * @param {object} p.coursHistorique   contenu de /cours-historique.json (.historique)
 * @param {number} p.autresComptes     total des comptes non couverts par un relevé (0 si aucun)
 * @returns {{
 *   mois: Array<{mois: string, ok: boolean, manque: string[], avant: object|null,
 *                liquidites: number, bourse: number, crypto: number, ecart: number}>,
 *   pretes: Array<object>,   // entrées d'historique à écrire
 *   moisCourant: string,
 * }}
 */
export function preparerReconstitution({ data, soldesParMois = {}, coursHistorique = null, autresComptes = 0 }) {
  /** @type {any} */ // le document utilisateur : forme décrite dans docs/AUDIT_00_INVENTAIRE.md
  const courant = currentMonthKey()
  const histo = data?.historique || []
  const tickerBourse = data?.bourse?.ticker || 'ESE.PA'

  const mois = Object.keys(soldesParMois)
    .filter((m) => m < courant) // ⚠️ jamais le mois en cours : il n'est pas fini
    .sort()
    .map((m) => {
      const fin = finDeMois(m)
      const manque = []

      const qteBourse = quantiteA(data?.bourse?.items, fin)
      const qteEth = quantiteA(data?.cryptoEth?.items, fin)
      const qteBtc = quantiteA(data?.cryptoBtc?.items, fin)

      // Un cours n'est réclamé que si on détenait effectivement quelque chose :
      // inutile de bloquer un mois de mars parce qu'on n'a pas le cours du BTC
      // alors qu'on n'en avait pas encore acheté.
      const prix = (cle, qte, label) => {
        if (qte <= 0) return 0
        const p = coursDuMois(coursHistorique, cle, m)
        if (p == null) {
          manque.push(label)
          return 0
        }
        return p
      }
      const pBourse = prix(tickerBourse, qteBourse, `cours ${tickerBourse}`)
      const pEth = prix('ETH', qteEth, 'cours ETH')
      const pBtc = prix('BTC', qteBtc, 'cours BTC')

      const liquidites = Math.round(toNum(soldesParMois[m]) + toNum(autresComptes))
      const bourse = Math.round(qteBourse * pBourse)
      const crypto = Math.round(qteEth * pEth + qteBtc * pBtc)

      const avant = histo.find((h) => monthKey(h.date) === m) || null
      const netAvant = avant ? toNum(avant.liquidites) + toNum(avant.bourse) + toNum(avant.crypto) + toNum(avant.trading) : 0
      const ecart = liquidites + bourse + crypto - netAvant

      return {
        mois: m,
        ok: manque.length === 0,
        manque,
        avant,
        liquidites,
        bourse,
        crypto,
        qteBourse,
        qteEth,
        qteBtc,
        ecart: avant ? ecart : null,
      }
    })

  const pretes = mois
    .filter((m) => m.ok)
    .map((m) => ({
      id: m.avant?.id || uuid(),
      date: finDeMois(m.mois),
      liquidites: m.liquidites,
      bourse: m.bourse,
      crypto: m.crypto,
      trading: toNum(m.avant?.trading),
    }))

  return { mois, pretes, moisCourant: courant }
}

/**
 * Fusionne les entrées reconstituées dans l'historique existant.
 * Les mois non reconstitués (dont le mois en cours) sont conservés à
 * l'identique : on ne réécrit QUE ce qu'on sait exactement.
 */
export function fusionnerHistorique(historique = [], entrees = []) {
  const remplaces = new Set(entrees.map((e) => monthKey(e.date)))
  return [...historique.filter((h) => !remplaces.has(monthKey(h.date))), ...entrees].sort((a, b) =>
    String(a.date).localeCompare(String(b.date))
  )
}
