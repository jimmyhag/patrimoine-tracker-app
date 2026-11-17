// Cloud Function `quote` : proxy Yahoo Finance côté serveur (pas de CORS côté Yahoo).
// Renvoie le JSON chart Yahoo tel quel — le client le parse comme les autres voies.
// Déploiement : npm run deploy:functions (nécessite le plan Blaze).
const { onRequest } = require('firebase-functions/v2/https')

const TICKER_RE = /^[A-Z0-9^.\-=]{1,12}$/i

exports.quote = onRequest(
  { region: 'europe-west1', cors: true, maxInstances: 2, timeoutSeconds: 15 },
  async (req, res) => {
    const ticker = String(req.query.ticker || '')
    if (!TICKER_RE.test(ticker)) {
      res.status(400).json({ error: 'ticker invalide' })
      return
    }
    try {
      const upstream = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`,
        { headers: { 'User-Agent': 'Mozilla/5.0 (patrimoine-tracker)' } }
      )
      if (!upstream.ok) {
        res.status(502).json({ error: `Yahoo HTTP ${upstream.status}` })
        return
      }
      const json = await upstream.json()
      // Cache CDN court : évite de marteler Yahoo à chaque refresh client
      res.set('Cache-Control', 'public, max-age=120, s-maxage=120')
      res.json(json)
    } catch (e) {
      res.status(502).json({ error: e.message })
    }
  }
)

// Cloud Function `search` : même rôle pour la RECHERCHE par nom.
//
// Sans elle, chercher un fonds absent de l'annuaire publié passait par des
// proxys CORS publics, tous instables — donc « l'app ne trouve pas ce fonds »
// alors qu'il existe. Un annuaire ne peut pas contenir tous les ETF du monde :
// il faut que le repli soit fiable, sinon l'app ne sait chercher que ce qu'on a
// pensé à y mettre.
exports.search = onRequest(
  { region: 'europe-west1', cors: true, maxInstances: 2, timeoutSeconds: 15 },
  async (req, res) => {
    const q = String(req.query.q || '').trim()
    // Assez large pour un nom de fonds ou un ISIN, assez court pour ne pas
    // servir de proxy ouvert.
    if (q.length < 2 || q.length > 64) {
      res.status(400).json({ error: 'recherche invalide' })
      return
    }
    try {
      const upstream = await fetch(
        `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=10&newsCount=0&listsCount=0`,
        { headers: { 'User-Agent': 'Mozilla/5.0 (patrimoine-tracker)' } }
      )
      if (!upstream.ok) {
        res.status(502).json({ error: `Yahoo HTTP ${upstream.status}` })
        return
      }
      const json = await upstream.json()
      // Les noms de fonds ne changent pas dans l'heure : on cache franchement.
      res.set('Cache-Control', 'public, max-age=3600, s-maxage=3600')
      res.json(json)
    } catch (e) {
      res.status(502).json({ error: e.message })
    }
  }
)
