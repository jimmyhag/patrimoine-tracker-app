// @vitest-environment jsdom
//
// Le chemin qui a menti : un cours en dollars converti en euros. 303,15 € au
// lieu de 282,10 €, parce qu'un taux écrit en dur remplaçait le vrai.
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fetchStockPrice } from './prices'

const COURS = (usdEur, at) => ({
  at,
  usdEur,
  cours: { COHR: { price: 329.5, currency: 'USD' }, 'ESE.PA': { price: 34.06, currency: 'EUR' } },
})

const repondre = (json) => Promise.resolve({ ok: true, json: () => Promise.resolve(json) })

beforeEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('conversion dollar → euro', () => {
  it('applique le taux PUBLIÉ quand il est frais', async () => {
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (String(url).includes('cours.json')) return repondre(COURS(0.8561, new Date().toISOString()))
      throw new Error('aucun autre appel ne devrait avoir lieu')
    }))
    // 329,50 $ × 0,8561 = 282,09 € — le chiffre du courtier
    expect((await fetchStockPrice('COHR')).price).toBeCloseTo(282.09, 1)
  })

  it('ne touche pas à un cours déjà en euros', async () => {
    vi.stubGlobal('fetch', vi.fn(() => repondre(COURS(0.8561, new Date().toISOString()))))
    expect((await fetchStockPrice('ESE.PA')).price).toBeCloseTo(34.06, 2)
  })

  it('REFUSE de convertir quand le taux publié est périmé et qu’aucun autre n’arrive', async () => {
    // Exactement l'état qui produisait 303 € : plus de taux valable, et avant
    // cette correction, un 0,92 codé en dur prenait le relais en silence.
    const vieux = new Date(Date.now() - 60 * 24 * 3600e3).toISOString()
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (String(url).includes('cours.json')) return repondre(COURS(0.8561, vieux))
      return Promise.reject(new Error('réseau'))
    }))
    await expect(fetchStockPrice('COHR')).rejects.toThrow()
  })

  it('va chercher le taux quand il n’est pas publié, et s’en souvient AVEC sa date', async () => {
    vi.stubGlobal('fetch', vi.fn((url) => {
      const u = String(url)
      if (u.includes('cours.json')) return repondre(COURS(null, new Date().toISOString()))
      if (u.includes('open.er-api')) return repondre({ rates: { EUR: 0.8561 } })
      return Promise.reject(new Error('réseau'))
    }))
    expect((await fetchStockPrice('COHR')).price).toBeCloseTo(282.09, 1)
    const cache = JSON.parse(localStorage.getItem('pt:usdEurRate'))
    expect(cache.taux).toBeCloseTo(0.8561, 4)
    expect(typeof cache.at).toBe('number')
  })

  it('convertit un cours DIRECT en dollars avec le taux publié quand aucun autre taux n’arrive', async () => {
    // Le direct passe d'abord désormais : sans taux en cache ni API de change,
    // le taux du fichier publié reste bon à prendre, son cours (plus ancien) non.
    vi.stubGlobal('fetch', vi.fn((url) => {
      const u = String(url)
      if (u.includes('cours.json')) return repondre(COURS(0.8561, new Date().toISOString()))
      if (u.includes('open.er-api')) return Promise.reject(new Error('réseau'))
      return repondre({ chart: { result: [{ meta: { regularMarketPrice: 330, currency: 'USD' } }] } })
    }))
    // 330 $ × 0,8561 = 282,51 € : le cours direct, pas les 329,50 $ du fichier
    expect((await fetchStockPrice('COHR')).price).toBeCloseTo(282.51, 1)
  })

  it('convertit un cours DIRECT en dollars avec le taux publié, sans appeler le service de taux', async () => {
    const fetch = vi.fn((url) => {
      const u = String(url)
      if (u.includes('cours.json')) return repondre(COURS(0.8561, new Date().toISOString()))
      if (u.includes('open.er-api')) return repondre({ rates: { EUR: 0.9 } })
      return repondre({ chart: { result: [{ meta: { regularMarketPrice: 330, currency: 'USD' } }] } })
    })
    vi.stubGlobal('fetch', fetch)
    // 330 $ × 0,8561 = 282,51 € : le taux publié, frais, suffit
    expect((await fetchStockPrice('COHR')).price).toBeCloseTo(282.51, 1)
    expect(fetch.mock.calls.some(([url]) => String(url).includes('open.er-api'))).toBe(false)
  })

  it('ignore l’ANCIEN cache (un nombre nu, sans date) : il ne prouve rien', async () => {
    localStorage.setItem('pt:usdEurRate', '0.92') // format d'avant
    const vieux = new Date(Date.now() - 60 * 24 * 3600e3).toISOString()
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (String(url).includes('cours.json')) return repondre(COURS(null, vieux))
      return Promise.reject(new Error('réseau'))
    }))
    await expect(fetchStockPrice('COHR')).rejects.toThrow()
  })
})
