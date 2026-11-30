// Ce que l'app doit faire quand une source de cours répond mal.
// Règle : mieux vaut AUCUN cours qu'un faux cours — un cours erroné se propage
// silencieusement dans le patrimoine, le PnL, l'allocation et le Conseiller.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchCryptoPrice, fetchStockPrice, parseYahooChart } from './prices'
import { heureDuCours } from '../utils/format'

const repond = (json, ok = true) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status: ok ? 200 : 503, json: async () => json })))

afterEach(() => vi.unstubAllGlobals())

describe('fetchCryptoPrice — réponses hostiles', () => {
  it('rend le prix quand la réponse est valide', async () => {
    repond({ data: { amount: '2431.55' } })
    await expect(fetchCryptoPrice('ETH')).resolves.toBe(2431.55)
  })

  it('refuse un prix à zéro plutôt que d’écraser le cours connu', async () => {
    repond({ data: { amount: '0' } })
    await expect(fetchCryptoPrice('ETH')).rejects.toThrow('Prix crypto invalide')
  })

  it('refuse un prix négatif, null, absent ou non numérique', async () => {
    for (const amount of ['-5', null, undefined, 'n/a', '']) {
      repond({ data: { amount } })
      await expect(fetchCryptoPrice('ETH')).rejects.toThrow('Prix crypto invalide')
    }
  })

  it('refuse une réponse structurellement inattendue', async () => {
    repond({ erreur: 'rate limited' })
    await expect(fetchCryptoPrice('ETH')).rejects.toThrow('Prix crypto invalide')
  })

  it('propage une erreur HTTP au lieu de rendre un cours', async () => {
    repond({}, false)
    await expect(fetchCryptoPrice('ETH')).rejects.toThrow('HTTP 503')
  })
})

describe('parseYahooChart — réponses hostiles', () => {
  const chart = (meta) => ({ chart: { result: [{ meta }] } })

  it('lit le cours et la devise', () => {
    expect(parseYahooChart(chart({ regularMarketPrice: 512.4, currency: 'EUR' }))).toEqual({
      price: 512.4,
      currency: 'EUR',
      at: null, // sans regularMarketTime, aucune heure n'est inventée
    })
  })

  it('lit l’heure de cotation (secondes epoch) en ISO', () => {
    const meta = { regularMarketPrice: 512.4, currency: 'EUR', regularMarketTime: 1793112120 }
    expect(parseYahooChart(chart(meta)).at).toBe('2026-10-27T14:42:00.000Z')
  })

  it('refuse un cours à zéro, négatif ou manquant', () => {
    expect(() => parseYahooChart(chart({ regularMarketPrice: 0 }))).toThrow('Cours introuvable')
    expect(() => parseYahooChart(chart({ regularMarketPrice: -3 }))).toThrow('Cours introuvable')
    expect(() => parseYahooChart(chart({}))).toThrow('Cours introuvable')
  })

  it('refuse une réponse vide ou tronquée sans planter', () => {
    expect(() => parseYahooChart({})).toThrow('Cours introuvable')
    expect(() => parseYahooChart(null)).toThrow('Cours introuvable')
    expect(() => parseYahooChart({ chart: { result: [] } })).toThrow('Cours introuvable')
  })
})

// Le cours en direct d'abord : le fichier publié (/cours.json) a jusqu'à
// plusieurs heures de retard, il ne sert que si aucune source directe ne répond.
describe('Les cours de bourse en direct', () => {
  // 15h42 à Paris le 27/10/2026 = 14h42 UTC (heure d'hiver depuis le 25/10)
  const COTATION_DIRECT = Date.UTC(2026, 9, 27, 14, 42) / 1000
  const chartDirect = (price) => ({
    chart: { result: [{ meta: { regularMarketPrice: price, currency: 'EUR', regularMarketTime: COTATION_DIRECT } }] },
  })
  // 13h05 à Paris = 12h05 UTC, l'heure d'un passage du robot cours.yml
  const fichierPublie = (price) => ({
    at: '2026-10-27T12:05:00.000Z',
    usdEur: 0.86,
    cours: { 'ESE.PA': { price, currency: 'EUR' } },
  })
  // `direct` : ce que répondent les sources directes (null : aucune ne répond)
  // `fichier` : le contenu de /cours.json (null : indisponible)
  const reseau = ({ direct, fichier }) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const corps = String(url).startsWith('/cours.json') ? fichier : direct
        if (!corps) throw new Error('réseau')
        return { ok: true, status: 200, json: async () => corps }
      })
    )
  const heureDeParis = (iso) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })

  it('Le cours en direct passe avant le fichier publié', async () => {
    reseau({ direct: chartDirect(30.12), fichier: fichierPublie(29.8) })
    const { price } = await fetchStockPrice('ESE.PA')
    expect(price).toBe(30.12)
  })

  it('Sans réponse du direct, le fichier publié prend le relais', async () => {
    reseau({ direct: null, fichier: fichierPublie(29.8) })
    const { price } = await fetchStockPrice('ESE.PA')
    expect(price).toBe(29.8)
  })

  it("Le cours en direct garde l'heure de sa cotation", async () => {
    reseau({ direct: chartDirect(30.12), fichier: fichierPublie(29.8) })
    const { at } = await fetchStockPrice('ESE.PA')
    expect(heureDeParis(at)).toBe('27/10/2026 15:42:00')
  })

  it("Le cours du fichier publié garde l'heure du fichier", async () => {
    reseau({ direct: null, fichier: fichierPublie(29.8) })
    const { at } = await fetchStockPrice('ESE.PA')
    expect(heureDeParis(at)).toBe('27/10/2026 13:05:00')
  })
})

// Décision Q9 : l'attente maximale reste celle du direct (8 s), pas 8 s + 5 s.
describe('fetchStockPrice — fichier publié en parallèle', () => {
  it('demande le fichier publié sans attendre la réponse du direct', async () => {
    let repondreDirect
    const directEnAttente = new Promise((r) => (repondreDirect = r))
    const fetch = vi.fn((url) =>
      String(url).startsWith('/cours.json')
        ? Promise.resolve({ ok: true, json: async () => ({ at: null, cours: {} }) })
        : directEnAttente
    )
    vi.stubGlobal('fetch', fetch)
    const cours = fetchStockPrice('ESE.PA')
    expect(fetch.mock.calls.some(([url]) => String(url).startsWith('/cours.json'))).toBe(true)
    const meta = { regularMarketPrice: 30.12, currency: 'EUR', regularMarketTime: 1793112120 }
    repondreDirect({ ok: true, json: async () => ({ chart: { result: [{ meta }] } }) })
    expect((await cours).price).toBe(30.12)
  })
})

// Spec cours-publie-date : le fichier publié porte l'heure de chaque cotation.
// Avant, l'app datait tout cours publié de l'heure de publication du fichier :
// la clôture du vendredi 17h35 se lisait « cours du 28/11 à 01h16 ».
describe('Un cours publié est daté de sa cotation', () => {
  // 01h16 à Paris le 28/11/2026 = 00h16 UTC ; 17h35 le 27/11 = 16h35 UTC
  const PUBLICATION = '2026-11-28T00:16:00.000Z'
  const CLOTURE_VENDREDI = '2026-11-27T16:35:00.000Z'
  const fichier = (quote) => ({ at: PUBLICATION, usdEur: 0.86, cours: { 'ESE.PA': quote } })
  // Aucune source directe ne répond : seul le fichier publié parle
  const seulLeFichier = (corps) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (!String(url).startsWith('/cours.json')) throw new Error('réseau')
        return { ok: true, status: 200, json: async () => corps }
      })
    )

  it("La carte affiche l'heure de la cotation, pas celle de la publication", async () => {
    seulLeFichier(fichier({ price: 33.7725, currency: 'EUR', at: CLOTURE_VENDREDI }))
    const cours = await fetchStockPrice('ESE.PA')
    expect(cours).toEqual({ price: 33.7725, at: CLOTURE_VENDREDI })
    // Le lundi 30/11 à 9h11, le libellé que montre la carte (CoursCard)
    expect(heureDuCours(cours.at, new Date('2026-11-30T08:11:00.000Z'))).toBe('cours du 27/11 à 17h35')
  })

  it('Un ancien fichier sans heure par titre reste daté par sa publication', async () => {
    seulLeFichier(fichier({ price: 33.7725, currency: 'EUR' }))
    const { at } = await fetchStockPrice('ESE.PA')
    expect(at).toBe(PUBLICATION)
  })
})
