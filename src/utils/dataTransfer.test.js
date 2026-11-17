// Tests de sanitizeImport : la porte d'entrée du schéma v1 lors d'une restauration.
import { describe, expect, it } from 'vitest'
import { DEFAULT_DATA } from './constants'
import { sanitizeImport } from './dataTransfer'

describe('sanitizeImport', () => {
  it('rejette tout ce qui ne ressemble pas à un export', () => {
    expect(sanitizeImport(null)).toBeNull()
    expect(sanitizeImport([1, 2])).toBeNull()
    expect(sanitizeImport({ foo: 'bar' })).toBeNull()
  })

  it('complète un export partiel avec les valeurs par défaut du schéma', () => {
    const clean = sanitizeImport({ comptes: [{ id: 'c1', nom: 'Livret', solde: 100 }] })
    expect(clean.comptes).toHaveLength(1)
    expect(clean.bourse).toEqual(DEFAULT_DATA.bourse)
    expect(clean.parametres.seuilRebalancement).toBe(DEFAULT_DATA.parametres.seuilRebalancement)
    expect(clean.theme).toBe('dark')
  })

  it('répare les sections malformées sans perdre le reste', () => {
    const clean = sanitizeImport({
      bourse: { cours: 620, items: 'pas-un-tableau' },
      historique: 'invalide',
      theme: 'light',
    })
    expect(clean.bourse.cours).toBe(620)
    expect(clean.bourse.items).toEqual([])
    expect(clean.historique).toEqual([])
    expect(clean.theme).toBe('light')
  })
})
