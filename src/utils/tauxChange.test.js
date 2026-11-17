import { describe, expect, it } from 'vitest'
import { AGE_MAX_MS, tauxUtilisable } from './tauxChange'

const MAINTENANT = Date.parse('2026-08-18T12:00:00Z')
const ilYA = (ms) => new Date(MAINTENANT - ms).toISOString()
const JOUR = 24 * 60 * 60 * 1000

describe('le taux publié fait foi', () => {
  it('est retenu quand il est frais', () => {
    const r = tauxUtilisable({ publie: { taux: 0.856, at: ilYA(3600e3) }, maintenant: MAINTENANT })
    expect(r).toMatchObject({ taux: 0.856, source: 'publie' })
  })
  it('cède au cache local s’il est périmé', () => {
    const r = tauxUtilisable({
      publie: { taux: 0.856, at: ilYA(30 * JOUR) },
      cache: { taux: 0.858, at: ilYA(JOUR) },
      maintenant: MAINTENANT,
    })
    expect(r).toMatchObject({ taux: 0.858, source: 'cache' })
  })
})

describe('on refuse plutôt que d’inventer', () => {
  it('aucune source : pas de taux', () => {
    expect(tauxUtilisable({ maintenant: MAINTENANT })).toBeNull()
  })
  it('toutes périmées : pas de taux — c’est CE cas qui donnait 7,5 % d’erreur', () => {
    expect(
      tauxUtilisable({
        publie: { taux: 0.856, at: ilYA(10 * JOUR) },
        cache: { taux: 0.92, at: ilYA(200 * JOUR) },
        maintenant: MAINTENANT,
      })
    ).toBeNull()
  })
  it('un taux aberrant est écarté, même daté d’aujourd’hui', () => {
    // Une réponse cassée renvoyant 0 ou 12 ne doit pas passer pour un taux
    for (const taux of [0, -1, 12, NaN, null, '0,86'])
      expect(tauxUtilisable({ publie: { taux, at: ilYA(0) }, maintenant: MAINTENANT })).toBeNull()
  })
  it('une date illisible ou future ne rend pas un taux utilisable', () => {
    expect(tauxUtilisable({ publie: { taux: 0.86, at: 'jamais' }, maintenant: MAINTENANT })).toBeNull()
    expect(
      tauxUtilisable({ publie: { taux: 0.86, at: ilYA(-JOUR) }, maintenant: MAINTENANT })
    ).toBeNull()
  })
})

describe('la limite d’âge', () => {
  it('une semaine : au-delà, un taux est un souvenir', () => {
    expect(AGE_MAX_MS).toBe(7 * JOUR)
    expect(tauxUtilisable({ publie: { taux: 0.86, at: ilYA(6 * JOUR) }, maintenant: MAINTENANT })).toBeTruthy()
    expect(tauxUtilisable({ publie: { taux: 0.86, at: ilYA(8 * JOUR) }, maintenant: MAINTENANT })).toBeNull()
  })
})
