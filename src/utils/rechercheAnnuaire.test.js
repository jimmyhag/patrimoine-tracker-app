// Recherche de support par nom : le bug qui a motivé ce module est le cas nº1.
// L'app recommandait « iShares MSCI World Swap PEA », et taper « MSCI World PEA »
// ne renvoyait rien — le mot « Swap » au milieu cassait la sous-chaîne exacte.
import { describe, expect, it } from 'vitest'
import { titreDeLaLigne } from './coteUs'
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

describe('chercherInstruments — une action connue sous un autre nom que le sien', () => {
  // SpaceX cote sous le nom « Space Exploration Technologies Corp. », et une
  // foule d'ETF à levier portent « SpaceX » dans le leur : sans nom usuel, ce
  // sont eux qu'on voyait, et pas l'action.
  const [n, t, y] = titreDeLaLigne('SPCX', 'Space Exploration Technologies Corp. - Class A Common Stock')
  const ETF_SPACEX = [
    'Direxion Daily SpaceX Bull 2X ETF',
    'Direxion Daily SpaceX Bear 2X ETF',
    'GraniteShares 2x Long SpaceX Daily ETF',
    'GraniteShares 2x Short SpaceX Daily ETF',
    'Kurv SpaceX Enhanced Income ETF',
    'ProShares Ultra SpaceX',
    'Tradr 2X Long SpaceX Daily ETF',
    'Tradr 2X Short SpaceX Daily ETF',
  ].map((nom, k) => ({ n: nom, t: `ETF${k}`, y: 'etf' }))
  const annuaire = [...ETF_SPACEX, { n, t, y }]

  it('taper « SpaceX » montre l’action avant les ETF qui portent son nom', () => {
    expect(chercherInstruments(annuaire, 'SpaceX')[0].t).toBe('SPCX')
  })

  it('le nom officiel trouve toujours l’action', () => {
    expect(chercherInstruments(annuaire, 'Space Exploration')[0].t).toBe('SPCX')
  })
})

describe('motsDe', () => {
  it('découpe sur la ponctuation et normalise', () => {
    expect(motsDe('S&P 500 — Société')).toEqual(['s', 'p', '500', 'societe'])
    expect(motsDe('')).toEqual([])
  })
})
