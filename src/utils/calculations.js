// SEULE source des calculs métier — fonctions pures, portées à l'identique de la v1
// (mêmes formules ⇒ mêmes totaux, PRU et PnL que l'app en production).
import { SAVINGS_PRODUCTS } from './constants'
// cibleCrypto vient d'investSections (voir là-bas pourquoi) et reste réexportée
// ici : c'est l'adresse que connaissent les écrans depuis toujours.
import { cibleCrypto, pochePresente } from './investSections'
export { cibleCrypto }
import { detailSupports } from './detailSupports'
import { etatTrading } from './tradingTracker'
import { computeMisesDeCote } from './misesDeCote'
import { bilanDuMois } from './depensesMois'
import { toNum, monthKey, todayISO } from './format'
import { reculerAuJourOuvre } from './joursFeries'

// ---- Comptes ----

// Normalise un compte + rendement annuel estimé = taux × solde.
// Si le compte est un produit réglementé (Livret A, LDDS, LEP…), son taux
// officiel est appliqué automatiquement (constants.SAVINGS_PRODUCTS) et suit
// les révisions sans re-saisie ; sinon le taux stocké fait foi.
function normalizeAccount(compte) {
  const solde = toNum(compte.solde)
  const produit = compte.produit && SAVINGS_PRODUCTS[compte.produit] ? compte.produit : null
  const tauxOfficiel = produit ? SAVINGS_PRODUCTS[produit].taux : null
  const taux = tauxOfficiel != null ? tauxOfficiel : toNum(compte.taux)
  const plafond = produit ? SAVINGS_PRODUCTS[produit].plafond : null
  return {
    ...compte,
    solde,
    taux,
    tauxAuto: tauxOfficiel != null,
    plafondDepasse: plafond != null && solde > plafond,
    rendement: taux * solde,
  }
}

// Agrégats des comptes : totaux + répartitions par banque et par type
export function aggregateAccounts(comptes = []) {
  const rows = comptes.map(normalizeAccount)
  const totalSolde = rows.reduce((s, c) => s + c.solde, 0)
  const totalRendement = rows.reduce((s, c) => s + c.rendement, 0)
  // Épargne sécurisée : les comptes de type « Épargne » (livrets) — poche à part
  const totalEpargne = rows.filter((c) => c.type === 'Épargne').reduce((s, c) => s + c.solde, 0)
  const groupBy = (field) => {
    const map = new Map()
    for (const c of rows) {
      const k = c[field] || 'Autre'
      map.set(k, (map.get(k) || 0) + c.solde)
    }
    return [...map.entries()]
      .map(([label, montant]) => ({
        label,
        montant,
        poids: totalSolde > 0 ? montant / totalSolde : 0,
      }))
      .sort((a, b) => b.montant - a.montant)
  }
  return { rows, totalSolde, totalEpargne, totalRendement, parBanque: groupBy('banque'), parType: groupBy('type') }
}

// ---- Achats & ventes (bourse & crypto) ----

export const isSale = (item) => item?.type === 'vente'
// Cadeau/récompense : quantité reçue sans contrepartie (brut 0 ⇒ dilue le PRU)
export const isGift = (item) => item?.type === 'don'

// Enrichit un achat : frais € = brut × fraisPct ; qté = net ÷ prixAchat (sauf qté stockée)
export function enrichPurchase(item, cours) {
  const montantBrut = toNum(item.montantBrut)
  const prixAchat = toNum(item.prixAchat)
  const fraisPct = toNum(item.fraisPct)
  const frais = montantBrut * fraisPct
  const montantNet = montantBrut - frais
  const qte =
    item.qte != null && item.qte !== '' ? toNum(item.qte) : prixAchat > 0 ? montantNet / prixAchat : 0
  const valeur = qte * toNum(cours)
  const pnl = valeur - montantBrut
  const pnlPct = montantBrut > 0 ? pnl / montantBrut : 0
  return { ...item, montantBrut, prixAchat, fraisPct, frais, montantNet, qte, valeur, pnl, pnlPct }
}

// Enrichit une vente : brut = qté × prix de vente ; net encaissé = brut − frais.
// pnl (réalisé, vs PRU du moment) est complété par aggregatePurchases.
function enrichSale(item) {
  const qte = toNum(item.qte)
  const prixVente = toNum(item.prixVente)
  const fraisPct = toNum(item.fraisPct)
  const montantBrut = qte * prixVente
  const frais = montantBrut * fraisPct
  const montantNet = montantBrut - frais
  return { ...item, qte, prixVente, fraisPct, montantBrut, frais, montantNet, valeur: 0, pnl: 0, pnlPct: 0 }
}

// Agrégats d'une section : PRU = coût de base restant ÷ qté restante.
// Les ventes sortent du stock au PRU du moment (coût moyen) ⇒ PnL réalisé
// = net encaissé − base sortie ; pnlNet total = latent + réalisé.
export function aggregatePurchases(items = [], cours = 0) {
  // Chronologique : achats avant ventes le même jour (on ne peut vendre que ce qu'on a)
  const chrono = [...items].sort(
    (a, b) => String(a.date).localeCompare(String(b.date)) || (isSale(a) ? 1 : 0) - (isSale(b) ? 1 : 0)
  )
  let qteHeld = 0
  let baseHeld = 0 // coût de base (net investi) des unités encore détenues
  let pnlRealise = 0
  let encaisse = 0
  const rows = chrono.map((item) => {
    if (!isSale(item)) {
      const r = enrichPurchase(item, cours)
      qteHeld += r.qte
      baseHeld += r.montantNet
      return r
    }
    const r = enrichSale(item)
    const pru = qteHeld > 0 ? baseHeld / qteHeld : 0
    const coutBase = Math.min(r.qte, qteHeld) * pru // borné : on ne sort pas plus que détenu
    r.pnl = r.montantNet - coutBase
    r.pnlPct = coutBase > 0 ? r.pnl / coutBase : 0
    qteHeld = Math.max(0, qteHeld - r.qte)
    baseHeld = Math.max(0, baseHeld - coutBase)
    pnlRealise += r.pnl
    encaisse += r.montantNet
    return r
  })

  const achats = rows.filter((r) => !isSale(r))
  const investiBrut = achats.reduce((s, r) => s + r.montantBrut, 0)
  const frais = rows.reduce((s, r) => s + r.frais, 0)
  const investiNet = achats.reduce((s, r) => s + r.montantNet, 0)
  const pru = qteHeld > 0 ? baseHeld / qteHeld : 0
  const valeur = qteHeld * toNum(cours)
  const pnlLatent = valeur - baseHeld
  const pnlNet = pnlLatent + pnlRealise
  const pnlPct = investiNet > 0 ? pnlNet / investiNet : 0
  return {
    rows, nb: rows.length, nbAchats: achats.length, nbVentes: rows.length - achats.length,
    investiBrut, frais, investiNet, qte: qteHeld, pru, cours: toNum(cours), valeur,
    // 💶 Ce que TU as payé pour ce que tu détiens ENCORE — sans les gains ou
    // pertes latents (valeur = coutDetenu + pnlLatent, toujours). C'est la base
    // de la lecture « Investi » de l'allocation : où j'ai mis mon argent, pas
    // ce que le marché en a fait depuis.
    coutDetenu: baseHeld,
    pnlLatent, pnlRealise, encaisse, pnlNet, pnlPct,
    // ⚠️ On DÉTIENT quelque chose, mais aucun cours n'est connu (support ajouté
    // à la main, API muette au tout premier appel). La valeur vaut alors 0 et la
    // perte affichée est de 100 % — deux chiffres faux présentés comme sûrs.
    // On ne devine aucune valorisation : on signale, et l'écran le dit.
    coursInconnu: qteHeld > 0 && toNum(cours) <= 0,
  }
}

// Répartition des achats (ventes et cadeaux exclus) par tranche de prix d'achat
export function priceBuckets(allRows = [], edges = []) {
  const rows = allRows.filter((r) => !isSale(r) && !isGift(r))
  const buckets = []
  for (let i = 0; i < edges.length - 1; i++) {
    const [min, max] = [edges[i], edges[i + 1]]
    const inBucket = rows.filter((r) => r.prixAchat >= min && r.prixAchat < max)
    if (!inBucket.length) continue
    buckets.push({
      min,
      max,
      nb: inBucket.length,
      montant: inBucket.reduce((s, r) => s + r.montantBrut, 0),
    })
  }
  const total = buckets.reduce((s, b) => s + b.montant, 0)
  return buckets.map((b) => ({ ...b, poids: total > 0 ? b.montant / total : 0 }))
}

// Regroupe les opérations par mois (ordre antichronologique) avec sous-totaux
// (achats, cadeaux et ventes comptés séparément)
export function groupPurchasesByMonth(rows = []) {
  const map = new Map()
  for (const r of rows) {
    const k = monthKey(r.date)
    if (!map.has(k)) map.set(k, [])
    map.get(k).push(r)
  }
  return [...map.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, items]) => {
      const detenu = items.filter((r) => !isSale(r)) // achats + cadeaux (positions entrées)
      const achats = detenu.filter((r) => !isGift(r))
      return {
        key,
        items: [...items].sort((a, b) => String(b.date).localeCompare(String(a.date))),
        nb: items.length,
        nbAchats: achats.length,
        nbDons: detenu.length - achats.length,
        nbVentes: items.length - detenu.length,
        totalBrut: achats.reduce((s, r) => s + r.montantBrut, 0),
        totalValeur: detenu.reduce((s, r) => s + r.valeur, 0),
        totalEncaisse: items.reduce((s, r) => s + (isSale(r) ? r.montantNet : 0), 0),
      }
    })
}

// Totaux d'achats par plateforme (pied de tableau, ventes et cadeaux exclus)
export function platformTotals(rows = []) {
  const map = new Map()
  for (const r of rows) {
    if (isSale(r) || isGift(r)) continue
    const k = r.plateforme || 'Autre'
    map.set(k, (map.get(k) || 0) + r.montantBrut)
  }
  return [...map.entries()]
    .map(([label, montant]) => ({ label, montant }))
    .sort((a, b) => b.montant - a.montant)
}

// Impact trésorerie d'une opération : négatif pour un achat (le brut sort du
// compte), positif pour une vente (le net encaissé y rentre), nul pour un cadeau.
export function cashImpact(item) {
  if (isGift(item)) return 0
  if (isSale(item)) return toNum(item.qte) * toNum(item.prixVente) * (1 - toNum(item.fraisPct))
  return -toNum(item.montantBrut)
}

// ---- Historique ----

// Trie par date et calcule net (total), épargne (Δ vs mois précédent) et évolution %.
// Le Δ existe dès qu'un mois précédent existe (même à patrimoine nul ou négatif) ;
// l'évolution % n'a de sens que sur une base strictement positive.
export function processHistory(historique = []) {
  const sorted = [...historique].sort((a, b) => String(a.date).localeCompare(String(b.date)))
  let prev = null
  return sorted.map((h) => {
    const liquidites = toNum(h.liquidites)
    const bourse = toNum(h.bourse)
    const crypto = toNum(h.crypto)
    const trading = toNum(h.trading)
    // `bourse` porte TOUT le marché actions (fonds + actions en direct) depuis
    // le schéma v1 : on ne peut pas le changer sans réécrire les mois déjà
    // enregistrés. `actions` en est la part détenue en direct, absente des
    // vieux mois — d'où le zéro, qui veut dire « on ne savait pas les séparer ».
    const actions = toNum(h.actions)
    const details = Array.isArray(h.details) ? h.details : []
    const net = liquidites + bourse + crypto + trading
    const epargne = prev != null ? net - prev : null
    const evolPct = prev != null && prev > 0 ? (net - prev) / prev : null
    prev = net
    return { ...h, liquidites, bourse, crypto, trading, actions, details, net, epargne, evolPct }
  })
}

// Moyenne mensuelle sur les n derniers mois connus.
//
// `champ` dit CE QU'ON MOYENNE, et le choix n'est pas cosmétique :
//   'epargne'       = variation du patrimoine — cours compris
//   'epargneReelle' = argent frais réellement mis de côté (voir splitSavings)
//
// Pour répondre à « tu épargnes combien par mois ? », seul le second a un
// sens : une crypto qui prend 500 € n'est pas de l'épargne, et un marché qui
// baisse ne veut pas dire qu'on a épargné négatif.
export function avgSavings(processedHistory = [], n = 6, champ = 'epargne') {
  const deltas = processedHistory.map((h) => h[champ]).filter((e) => e != null).slice(-n)
  return deltas.length ? deltas.reduce((s, e) => s + e, 0) / deltas.length : 0
}

// Flux investis par mois, toutes sections confondues : argent sorti de la poche
// (achats au brut) moins argent encaissé (ventes au net). Les cadeaux comptent 0.
export function monthlyInvestFlows(sections = []) {
  const map = new Map()
  for (const items of sections) {
    for (const it of items || []) {
      let flux = 0
      if (isSale(it)) flux = -(toNum(it.qte) * toNum(it.prixVente) * (1 - toNum(it.fraisPct)))
      else if (!isGift(it)) flux = toNum(it.montantBrut)
      if (!flux) continue
      const k = monthKey(it.date)
      map.set(k, (map.get(k) || 0) + flux)
    }
  }
  return map
}

// Décompose le Δ mensuel : épargne réelle (argent frais = Δ liquidités + flux
// investis du mois) vs effet marché (le reste du Δ, dû aux cours).
// Invariant : epargneReelle + effetMarche = epargne.
export function splitSavings(processedHistory = [], flows = new Map()) {
  let prev = null
  return processedHistory.map((h) => {
    let epargneReelle = null
    let effetMarche = null
    if (h.epargne != null && prev) {
      const flux = flows.get(monthKey(h.date)) || 0
      epargneReelle = h.liquidites - prev.liquidites + flux
      effetMarche = h.epargne - epargneReelle
    }
    prev = h
    return { ...h, epargneReelle, effetMarche }
  })
}

// ---- Rééquilibrage ----

// Poches réellement INVESTIES. Règle de la maison : l'app ne conseille jamais
// d'alléger une position déjà prise. Un investissement fait est fait — le
// défaire coûte de l'impôt sur la plus-value, des frais, et casse un prix de
// revient construit sur des années, tout ça pour rattraper un pourcentage.
// Le rééquilibrage se fait donc par les VERSEMENTS À VENIR : on oriente
// l'argent neuf vers les poches en retard, jamais on ne vide celles en avance.
//
// Liquidités et livrets n'en font pas partie : y puiser pour investir n'est
// pas défaire un investissement, c'est en faire un.
const POCHES_INVESTIES = new Set([
  'bourse', 'actions', 'crypto', 'cryptoEth', 'cryptoBtc', 'cryptoAutres',
])

/**
 * Poches dont le poids dévie de la cible de plus de `seuil` (en points de part).
 * Ignore les poches vides sans cible ; tri par écart décroissant.
 *
 * Champs rendus :
 *   ajustement  écart à la cible en € (>0 = en retard, <0 = en avance).
 *               ⚠️ Un ajustement négatif sur une poche investie n'est PAS une
 *               invitation à vendre — voir `action`.
 *   action      'renforcer' : y diriger de l'argent neuf
 *               'pause'     : poche investie en avance ⇒ ne plus la renforcer
 *               'redeployer': cash/livret en avance ⇒ à placer ailleurs
 *   apportAilleurs  € à verser dans les AUTRES poches pour revenir à la cible
 *                   sans rien vendre (null si la cible est nulle : aucun
 *                   apport fini n'y suffirait).
 */
export function rebalanceSuggestions(allocation = [], totalClasses = 0, seuil = 0.05) {
  if (!(totalClasses > 0)) return []
  return allocation
    .filter((a) => a.cible > 0 || a.montant > 0)
    .map((a) => {
      const ecart = a.poids - a.cible
      const ajustement = (a.cible - a.poids) * totalClasses
      const investie = POCHES_INVESTIES.has(a.key)
      const enAvance = ajustement < 0
      // Faire redescendre une poche à sa cible sans la toucher revient à
      // agrandir le total : montant / cible = nouveau total nécessaire.
      const apportAilleurs =
        enAvance && a.cible > 0 ? Math.max(0, a.montant / a.cible - totalClasses) : null
      return {
        ...a,
        ecart,
        ajustement,
        investie,
        action: !enAvance ? 'renforcer' : investie ? 'pause' : 'redeployer',
        apportAilleurs,
      }
    })
    .filter((a) => Math.abs(a.ecart) > seuil)
    .sort((a, b) => Math.abs(b.ecart) - Math.abs(a.ecart))
}

// ---- Dépenses prévues (provisions) ----


// ---- Budget mensuel (partagé Objectifs / guide de configuration) ----

/**
 * 💶 Le revenu à retenir pour les calculs THÉORIQUES (capacité d'épargne, taux
 * d'épargne, contrôle des budgets).
 *
 * Salaire fixe + primes lissées sur douze mois. Une prime trimestrielle de
 * 900 € vaut 300 €/mois : la compter comme un revenu du seul mois où elle tombe
 * ferait sauter la capacité d'épargne un mois sur trois, et sous-estimerait les
 * deux autres.
 *
 * ⚠️ Ce chiffre ne sert PAS au Conseiller. Lui part des soldes réels : le mois
 * où la prime arrive, le compte est plus garni, donc le montant à placer est
 * plus élevé — tout seul, sans qu'on ait à lui déclarer quoi que ce soit. Rien
 * n'a donc besoin d'être « détecté ».
 */
export function revenuMoyen(objectifs = {}) {
  return toNum(objectifs.revenuMensuel) + toNum(objectifs.primesAnnuelles) / 12
}

/**
 * Capacité d'épargne et argent de secours cible — LA formule de référence, pour
 * que le guide, la page Objectifs et l'Accueil affichent toujours les mêmes
 * chiffres.
 *
 * @param {object} [o] les objectifs de l'utilisateur (data.objectifs)
 * @param {number} [o.revenuMensuel]     salaire net mensuel
 * @param {number} [o.primesAnnuelles]   primes en euros PAR AN (lissées sur 12)
 * @param {number} [o.coutVieMensuel]    dépenses obligatoires mensuelles
 * @param {number} [o.budgetLoisirs]     budget plaisir mensuel
 * @param {number} [o.fondsSecuriteMois] nombre de mois de secours visés
 * @returns {{revenu: number, coutVie: number, loisirs: number, mois: number,
 *   capacite: number|null, matelasCible: number}} capacite vaut null tant que
 *   revenu ou coût de vie manquent — on ne devine pas une capacité d'épargne.
 */
export function computeBudget({ revenuMensuel, primesAnnuelles, coutVieMensuel, budgetLoisirs, fondsSecuriteMois } = {}) {
  const revenu = revenuMoyen({ revenuMensuel, primesAnnuelles })
  const coutVie = toNum(coutVieMensuel)
  const loisirs = toNum(budgetLoisirs)
  const mois = toNum(fondsSecuriteMois)
  const capacite = revenu > 0 && coutVie > 0 ? revenu - coutVie - loisirs : null
  const matelasCible = coutVie * mois
  return { revenu, coutVie, loisirs, mois, capacite, matelasCible }
}

// ---- Cycle de paie ----

const JOUR_MS = 24 * 60 * 60 * 1000

/**
 * 📅 Où en est-on dans le cycle de paie ?
 * Le 3 du mois, il reste presque tout à vivre ; le 28, presque plus rien —
 * la paie arrive. Réserver un mois plein quel que soit le jour immobilise donc
 * de l'argent pour des dépenses DÉJÀ passées.
 *
 * jourPaie : jour du mois où le salaire tombe (1 par défaut = argent reçu en
 * début de mois, il doit tenir jusqu'à la fin). Un mois trop court raccourcit
 * la date d'autant (paie le 31 → 28 février).
 *
 * Retourne { restants, cycle, part } — part = fraction du budget mensuel qu'il
 * reste à couvrir, entre 0 et 1. Le jour de la paie, part vaut 1 : la somme
 * qui vient d'arriver doit tenir tout le cycle.
 *
 * C'est le cycle du jour RÉGLÉ, tel quel : le bilan des dépenses du mois le
 * garde. L'argent à garder pour vivre suit, lui, la paie telle qu'elle arrive
 * (cyclePaieReel : jour ouvré, paie déclarée en avance).
 */
/**
 * @param {number} [jourPaie] jour du mois où le salaire tombe
 * @param {Date}   [today]    injectable pour les tests
 * @returns {{restants: number, cycle: number, part: number}}
 */
export function cyclePaie(jourPaie = 1, today = new Date()) {
  const j = Math.min(31, Math.max(1, Math.round(toNum(jourPaie)) || 1))
  // Date de paie d'un mois donné, ramenée au dernier jour si le mois est court
  const paieDe = (an, mois) => new Date(an, mois, Math.min(j, new Date(an, mois + 1, 0).getDate()))
  const auj = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const ceMois = paieDe(auj.getFullYear(), auj.getMonth())
  const avantPaie = auj < ceMois
  const prochaine = avantPaie ? ceMois : paieDe(auj.getFullYear(), auj.getMonth() + 1)
  const precedente = avantPaie ? paieDe(auj.getFullYear(), auj.getMonth() - 1) : ceMois
  const cycle = Math.max(1, Math.round((prochaine - precedente) / JOUR_MS))
  const restants = Math.max(0, Math.round((prochaine - auj) / JOUR_MS))
  return { restants, cycle, part: Math.min(1, restants / cycle) }
}

// "2026-12-30" → date locale à minuit ; null si la valeur n'est pas une date
const depuisISO = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v ?? ''))
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getMonth() === Number(m[2]) - 1 ? d : null
}

// Une déclaration ne vaut que dans les derniers jours avant la paie : plus tôt,
// l'argent reçu n'est pas la paie du mois (spec paie-en-avance, Q3 et Q5).
const JOURS_DECLARATION = 7

/**
 * 📅 Le cycle de paie tel que l'argent arrive vraiment sur le compte.
 *
 * Deux écarts avec le jour réglé (cyclePaie) :
 *  • une paie qui tombe un samedi, un dimanche ou un jour férié arrive le jour
 *    ouvré d'avant (la paie du 1er janvier est là le 31 décembre) ;
 *  • l'utilisateur peut déclarer sa paie arrivée encore plus tôt
 *    (`paieRecueLe`) : le cycle commence alors ce jour-là et court jusqu'à la
 *    paie d'après, pour que le salaire reçu ne passe pas pour de l'argent à
 *    placer. La déclaration n'est retenue que si elle date des 7 jours qui
 *    précèdent la prochaine paie et n'est pas dans le futur : une fois la paie
 *    passée, elle tombe d'elle-même, rien à effacer.
 *
 * @param {object} [o]
 * @param {number} [o.jourPaie]    jour du mois réglé (1 par défaut)
 * @param {string|null} [o.paieRecueLe] date ISO de la paie déclarée reçue
 * @param {Date}   [o.today]       injectable pour les tests
 * @returns {{restants: number, cycle: number, part: number, prochaine: string,
 *   paieRecueLe: string|null, declarable: boolean}} prochaine : date ISO de la
 *   paie qui termine le cycle ; paieRecueLe : la déclaration retenue, sinon
 *   null ; declarable : la paie qui vient peut être déclarée aujourd'hui.
 */
function cyclePaieReel({ jourPaie = 1, paieRecueLe = null, today = new Date() } = {}) {
  const j = Math.min(31, Math.max(1, Math.round(toNum(jourPaie)) || 1))
  const auj = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  // Les paies avancées autour d'aujourd'hui, dans l'ordre. Une avance ne
  // dépasse jamais quelques jours : du mois d'avant à trois mois plus tard, la
  // liste encadre toujours aujourd'hui et garde la paie d'après la prochaine.
  const paies = [-1, 0, 1, 2, 3].map((k) => {
    const an = auj.getFullYear()
    const mois = auj.getMonth() + k
    return reculerAuJourOuvre(new Date(an, mois, Math.min(j, new Date(an, mois + 1, 0).getDate())))
  })
  const iProchaine = paies.findIndex((p) => p > auj)
  const precedente = paies[iProchaine - 1]
  const prochaine = paies[iProchaine]
  const jours = (a, b) => Math.round((b - a) / JOUR_MS)

  const recue = depuisISO(paieRecueLe)
  const retenue = recue && recue <= auj && jours(recue, prochaine) <= JOURS_DECLARATION ? recue : null
  const debut = retenue || precedente
  const fin = retenue ? paies[iProchaine + 1] : prochaine
  const cycle = Math.max(1, jours(debut, fin))
  const restants = Math.max(0, jours(auj, fin))
  return {
    restants,
    cycle,
    part: Math.min(1, restants / cycle),
    prochaine: todayISO(fin),
    paieRecueLe: retenue ? todayISO(retenue) : null,
    declarable: !retenue && jours(auj, prochaine) <= JOURS_DECLARATION,
  }
}

/**
 * 📅 La paie du mois SUIVANT, arrivée avant la fin de celui-ci.
 *
 * Le salaire de janvier reçu le 30 décembre est bien sur le compte, mais il ne
 * doit pas gonfler la photo de décembre. Quand le jour de paie RÉGLÉ tombe le
 * mois prochain, la déclaration dit combien mettre à part, jusqu'à la fin du
 * mois ; le mois suivant le compte sans rien faire. Le jour réglé, pas le jour
 * avancé : une paie du 1er janvier arrivée le 31 est celle de janvier.
 *
 * @returns {{mois: string, recueLe: string|null, montant: number}|null} null
 *   hors des derniers jours avant cette paie
 */
function paieDuMoisSuivant({ jourPaie = 1, paieRecueLe = null, montant = 0, today = new Date() } = {}) {
  const j = Math.min(31, Math.max(1, Math.round(toNum(jourPaie)) || 1))
  const auj = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const an = auj.getFullYear()
  const mois = auj.getMonth() + 1
  const reglee = new Date(an, mois, Math.min(j, new Date(an, mois + 1, 0).getDate()))
  const reelle = reculerAuJourOuvre(reglee)
  const ouverture = new Date(reelle.getFullYear(), reelle.getMonth(), reelle.getDate() - JOURS_DECLARATION)
  if (auj < ouverture) return null
  const recue = depuisISO(paieRecueLe)
  const retenue = recue && recue >= ouverture && recue <= auj
  return {
    mois: monthKey(todayISO(reglee)),
    recueLe: retenue ? todayISO(recue) : null,
    montant: retenue ? Math.max(0, toNum(montant)) : 0,
  }
}

/**
 * De quoi vivre JUSQU'À la prochaine paie : le budget du mois au prorata des
 * jours qui restent. C'est ce montant que le Conseiller laisse dormir sur le
 * compte courant — le reste peut travailler. La paie est celle qui arrive
 * vraiment (cyclePaieReel) : avancée au jour ouvré, ou déclarée reçue.
 *
 * @param {object} [o]
 * @param {number} [o.coutVie]       dépenses obligatoires mensuelles
 * @param {number} [o.budgetLoisirs] budget plaisir mensuel
 * @param {number} [o.jourPaie]      jour du mois où le salaire tombe (1 par défaut)
 * @param {string|null} [o.paieRecueLe] date ISO de la paie déclarée reçue
 * @param {Date}   [o.today]         injectable pour les tests
 * @returns {{montant: number, budgetMois: number, joursRestants: number, cycle: number,
 *   prochainePaie: string, paieRecueLe: string|null, paieDeclarable: boolean}}
 */
export function budgetJusquaPaie({ coutVie, budgetLoisirs, jourPaie, paieRecueLe, today } = {}) {
  const budgetMois = toNum(coutVie) + toNum(budgetLoisirs)
  const c = cyclePaieReel({ jourPaie, paieRecueLe, today })
  return {
    montant: budgetMois * c.part,
    budgetMois,
    joursRestants: c.restants,
    cycle: c.cycle,
    prochainePaie: c.prochaine,
    paieRecueLe: c.paieRecueLe,
    paieDeclarable: c.declarable,
  }
}

// ---- Projections ----

// Rythme d'investissement mensuel moyen : achats des n derniers mois ÷ n
// (ventes et cadeaux exclus). today injectable pour les tests.
export function monthlyInvestRate(items = [], { months = 6, today = todayISO() } = {}) {
  const cutoff = new Date(today)
  cutoff.setMonth(cutoff.getMonth() - months)
  const cutoffISO = cutoff.toISOString().slice(0, 10)
  const sum = items
    .filter((i) => !isSale(i) && !isGift(i) && String(i.date) >= cutoffISO)
    .reduce((s, i) => s + toNum(i.montantBrut), 0)
  return sum / months
}

// Mois restants pour atteindre une cible au rythme donné.
// 0 = déjà atteint ; null = pas projetable (rythme nul ou négatif).
export function monthsToTarget(actuel, cible, ratePerMonth) {
  if (cible <= 0) return null
  if (actuel >= cible) return 0
  if (!ratePerMonth || ratePerMonth <= 0) return null
  return (cible - actuel) / ratePerMonth
}

// 📅 Un objectif sans date reste un vœu. « 20 000 € » ne dit pas si le rythme
// actuel suffit ; « 20 000 € pour janvier 2029 » se traduit en euros par mois,
// donc en décision. On répond dans les deux sens : ce qu'il faudrait verser, et
// l'écart avec ce qui est versé aujourd'hui.
//
// echeance : 'AAAA-MM' (le mois compte pour entier — viser mars, c'est avoir
// tout mars). Retourne null tant qu'il manque la cible ou la date.
export function planPourEcheance({ actuel = 0, cible = 0, echeance = '', rythme = 0, today = new Date() } = {}) {
  if (!(cible > 0) || !/^\d{4}-\d{2}$/.test(String(echeance))) return null
  const [an, mois] = String(echeance).split('-').map(Number)
  // Deux notions à ne pas confondre — les mélanger surestimait la mensualité :
  //   • moisRestants = l'écart affiché (« dans 12 mois ») ;
  //   • versements   = le nombre de fois où l'on peut encore verser. Le mois
  //     EN COURS en fait partie (on peut mettre de l'argent de côté ce mois-ci)
  //     et le mois cible aussi — viser mars, c'est avoir tout mars.
  // C'est exactement la convention de misesDeCote.moisRestants : sans elle, la
  // même cible donnait deux mensualités selon l'écran (3 000 € pour mars 2027 :
  // 375 € dans « De côté », 428,57 € ici).
  const moisRestants = (an - today.getFullYear()) * 12 + (mois - 1 - today.getMonth())
  const versements = moisRestants + 1
  const manque = cible - actuel
  const base = { moisRestants, versements, rythme, echeance }
  if (manque <= 0) return { ...base, atteint: true, manque: 0, requis: 0, ecart: 0, tenable: true }
  // Échéance passée : le montant manquant est dû tout de suite, pas étalé.
  if (moisRestants < 0)
    return { ...base, enRetard: true, manque, requis: manque, ecart: manque - rythme, tenable: false }
  const requis = manque / versements
  return { ...base, atteint: false, enRetard: false, manque, requis, ecart: requis - rythme, tenable: requis <= rythme }
}

// Objectif crypto en euros — même logique que ci-dessus, côté page Objectifs.
// On se fixe un but sur SA crypto, pas sur son ETH puis sur son BTC : ces deux
// lignes n'avaient de sens que pour qui détenait exactement ces deux jetons, et
// ne disaient rien à qui n'en a aucun. Les anciennes cibles sont additionnées
// tant que la cible unique n'a pas été enregistrée.
export function objectifCrypto(objectifs = {}) {
  const unique = toNum(objectifs.crypto)
  if (unique > 0) return unique
  return toNum(objectifs.cryptoEth) + toNum(objectifs.cryptoBtc)
}

// ---- Le patrimoine en deux blocs : ce qui dort, ce qui travaille ----
//
// Un total seul ne dit rien : 40 000 € tout en cash et 40 000 € tout en crypto
// sont deux situations opposées. La première question est donc « combien
// dispo, combien placé ? », et seulement ensuite « placé où ? ». D'où deux
// groupes, chacun détaillé en deux lignes — jamais plus, sinon on retombe sur
// la liste de comptes que le donut raconte déjà.
//
// Les poids sont calculés sur le total des montants POSITIFS : un compte à
// découvert ne doit pas gonfler la part des autres poches ni produire une
// barre de largeur négative.
export function splitPatrimoine({
  liquiditesCourantes = 0,
  epargneSecurisee = 0,
  valFonds = 0,
  valActions = 0,
  valCrypto = 0,
  pnlFonds = 0,
  pnlActions = 0,
  pnlCrypto = 0,
  investiFonds = 0,
  investiActions = 0,
  investiCrypto = 0,
  // 💶 Le prix payé pour ce qui est encore détenu, par poche. C'est LUI que la
  // carte affiche et sur lui que les proportions se calculent : « 25 % en
  // crypto » y veut dire 25 % de l'argent posé, comme partout dans l'app. La
  // valeur du jour reste dite, mais à part — « gains latents » puis « vaut
  // aujourd'hui » — au lieu de se fondre dans les montants.
  coutFonds = 0,
  coutActions = 0,
  coutCrypto = 0,
  promis = 0,
  // 🛟 L'argent de secours qui dort dans les livrets, et ce qui reste VRAIMENT
  // libre une fois toutes les réserves servies (trésorerie, secours, promis).
  // Sans eux, « Disponible 12 940 € » se lisait comme de l'argent libre alors
  // que l'essentiel est réservé.
  secours = 0,
  libre = null,
  // 💹 Le carnet de trading : { cout, valeur, pnl, pnlPct } ou null. Groupe à
  // part dans le héro — ses gains sont RÉALISÉS, pas latents, et les mélanger
  // au groupe Investi aurait rendu la ligne « latents » fausse.
  trading = null,
} = {}) {
  // ⚠️ Une ligne NÉGATIVE (compte à découvert) doit rester visible : c'est de
  // l'argent qu'on doit. La masquer donnait un bloc « Disponible 4 800 € » qui
  // n'affichait qu'une ligne « Livrets 5 000 € » — deux chiffres qui se
  // contredisent —, et faisait carrément disparaître le bloc quand tout le cash
  // était négatif (le total du héro annonçait alors plus que la réalité).
  const part = (key, label, montant, extra) =>
    montant !== 0 || (extra && extra.valeur) ? { key, label, montant, ...extra } : null
  const rendement = (pnl, base) => (base > 0 ? pnl / base : null)
  const coutInvesti = coutFonds + coutActions + coutCrypto
  const valeurInvesti = valFonds + valActions + valCrypto

  const groupes = [
    {
      key: 'liquidites',
      label: 'Disponible',
      montant: liquiditesCourantes + epargneSecurisee,
      parts: [
        part('liquidites', 'Compte courant', liquiditesCourantes),
        part('epargne', 'Livrets', epargneSecurisee),
      ].filter(Boolean),
      // L'argent promis est bien là, mais il est déjà dépensé en pensée :
      // le rappeler ici évite de le compter deux fois.
      promis: promis > 0 ? promis : 0,
      secours: secours > 0 ? secours : 0,
      libre,
    },
    {
      key: 'investi',
      label: 'Investi',
      // L'argent MIS — sans les gains ni les pertes latents.
      montant: coutInvesti,
      // Ce que ça vaut aujourd'hui, et l'écart entre les deux : dits à part,
      // jamais fondus dans les montants.
      valeur: valeurInvesti,
      latent: valeurInvesti - coutInvesti,
      parts: [
        part('bourse', 'ETF & fonds', coutFonds, {
          valeur: valFonds,
          pnl: pnlFonds,
          pnlPct: rendement(pnlFonds, investiFonds),
        }),
        part('actions', 'Actions en direct', coutActions, {
          valeur: valActions,
          pnl: pnlActions,
          pnlPct: rendement(pnlActions, investiActions),
        }),
        part('crypto', 'Crypto', coutCrypto, {
          valeur: valCrypto,
          pnl: pnlCrypto,
          pnlPct: rendement(pnlCrypto, investiCrypto),
        }),
      ].filter(Boolean),
      pnl: pnlFonds + pnlActions + pnlCrypto,
      pnlPct: rendement(
        pnlFonds + pnlActions + pnlCrypto,
        investiFonds + investiActions + investiCrypto
      ),
    },
    ...(trading && (toNum(trading.depose) !== 0 || toNum(trading.retire) !== 0 || toNum(trading.valeur) !== 0)
      ? [
          {
            key: 'trading',
            label: 'Trading',
            // ⚠️ Ici, la BALANCE — pas « l'argent posé net » comme ailleurs.
            // Le posé net (dépôts − retraits) devient NÉGATIF dès qu'on a
            // retiré plus qu'on n'a déposé, ce qui arrive précisément quand
            // on retire ses gains : afficher « −150 € » en tête de groupe se
            // lisait comme une perte alors que c'est une victoire. Et les
            // gains du trading sont RÉALISÉS : la balance est de l'argent
            // réel, pas une valeur de marché — elle a sa place en montant.
            montant: toNum(trading.valeur),
            valeur: toNum(trading.valeur),
            depose: toNum(trading.depose),
            retire: toNum(trading.retire),
            realise: toNum(trading.pnl),
            parts: [
              part('trading', 'Trading', toNum(trading.valeur), {
                pnl: toNum(trading.pnl),
                pnlPct: trading.pnlPct ?? null,
              }),
            ].filter(Boolean),
          },
        ]
      : []),
  ].filter((g) => g.parts.length > 0)

  const base = groupes.reduce((s, g) => s + Math.max(0, g.montant), 0)
  return {
    total: groupes.reduce((s, g) => s + g.montant, 0),
    groupes: groupes.map((g) => {
      // Largeur des nuances DANS la pilule du groupe : calculée ici, sur les
      // seuls montants positifs, pour qu'une ligne négative ne produise ni
      // largeur négative ni débordement au-delà de 100 %.
      const basePart = g.parts.reduce((s, p) => s + Math.max(0, p.montant), 0)
      return {
        ...g,
        poids: base > 0 ? Math.max(0, g.montant) / base : 0,
        parts: g.parts.map((p) => ({
          ...p,
          poids: base > 0 ? p.montant / base : 0,
          largeur: basePart > 0 ? Math.max(0, p.montant) / basePart : 0,
        })),
      }
    }),
  }
}

// ---- Vue globale (consommée par l'Accueil, Objectifs, Header…) ----

export function computeGlobal(data, { today = new Date() } = {}) {
  const comptes = aggregateAccounts(data.comptes)
  const bourse = aggregatePurchases(data.bourse?.items, data.bourse?.cours)
  const eth = aggregatePurchases(data.cryptoEth?.items, data.cryptoEth?.cours)
  const btc = aggregatePurchases(data.cryptoBtc?.items, data.cryptoBtc?.cours)
  // Supports personnalisés (v2) : chacun agrégé comme une section à part entière,
  // puis rangé dans la poche bourse (actions/ETF) ou crypto selon son type
  const customs = (data.investissements || []).map((inv) => ({
    inv,
    agg: aggregatePurchases(inv.items, inv.cours),
  }))
  const customsBourse = customs.filter((c) => c.inv.type !== 'crypto')
  const customsCrypto = customs.filter((c) => c.inv.type === 'crypto')
  // 🎯 Actions en direct vs fonds. Jusqu'ici, 3 000 € de MSCI World et 3 000 €
  // d'une seule société étaient le même chiffre pour l'app : même poche, même
  // cible, même alerte. Or détenir 1 600 entreprises et en détenir une n'a rien
  // à voir. Le type vient de l'annuaire (`action` / `etf`) : c'est une donnée,
  // pas une devinette, donc le classement est automatique et fiable.
  const customsActions = customsBourse.filter((c) => c.inv.type === 'action')
  const customsFonds = customsBourse.filter((c) => c.inv.type !== 'action')
  const sumC = (list, f) => list.reduce((s, c) => s + c.agg[f], 0)
  const histo = processHistory(data.historique)
  const objectifs = data.objectifs || {}
  const parametres = data.parametres || {}

  // Budgets et cycle de paie : calculés tôt car la cible du compte courant en
  // dérive (voir le bloc d'allocation plus bas).
  const coutVie = toNum(objectifs.coutVieMensuel)
  const budgetLoisirs = toNum(objectifs.budgetLoisirs)
  // De quoi vivre jusqu'à la prochaine paie : ça FOND au fil du mois. Le 28,
  // il ne reste que quelques jours à tenir — inutile d'immobiliser un mois
  // entier de budget sur le compte courant.
  const jourPaie = toNum(objectifs.jourPaie) || 1
  const paie = budgetJusquaPaie({
    coutVie,
    budgetLoisirs,
    jourPaie,
    paieRecueLe: objectifs.paieRecueLe,
    today,
  })
  const paieSuivante = paieDuMoisSuivant({
    jourPaie,
    paieRecueLe: objectifs.paieRecueLe,
    montant: objectifs.paieRecueMontant,
    today,
  })
  const paieMiseAPart = paieSuivante?.montant || 0
  // Coussin facultatif à garder EN PLUS sur le compte courant, en euros
  // (0 = aucun). En euros et non en « mois de dépenses » : un montant se
  // comprend sans calcul mental, et c'est ainsi qu'on pense son compte courant.
  // Repli pour les documents écrits quand le réglage était en mois.
  const margeCourant =
    parametres.margeCourantEuros != null
      ? Math.max(0, toNum(parametres.margeCourantEuros))
      : Math.max(0, toNum(parametres.margeCourantMois)) * (coutVie + budgetLoisirs)

  const liquidites = comptes.totalSolde // TOTAL cash (courant + livrets) — matelas, héros, historique
  const epargneSecurisee = comptes.totalEpargne // livrets (comptes type Épargne)
  const liquiditesCourantes = liquidites - epargneSecurisee
  const valActions = sumC(customsActions, 'valeur')
  // La section historique « bourse » est un ETF par construction (S&P 500) :
  // elle reste du côté des fonds.
  const valFonds = bourse.valeur + sumC(customsFonds, 'valeur')
  const valBourse = valFonds + valActions
  const valEth = eth.valeur
  const valBtc = btc.valeur
  const valCryptoAutres = sumC(customsCrypto, 'valeur')
  const valCrypto = valEth + valBtc + valCryptoAutres
  // 💹 Le carnet de trading : COMPTÉ, HORS PILOTAGE. Sa balance est de
  // l'argent réel — l'exclure mentirait sur le total — mais ni les cibles ni
  // le Conseiller n'y touchent : c'est la poche à règles à part, par décision
  // de l'utilisateur. Ses gains sont RÉALISÉS (pas latents) : la poche n'a pas
  // de cours, elle a des résultats.
  const tradingEtat = etatTrading(data.trading)
  const valTrading = tradingEtat.balance
  const patrimoineNet = liquidites + valBourse + valCrypto + valTrading

  const totalInvesti = bourse.investiBrut + eth.investiBrut + btc.investiBrut + sumC(customs, 'investiBrut')
  const valeurInvestie = valBourse + valCrypto
  const investiNet = bourse.investiNet + eth.investiNet + btc.investiNet + sumC(customs, 'investiNet')
  // …gains réalisés du trading compris : c'est de la performance au même
  // titre que le reste, elle est juste réalisée au lieu de latente.
  const pnlGlobal = bourse.pnlNet + eth.pnlNet + btc.pnlNet + sumC(customs, 'pnlNet') + tradingEtat.pnlTotal
  const basePnl = investiNet + tradingEtat.totalDepose
  const pnlGlobalPct = basePnl > 0 ? pnlGlobal / basePnl : 0
  // Performance PAR POCHE, supports personnalisés compris : un ETF ajouté à la
  // main compte dans la bourse, une altcoin dans la crypto.
  const pnlBourse = bourse.pnlNet + sumC(customsBourse, 'pnlNet')
  const pnlCrypto = eth.pnlNet + btc.pnlNet + sumC(customsCrypto, 'pnlNet')
  const investiBourse = bourse.investiNet + sumC(customsBourse, 'investiNet')
  // Détail fonds / actions en direct : le héro les affiche séparément, comme
  // le donut et le Conseiller. Les additionner sous « Bourse & ETF » était le
  // dernier endroit de l'app où un indice large et une société valaient pareil.
  const pnlActions = sumC(customsActions, 'pnlNet')
  const pnlFonds = pnlBourse - pnlActions
  const investiActions = sumC(customsActions, 'investiNet')
  // Coût d'achat de ce qui est encore détenu, par poche — la valeur du jour
  // moins les gains/pertes latents. Sert à la lecture « Investi ».
  const coutFonds = bourse.coutDetenu + sumC(customsFonds, 'coutDetenu')
  const coutActions = sumC(customsActions, 'coutDetenu')
  const coutCrypto = eth.coutDetenu + btc.coutDetenu + sumC(customsCrypto, 'coutDetenu')
  const investiFonds = investiBourse - investiActions
  const investiCrypto = eth.investiNet + btc.investiNet + sumC(customsCrypto, 'investiNet')

  // Deux poches d'investissement, pas six : on se répartit entre la BOURSE et
  // la CRYPTO, pas entre ETH et BTC. Chacune regroupe la section historique
  // correspondante et les supports ajoutés du même genre. Une cible ne compte
  // que si l'utilisateur possède la poche (sinon il hériterait d'objectifs
  // pour des placements qu'il n'a pas).
  // montantInvesti : le prix payé pour ce qui est encore détenu, poche par
  // poche — même lecture « Investi » que l'allocation, portée jusqu'au donut.
  // Le cash n'a pas de gains latents : son investi est son montant.
  const montants = [
    { key: 'liquidites', label: 'Compte courant', montant: liquiditesCourantes, montantInvesti: liquiditesCourantes },
    { key: 'epargne', label: 'Livrets (sécurité)', montant: epargneSecurisee, montantInvesti: epargneSecurisee },
    // Fonds et actions en direct séparés ici aussi : le donut, le héro, le
    // Conseiller et les réglages doivent montrer les mêmes poches, sinon
    // l'utilisateur voit un total « bourse » qui n'existe nulle part ailleurs.
    { key: 'bourse', label: 'ETF & fonds', montant: valFonds, montantInvesti: coutFonds },
    { key: 'actions', label: 'Actions en direct', montant: valActions, montantInvesti: coutActions },
    { key: 'crypto', label: 'Crypto', montant: valCrypto, montantInvesti: coutCrypto },
    // Trading : la valeur est la balance, l'« investi » est l'argent net posé
    // sur le compte (dépôts − retraits) — l'écart, ce sont les gains réalisés.
    { key: 'trading', label: 'Trading', montant: valTrading, montantInvesti: tradingEtat.capitalNet },
  ]
  const totalClasses = montants.reduce((s, p) => s + p.montant, 0)
  const totalClassesInvesti = montants.reduce((s, p) => s + p.montantInvesti, 0)

  // 🏦 Cible du COMPTE COURANT : dérivée, jamais choisie en pourcentage.
  //
  // Un pourcentage répond à « comment je veux répartir mon patrimoine ? ».
  // Le compte courant, lui, répond à « combien il me faut pour ne pas être à
  // découvert avant la prochaine paie ? » — une contrainte dictée par les
  // DÉPENSES, pas par la richesse. Les deux divergent sans limite : 10 % de
  // 20 000 € est plausible, 10 % de 200 000 € immobilise 20 000 € à 0 %. Et si
  // les marchés chutent, un pourcentage ordonnerait de RÉDUIRE son cash au pire
  // moment. (Ancienne clé parametres.cibleLiquidites : plus lue, conservée
  // telle quelle dans les documents existants.)
  const fondsCibleMois = toNum(objectifs.fondsSecuriteMois)
  const fondsCibleMontant = coutVie * fondsCibleMois
  const revenuMensuel = revenuMoyen(objectifs)
  const capaciteEpargne =
    revenuMensuel > 0 && coutVie > 0 ? revenuMensuel - coutVie - budgetLoisirs : null
  // Mises de côté : factures à date imposée ET projets à son rythme, dans une
  // seule liste (utils/misesDeCote) — c'est la même chose pour l'utilisateur :
  // de l'argent promis, donc non investissable.
  const reserveCourant = paie.montant + margeCourant
  const excedentCourant = Math.max(0, liquiditesCourantes - reserveCourant)
  // Le livret des projets n'existe que s'il est encore un livret : supprimé ou
  // passé en compte courant, on revient à la saisie à la main — jamais de
  // projet qui pointe dans le vide.
  const livretProjets =
    comptes.rows.find((c) => parametres.livretProjetsId && c.id === parametres.livretProjetsId && c.type === 'Épargne') ||
    null
  const misesDeCote = computeMisesDeCote({
    data,
    capacite: capaciteEpargne || 0,
    liquidites,
    epargneSecurisee, // le matelas se juge sur les livrets
    matelasCible: fondsCibleMontant,
    profil: parametres.profilProjets,
    livretProjets,
    excedentCourant,
    // La date reçue fait foi ici aussi : échéances et mensualités se jugent
    // au même jour que la paie et les budgets.
    today: todayISO(today),
  })
  const { facturesSurLivrets, ailleursSurLivrets, dispoProjets } = misesDeCote

  // La RÉPARTITION répond à « où est mon argent ? » : les quatre poches réelles,
  // réserve comprise. C'est le donut.
  // Poids sur la base POSITIVE : le donut ne dessine que les poches positives
  // (une part négative n'a pas de secteur). Rapporter leurs montants à un total
  // amputé du découvert faisait afficher une légende à 103 % — les parts d'un
  // camembert doivent faire 100. La poche à découvert reste listée, à 0 %,
  // avec son montant réel : on ne masque pas de l'argent.
  const basePositive = montants.reduce((s, p) => s + Math.max(0, p.montant), 0)
  const basePositiveInvesti = montants.reduce((s, p) => s + Math.max(0, p.montantInvesti), 0)
  const repartition = montants.map((p) => ({
    ...p,
    poids: basePositive ? Math.max(0, p.montant) / basePositive : 0,
    // Même camembert, lu sur l'argent mis plutôt que sur ce que ça vaut
    // aujourd'hui — le donut gagne le même interrupteur que l'allocation.
    poidsInvesti: basePositiveInvesti ? Math.max(0, p.montantInvesti) / basePositiveInvesti : 0,
  }))

  // L'ALLOCATION répond à une autre question : « comment est réparti l'argent que
  // je PEUX répartir ? » La réserve de trésorerie en est exclue — elle n'est pas
  // un choix d'allocation mais une contrainte, et l'inclure obligerait à réduire
  // les pourcentages saisis pour tenir dans 100 %. L'utilisateur verrait alors
  // « cible 44 % » après avoir tapé 50, ce qui est incompréhensible à juste titre.
  //
  // Le compte courant n'apparaît donc que pour son EXCÉDENT — l'argent qui
  // attend d'être placé —, avec une cible à zéro : sa place est ailleurs.
  // …ni ce qui est DÉJÀ PROMIS (facture à date, projet en cours). Le Conseiller
  // le déduit depuis toujours ; ne pas le faire ici affichait « à placer 944 € »
  // sous un Conseiller qui n'en proposait que 200 — deux écrans qui se
  // contredisent sur le même argent.
  const promis = misesDeCote?.reserve || 0
  // …sauf l'argent que le livret des projets attribue lui-même : il est SUR
  // ce livret, le retirer du compte courant ferait disparaître l'excédent du
  // courant sous une promesse qui ne le concerne pas.
  const promisSurLivretProjets = misesDeCote?.reserveSuivis || 0
  const promisAilleurs = promis - promisSurLivretProjets
  const cashAPlacer = Math.max(0, liquiditesCourantes - reserveCourant - promisAilleurs)
  // Une promesse dépasse souvent l'excédent du compte courant : l'argent d'un
  // projet ou d'une facture à venir dort sur un LIVRET, c'est là que tout le
  // monde le met. Ne le déduire que du courant laissait l'Accueil proposer de
  // placer les 5 000 € de la voiture, pendant que le Conseiller — qui déduit
  // les mises de côté du cash total — refusait d'y toucher. Encore deux écrans
  // qui se contredisaient sur le même argent.
  const promisSurLivrets = Math.max(0, promisAilleurs - excedentCourant) + promisSurLivretProjets
  // 🛟 …ni L'ARGENT DE SECOURS, pour exactement la même raison que la réserve du
  // compte courant juste au-dessus : c'est un besoin dicté par les DÉPENSES,
  // pas un choix de répartition. Trois mois de dépenses font 4 500 € qu'on ait
  // 20 000 € ou 200 000 € de patrimoine — un pourcentage, lui, changerait tout
  // seul avec la richesse et exigerait de démonter le matelas dès qu'un marché
  // monte. Il ne bouge que si le niveau de vie bouge.
  //
  // On ne réserve que ce qu'on a vraiment : tant que le matelas est incomplet,
  // il n'immobilise que ce qui est déjà là. Ce qui manque n'est pas retiré du
  // patrimoine — le Conseiller le réclamera, il ne le fera pas disparaître.
  const matelasReserve = Math.min(epargneSecurisee, fondsCibleMontant)
  // Le livret AU-DELÀ du secours, lui, est un vrai choix d'allocation : vouloir
  // 20 % de son patrimoine garanti est une décision sur le risque, pas sur les
  // dépenses. Elle garde donc son pourcentage.
  // …déduction faite, aussi, de ce qui est déjà promis et dort là.
  const livretsAuDela = Math.max(0, epargneSecurisee - matelasReserve - promisSurLivrets)
  const allocables = [
    // `investi` = la même poche, au prix payé (le cash n'a pas de gains
    // latents : son investi EST son montant).
    { key: 'liquidites', label: 'À placer', montant: cashAPlacer, investi: cashAPlacer, cible: 0, aPlacer: true },
    { key: 'epargne', label: 'Livrets (au-delà du secours)', montant: livretsAuDela, investi: livretsAuDela, cible: toNum(parametres.cibleEpargne) },
    // `bourse` garde sa clé et sa cible : la poche historique EST un fonds, et
    // renommer la clé aurait fait repartir de zéro toutes les cibles déjà
    // saisies. Seul son libellé change, pour dire ce qu'elle contient vraiment.
    { key: 'bourse', label: 'ETF & fonds', montant: valFonds, investi: coutFonds, cible: pochePresente(data, 'bourse') ? toNum(parametres.cibleBourse) : 0 },
    { key: 'actions', label: 'Actions en direct', montant: valActions, investi: coutActions, cible: pochePresente(data, 'actions') ? toNum(parametres.cibleActions) : 0 },
    { key: 'crypto', label: 'Crypto', montant: valCrypto, investi: coutCrypto, cible: pochePresente(data, 'crypto') ? cibleCrypto(parametres) : 0 },
  ]
  const totalAllocable = allocables.reduce((s, p) => s + p.montant, 0)
  // La même base, au prix payé : deux poids par poche, jamais mélangés.
  const totalAllocableInvesti = allocables.reduce((s, p) => s + p.investi, 0)
  const allocation = allocables.map((p) => ({
    ...p,
    poids: totalAllocable ? p.montant / totalAllocable : 0,
    poidsInvesti: totalAllocableInvesti ? p.investi / totalAllocableInvesti : 0,
  }))
  // Poches à afficher : montant ou cible non nuls
  const allocationVisible = allocation.filter((a) => a.montant > 0 || a.cible > 0)

  // ⚠️ Le mois en cours est une photo PARTIELLE (elle se complète jusqu'au 31) :
  // l'inclure dans une moyenne sous-estime l'épargne — et donc surestime les
  // dépenses déduites. Toutes les moyennes ne portent que sur les mois terminés.
  // Le « mois courant » se déduit du `today` REÇU, pas de l'horloge : c'est
  // lui qui fait foi partout ailleurs dans computeGlobal (paie, budgets), et
  // un test qui injecte une date doit voir le même monde qu'elle décrit.
  const moisCourant = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
  const histoClos = histo.filter((h) => monthKey(h.date) !== moisCourant)

  // Décomposition du Δ mensuel : argent frais d'un côté, effet des cours de
  // l'autre. Indispensable AVANT toute moyenne d'épargne — sans elle, une
  // crypto qui monte de 500 € se lisait « tu as épargné 500 € ce mois-ci ».
  const flows = monthlyInvestFlows([
    data.bourse?.items,
    data.cryptoEth?.items,
    data.cryptoBtc?.items,
    ...customs.map((c) => c.inv.items),
  ])
  // 💹 Les dépôts/retraits trading rejoignent les flux : l'argent quitte les
  // liquidités pour la balance (ou l'inverse), il ne naît pas et ne meurt pas.
  // Sans eux, un dépôt de 500 € se lisait « −500 € d'épargne, +500 € de
  // marché » — deux mensonges qui s'annulent.
  for (const m of data.trading?.mouvements || []) {
    const flux = (m?.type === 'retrait' ? -1 : 1) * toNum(m?.montant)
    if (!flux) continue
    const k = monthKey(m.date)
    flows.set(k, (flows.get(k) || 0) + flux)
  }
  const histoReel = splitSavings(histoClos, flows)

  // « Tu épargnes en moyenne X € par mois » : de l'ARGENT MIS DE CÔTÉ, jamais
  // une plus-value. Un mois où les marchés montent de 800 € sans qu'on ait
  // versé un centime doit afficher 0, pas 800.
  const epargneMoy6m = avgSavings(histoReel, 6, 'epargneReelle')
  // Combien de mois ont réellement servi à cette moyenne : 0 = rien de mesuré
  // (il faut deux photos pour un écart), et « 0 € par mois » se lirait alors
  // comme « tu n'épargnes rien » au lieu de « pas encore mesurable ».
  const moisMesures = histoReel.filter((h) => h.epargneReelle != null).slice(-6).length
  // Variation du patrimoine, cours compris. Volontairement PAS affichée en
  // chiffre : la courbe d'évolution la raconte mieux qu'une moyenne, qui ne
  // ferait que lisser du bruit de marché. Conservée pour les tests, qui
  // gardent la distinction avec l'épargne réelle.
  const variationMoy6m = avgSavings(histoClos, 6)

  // 📈 LE MOIS EN COURS, face au dernier mois CLOS — la première question
  // qu'on se pose en ouvrant l'app : « ça a bougé comment ? ». Même
  // décomposition que l'Historique : argent frais d'un côté (Δ liquidités +
  // flux investis du mois), effet des cours de l'autre. null tant qu'aucun
  // mois clos n'existe : on ne compare pas à du vide.
  const refMoisClos = histoClos.length ? histoClos[histoClos.length - 1] : null
  // La paie du mois suivant déjà reçue n'est pas un gain de ce mois-ci : même
  // retrait que dans la photo (valeursDuMois), pour que les deux écarts collent.
  const variationMois = refMoisClos ? patrimoineNet - paieMiseAPart - refMoisClos.net : null
  const fluxMoisCourant = flows.get(moisCourant) || 0
  const epargneMoisCourant = refMoisClos ? liquidites - paieMiseAPart - refMoisClos.liquidites + fluxMoisCourant : null
  const marcheMoisCourant = variationMois != null ? variationMois - epargneMoisCourant : null
  const epargneMensuelleCible = toNum(objectifs.epargneMensuelle)
  const objPatrimoine = toNum(objectifs.patrimoineNet)
  const pctObjectif = objPatrimoine > 0 ? patrimoineNet / objPatrimoine : 0

  // ⚠️ L'argent de secours vit sur les LIVRETS, pas sur le compte courant : un
  // compte courant se vide en payant les courses, il ne protège de rien. Le
  // matelas se mesure donc sur l'épargne sécurisée seule.
  const moisCouverts = coutVie > 0 ? epargneSecurisee / coutVie : 0
  const surplusSecurite = epargneSecurisee - fondsCibleMontant

  // Revenu mensuel : capacité d'épargne théorique et taux d'épargne réel.
  // Capacité = revenu − obligatoire − loisirs (le fonds de sécurité, lui,
  // ne couvre que l'obligatoire : en mode crise on coupe les loisirs).
  const tauxEpargne = revenuMensuel > 0 ? epargneMoy6m / revenuMensuel : null


  // Contrôle de réalité des budgets : dépenses réelles ≈ revenu − épargne réelle
  // (moyenne des 3 derniers mois connus). Si ça dépasse nettement les budgets
  // déclarés, le « disponible » affiché est surestimé — on le signale.
  // 💸 Le mois EN COURS. Plus de recoupement avec le solde : chaque dépense
  // notée DÉBITE désormais le compte, donc les deux chiffres bougent ensemble
  // — les comparer reviendrait à comparer un nombre avec lui-même.
  const bilanMois = bilanDuMois({
    depenses: data.depenses,
    recurrentes: data.recurrentes,
    budgetObligatoire: coutVie,
    budgetPlaisir: budgetLoisirs,
    // Le bilan compte « depuis le 1er » du mois civil : il garde le jour de
    // paie réglé, sans avance au jour ouvré ni paie déclarée.
    joursAvantPaie: cyclePaie(jourPaie, today).restants,
    today,
  })

  const reels = histoReel
    .map((h) => h.epargneReelle)
    .filter((e) => e != null)
    .slice(-3)
  const epargneReelleMoy3m = reels.length >= 2 ? reels.reduce((s, e) => s + e, 0) / reels.length : null
  const depensesReellesMoy =
    revenuMensuel > 0 && epargneReelleMoy3m != null ? revenuMensuel - epargneReelleMoy3m : null
  // L'obligatoire est fixe et connu ⇒ par soustraction, ce qui reste des dépenses
  // déduites est du « variable » (loisirs + imprévus + tout ce qui n'est pas suivi).
  const loisirsReelsMoy =
    depensesReellesMoy != null && coutVie > 0 ? Math.max(0, depensesReellesMoy - coutVie) : null
  const budgetsDeclares = coutVie + budgetLoisirs
  const ecartBudgets =
    depensesReellesMoy != null && budgetsDeclares > 0 && depensesReellesMoy > budgetsDeclares * 1.1
      ? depensesReellesMoy - budgetsDeclares
      : null

  const partCrypto = totalClasses ? valCrypto / totalClasses : 0

  // 🔬 Le DÉTAIL, ligne par ligne : chaque support détenu et sa part. C'est le
  // troisième niveau de lecture, après le total et les poches.
  //
  // L'app COMPTE ici, elle ne juge pas. Ce bloc a remplacé un calcul de
  // concentration qui signalait « cette ligne pèse trop lourd » : décider
  // qu'une part est excessive n'appartient pas à l'app. Viser 45 % de crypto et
  // en mettre 43 sur ETH est un choix, pas une erreur — la cible de la poche
  // est la décision de l'utilisateur, sa composition aussi. On montre les
  // parts, assez précisément pour qu'il voie ce qu'il fait.
  // Les mêmes lignes, AVEC leur journal d'achats ET leur cours : quantités
  // exactes à toute date, plus les prix réellement observés (chaque opération,
  // et aujourd'hui). C'est de quoi reconstituer ce que valait chaque ligne un
  // mois donné — voir utils/detailHistorique.
  const supports = [
    ...(bourse.valeur > 0 || (data.bourse?.items || []).length
      ? [{ id: 'sec:bourse', nom: 'ETF S&P 500', poche: 'bourse', symbole: '', items: data.bourse?.items || [], cours: toNum(data.bourse?.cours) }]
      : []),
    ...customsFonds.map((c) => ({ id: c.inv.id, nom: c.inv.nom, poche: 'bourse', symbole: c.inv.symbole || '', items: c.inv.items || [], cours: toNum(c.inv.cours) })),
    ...customsActions.map((c) => ({ id: c.inv.id, nom: c.inv.nom, poche: 'actions', symbole: c.inv.symbole || '', items: c.inv.items || [], cours: toNum(c.inv.cours) })),
    { id: 'sec:eth', nom: 'Ethereum', poche: 'crypto', symbole: 'ETH', items: data.cryptoEth?.items || [], cours: toNum(data.cryptoEth?.cours) },
    { id: 'sec:btc', nom: 'Bitcoin', poche: 'crypto', symbole: 'BTC', items: data.cryptoBtc?.items || [], cours: toNum(data.cryptoBtc?.cours) },
    ...customsCrypto.map((c) => ({ id: c.inv.id, nom: c.inv.nom, poche: 'crypto', symbole: c.inv.symbole || '', items: c.inv.items || [], cours: toNum(c.inv.cours) })),
  ].filter((s) => (s.items || []).length > 0)

  const lignesDetail = [
    ...(bourse.valeur > 0
      ? [{ id: 'sec:bourse', nom: 'ETF S&P 500', poche: 'bourse', type: 'etf', montant: bourse.valeur, investi: bourse.coutDetenu }]
      : []),
    ...customsFonds.map((c) => ({ id: c.inv.id, nom: c.inv.nom, poche: 'bourse', type: c.inv.type || 'etf', symbole: c.inv.symbole, montant: c.agg.valeur, investi: c.agg.coutDetenu })),
    ...customsActions.map((c) => ({ id: c.inv.id, nom: c.inv.nom, poche: 'actions', type: 'action', symbole: c.inv.symbole, montant: c.agg.valeur, investi: c.agg.coutDetenu })),
    { id: 'sec:eth', nom: 'Ethereum', poche: 'crypto', type: 'crypto', symbole: 'ETH', montant: eth.valeur, investi: eth.coutDetenu },
    { id: 'sec:btc', nom: 'Bitcoin', poche: 'crypto', type: 'crypto', symbole: 'BTC', montant: btc.valeur, investi: btc.coutDetenu },
    ...customsCrypto.map((c) => ({ id: c.inv.id, nom: c.inv.nom, poche: 'crypto', type: 'crypto', symbole: c.inv.symbole, montant: c.agg.valeur, investi: c.agg.coutDetenu })),
  ]
  // Deux bases, symétriques à celles des poches (montants/repartition) : la
  // valeur ET l'argent mis, chacune ramenée au patrimoine ENTIER — même en
  // mode détail, les parts doivent faire le tour du même camembert.
  const details = detailSupports(lignesDetail, totalClasses, totalClassesInvesti)

  // Rééquilibrage : 5 points de déviation par défaut (docs antérieurs au champ)
  const seuilRebalancement = toNum(parametres.seuilRebalancement) || 0.05
  // Plus de plancher à passer ici : l'argent de secours n'entre plus dans la
  // base des pourcentages, il ne peut donc plus se retrouver « au-dessus de sa
  // cible » ni être proposé au redéploiement.
  //
  // 🎯 Le rééquilibrage se mesure sur l'ARGENT MIS, comme le Conseiller : une
  // poche n'est « en avance » que si on y a VERSÉ plus que sa part — jamais
  // parce que ses cours ont monté. Décision de l'utilisateur : les cibles
  // portent sur ce qu'il met, le marché n'a pas voix au chapitre.
  //
  // ⚠️ Et AUCUNE suggestion tant qu'aucune cible n'est réglée. Sans cible,
  // chaque poche « dépasse » un zéro que personne n'a choisi, et l'écran
  // affichait « ne plus renforcer » sur tout à quelqu'un qui n'a encore rien
  // demandé. Pas de règle, pas de rappel à la règle.
  const sommeCibles = allocation.reduce((s, a) => s + a.cible, 0)
  const rebalancement =
    sommeCibles > 0
      ? rebalanceSuggestions(
          allocation.map((a) => ({ ...a, montant: a.investi, poids: a.poidsInvesti })),
          totalAllocableInvesti,
          seuilRebalancement
        )
      : []

  const split = splitPatrimoine({
    liquiditesCourantes, epargneSecurisee, valFonds, valActions, valCrypto,
    pnlFonds, pnlActions, pnlCrypto, investiFonds, investiActions, investiCrypto,
    coutFonds, coutActions, coutCrypto, promis,
    secours: matelasReserve,
    libre: cashAPlacer + livretsAuDela,
    trading: tradingEtat.totalDepose !== 0 || tradingEtat.totalRetire !== 0 || valTrading !== 0
      ? {
          valeur: valTrading,
          depose: tradingEtat.totalDepose,
          retire: tradingEtat.totalRetire,
          pnl: tradingEtat.pnlTotal,
          pnlPct: tradingEtat.pnlPct,
        }
      : null,
  })


  return {
    comptes, bourse, eth, btc, customs, histo,
    liquidites, liquiditesCourantes, epargneSecurisee,
    valBourse, valEth, valBtc, valCryptoAutres, valCrypto, patrimoineNet,
    totalInvesti, valeurInvestie, pnlGlobal, pnlGlobalPct,
    pnlBourse, pnlCrypto, investiBourse, investiCrypto, split,
    allocation, allocationVisible, totalClasses, repartition, totalAllocable, totalAllocableInvesti,
    epargneMoy6m, moisMesures, variationMoy6m, epargneMensuelleCible, pctObjectif, objPatrimoine,
    variationMois, epargneMoisCourant, marcheMoisCourant,
    moisCouverts, fondsCibleMois, fondsCibleMontant, coutVie, surplusSecurite,
    // Ce que l'argent de secours immobilise réellement aujourd'hui, et ce qui
    // reste sur les livrets au-delà : les écrans en ont besoin pour dire sur
    // quelle base portent les pourcentages.
    matelasReserve, livretsAuDela,
    revenuMensuel, budgetLoisirs, capaciteEpargne, tauxEpargne,
    jourPaie, joursAvantPaie: paie.joursRestants, budgetDuMois: paie.budgetMois,
    budgetJusquaPaie: paie.montant,
    // Paie déclarée reçue (date ISO retenue, sinon null) ; la paie qui vient
    // peut-elle être déclarée (faux à plus de 7 jours, ou déjà déclarée) ?
    // Une paie avancée au 31 reste déclarable : le cycle la sait arrivée, mais
    // la photo du mois a encore besoin de son montant.
    paieRecueLe: paie.paieRecueLe || paieSuivante?.recueLe || null,
    paieDeclarable: !paie.paieRecueLe && !paieSuivante?.recueLe && (paie.paieDeclarable || !!paieSuivante),
    // Le mois auquel appartient la paie qui vient, et le montant mis à part de
    // ce mois-ci ; null quand elle tombe dans le mois en cours.
    paieMoisSuivant: paieSuivante && { mois: paieSuivante.mois, montant: paieMiseAPart },
    // Trésorerie du compte courant : besoin calculé (jamais un pourcentage)
    margeCourant, reserveCourant, cashAPlacer, promis,
    // Livret des projets : la part des factures et des projets financés
    // ailleurs prise sur les livrets, et ce qui reste sur le livret désigné
    // pour les projets suivis
    facturesSurLivrets, ailleursSurLivrets, dispoProjets,
    bilanMois,
    misesDeCote, epargneReelleMoy3m, depensesReellesMoy, loisirsReelsMoy, ecartBudgets,
    partCrypto,
    valActions, valFonds, details, supports,
    valTrading, trading: tradingEtat,
    rebalancement, seuilRebalancement, sommeCibles,
  }
}
