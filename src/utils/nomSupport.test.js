import { describe, expect, it } from 'vitest'
import { nomCourt } from './nomSupport'

describe('nomCourt', () => {
  it('laisse tranquille un nom déjà court', () => {
    expect(nomCourt('Solana')).toBe('Solana')
    expect(nomCourt('Bitcoin')).toBe('Bitcoin')
    expect(nomCourt('Amundi CAC 40')).toBe('Amundi CAC 40')
  })

  it("retire la parenthèse qui ne fait que répéter le ticker déjà affiché à côté", () => {
    expect(nomCourt('Amundi CAC 40 (C40)')).toBe('Amundi CAC 40')
    expect(nomCourt('Estée Lauder Companies (The)')).toBe('Estée Lauder')
  })

  it('retire la forme juridique, y compris empilée', () => {
    expect(nomCourt('Apple Inc.')).toBe('Apple')
    expect(nomCourt('RTX Corporation')).toBe('RTX')
    expect(nomCourt('Flex Ltd.')).toBe('Flex')
    expect(nomCourt('Airbus SE')).toBe('Airbus')
    expect(nomCourt('Aon plc')).toBe('Aon')
  })

  it('retire le jargon de fonds et la devise de cotation', () => {
    const etf = { type: 'etf' }
    expect(nomCourt('iShares Core MSCI World UCITS ETF USD (Acc)', etf)).toBe('iShares MSCI World')
    expect(nomCourt('Amundi PEA Monde MSCI World UCITS ETF - EUR (C)', etf)).toBe('PEA Monde MSCI World')
  })

  it("sacrifie l'émetteur avant l'indice quand la place manque", () => {
    const etf = { type: 'etf' }
    // L'indice est ce qu'on cherche des yeux ; la société de gestion, non.
    expect(nomCourt('BNP Paribas Easy S&P 500 hedgé (ESEH)', etf)).toBe('S&P 500 hedgé')
    expect(nomCourt('Amundi MSCI Emerging Markets (AEEM)', etf)).toBe('MSCI Emerging Markets')
    // …mais tant que ça tient, l'émetteur reste : c'est lui qui sépare deux
    // fonds suivant le même indice.
    expect(nomCourt('Vanguard S&P 500 (VUSA)', etf)).toBe('Vanguard S&P 500')
  })

  it("préfère perdre l'émetteur en entier qu'une moitié d'indice", () => {
    // « Amundi… » ne désigne rien, « Nasdaq-100 » désigne le placement.
    expect(nomCourt('Amundi Nasdaq-100 (PUST)', { type: 'etf', max: 12 })).toBe('Nasdaq-100')
  })

  it("n'applique le vocabulaire des fonds qu'aux fonds", () => {
    // Ces mots sont AUSSI des noms d'entreprises cotées. Appliqués à tout,
    // ils charcutaient des actions : « Fidelity National Information Services »
    // devenait « National Information… », et « Core Laboratories »
    // « Laboratories ».
    expect(nomCourt('Fidelity National Information Services')).toBe('Fidelity National…')
    expect(nomCourt('Core Laboratories')).toBe('Core Laboratories')
    expect(nomCourt('Core Laboratories', { type: 'action' })).toBe('Core Laboratories')
  })

  it('coupe en dernier recours, sur une frontière de mot', () => {
    expect(nomCourt('Alexandria Real Estate Equities')).toBe('Alexandria Real Estate…')
    expect(nomCourt('Packaging Corporation of America')).toBe('Packaging Corporation of…')
  })

  it('ne laisse jamais traîner une ponctuation orpheline', () => {
    expect(nomCourt('LVMH Moët Hennessy - Louis Vuitton, Société Européenne')).toBe('LVMH Moët Hennessy…')
    expect(nomCourt('Arthur J. Gallagher & Co.')).toBe('Arthur J. Gallagher')
  })

  it("rend l'original plutôt qu'un vide quand tout le nom est du jargon", () => {
    expect(nomCourt('UCITS ETF')).toBe('UCITS ETF')
    expect(nomCourt('Inc.')).toBe('Inc.')
  })

  it('tient les cas limites sans exploser', () => {
    expect(nomCourt('')).toBe('')
    expect(nomCourt(null)).toBe('')
    expect(nomCourt(undefined)).toBe('')
    expect(nomCourt('   Apple   Inc.  ')).toBe('Apple')
    // Un seul mot plus long que la limite : on coupe dedans, faute de mieux
    expect(nomCourt('Supercalifragilisticexpialidocious')).toBe('Supercalifragilisticexpi…')
  })

  it('respecte une limite personnalisée', () => {
    expect(nomCourt('Amundi Stoxx Europe 600', { type: 'etf', max: 12 })).toBe('Stoxx Europe…')
    expect(nomCourt('Charles Schwab Corporation', { max: 8 })).toBe('Charles…')
  })

  it('produit toujours un nom affichable', () => {
    for (const n of ['Coinbase Wrapped Staked ETH', 'World Liberty Financial Usd', 'BNP Paribas Easy CAC 40 (E40)']) {
      const c = nomCourt(n, { type: 'etf' })
      expect(c.length).toBeGreaterThan(0)
      expect(c.length).toBeLessThanOrEqual(25) // 24 + le caractère de coupe
      expect(c).not.toMatch(/[\s,&-]$/)
    }
  })
})
