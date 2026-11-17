// L'identité visuelle d'un support ajouté à la main doit être EXACTEMENT celle
// des trois sections d'origine : même couleur pour le même actif, même façon de
// le nommer. Sans ça, un BTC ajouté aujourd'hui s'appelle « Bitcoin » et
// s'affiche en fuchsia, à côté d'un BTC historique orange — même actif, deux
// apparences, dans la même app.
import { describe, expect, it } from 'vitest'
import { customSectionConfig, nomCourtSupport, pocheCouleur, SECTIONS } from './constants'

const btc = { id: 'a', nom: 'Bitcoin', type: 'crypto', symbole: 'BTC' }
const eth = { id: 'b', nom: 'Ethereum', type: 'crypto', symbole: 'ETH' }
const sol = { id: 'c', nom: 'Solana', type: 'crypto', symbole: 'SOL' }
const etf = { id: 'd', nom: 'iShares MSCI World Swap PEA', type: 'etf', ticker: 'WPEA.PA' }
const action = { id: 'e', nom: 'Apple', type: 'action', ticker: 'AAPL' }

describe('nomCourtSupport — on dit BTC, pas Bitcoin', () => {
  it('prend le symbole pour une crypto', () => {
    expect(nomCourtSupport(btc)).toBe('BTC')
    expect(nomCourtSupport(eth)).toBe('ETH')
    expect(nomCourtSupport(sol)).toBe('SOL')
  })

  // Pour un fonds, on préfère ce qui décrit le PLACEMENT au ticker : « WPEA »
  // ne dit rien à qui ne le connaît pas déjà (voir utils/nomSupport).
  it('allège un nom de fonds sans le réduire à son ticker', () => {
    expect(nomCourtSupport(etf)).toBe('MSCI World Swap PEA')
  })

  it('garde un nom court et parlant tel quel', () => {
    expect(nomCourtSupport(action)).toBe('Apple')
  })

  it('se rabat sur le nom quand il n’y a ni symbole ni ticker', () => {
    expect(nomCourtSupport({ nom: 'Mon truc', type: 'action' })).toBe('Mon truc')
    expect(nomCourtSupport({ ticker: 'XYZ.PA', type: 'etf' })).toBe('XYZ')
    expect(nomCourtSupport({ nom: 'Jeton', type: 'crypto' })).toBe('Jeton')
  })
})

describe('pocheCouleur — la couleur désigne l’actif, pas son mode d’entrée', () => {
  it('rend à BTC et ETH la teinte des sections d’origine', () => {
    expect(pocheCouleur(btc)).toBe('cryptoBtc') // orange, comme le BTC historique
    expect(pocheCouleur(eth)).toBe('cryptoEth') // violet
  })

  it('range les autres cryptos dans leur poche à elles', () => {
    expect(pocheCouleur(sol)).toBe('cryptoAutres')
  })

  it('met actions et ETF dans la poche bourse', () => {
    expect(pocheCouleur(etf)).toBe('bourse')
    expect(pocheCouleur(action)).toBe('bourse')
    expect(pocheCouleur({})).toBe('bourse')
  })
})

describe('customSectionConfig — mêmes titres et mêmes accents que l’origine', () => {
  it('titre un BTC ajouté comme la section BTC d’origine', () => {
    expect(customSectionConfig(btc).title).toBe(SECTIONS.cryptoBtc.title)
    expect(customSectionConfig(eth).title).toBe(SECTIONS.cryptoEth.title)
  })

  it('reprend l’accent, l’emoji et le libellé de cours de l’actif', () => {
    const c = customSectionConfig(btc)
    expect(c.accent).toBe(SECTIONS.cryptoBtc.accent) // amber
    expect(c.emoji).toBe(SECTIONS.cryptoBtc.emoji) // ₿
    expect(c.short).toBe(SECTIONS.cryptoBtc.short) // BTC
    expect(c.coursLabel).toBe(SECTIONS.cryptoBtc.coursLabel) // « Cours BTC (€) »
    expect(customSectionConfig(eth).accent).toBe('violet')
  })

  it('donne aux jetons connus les mêmes tranches de prix qu’à l’origine', () => {
    expect(customSectionConfig(btc).bucketEdges).toEqual(SECTIONS.cryptoBtc.bucketEdges)
    expect(customSectionConfig(eth).platforms).toEqual(SECTIONS.cryptoEth.platforms)
    // Une crypto inconnue garde l'échelle générique, élargie par le graphe
    expect(customSectionConfig(sol).bucketEdges).not.toEqual(SECTIONS.cryptoBtc.bucketEdges)
  })

  it('ne répète pas le mot ETF quand le nom du fonds le porte déjà', () => {
    expect(customSectionConfig(etf).title).toBe('Bourse — MSCI World Swap PEA')
    expect(customSectionConfig({ id: 'f', nom: 'S&P 500', type: 'etf' }).title).toBe('Bourse — ETF S&P 500')
  })

  it('titre une action sans la déguiser en fonds', () => {
    expect(customSectionConfig(action).title).toBe('Action — Apple')
    expect(customSectionConfig(action).accent).toBe('blue')
  })
})
