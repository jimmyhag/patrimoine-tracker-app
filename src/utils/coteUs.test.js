import { describe, expect, it } from 'vitest'
import { lignesPipe, nomPropre, titreDeLaLigne, titresDeLaCote } from './coteUs'

// Extraits réels du répertoire du Nasdaq (en-têtes et format exacts).
const NASDAQ = `Symbol|Security Name|Market Category|Test Issue|Financial Status|Round Lot Size|ETF|NextShares
IONQ|IonQ, Inc. - Common Stock|Q|N|N|100|N|N
ASTS|AST SpaceMobile, Inc. - Class A Common Stock|Q|N|N|100|N|N
SPCX|Space Exploration Technologies Corp. - Class A Common Stock|Q|N|N|100|N|N
RKLB|Rocket Lab Corporation - Common Stock|Q|N|N|100|N|N
AAPL|Apple Inc. - Common Stock|Q|N|N|100|N|N
QQQ|Invesco QQQ Trust, Series 1|Q|N|N|100|Y|N
RKLBW|Rocket Lab Corporation - Warrant|Q|N|N|100|N|N
ZZZZT|Nasdaq Test Stock|Q|Y|N|100|N|N
ABCDU|Some Acquisition Corp - Unit|Q|N|N|100|N|N
File Creation Time: 0817202609:30|||||||`

const AUTRES = `ACT Symbol|Security Name|Exchange|CQS Symbol|ETF|Round Lot Size|Test Issue|NASDAQ Symbol
BRK.B|Berkshire Hathaway Inc. Class B|N|BRK.B|N|100|N|BRK.B
JNJ|Johnson & Johnson Common Stock|N|JNJ|N|100|N|JNJ
AGM$C|Federal Agricultural Mortgage Corp Preferred|N|AGM.PRC|N|100|N|
SPY|SPDR S&P 500 ETF Trust|P|SPY|Y|100|N|SPY
File Creation Time: 0817202609:30||||||||`

describe('titresDeLaCote', () => {
  const titres = titresDeLaCote(NASDAQ, AUTRES)
  const par = Object.fromEntries(titres.map(([n, t, y]) => [t, { n, y }]))

  it('trouve enfin les valeurs hors indice — c’est tout l’objet du changement', () => {
    expect(par.IONQ.n).toBe('IonQ, Inc.')
    expect(par.ASTS.n).toBe('AST SpaceMobile, Inc.')
    expect(par.RKLB.n).toBe('Rocket Lab Corporation')
  })

  it('écarte les bons de souscription, unités et préférences', () => {
    // Sans ça, « Rocket Lab » rendrait trois lignes dont deux qu'on ne veut pas
    expect(par.RKLBW).toBeUndefined()
    expect(par.ABCDU).toBeUndefined()
    expect(titres.some(([, t]) => t.includes('$'))).toBe(false)
  })

  it('écarte les titres de test', () => {
    expect(par.ZZZZT).toBeUndefined()
  })

  it('distingue les ETF des actions', () => {
    expect(par.QQQ.y).toBe('etf')
    expect(par.SPY.y).toBe('etf')
    expect(par.AAPL.y).toBe('action')
  })

  it('écrit les classes d’actions comme Yahoo les attend', () => {
    expect(par['BRK-B']).toBeTruthy()
    expect(par['BRK.B']).toBeUndefined()
  })

  it('ne garde qu’une ligne par symbole', () => {
    const tickers = titres.map(([, t]) => t)
    expect(new Set(tickers).size).toBe(tickers.length)
  })

  it('une action de la cote porte son nom usuel', () => {
    expect(par.SPCX.n).toBe('SpaceX (Space Exploration Technologies Corp.)')
  })

  it('un titre sans nom usuel garde son nom de la cote', () => {
    expect(par.IONQ.n).toBe('IonQ, Inc.')
  })

  it('ne plante pas sur des fichiers vides ou tronqués', () => {
    expect(titresDeLaCote('', '')).toEqual([])
    expect(titresDeLaCote('Symbol|Security Name', undefined)).toEqual([])
  })
})

describe('détail du tri', () => {
  it('nomPropre coupe le suffixe descriptif, pas le nom', () => {
    expect(nomPropre('IonQ, Inc. - Common Stock')).toBe('IonQ, Inc.')
    expect(nomPropre('Johnson & Johnson Common Stock')).toBe('Johnson & Johnson Common Stock')
  })
  it('un symbole trop long ou en minuscules n’est pas un ticker', () => {
    expect(titreDeLaLigne('TOOLONGSYM', 'X Corp')).toBeNull()
    expect(titreDeLaLigne('abcd', 'X Corp')).toBeNull()
  })
  it('lignesPipe ignore l’horodatage de fin de fichier', () => {
    expect(lignesPipe(NASDAQ).some((r) => String(r.Symbol).startsWith('File Creation'))).toBe(false)
  })
})
