import { describe, expect, it } from 'vitest'
import { logoCrypto, symboleUnicode } from './cryptoSymboles'

describe('symboleUnicode', () => {
  it('rend le symbole des cryptos qui en ont un, quelle que soit la casse', () => {
    expect(symboleUnicode('BTC')).toBe('₿')
    expect(symboleUnicode('eth')).toBe('Ξ')
    expect(symboleUnicode(' doge ')).toBe('Ð')
  })

  it('rend une chaîne vide pour les autres (le logo prendra le relais)', () => {
    expect(symboleUnicode('SOL')).toBe('')
    expect(symboleUnicode('')).toBe('')
    expect(symboleUnicode(undefined)).toBe('')
  })
})

describe('logoCrypto', () => {
  it('fabrique l’URL du logo à partir du code, en minuscules', () => {
    expect(logoCrypto('SOL')).toBe('https://assets.coincap.io/assets/icons/sol@2x.png')
    expect(logoCrypto('1inch')).toBe('https://assets.coincap.io/assets/icons/1inch@2x.png')
  })

  it('refuse tout ce qui n’est pas un code de crypto', () => {
    expect(logoCrypto('')).toBe('')
    expect(logoCrypto('mon super token')).toBe('')
    expect(logoCrypto('../secret')).toBe('')
    expect(logoCrypto('A')).toBe('')
  })
})
