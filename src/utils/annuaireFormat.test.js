import { describe, expect, it } from 'vitest'
import { lireAnnuaire } from './annuaireFormat'

describe('format compact (v2)', () => {
  const json = {
    v: 2,
    places: ['USA', 'Euronext Paris'],
    instruments: [
      ['IonQ, Inc.', 'IONQ', 0, 0],
      ['Amundi PEA Monde MSCI World (DCAM)', 'DCAM.PA', 1, 1, 'FR0011869353'],
    ],
  }
  it('rend la forme attendue par l’app', () => {
    expect(lireAnnuaire(json)[0]).toEqual({ n: 'IonQ, Inc.', t: 'IONQ', y: 'action', p: 'USA' })
  })
  it('restitue le type et la place depuis la légende', () => {
    const etf = lireAnnuaire(json)[1]
    expect(etf.y).toBe('etf')
    expect(etf.p).toBe('Euronext Paris')
    expect(etf.i).toBe('FR0011869353')
  })
  it('n’invente pas d’ISIN là où il n’y en a pas', () => {
    expect('i' in lireAnnuaire(json)[0]).toBe(false)
  })
})

describe('ancien format (v1)', () => {
  it('reste lu tel quel — le fichier déployé peut précéder le code', () => {
    const v1 = { instruments: [{ n: 'Apple Inc.', t: 'AAPL', y: 'action', p: 'USA' }] }
    expect(lireAnnuaire(v1)).toEqual(v1.instruments)
  })
})

describe('un annuaire abîmé ne prive pas la recherche', () => {
  it('encaisse tout ce qui n’est pas un annuaire', () => {
    for (const x of [null, undefined, {}, { instruments: 'non' }, { instruments: null }])
      expect(lireAnnuaire(x)).toEqual([])
  })
  it('écarte les lignes incomplètes sans jeter les bonnes', () => {
    const json = { v: 2, places: ['USA'], instruments: [['', 'X', 0, 0], ['Bon', 'BON', 0, 0], null] }
    expect(lireAnnuaire(json)).toHaveLength(1)
  })
})
