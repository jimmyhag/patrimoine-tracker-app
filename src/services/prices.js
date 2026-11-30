// Récupération des cours : Coinbase (crypto) + Yahoo Finance (actions et ETF : en
// direct, via la Cloud Function `quote` et des proxys CORS publics, en parallèle ;
// le fichier publié /cours.json en repli).
// localStorage garde l'heure de la dernière vérification (« màj il y a X »).
import {
  FX_CACHE_KEY,
  PRICE_CACHE_KEY,
  QUOTE_FUNCTION_URL,
  SEARCH_FUNCTION_URL,
} from '../utils/constants'
import { chercherInstruments } from '../utils/rechercheAnnuaire'
import { tauxUtilisable } from '../utils/tauxChange'
import { lireAnnuaire } from '../utils/annuaireFormat'

// AbortSignal.timeout n'existe pas sur les navigateurs un peu anciens (Safari < 17.4) :
// sans ce garde, CHAQUE fetch levait un TypeError et aucun cours ne se chargeait.
const timeoutSignal = (ms) =>
  typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : undefined

// Cours spot crypto en EUR via l'API publique Coinbase
export async function fetchCryptoPrice(symbol) {
  const res = await fetch(`https://api.coinbase.com/v2/prices/${symbol}-EUR/spot`, {
    signal: timeoutSignal(10000),
  })
  if (!res.ok) throw new Error(`Coinbase ${symbol} HTTP ${res.status}`)
  const json = await res.json()
  const price = Number(json?.data?.amount)
  // > 0 et non « fini » : un 0 passait le contrôle et écrasait le dernier cours
  // connu, faisant tomber la poche à 0 € et le PnL à −100 %. Rien ne cote 0 —
  // une réponse à 0 est une réponse cassée, pas une information.
  if (!(price > 0)) throw new Error('Prix crypto invalide')
  return price
}

// Taux USD→EUR, pour convertir les cours libellés en dollars.
//
// ⚠️ ON NE DEVINE PLUS. La version précédente se rabattait sur 0,92 écrit en
// dur quand la récupération échouait. Ce taux, vieux de plusieurs mois,
// surévaluait TOUTES les valeurs américaines de 7,5 % — une action affichée
// 303,15 € quand le courtier disait 282,10 €. Un chiffre faux qui a l'air
// juste est la pire sortie possible ici : il contamine la valorisation, le
// PnL et le patrimoine total, sans que rien ne le signale.
//
// Désormais : un taux vient d'une source DATÉE (publiée avec le site, ou mise
// en cache ici), et s'il n'y en a aucune de fraîche on lève. Le cours devient
// « indisponible » — ce qui se voit et se corrige, au lieu de mentir.
function lireCacheFx() {
  try {
    const brut = localStorage.getItem(FX_CACHE_KEY)
    if (!brut) return null
    // Ancien format : un simple nombre, sans date. Sans date, inutilisable.
    const json = JSON.parse(brut)
    return json && typeof json === 'object' ? json : null
  } catch {
    return null
  }
}

async function fetchUsdEur(publie = null) {
  // 1. Le taux publié avec le site, s'il est frais
  const dejaBon = tauxUtilisable({ publie, cache: lireCacheFx(), maintenant: Date.now() })
  if (dejaBon && dejaBon.source === 'publie') return dejaBon.taux

  // 2. Sinon on va le chercher (cette API-là accepte les appels navigateur)
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: timeoutSignal(8000) })
    if (!res.ok) throw new Error('FX HTTP ' + res.status)
    const rate = Number((await res.json())?.rates?.EUR)
    const frais = tauxUtilisable({ publie: { taux: rate, at: Date.now() }, maintenant: Date.now() })
    if (!frais) throw new Error('Taux FX invalide')
    localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ taux: rate, at: Date.now() }))
    return rate
  } catch {
    // 3. Le dernier taux connu, à condition qu'il ne soit pas un souvenir
    if (dejaBon) return dejaBon.taux
    throw new Error('taux de change indisponible — cours en dollars non converti')
  }
}

const yahooUrl = (ticker) =>
  `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`

// Secours uniquement : proxys CORS publics, tous instables (mesuré — certains
// répondent 403/500, d'autres partent en timeout). Ils sont donc lancés EN
// PARALLÈLE, le premier qui répond gagne : plus d'attente en cascade.
// unwrap : certains encapsulent la réponse dans un JSON { contents }.
const SOURCES = [
  { build: (ticker) => yahooUrl(ticker) }, // direct : marchera si Yahoo autorise un jour le navigateur
  { build: (ticker) => `${QUOTE_FUNCTION_URL}?ticker=${encodeURIComponent(ticker)}` },
  { build: (ticker) => 'https://corsproxy.io/?url=' + encodeURIComponent(yahooUrl(ticker)) },
  { build: (ticker) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(yahooUrl(ticker)) },
  {
    build: (ticker) => 'https://api.allorigins.win/get?url=' + encodeURIComponent(yahooUrl(ticker)),
    unwrap: (json) => JSON.parse(json.contents),
  },
  { build: (ticker) => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(yahooUrl(ticker)) },
]

export function parseYahooChart(json) {
  const meta = json?.chart?.result?.[0]?.meta
  const price = Number(meta?.regularMarketPrice)
  // Idem crypto : un cours à 0 est une réponse cassée. L'accepter effaçait la
  // valeur d'une poche entière sur une simple réponse partielle de Yahoo.
  if (!(price > 0)) throw new Error('Cours introuvable')
  return { price, currency: meta?.currency || '', at: dateIso(Number(meta?.regularMarketTime) * 1000) }
}

// Heure d'une cotation en ISO, ou null si elle est absente ou illisible : une
// heure inventée ferait passer un vieux cours pour un cours frais.
function dateIso(valeur) {
  if (valeur == null || valeur === '') return null
  const t = new Date(valeur).getTime()
  return Number.isFinite(t) && t > 0 ? new Date(t).toISOString() : null
}

// Cours publiés avec le site (/cours.json) : récupérés côté serveur par le
// workflow « Publier les cours », donc sans CORS ni proxy. C'est la voie normale.
async function fetchCoursPublies() {
  const res = await fetch('/cours.json', { cache: 'no-cache', signal: timeoutSignal(5000) })
  if (!res.ok) throw new Error('cours.json HTTP ' + res.status)
  const json = await res.json()
  if (!json?.cours) throw new Error('cours.json invalide')
  return json
}

// Convertit en EUR si le cours est libellé en USD. Sans taux fiable, on lève :
// mieux vaut pas de cours qu'un cours faux (voir fetchUsdEur).
async function toEur({ price, currency }, usdEur = null, usdEurAt = null) {
  if (String(currency).toUpperCase() !== 'USD') return price
  const taux = await fetchUsdEur(usdEur > 0 ? { taux: usdEur, at: usdEurAt } : null)
  return price * taux
}

// Cours d'une action ou d'un ETF : { price (EUR), at (ISO de la cotation, ou null) }.
// Le DIRECT d'abord (sources en parallèle, le premier qui répond gagne) : le
// fichier publié a jusqu'à plusieurs heures de retard, et le lire en premier
// rendait un cours du matin pour le cours du moment, même sur un refresh. Il
// ne sert plus que de repli, quand aucune source directe ne répond (8 s).
// Il est demandé EN MÊME TEMPS que le direct : l'attente maximale reste de 8 s
// (et non 8 s + 5 s), et son taux USD→EUR, daté, convertit un cours direct en
// dollars sans appeler le service de taux à chaque actualisation.
export async function fetchStockPrice(ticker = 'ESE.PA') {
  const publieEnCours = fetchCoursPublies().catch(() => null)
  const direct = await Promise.any(
    SOURCES.map(async (source) => {
      const res = await fetch(source.build(ticker), { signal: timeoutSignal(8000) })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      let json = await res.json()
      if (source.unwrap) json = source.unwrap(json)
      return parseYahooChart(json)
    })
  ).catch(() => null)
  if (direct) {
    // Un cours en euros n'attend pas le fichier ; un cours en dollars prend son taux
    const usd = String(direct.currency).toUpperCase() === 'USD'
    const publie = usd ? await publieEnCours : null
    return { price: await toEur(direct, publie?.usdEur, publie?.at), at: direct.at }
  }

  const publie = await publieEnCours
  const quote = publie?.cours[ticker]
  if (!(Number(quote?.price) > 0)) throw new Error('aucune source de cours ne répond')
  // Le cours est daté de SA cotation (`at` du titre) : l'heure de publication
  // du fichier faisait passer la clôture du vendredi pour un cours de la nuit.
  // Un ancien fichier, sans heure par titre, reste daté de sa publication.
  // Le taux USD→EUR, relevé au moment de publier, garde l'`at` du fichier.
  const at = quote.at != null ? dateIso(quote.at) : dateIso(publie.at)
  // Une heure de titre illisible : comme une source muette. Un cours sans
  // heure ne se confronterait à rien et écraserait un cours connu, daté.
  if (quote.at != null && !at) throw new Error('aucune source de cours ne répond')
  return { price: await toEur(quote, publie.usdEur, publie.at), at }
}


// Cours crypto daté : Coinbase ne donne pas d'heure de cotation, la crypto cote
// en continu, l'heure de la réponse en tient lieu.
export async function fetchCryptoQuote(symbol) {
  const price = await fetchCryptoPrice(symbol)
  return { price, at: new Date().toISOString() }
}

// Rafraîchit les cours ({ price, at } par section) ; chaque échec est silencieux
// (la valeur connue est conservée).
// includeBourse=false permet un tick crypto seul (la bourse est plus fragile/lente).
export async function fetchAllPrices({ bourseTicker = 'ESE.PA', includeBourse = true } = {}) {
  const prices = {}
  await Promise.all([
    !includeBourse
      ? Promise.resolve()
      : fetchStockPrice(bourseTicker)
          .then((p) => (prices.bourse = p))
          .catch((e) => console.warn('Cours bourse', e.message)),
    fetchCryptoQuote('ETH')
      .then((p) => (prices.cryptoEth = p))
      .catch((e) => console.warn('Cours ETH', e.message)),
    fetchCryptoQuote('BTC')
      .then((p) => (prices.cryptoBtc = p))
      .catch((e) => console.warn('Cours BTC', e.message)),
  ])
  return prices
}

// ---- Recherche par nom (ajout d'un support sans connaître le symbole) ----

// Proxys génériques pour toute URL Yahoo (mêmes limites que les cours : lancés
// en parallèle, le premier qui répond gagne)
const PROXY_WRAPPERS = [
  (url) => ({ url }), // direct — si Yahoo autorise un jour le navigateur
  (url) => ({ url: 'https://corsproxy.io/?url=' + encodeURIComponent(url) }),
  (url) => ({ url: 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url) }),
  {
    build: (url) => 'https://api.allorigins.win/get?url=' + encodeURIComponent(url),
    unwrap: (json) => JSON.parse(json.contents),
  },
  (url) => ({ url: 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(url) }),
].map((w) => (typeof w === 'function' ? w : (url) => ({ url: w.build(url), unwrap: w.unwrap })))

async function fetchViaProxies(url, timeoutMs = 8000) {
  return Promise.any(
    PROXY_WRAPPERS.map(async (wrap) => {
      const { url: u, unwrap } = wrap(url)
      const res = await fetch(u, { signal: timeoutSignal(timeoutMs) })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      let json = await res.json()
      if (unwrap) json = unwrap(json)
      return json
    })
  )
}

// Cryptos : annuaire Coinbase (code + nom), chargé une fois puis filtré localement
let cryptoDirectory = null
export async function searchCrypto(query) {
  if (!cryptoDirectory) {
    const res = await fetch('https://api.coinbase.com/v2/currencies/crypto', { signal: timeoutSignal(10000) })
    if (!res.ok) throw new Error('Coinbase HTTP ' + res.status)
    cryptoDirectory = (await res.json())?.data || []
  }
  const q = query.trim().toLowerCase()
  if (!q) return []
  return cryptoDirectory
    .filter((c) => c.name?.toLowerCase().includes(q) || c.code?.toLowerCase().startsWith(q))
    // Les correspondances exactes de code (« sol ») ou de début de nom d'abord
    .sort((a, b) => {
      const score = (c) =>
        (c.code.toLowerCase() === q ? 0 : c.name.toLowerCase().startsWith(q) ? 1 : c.code.toLowerCase().startsWith(q) ? 2 : 3)
      return score(a) - score(b)
    })
    .slice(0, 8)
    .map((c) => ({ nom: c.name, symbole: c.code }))
}

// Actions & ETF — d'abord l'annuaire publié avec le site (recherche.json,
// construit par le workflow « Publier les cours » : S&P 500 + valeurs FR + ETF
// courants, même origine donc instantané et fiable), puis Yahoo via proxys en
// secours pour tout ce qui n'y figure pas.
let stockDirectory = null
async function loadStockDirectory() {
  if (stockDirectory !== null) return stockDirectory
  try {
    const res = await fetch('/recherche.json', { cache: 'no-cache', signal: timeoutSignal(5000) })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    stockDirectory = lireAnnuaire(await res.json())
  } catch {
    stockDirectory = [] // pas encore publié : le secours proxys prend le relais
  }
  return stockDirectory
}

// Repli quand l'annuaire publié ne connaît pas le fonds cherché. Il ne peut PAS
// tout contenir : sans repli fiable, l'app ne sait chercher que ce qu'on a pensé
// à y mettre — et « l'app ne trouve pas ce fonds » alors qu'il existe.
// Notre Cloud Function d'abord (serveur, donc sans CORS et stable), les proxys
// publics ensuite : ils répondent 403 ou partent en timeout une fois sur deux.
async function searchStockViaProxies(query) {
  const q = query.trim()
  const url =
    'https://query1.finance.yahoo.com/v1/finance/search?q=' +
    encodeURIComponent(q) +
    '&quotesCount=8&newsCount=0&listsCount=0'
  let json = null
  try {
    const res = await fetch(`${SEARCH_FUNCTION_URL}?q=${encodeURIComponent(q)}`, {
      signal: timeoutSignal(8000),
    })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    json = await res.json()
  } catch {
    json = await fetchViaProxies(url) // fonction pas déployée, ou en panne
  }
  return (json?.quotes || [])
    .filter((r) => r.quoteType === 'EQUITY' || r.quoteType === 'ETF')
    .map((r) => ({
      nom: r.shortname || r.longname || r.symbol,
      ticker: r.symbol,
      type: r.quoteType === 'ETF' ? 'etf' : 'action',
      place: r.exchDisp || r.exchange || '',
    }))
}

/**
 * Recherche LOCALE seule : l'annuaire publié, rien d'autre.
 *
 * Elle est séparée du repli réseau parce que les deux n'ont pas du tout le même
 * coût. Chercher dans les 11 000 titres déjà téléchargés prend 3 ms ; on peut
 * donc le faire à chaque frappe. Interroger Yahoo par proxy prend des secondes
 * et peut échouer : ça, il faut l'attendre. Les mélanger imposait à la
 * recherche locale le délai prévu pour le réseau — 450 ms d'attente pour un
 * calcul de 3 ms.
 */
export async function searchStockLocal(query, { type = null } = {}) {
  if (!query.trim()) return []
  const dir = await loadStockDirectory()
  // Recherche par MOTS, pas par sous-chaîne : « MSCI World PEA » doit trouver
  // « iShares MSCI World Swap PEA » (voir utils/rechercheAnnuaire).
  return chercherInstruments(dir, query, { type }).map((i) => ({
    nom: i.n,
    ticker: i.t,
    type: i.y,
    place: i.p,
  }))
}

export async function searchStock(query, { type = null } = {}) {
  if (!query.trim()) return []
  const found = await searchStockLocal(query, { type })
  if (found.length) return found
  return searchStockViaProxies(query)
}

// ---- Heure de la dernière vérification (« màj il y a X ») ----

export function getLastRefresh() {
  const ts = Number(localStorage.getItem(PRICE_CACHE_KEY))
  return Number.isFinite(ts) && ts > 0 ? ts : null
}

export function markRefreshed() {
  localStorage.setItem(PRICE_CACHE_KEY, String(Date.now()))
}

// Clôtures mensuelles publiées par le robot du CI (scripts/fetch-cours.mjs).
// Sert uniquement à reconstituer l'historique : on connaît les quantités
// détenues à chaque fin de mois, il ne manquait que le prix de l'époque.
// Même origine ⇒ aucun CORS, aucun proxy.
export async function fetchCoursHistorique() {
  const res = await fetch('/cours-historique.json', { cache: 'no-cache', signal: timeoutSignal(8000) })
  if (!res.ok) throw new Error('cours-historique.json HTTP ' + res.status)
  const json = await res.json()
  if (!json?.historique) throw new Error('cours-historique.json invalide')
  return json.historique
}
