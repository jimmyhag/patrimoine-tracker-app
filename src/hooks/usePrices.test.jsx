// @vitest-environment jsdom
//
// Le hook des cours, avec le vrai service de cours et un réseau simulé : ce
// qui compte ici, c'est ce qu'il ÉCRIT dans les données (ou pas), et quand il
// va chercher les cours.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { usePrices } from './usePrices'
import { PRICE_CACHE_KEY } from '../utils/constants'
import { appliquerOperation } from '../utils/operations'

const patch = vi.fn()
const modifier = vi.fn()
let data = null
vi.mock('../contexts/DataContext', () => ({ useData: () => ({ data, patch, modifier }) }))
vi.mock('../contexts/ToastContext', () => ({ useToast: () => vi.fn() }))

// 15h42 à Paris le 27/10/2026 = 14h42 UTC
const COTATION = '2026-10-27T14:42:00.000Z'
const chartDirect = (price, iso = COTATION) => ({
  chart: {
    result: [{ meta: { regularMarketPrice: price, currency: 'EUR', regularMarketTime: Date.parse(iso) / 1000 } }],
  },
})
// 13h05 à Paris = 12h05 UTC, un passage du robot cours.yml
const fichierPublie = (price, at = '2026-10-27T12:05:00.000Z') => ({
  at,
  usdEur: 0.86,
  cours: { 'ESE.PA': { price, currency: 'EUR' } },
})

// `direct` : réponse des sources directes de l'ETF (null : aucune ne répond).
// `fichier` : contenu de /cours.json (null : indisponible).
// `crypto` : montant Coinbase (null : Coinbase ne répond pas).
const reseau = ({ direct = null, fichier = null, crypto = null } = {}) => {
  const fetch = vi.fn(async (url) => {
    const u = String(url)
    const corps = u.includes('coinbase')
      ? crypto && { data: { amount: String(crypto) } }
      : u.startsWith('/cours.json')
        ? fichier
        : direct
    if (!corps) throw new Error('réseau')
    return { ok: true, status: 200, json: async () => corps }
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
const aDemandeLEtf = (fetch) => fetch.mock.calls.some(([url]) => String(url).includes('ESE.PA'))

const avecEtf = (bourse) => {
  data = {
    bourse: { ticker: 'ESE.PA', items: [], ...bourse },
    cryptoEth: { items: [], cours: 3150 },
    cryptoBtc: { items: [], cours: 92500 },
    investissements: [],
  }
}

const passerAuPremierPlan = (etat) =>
  act(() => {
    Object.defineProperty(document, 'visibilityState', { value: etat, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })

beforeEach(() => {
  localStorage.clear()
  patch.mockClear()
  modifier.mockClear()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
})

describe('Les cours de bourse en direct', () => {
  it('Sans aucune source, le cours connu est conservé', async () => {
    avecEtf({ cours: 30.12, coursAt: COTATION })
    reseau()
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    expect(patch).not.toHaveBeenCalled()
  })

  it("Chaque ouverture de l'app actualise les cours", async () => {
    avecEtf({ cours: 30.12, coursAt: COTATION })
    localStorage.setItem(PRICE_CACHE_KEY, String(Date.now() - 2 * 60 * 1000))
    const fetch = reseau({ direct: chartDirect(30.2) })
    renderHook(() => usePrices({ auto: true }))
    await waitFor(() => expect(patch).toHaveBeenCalled())
    expect(aDemandeLEtf(fetch)).toBe(true)
  })

  it("Un cours inchangé n'écrit rien", async () => {
    avecEtf({ cours: 30.12, coursAt: COTATION })
    reseau({ direct: chartDirect(30.12) })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    expect(patch).not.toHaveBeenCalled()
  })

  it("Un cours plus ancien que le cours connu ne l'écrase pas", async () => {
    avecEtf({ cours: 30.2, coursAt: COTATION })
    reseau({ direct: null, fichier: fichierPublie(29.8) })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    // Rien d'écrit : le cours reste 30,20 € coté à 15h42
    expect(patch).not.toHaveBeenCalled()
  })

  it("Revenir sur l'app actualise les cours", async () => {
    avecEtf({ cours: 30.12, coursAt: COTATION })
    const fetch = reseau({ direct: chartDirect(30.2) })
    renderHook(() => usePrices({ auto: true }))
    await waitFor(() => expect(patch).toHaveBeenCalled()) // l'ouverture
    passerAuPremierPlan('hidden')
    fetch.mockClear()
    patch.mockClear()
    passerAuPremierPlan('visible')
    await waitFor(() => expect(patch).toHaveBeenCalled())
    expect(aDemandeLEtf(fetch)).toBe(true) // bourse comprise
  })
})

// Spec cours-publie-date : le fichier publié porte l'heure de chaque cotation.
describe('Un cours publié est daté de sa cotation', () => {
  it('Un cours publié plus ancien ne remplace pas un cours connu plus récent', async () => {
    // 09h10 à Paris le lundi 30/11 = 08h10 UTC
    avecEtf({ cours: 34.17, coursAt: '2026-11-30T08:10:00.000Z' })
    // Publié le 28/11 à 01h16 (00h16 UTC), coté le 27/11 à 17h35 (16h35 UTC)
    reseau({
      direct: null,
      fichier: {
        at: '2026-11-28T00:16:00.000Z',
        usdEur: 0.86,
        cours: { 'ESE.PA': { price: 33.7725, currency: 'EUR', at: '2026-11-27T16:35:00.000Z' } },
      },
    })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    // Rien d'écrit : le cours reste 34,17 € coté le 30/11 à 09h10
    expect(patch).not.toHaveBeenCalled()
  })

  it("Un cours publié à l'heure illisible garde le cours connu", async () => {
    avecEtf({ cours: 34.17, coursAt: '2026-11-30T08:10:00.000Z' })
    reseau({
      direct: null,
      fichier: {
        at: '2026-11-28T00:16:00.000Z',
        usdEur: 0.86,
        cours: { 'ESE.PA': { price: 33.7725, currency: 'EUR', at: 'pas une heure' } },
      },
    })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    // Un cours sans heure lisible ne se confronte à rien : il n'écrit pas
    expect(patch).not.toHaveBeenCalled()
  })
})

// Décisions Q4 et Q10 : ce que les cours reçus écrivent, en plus des scénarios.
describe('écriture de coursAt', () => {
  it('un nouveau cours s’écrit avec l’heure de sa cotation', async () => {
    avecEtf({ cours: 30.12, coursAt: '2026-10-26T16:35:00.000Z' })
    reseau({ direct: chartDirect(30.2) })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    expect(patch).toHaveBeenCalledWith({ bourse: { cours: 30.2, coursAt: COTATION } })
  })

  it('un cours inchangé dont la cotation est plus récente n’écrit que son heure', async () => {
    avecEtf({ cours: 30.12, coursAt: '2026-10-27T14:27:00.000Z' })
    reseau({ direct: chartDirect(30.12) })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    expect(patch).toHaveBeenCalledWith({ bourse: { coursAt: COTATION } })
  })

  it('une crypto au cours inchangé n’écrit pas l’heure de chaque réponse', async () => {
    // Coinbase date sa réponse de l'instant : la réécrire à chaque minute
    // serait une écriture Firestore par minute pour un cours qui n'a pas bougé.
    avecEtf({ cours: 30.12, coursAt: COTATION })
    data.cryptoEth.cours = 3150
    data.cryptoBtc.cours = 3150
    reseau({ crypto: 3150 })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true, includeBourse: false }))
    expect(patch).not.toHaveBeenCalled()
  })

  it('le cours d’un support personnalisé s’écrit avec son heure de cotation', async () => {
    avecEtf({ cours: 30.12, coursAt: COTATION })
    data.investissements = [{ id: 'a', nom: 'Air Liquide', type: 'action', ticker: 'AI.PA', items: [], cours: 170 }]
    reseau({ direct: chartDirect(171.5) })
    const { result } = renderHook(() => usePrices())
    await act(() => result.current.refreshAll({ silent: true }))
    // Les supports vivent dans une liste : l'écriture est une opération
    // nommée (modifier) ; on vérifie ce qu'elle écrit sur ce document.
    expect(modifier).toHaveBeenCalledTimes(1)
    const [nom, args] = modifier.mock.calls[0]
    expect(appliquerOperation(data, { nom, args })).toEqual({
      investissements: [expect.objectContaining({ id: 'a', cours: 171.5, coursAt: COTATION })],
    })
  })
})
