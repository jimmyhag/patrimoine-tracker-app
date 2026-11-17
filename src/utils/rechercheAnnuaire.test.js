// Recherche de support par nom : le bug qui a motivé ce module est le cas nº1.
// L'app recommandait « iShares MSCI World Swap PEA », et taper « MSCI World PEA »
// ne renvoyait rien — le mot « Swap » au milieu cassait la sous-chaîne exacte.
import { describe, expect, it } from 'vitest'
import { chercherInstruments, motsDe } from './rechercheAnnuaire'

const ANNUAIRE = [
  { n: 'iShares MSCI World Swap PEA (WPEA)', t: 'WPEA.PA', y: 'etf', i: 'IE0002XZSHO1' },
  { n: 'Amundi PEA S&P 500 (PE500)', t: 'PE500.PA', y: 'etf', i: 'FR0013412285' },
  { n: 'Amundi MSCI World (CW8)', t: 'CW8.PA', y: 'etf' },
  { n: 'Société Générale', t: 'GLE.PA', y: 'action' },
  { n: 'Apple', t: 'AAPL', y: 'action' },
]
const tickers = (q, o) => chercherInstruments(ANNUAIRE, q, o).map((i) => i.t)

describe('chercherInstruments — l’ordre des mots ne doit pas compter', () => {
  it('trouve le fonds quel que soit l’ordre, même avec un mot au milieu', () => {
    for (const q of ['MSCI World PEA', 'pea msci world', 'world pea', 'ishares world']) {
      expect(tickers(q, { type: 'etf' })).toContain('WPEA.PA')
    }
  })

  it('accepte l’ISIN collé depuis le plan, et le classe premier', () => {
    expect(tickers('IE0002XZSHO1')[0]).toBe('WPEA.PA')
  })

  it('ignore accents et ponctuation', () => {
    expect(tickers('societe generale')).toEqual(['GLE.PA'])
    expect(tickers('s&p 500', { type: 'etf' })).toEqual(['PE500.PA'])
  })

  it('accepte aussi la saisie collée d’un bloc', () => {
    expect(tickers('sp500', { type: 'etf' })).toEqual(['PE500.PA'])
    expect(tickers('msciworld', { type: 'etf' })).toContain('WPEA.PA')
  })

  it('classe le ticker exact avant une correspondance de nom', () => {
    expect(tickers('cw8', { type: 'etf' })[0]).toBe('CW8.PA')
  })

  // Mieux vaut corriger l'onglet de l'utilisateur que ne rien lui montrer.
  it('élargit à tous les types plutôt que de ne rien rendre', () => {
    expect(tickers('apple', { type: 'etf' })).toEqual(['AAPL'])
  })

  it('ne rend rien sur une saisie vide ou sans mot', () => {
    expect(tickers('')).toEqual([])
    expect(tickers('   ')).toEqual([])
    expect(tickers('&&&')).toEqual([])
  })

  it('exige TOUS les mots — deux fonds proches ne se confondent pas', () => {
    // « amundi world » ne doit pas remonter l'iShares
    expect(tickers('amundi world', { type: 'etf' })).toEqual(['CW8.PA'])
  })

  it('borne le nombre de résultats', () => {
    expect(chercherInstruments(ANNUAIRE, 'a', { max: 2 }).length).toBeLessThanOrEqual(2)
  })
})

describe('motsDe', () => {
  it('découpe sur la ponctuation et normalise', () => {
    expect(motsDe('S&P 500 — Société')).toEqual(['s', 'p', '500', 'societe'])
    expect(motsDe('')).toEqual([])
  })
})
