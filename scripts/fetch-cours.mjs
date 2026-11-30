#!/usr/bin/env node
// Récupère les cours côté SERVEUR (Yahoo répond très bien hors navigateur, mais
// sans en-tête CORS : impossible depuis l'app) et les écrit dans dist/.
// L'app lit alors ces fichiers en même origine : aucun proxy, aucune latence.
// Lancé par le workflow « cours » (planifié) et par le déploiement.
//
// Deux fichiers :
//   cours.json            → le cours du jour (valorisation courante)
//   cours-historique.json → la clôture de chaque mois passé, indispensable pour
//                           reconstituer l'historique : on connaît les quantités
//                           détenues à l'époque, mais pas ce qu'elles valaient.
import { mkdirSync, writeFileSync } from 'node:fs'
// Les ETF PEA que l'app RECOMMANDE viennent d'un seul fichier, partagé avec
// elle : un fonds nommé par le plan doit forcément être coté et trouvable,
// sinon l'app conseille d'acheter quelque chose qu'elle ne sait pas suivre.
import { ETFS_PEA } from '../src/utils/etfsPea.js'
import { titresDeLaCote } from '../src/utils/coteUs.js'
import { cotationPubliable, fichierCours, lireCotation } from './cotation.mjs'

// Tickers publiés. ESE.PA = ETF S&P 500 (défaut de l'app) ; les autres couvrent
// les ETF les plus courants pour que chacun trouve le sien. Ceux du plan sont
// ajoutés d'office : ce sont les plus susceptibles d'être détenus.
const TICKERS = [
  ...new Set(['ESE.PA', 'CW8.PA', 'ESEH.PA', 'PE500.PA', 'IWDA.AS', ...ETFS_PEA.map((e) => e.yahoo)]),
]

// ---- Annuaire de recherche par nom (recherche.json) ----
// L'app propose d'ajouter un support en tapant son NOM (« Apple », « MSCI World ») :
// cet annuaire, construit ici côté serveur, rend la recherche instantanée et
// fiable — les proxys CORS ne servent plus que de secours pour l'exotique.

// ETF UCITS courants (PEA en tête) — liste maintenue à la main, stable.
// Ceux que le plan recommande sont fusionnés plus bas : ils ne peuvent donc pas
// manquer de l'annuaire, quoi qu'on oublie ici.
const ETFS = [
  ['BNP Paribas Easy S&P 500', 'ESE.PA'],
  ['Amundi MSCI World (CW8)', 'CW8.PA'],
  ['BNP Paribas Easy S&P 500 hedgé (ESEH)', 'ESEH.PA'],
  // Gamme PEA — symboles relevés dans les logs d'une résolution Yahoo puis
  // retenus un par un, en vérifiant que le nom renvoyé est bien CELUI du fonds
  // voulu (voir le commentaire sur la résolution automatique, plus bas).
  ['Amundi PEA Monde MSCI World (DCAM)', 'DCAM.PA'],
  ['Amundi PEA S&P 500 (PSP5)', 'PSP5.PA'],
  ['Amundi PEA MSCI Europe (PCEU)', 'PCEU.PA'],
  ['iShares S&P 500 Swap PEA (SPEA)', 'SPEA.PA'],
  ['iShares Core S&P 500 (CSPX)', 'CSPX.AS'],
  ['Amundi PEA Nasdaq-100 (PUST)', 'PUST.PA'],
  ['Amundi PEA MSCI Emergents (PAEEM)', 'PAEEM.PA'],
  ['Amundi CAC 40 (C40)', 'C40.PA'],
  ['BNP Paribas Easy CAC 40 (E40)', 'E40.PA'],
  ['Amundi Stoxx Europe 600 (C6E)', 'C6E.PA'],
  ['Amundi MSCI Emerging Markets (AEEM)', 'AEEM.PA'],
  ['iShares Core MSCI World (IWDA)', 'IWDA.AS'],
  ['Vanguard S&P 500 (VUSA)', 'VUSA.AS'],
  ['Vanguard FTSE All-World (VWCE)', 'VWCE.DE'],
  ['iShares Core S&P 500 (SXR8)', 'SXR8.DE'],
]

// ETF cherchés PAR LEUR NOM et résolus ici, au build.
//
// Écrire un ticker à la main suppose de le connaître — et un ticker inventé
// produit une ligne morte : l'utilisateur choisit le fonds recommandé, aucun
// cours n'arrive, il doute du reste de l'app. C'est déjà arrivé.
//
// Ici, le serveur a le droit d'interroger Yahoo (pas le navigateur) : on lui
// donne des NOMS, il rend des symboles vérifiés. Chaque candidat est ensuite
// coté pour de bon ; celui qui ne répond pas ne part pas dans l'annuaire.
// Résultat : la liste ne contient que des fonds réellement trouvables, et
// personne n'a besoin de connaître un seul ticker par cœur.
// Grandes valeurs françaises (Euronext Paris) — annuaire, pas une liste officielle
const ACTIONS_FR = [
  ['Accor', 'AC.PA'], ['Air Liquide', 'AI.PA'], ['Airbus', 'AIR.PA'], ['Alstom', 'ALO.PA'],
  ['Axa', 'CS.PA'], ['BNP Paribas', 'BNP.PA'], ['Bouygues', 'EN.PA'], ['Bureau Veritas', 'BVI.PA'],
  ['Capgemini', 'CAP.PA'], ['Carrefour', 'CA.PA'], ['Crédit Agricole', 'ACA.PA'], ['Danone', 'BN.PA'],
  ['Dassault Systèmes', 'DSY.PA'], ['Edenred', 'EDEN.PA'], ['Engie', 'ENGI.PA'],
  ['EssilorLuxottica', 'EL.PA'], ['Eurofins Scientific', 'ERF.PA'], ['Hermès', 'RMS.PA'],
  ['Kering', 'KER.PA'], ['Legrand', 'LR.PA'], ["L'Oréal", 'OR.PA'], ['LVMH', 'MC.PA'],
  ['Michelin', 'ML.PA'], ['Orange', 'ORA.PA'], ['Pernod Ricard', 'RI.PA'], ['Publicis', 'PUB.PA'],
  ['Renault', 'RNO.PA'], ['Safran', 'SAF.PA'], ['Saint-Gobain', 'SGO.PA'], ['Sanofi', 'SAN.PA'],
  ['Schneider Electric', 'SU.PA'], ['Société Générale', 'GLE.PA'], ['Sodexo', 'SW.PA'],
  ['Stellantis', 'STLAP.PA'], ['STMicroelectronics', 'STMPA.PA'], ['Thales', 'HO.PA'],
  ['TotalEnergies', 'TTE.PA'], ['Ubisoft', 'UBI.PA'], ['Veolia', 'VIE.PA'], ['Vinci', 'DG.PA'],
]

// ---------------------------------------------------------------------------
// Actions américaines : TOUTE la cote, pas seulement le S&P 500
// ---------------------------------------------------------------------------
//
// L'annuaire s'arrêtait aux 500 valeurs de l'indice. Or ce qu'on cherche quand
// on tape un nom dans l'app, c'est souvent justement ce qui n'y est PAS :
// IonQ, AST SpaceMobile, Rocket Lab… des sociétés bien cotées, mais trop
// petites ou trop jeunes pour l'indice. « L'app ne trouve pas » alors que le
// titre existe : le même défaut que pour les ETF, avec la même conséquence —
// on doute du reste.
//
// La source est le répertoire officiel du Nasdaq, celui qui liste les symboles
// de toutes les places américaines. C'est une COTE, pas un classement : elle
// contient ce qui s'échange, mise à jour tous les jours ouvrés.
const NASDAQ_DIR = 'https://www.nasdaqtrader.com/dynamic/SymDir/'

/**
 * Toute la cote américaine : Nasdaq + NYSE + NYSE American + Cboe.
 * @returns {Promise<Array<[nom, ticker, 'action'|'etf']>>}
 */
async function fetchActionsUS() {
  const lire = async (fichier) => {
    const res = await fetch(NASDAQ_DIR + fichier, { headers: UA })
    if (!res.ok) throw new Error(`${fichier} HTTP ${res.status}`)
    return res.text()
  }
  const [nasdaq, autres] = await Promise.all([lire('nasdaqlisted.txt'), lire('otherlisted.txt')])
  // Le tri lui-même est pur et testé : src/utils/coteUs.js
  return titresDeLaCote(nasdaq, autres)
}

// Repli : le S&P 500 seul, si la cote complète est injoignable. Un annuaire
// amputé vaut mieux qu'un annuaire vide — et l'ancien fichier resterait sinon
// en place avec les mêmes 500 valeurs.
async function fetchSP500() {
  const url = 'https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv'
  const res = await fetch(url, { headers: UA })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const lignes = (await res.text()).trim().split('\n').slice(1)
  return lignes
    .map((l) => {
      // CSV simple : les champs cités ne concernent pas les 2 premières colonnes
      const [symbol, security] = l.split(',')
      if (!symbol || !security) return null
      return [security.replace(/^"|"$/g, ''), symbol.replace('.', '-'), 'action']
    })
    .filter(Boolean)
}

// ---------------------------------------------------------------------------
// Valeurs dont on PUBLIE le cours
// ---------------------------------------------------------------------------
//
// On savait chercher 11 264 titres mais n'en valoriser que 60 : pour tous les
// autres, l'app devait passer par des proxys CORS publics, saturés une fois sur
// deux. D'où le symptôme signalé — « le cours n'arrive pas tout de suite, il
// arrive plus tard » : la première tentative échouait, et le rafraîchissement
// automatique finissait par réussir cinq minutes après.
//
// Un cours publié ici se lit en même origine : pas de proxy, pas de course,
// pas d'attente. On publie donc le S&P 500 (ci-dessous, même source que
// l'annuaire de repli) plus les valeurs hors indice les plus susceptibles
// d'être détenues.
//
// ⚠️ Cette liste est écrite à la main, donc faillible — et c'est sans
// conséquence : chaque ticker est COTÉ avant d'être publié, et celui qui ne
// répond pas est simplement absent du fichier. On ne publie jamais un cours
// qu'on n'a pas vu.
const POPULAIRES = [
  // Technologie / IA / semi-conducteurs hors S&P 500
  'ARM', 'IONQ', 'RGTI', 'QBTS', 'QUBT', 'BBAI', 'SOUN', 'TEM', 'CRWV',
  // Espace & défense
  'ASTS', 'RKLB', 'LUNR', 'RDW', 'JOBY', 'ACHR',
  // Énergie nouvelle
  'SMR', 'OKLO', 'NNE', 'PLUG',
  // Véhicules électriques
  'RIVN', 'LCID', 'NIO', 'XPEV', 'LI',
  // Finance & courtage grand public
  'HOOD', 'SOFI', 'AFRM', 'UPST',
  // Cryptomonnaies en bourse (minage, trésorerie)
  'MSTR', 'RIOT', 'MARA', 'CLSK', 'HUT', 'IREN', 'CIFR', 'BITF',
  // Santé & consommation
  'HIMS', 'CELH', 'OSCR',
  // Autres valeurs très suivies
  'RBLX', 'U', 'DKNG', 'PATH', 'FUBO', 'GME', 'AMC',
]

// Symboles crypto en euros — Yahoo les sert par le même point d'entrée que les
// ETF, ce qui évite une deuxième source à maintenir pour l'historique.
const CRYPTOS = { ETH: 'ETH-EUR', BTC: 'BTC-EUR' }

const YAHOO = 'https://query1.finance.yahoo.com/v8/finance/chart/'
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; patrimoine-tracker)' }

// `lire` : lireCotation pour vérifier qu'un titre cote ou lire un taux ;
// cotationPubliable pour un cours publié, qui doit porter l'heure de sa cotation.
async function fetchQuote(ticker, lire = lireCotation) {
  const res = await fetch(`${YAHOO}${encodeURIComponent(ticker)}`, { headers: UA })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return lire(await res.json())
}

// Clôture de chaque mois sur les 5 dernières années → { 'YYYY-MM': prix }.
// interval=1mo renvoie la clôture du dernier jour coté du mois : exactement la
// valeur qu'il faut pour photographier un patrimoine en fin de mois.
// Mois auquel appartient une bougie mensuelle. Une bougie est ancrée sur le
// DÉBUT de son mois : si, après conversion en heure locale, elle retombe en fin
// de mois, c'est qu'elle déborde d'un jour ou deux — elle appartient au mois
// suivant. Ce garde-fou vaut quel que soit le signe du décalage horaire.
function moisDeLaBougie(t, offset) {
  const d = new Date((t + offset) * 1000)
  if (d.getUTCDate() >= 20) d.setUTCMonth(d.getUTCMonth() + 1, 1)
  return d.toISOString().slice(0, 7)
}

async function fetchMonthly(ticker) {
  const res = await fetch(`${YAHOO}${encodeURIComponent(ticker)}?range=5y&interval=1mo`, { headers: UA })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const r = (await res.json())?.chart?.result?.[0]
  const ts = r?.timestamp || []
  const closes = r?.indicators?.quote?.[0]?.close || []
  // ⚠️ Yahoo horodate la bougie mensuelle à l'OUVERTURE de la place, en heure
  // locale. Une bougie « 1er juin » à minuit heure de Paris vaut 31 mai 22 h UTC :
  // sans correction, tout le mois serait rangé dans le mois précédent — une
  // erreur invisible qui décalerait toute la reconstitution d'un cran.
  const offset = Number(r?.meta?.gmtoffset) || 0
  const out = {}
  ts.forEach((t, i) => {
    const v = Number(closes[i])
    if (Number.isFinite(v) && v > 0) out[moisDeLaBougie(t, offset)] = Math.round(v * 1e4) / 1e4
  })
  if (!Object.keys(out).length) throw new Error('historique vide')
  return { devise: r?.meta?.currency || 'EUR', mensuel: out }
}

// Taux USD→EUR publié avec les cours.
//
// ⚠️ CE CHIFFRE COMPTE AUTANT QUE LES COURS. Toutes les valeurs américaines
// passent par lui : s'il manque, l'app se retrouvait à appliquer un taux écrit
// en dur des mois plus tôt — 7,5 % d'erreur sur tout un portefeuille, sans que
// rien ne le signale. Deux sources indépendantes plutôt qu'une, et une borne
// de bon sens : l'euro et le dollar n'ont jamais été à plus de 50 % l'un de
// l'autre.
const tauxPlausible = (t) => Number.isFinite(t) && t > 0.5 && t < 1.5

async function fetchUsdEur() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { headers: UA })
    const rate = Number((await res.json())?.rates?.EUR)
    if (tauxPlausible(rate)) return rate
    throw new Error('taux hors bornes')
  } catch (e) {
    console.warn(`✗ taux USD→EUR (open.er-api) : ${e.message} — seconde source`)
  }
  try {
    // Yahoo cote la paire EUR/USD : le taux qu'on veut en est l'inverse.
    const { price } = await fetchQuote('EURUSD=X')
    const rate = 1 / price
    if (tauxPlausible(rate)) return rate
    throw new Error('taux hors bornes')
  } catch (e) {
    console.warn(`✗ taux USD→EUR (Yahoo) : ${e.message}`)
  }
  // Publier un taux faux serait pire que n'en publier aucun : sans lui, l'app
  // refuse de convertir et le dit, au lieu d'afficher un chiffre inventé.
  console.warn('⚠ AUCUN taux USD→EUR : les cours en dollars ne seront pas convertis')
  return null
}

// Récupère par petits paquets : à la file, sept cents cours prendraient des
// minutes ; tous d'un coup, Yahoo nous jetterait.
async function parPaquets(liste, taille, travail) {
  const restant = [...liste]
  const ouvriers = Array.from({ length: taille }, async () => {
    while (restant.length) {
      const item = restant.shift()
      await travail(item)
    }
  })
  await Promise.all(ouvriers)
}

const cours = {}
for (const ticker of TICKERS) {
  try {
    cours[ticker] = await fetchQuote(ticker, cotationPubliable)
    console.log(`✓ ${ticker} : ${cours[ticker].price} ${cours[ticker].currency} (coté ${cours[ticker].at})`)
  } catch (e) {
    console.warn(`✗ ${ticker} : ${e.message}`)
  }
}

if (!Object.keys(cours).length) {
  console.error('Aucun cours récupéré — fichier non écrit (l’ancien reste en place).')
  process.exit(1)
}

// Cours des valeurs de l'annuaire FR/ETF : publiés aussi (l'app les lit en
// même origine, sans proxy). Les ~500 US restent sur les proxys côté client.
// Le S&P 500 est récupéré ici pour les COURS ; l'annuaire, lui, prend toute la
// cote américaine plus bas. Un échec n'est pas bloquant : on publie ce qu'on a.
let sp500Tickers = []
try {
  sp500Tickers = (await fetchSP500()).map(([, t]) => t)
  console.log(`✓ S&P 500 : ${sp500Tickers.length} tickers à coter`)
} catch (e) {
  console.warn(`✗ S&P 500 : ${e.message} — cours publiés sans les grandes américaines`)
}

const APUBLIER = [...new Set([...ETFS, ...ACTIONS_FR].map(([, t]) => t).concat(sp500Tickers, POPULAIRES))].filter(
  (t) => !cours[t]
)
let echecs = 0
await parPaquets(APUBLIER, 8, async (ticker) => {
  try {
    cours[ticker] = await fetchQuote(ticker, cotationPubliable)
  } catch {
    echecs++ // ticker retiré, jamais deviné : voir le commentaire sur POPULAIRES
  }
})
console.log(`Cours publiés : ${Object.keys(cours).length} tickers (${echecs} sans cotation, écartés)`)

mkdirSync('dist', { recursive: true })
const usdEur = await fetchUsdEur()
if (usdEur) console.log(`✓ taux USD→EUR : ${usdEur.toFixed(4)}`)
writeFileSync(
  'dist/cours.json',
  JSON.stringify(fichierCours({ cours, usdEur, publieLe: new Date() }), null, 2)
)
console.log('dist/cours.json écrit')

// --- Annuaire de recherche (nom → ticker) ---
try {
  let us = []
  try {
    us = await fetchActionsUS()
    console.log(`✓ Cote américaine : ${us.length} titres`)
  } catch (e) {
    console.warn(`✗ Cote américaine : ${e.message} — repli sur le S&P 500`)
    try {
      us = await fetchSP500()
      console.log(`✓ S&P 500 (repli) : ${us.length} valeurs`)
    } catch (e2) {
      console.warn(`✗ S&P 500 : ${e2.message} — annuaire publié sans les US`)
    }
  }
  // Fusion plan + liste manuelle, dédoublonnée sur le ticker : le fonds
  // recommandé est toujours dans l'annuaire, et son nom porte son ticker pour
  // qu'une recherche par l'un OU par l'autre le trouve.
  const PLACES_NOM = {
    '.PA': 'Euronext Paris',
    '.AS': 'Euronext Amsterdam',
    '.DE': 'XETRA',
    '.MI': 'Borsa Italiana',
    '.L': 'London',
  }
  // La place est montrée à l'utilisateur dans la liste de résultats : la deviner
  // de travers ferait douter du bon fonds.
  const place = (t) => PLACES_NOM[String(t).slice(String(t).lastIndexOf('.'))] || ''
  const etfs = ETFS.map(([n, t]) => ({ n, t, y: 'etf', p: place(t) }))
  for (const e of ETFS_PEA) {
    if (etfs.some((x) => x.t === e.yahoo)) continue
    // `i` = ISIN : le plan l'affiche, autant qu'on puisse le coller ici
    // directement pour retrouver le fonds. C'est le geste naturel.
    etfs.push({ n: `${e.nom} (${e.ticker})`, t: e.yahoo, y: 'etf', p: place(e.yahoo), i: e.isin })
  }
  // ⚠️ Pourquoi PAS de résolution automatique par nom.
  //
  // Elle a été essayée et retirée le jour même. Yahoo répondait, les symboles
  // cotaient, tout semblait marcher — et pourtant : « Amundi Stoxx Europe 600 »
  // rendait le fonds SANTÉ du même émetteur, « Vanguard FTSE All-World » la
  // version HIGH DIVIDEND, « BNP Easy S&P 500 » une variante ESG, « Amundi CAC
  // 40 » la cotation de Milan. Des fonds réels, qui cotent, aux noms presque
  // identiques — et pas ceux qu'on cherchait.
  //
  // Vérifier qu'un symbole COTE prouve son existence, pas son identité. Sur des
  // produits financiers, une quasi-correspondance n'est pas une correspondance :
  // on ne laisse pas quelqu'un acheter un ETF santé en croyant prendre l'indice
  // large. Les symboles sont donc écrits à la main, un par un, après lecture du
  // nom renvoyé. Seule la VÉRIFICATION reste automatique.
  const verifs = await Promise.allSettled(etfs.map((e) => fetchQuote(e.t)))
  const vivants = etfs.filter((e, i) => {
    if (verifs[i].status === 'fulfilled') return true
    // Une ligne morte est pire qu'une absence : l'utilisateur choisit le fonds,
    // aucun cours n'arrive, et il doute du reste de l'app.
    console.warn(`✗ ${e.n} (${e.t}) ne cote pas — retiré de l'annuaire`)
    return false
  })
  console.log(`✓ ETF vérifiés : ${vivants.length}/${etfs.length} cotent`)
  // Les tickers déjà décrits à la main (ETF européens) gagnent : leur nom a été
  // vérifié un par un, celui de la cote est brut.
  const dejaLa = new Set([...vivants, ...ACTIONS_FR.map(([, t]) => ({ t }))].map((e) => e.t))
  const instruments = [
    ...vivants,
    ...ACTIONS_FR.map(([n, t]) => ({ n, t, y: 'action', p: 'Euronext Paris' })),
    ...us.filter(([, t]) => !dejaLa.has(t)).map(([n, t, y]) => ({ n, t, y, p: 'USA' })),
  ]
  // 📦 Format compact (v2). En objets, chaque ligne répétait ses noms de champs
  // et « USA » onze mille fois : 704 ko. En tableaux, avec la place remplacée
  // par un indice dans une légende, on tombe à 385 ko — 45 % de moins à
  // télécharger ET à analyser, ce qui se sent sur la première recherche en 4G.
  const places = [...new Set(instruments.map((i) => i.p || ''))]
  const compact = instruments.map((i) => {
    const ligne = [i.n, i.t, i.y === 'etf' ? 1 : 0, places.indexOf(i.p || '')]
    if (i.i) ligne.push(i.i) // ISIN, seulement là où il existe
    return ligne
  })
  writeFileSync(
    'dist/recherche.json',
    JSON.stringify({ at: new Date().toISOString(), v: 2, places, instruments: compact })
  )
  console.log(`dist/recherche.json écrit (${instruments.length} instruments, format compact)`)
} catch (e) {
  console.warn('Annuaire non publié :', e.message)
}

// --- Historique mensuel (ETF + crypto) ---
const historique = {}
for (const [cle, sym] of Object.entries({ ...Object.fromEntries(TICKERS.map((t) => [t, t])), ...CRYPTOS })) {
  try {
    historique[cle] = await fetchMonthly(sym)
    const mois = Object.keys(historique[cle].mensuel)
    console.log(`✓ historique ${cle} : ${mois.length} mois (${mois[0]} → ${mois[mois.length - 1]})`)
  } catch (e) {
    console.warn(`✗ historique ${cle} : ${e.message}`)
  }
}

if (Object.keys(historique).length) {
  writeFileSync(
    'dist/cours-historique.json',
    JSON.stringify({ at: new Date().toISOString(), historique }, null, 2)
  )
  console.log('dist/cours-historique.json écrit')
} else {
  console.warn('Aucun historique récupéré — fichier non écrit (l’ancien reste en place).')
}
