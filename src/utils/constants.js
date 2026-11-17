// Constantes de l'app : sections d'investissement, couleurs, onglets.
// ⚠️ Les clés et valeurs par défaut reproduisent EXACTEMENT le schéma Firestore v1 — ne pas renommer.
import { symboleUnicode } from './cryptoSymboles'
import { nomCourt } from './nomSupport'

export const DOC_PATH = ['patrimoine', 'data'] // users/{uid}/patrimoine/data

// État par défaut du document (schéma v1 à l'identique ; theme sombre par défaut en v2)
export const DEFAULT_DATA = {
  comptes: [],
  provisions: [], // dépenses prévues : { id, libelle, montant, mois: 'YYYY-MM' } (v2)
  bourse: { items: [], cours: 0, ticker: 'ESE.PA' },
  cryptoEth: { items: [], cours: 0 },
  cryptoBtc: { items: [], cours: 0 },
  historique: [],
  projets: [], // projets perso financés par une part de la capacité d'épargne (v2)
  // Supports d'investissement ajoutés par l'utilisateur (v2) — les 3 sections
  // historiques (bourse/cryptoEth/cryptoBtc) restent telles quelles (schéma v1) :
  // { id, nom, type: 'crypto'|'action'|'etf', symbole?, ticker?, cours, items: [] }
  investissements: [],
  reglesDepenses: {}, // relevés bancaires : commerçant → catégorie corrigée à la main (v2)
  // Enveloppes du plan déjà ouvertes, déclarées par l'utilisateur (v2) :
  // { pea: '2026-08-16', lep: … }. À PART de `plan` : la présence de `plan`
  // signifie « un plan a été appliqué », ce qui n'a rien à voir.
  enveloppesOuvertes: {},
  // Dépenses du mois en cours (v2) : { id, date, montant, categorie: 'obligatoire'|'plaisir', libelle }
  // Le détail des mois anciens est purgé (utils/depensesMois) — l'historique en
  // porte déjà le total, garder chaque ligne ferait gonfler le document sans fin.
  depenses: [],
  // Dépenses fixes déclarées UNE fois, comptées automatiquement chaque mois (v2) :
  // { id, libelle, montant, jour, categorie, actif }
  recurrentes: [],
  // Trace de chaque prélèvement fixe APPLIQUÉ (v2) : { id, recurrenteId, libelle,
  // montant, compteId, date }. `recurrentes[].dernierApplique` ne garde que le
  // dernier mois ; ceci garde chaque mois — la preuve, pas la promesse (voir
  // utils/depensesMois.journaliserApplication). Purgé comme `depenses`.
  recurrentesAppliquees: [],
  objectifs: {
    patrimoineNet: 0,
    bourse: 0,
    crypto: 0, // une seule cible crypto (v2) : voir objectifCrypto()
    cryptoEth: 0, // hérités v1 — plus exposés, additionnés tant que `crypto` vaut 0
    cryptoBtc: 0,
    trading: 0, // hérité v1 — plus exposé dans l'app, conservé pour les anciens docs
    epargneMensuelle: 0,
    fondsSecuriteMois: 6,
    coutVieMensuel: 0,
    revenuMensuel: 0, // entrées d'argent nettes moyennes par mois (v2)
    // Primes, 13e mois, variable — en euros PAR AN (v2). Lissées sur douze mois
    // par revenuMoyen() : une prime trimestrielle n'est pas un revenu du seul
    // mois où elle tombe.
    primesAnnuelles: 0,
    budgetLoisirs: 0, // dépenses plaisir mensuelles moyennes (v2)
    // Jour du mois où la paie tombe (v2) : sert à calculer ce qu'il reste à
    // vivre AVANT le prochain virement. 1 = argent reçu en début de mois.
    jourPaie: 1,
  },
  parametres: {
    devise: 'EUR',
    // Aucune répartition imposée : personne ne se voit fixer « 65 % de S&P 500 »
    // à sa place. Tout est à zéro tant que l'utilisateur n'a rien défini —
    // Réglages propose de partir de ce qu'il détient déjà, en un tap.
    // OBSOLÈTE : le compte courant n'a plus de cible en pourcentage. Son besoin
    // se calcule (de quoi vivre jusqu'à la paie + marge choisie) — un % du
    // patrimoine ne pouvait que geler trop de cash, et devenait absurde en
    // grossissant. Clé conservée pour ne rien réécrire dans les documents.
    cibleLiquidites: 0,
    // Coussin facultatif gardé en plus sur le compte courant, EN EUROS
    // (0 = aucun). L'ancienne clé margeCourantMois reste lue en repli.
    margeCourantEuros: 0,
    cibleEpargne: 0, // livrets (épargne sécurisée) — poche dérivée des comptes type Épargne

    cibleBourse: 0, // ETF & fonds (la clé garde son nom : les cibles déjà saisies restent valables)
    // Actions en direct : poche à part depuis qu'on distingue « je détiens
    // 1 600 entreprises » de « j'en détiens une ». Zéro par défaut, et le plan
    // n'en propose pas — conseiller un pourcentage d'actions individuelles à
    // quelqu'un qui démarre n'est pas un conseil qu'on se sent de donner.
    cibleActions: 0,
    cibleCryptoEth: 0,
    cibleCryptoBtc: 0,
    cibleCryptoAutres: 0, // hérité : remplacé par cibleCrypto (poche unique)
    cibleCrypto: 0, // une seule cible pour toute la crypto (v2)
    cibleTrading: 0, // hérité v1 — plus exposé dans l'app
    seuilRebalancement: 0.05, // déviation (en points) déclenchant l'alerte de rééquilibrage (v2)
    // Part maximale du patrimoine sur UNE ligne concentrée (action en direct,
    // crypto). Une cible de poche ne protège pas de « 10 % sur une seule
    // société » : c'est cette règle-là qui le fait. 0 = éteinte.
    profilProjets: 'equilibre', // part de la capacité d'épargne dédiée aux projets perso (v2)
    sectionsMasquees: [], // OBSOLÈTE : le masquage a été remplacé par « une section existe si elle a des opérations » (utils/investSections). Clé conservée pour les documents existants.
    // Envoi automatique d'un rapport anonyme quand un relevé ou un import est
    // refusé. null = jamais demandé (la question est posée au premier refus,
    // pas avant : demander à froid n'aurait aucun sens pour l'utilisateur).
    rapportsAuto: null,
  },
  theme: 'dark',
  // Tour des fonctions : une trace PAR carte essayée ({ id: timestamp }).
  // Le tour n'est « fait » — et le rappel de l'accueil ne s'éteint — que quand
  // TOUTES les cartes ont été essayées : en avoir vu une n'apprend pas les
  // sept autres. Stocké dans les données, donc juste sur tous les appareils. (v2)
  tourEtapes: {},
  // Plan de démarrage accepté : { profil, horizon, dateISO } (v2). Sert à
  // rouvrir le plan tel qu'il a été validé et à savoir si l'accueil doit
  // encore proposer « par où je commence ? ».
  plan: null,
  lastSync: null,
}

// Config des sections d'investissement (portée telle quelle depuis la v1)
export const SECTIONS = {
  bourse: {
    key: 'bourse',
    title: 'Bourse — ETF S&P 500',
    short: 'Bourse',
    emoji: '📈',
    kind: 'stock',
    unit: 'parts',
    qtyLabel: 'Qté parts',
    qtyDecimals: 4,
    priceLabel: "Prix d'achat (€)",
    priceDecimals: 2,
    coursLabel: 'Cours actuel (€)',
    coursDecimals: 2,
    coursHint: 'Ticker ESE.PA',
    bucketEdges: [0, 30, 50, 100, 200, 400, 600, 800, 1000, 1500, Infinity],
    platforms: ['Trade Republic', 'Boursorama', 'Degiro', 'Bourse Direct', 'Autre'],
    accent: 'blue',
  },
  cryptoEth: {
    key: 'cryptoEth',
    title: 'Crypto — DCA Ethereum',
    short: 'ETH',
    emoji: 'Ξ',
    kind: 'crypto',
    symbol: 'ETH',
    unit: 'ETH',
    qtyLabel: 'Qté ETH',
    qtyDecimals: 6,
    priceLabel: "Prix d'achat (€)",
    priceDecimals: 2,
    coursLabel: 'Cours ETH (€)',
    coursDecimals: 2,
    coursHint: 'Via Coinbase',
    bucketEdges: [0, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 7500, 10000, Infinity],
    platforms: ['Deblock', 'Coinbase', 'Binance', 'Kraken', 'Bitpanda', 'Autre'],
    accent: 'violet',
  },
  cryptoBtc: {
    key: 'cryptoBtc',
    title: 'Crypto — DCA Bitcoin',
    short: 'BTC',
    emoji: '₿',
    kind: 'crypto',
    symbol: 'BTC',
    unit: 'BTC',
    qtyLabel: 'Qté BTC',
    qtyDecimals: 8,
    priceLabel: "Prix d'achat (€)",
    priceDecimals: 2,
    coursLabel: 'Cours BTC (€)',
    coursDecimals: 2,
    coursHint: 'Via Coinbase',
    bucketEdges: [0, 40000, 50000, 55000, 60000, 65000, 70000, 75000, 90000, Infinity],
    platforms: ['Bitstack', 'Coinbase', 'Binance', 'Kraken', 'Bitpanda', 'Autre'],
    accent: 'amber',
  },
}

// Préfixe des clés de section des supports personnalisés (data.investissements)
export const CUSTOM_PREFIX = 'inv:'

/**
 * 🎨 Poche de couleur d'un support — la même teinte pour le même actif, qu'il
 * vienne des trois sections d'origine ou d'un ajout à la main.
 *
 * Sans ça, un BTC ajouté aujourd'hui s'affichait en fuchsia (couleur des
 * « autres cryptos ») pendant que le BTC historique restait orange : deux
 * couleurs pour le même bitcoin, dans la même app. La couleur doit désigner
 * l'actif, pas la façon dont il est entré dans l'application.
 */
export function pocheCouleur(inv = {}) {
  if (inv.type !== 'crypto') return 'bourse'
  const s = String(inv.symbole || '').trim().toUpperCase()
  if (s === 'BTC') return 'cryptoBtc'
  if (s === 'ETH') return 'cryptoEth'
  return 'cryptoAutres'
}

// Accent d'une poche (texte du cours, barres du graphe de tranches)
const ACCENT_POCHE = { bourse: 'blue', cryptoBtc: 'amber', cryptoEth: 'violet', cryptoAutres: 'violet' }

/**
 * Nom court d'un support : le SYMBOLE pour une crypto (BTC, pas « Bitcoin »),
 * le ticker sans sa place de cotation pour un fonds au nom à rallonge (WPEA,
 * pas « iShares MSCI World Swap PEA »). C'est ainsi que les trois sections
 * d'origine sont nommées, et c'est ainsi qu'on parle de ces actifs.
 * Un nom court et parlant — « Apple » — est gardé tel quel.
 */
export function nomCourtSupport(inv = {}) {
  // Une crypto se nomme par son code — c'est ainsi qu'on en parle, et c'est
  // ainsi que les sections d'origine s'appellent (BTC, ETH).
  if (inv.type === 'crypto') {
    const code = String(inv.symbole || '').trim().toUpperCase()
    if (code) return code
  }
  // Pour le reste, le raccourcisseur partagé : il garde ce qui distingue le
  // placement (« MSCI World Swap PEA ») là où un ticker seul (« WPEA ») ne dit
  // rien à qui ne le connaît pas déjà.
  return nomCourt(inv.nom, { type: inv.type }) || String(inv.ticker || '').split('.')[0] || ''
}

// « ETF » n'est ajouté devant le nom que s'il éclaire : « ETF S&P 500 » nomme
// bien le produit derrière l'indice, alors que « ETF iShares MSCI World Swap
// PEA » n'apprend rien de plus qu'un nom de fonds qui se suffit déjà.
const nomDitDejaCeQueCEst = (nom) => /\bETF\b/i.test(nom) || nom.length > 16

// Fabrique la config d'un support personnalisé — même interface que SECTIONS,
// pour que toute la chaîne (vue, journal, formulaire, import, CSV) marche telle quelle.
export function customSectionConfig(inv) {
  const crypto = inv.type === 'crypto'
  const unit = crypto ? (inv.symbole || 'unités') : 'parts'
  const poche = pocheCouleur(inv)
  // Le nom d'annuaire (« BNP Paribas Easy S&P 500 hedgé (ESEH) ») sert à
  // CHOISIR son support ; il encombre partout ailleurs. Ici commence
  // l'affichage : titre, pastille, libellé du cours prennent la version
  // courte. Le nom complet reste dans `nomComplet` — et dans le document.
  const court = nomCourtSupport(inv)
  // Le support ajouté à la main est titré comme les sections d'origine :
  // « Crypto — DCA Bitcoin », « Bourse — ETF S&P 500 ».
  const title = crypto
    ? `Crypto — DCA ${inv.nom || court}`
    : inv.type === 'etf'
      ? `Bourse — ${nomDitDejaCeQueCEst(court) ? court : `ETF ${court}`}`
      : `Action — ${court}`
  // Les tranches de prix des jetons connus : un BTC ajouté à la main obtient le
  // même graphe que le BTC historique, plutôt qu'une échelle générique.
  const tranches = crypto && SECTIONS[`crypto${court === 'BTC' ? 'Btc' : court === 'ETH' ? 'Eth' : ''}`]
  return {
    key: CUSTOM_PREFIX + inv.id,
    custom: true,
    id: inv.id,
    type: inv.type,
    title,
    short: court,
    nomComplet: inv.nom || '',
    // Le vrai symbole de la crypto quand il existe (₿, Ξ, Ð) ; sinon 🪙, que
    // SupportIcon remplace par le logo de la pièce dès qu'il se charge.
    emoji: crypto ? symboleUnicode(inv.symbole) || '🪙' : inv.type === 'etf' ? '🧺' : '📊',
    kind: crypto ? 'crypto' : 'stock',
    symbol: inv.symbole || '',
    ticker: inv.ticker || '',
    unit,
    qtyLabel: `Qté ${unit}`,
    qtyDecimals: crypto ? 6 : 4,
    priceLabel: "Prix d'achat (€)",
    coursLabel: `Cours ${court} (€)`,
    coursDecimals: 2,
    coursHint: crypto
      ? `Via Coinbase (${inv.symbole || '—'})`
      : inv.ticker ? `Ticker ${inv.ticker}` : 'Cours à saisir à la main',
    // Tranches génériques : élargies automatiquement par BucketChart selon les prix
    bucketEdges: tranches
      ? tranches.bucketEdges
      : [0, 1, 5, 10, 50, 100, 500, 1000, 5000, 10000, 50000, 100000, Infinity],
    platforms: tranches
      ? tranches.platforms
      : crypto
        ? ['Coinbase', 'Binance', 'Kraken', 'Bitpanda', 'Deblock', 'Autre']
        : ['Trade Republic', 'Boursorama', 'Degiro', 'Bourse Direct', 'Autre'],
    poche,
    accent: ACCENT_POCHE[poche],
  }
}

export const ACCOUNT_TYPES = ['Courant', 'Épargne', 'Autre']

// Produits d'épargne réglementée : taux officiels gérés automatiquement
// (taux: null = taux libre/figé selon la banque ⇒ saisie manuelle).
// ⚠️ Taux en vigueur depuis le 01/08/2026 — prochaine révision le 01/02/2027 :
// mettre à jour ici, tous les comptes suivront automatiquement.
export const SAVINGS_PRODUCTS = {
  livretA: { label: 'Livret A', taux: 0.017, plafond: 22950 },
  ldds: { label: 'LDDS', taux: 0.017, plafond: 12000 },
  lep: { label: 'LEP', taux: 0.025, plafond: 10000 },
  livretJeune: { label: 'Livret Jeune', taux: null, plafond: 1600 }, // ≥ Livret A, libre par banque
  pel: { label: 'PEL', taux: null, plafond: 61200 }, // taux figé à l'ouverture du plan
  cel: { label: 'CEL', taux: null, plafond: 15300 },
  autre: { label: 'Autre livret', taux: null, plafond: null },
}

// Couleurs des poches (donut + allocation)
export const POCKET_COLORS = {
  liquidites: '#3b82f6',
  epargne: '#14b8a6', // livrets (épargne sécurisée)
  bourse: '#22c55e',
  actions: '#f97316', // actions en direct : la même famille que la bourse, mais
  // repérable d'un coup d'œil — c'est la poche dont on veut voir le détail
  crypto: '#8b5cf6', // une seule poche crypto (ETH, BTC et cryptos ajoutées)
  trading: '#f43f5e', // le carnet de trading — compté, hors pilotage
  cryptoEth: '#8b5cf6', // conservées pour les graphiques par support
  cryptoBtc: '#f59e0b',
  cryptoAutres: '#d946ef',
}

export const PRICE_CACHE_KEY = 'pt:pricesRefreshedAt'
export const FX_CACHE_KEY = 'pt:usdEurRate' // dernier taux USD→EUR connu

// Cloud Function proxy Yahoo (functions/index.js) — URL prévisible v2 région europe-west1
export const QUOTE_FUNCTION_URL =
  'https://europe-west1-patrimoine-tracker-app.cloudfunctions.net/quote'
// Même proxy pour la recherche par nom : sans lui, trouver un fonds absent de
// l'annuaire publié dépend de proxys CORS publics instables.
export const SEARCH_FUNCTION_URL =
  'https://europe-west1-patrimoine-tracker-app.cloudfunctions.net/search'
