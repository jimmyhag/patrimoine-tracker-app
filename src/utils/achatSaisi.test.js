import { describe, expect, it } from 'vitest'
import { resoudreAchat } from './achatSaisi'

// L'achat réel qui a révélé le problème (Trade Republic, IonQ, 10 août 2026) :
// 499,87 € débités · 38,11 € l'action · 1,00 € de frais · 13,090241 titres.
const TR = { brut: 499.87, prix: 38.11, qte: 13.090241 }

describe('la quantité du courtier fait foi', () => {
  it('retrouve exactement les frais réels — le « % ou € » ne se pose plus', () => {
    const r = resoudreAchat({ ...TR, frais: '1', unite: 'pct' })
    expect(r.qte).toBe(13.090241)
    expect(r.fraisEur).toBe(1) // et non 5,00 € comme le « 1 % » saisi
    expect(r.source).toBe('qte')
    expect(r.alerte).toBeNull()
  })

  it('la quantité saisie l’emporte sur le champ frais, quelle que soit son unité', () => {
    for (const unite of ['pct', 'eur'])
      for (const frais of ['', '0', '1', '12'])
        expect(resoudreAchat({ ...TR, frais, unite }).qte).toBe(13.090241)
  })

  it('sans quantité, le « 1 » en pourcents donne bien le résultat faux d’avant', () => {
    // On documente le comportement hérité plutôt que de faire semblant : c'est
    // lui qui s'applique encore quand on n'a pas le chiffre exact.
    const r = resoudreAchat({ brut: 499.87, prix: 38.11, qte: '', frais: '1', unite: 'pct' })
    expect(r.fraisEur).toBeCloseTo(5, 2)
    expect(r.qte).toBeCloseTo(12.9853, 4)
    expect(r.source).toBe('frais')
  })

  it('sans quantité mais avec les frais en euros, le compte est juste', () => {
    const r = resoudreAchat({ brut: 499.87, prix: 38.11, qte: '', frais: '1', unite: 'eur' })
    expect(r.fraisEur).toBeCloseTo(1, 2)
    expect(r.qte).toBeCloseTo(13.090241, 4)
  })
})

describe('ce qui ne peut pas être vrai est signalé, pas interprété', () => {
  it('refuse des frais négatifs quand les titres valent plus que le débit', () => {
    // Prix saisi en dollars sur un débit en euros, par exemple.
    const r = resoudreAchat({ brut: 100, prix: 38.11, qte: 13, frais: '', unite: 'eur' })
    expect(r.fraisEur).toBe(0)
    expect(r.alerte).toMatch(/plus que les 100 € débités/)
    expect(r.qte).toBe(13) // la quantité reste celle du courtier
  })

  it('alerte sur des frais démesurés sans rien corriger en douce', () => {
    const r = resoudreAchat({ brut: 500, prix: 38.11, qte: 10, frais: '', unite: 'eur' })
    expect(r.fraisEur).toBeCloseTo(118.9, 1)
    expect(r.alerte).toMatch(/Vérifie le prix unitaire/)
    expect(r.qte).toBe(10)
  })

  it('un achat sans frais reste un achat sans frais', () => {
    const r = resoudreAchat({ brut: 500, prix: 50, qte: 10, frais: '', unite: 'eur' })
    expect(r.fraisEur).toBe(0)
    expect(r.fraisRatio).toBe(0)
    expect(r.net).toBe(500)
    expect(r.alerte).toBeNull()
  })
})

describe('cas limites', () => {
  it('ne divise pas par zéro', () => {
    expect(resoudreAchat({ brut: 0, prix: 0, qte: '', frais: '', unite: 'pct' })).toMatchObject({
      qte: 0,
      fraisEur: 0,
      net: 0,
    })
  })
  it('une quantité vide ou nulle ne prend pas la main', () => {
    expect(resoudreAchat({ brut: 100, prix: 10, qte: '', frais: '0', unite: 'eur' }).source).toBe('frais')
    expect(resoudreAchat({ brut: 100, prix: 10, qte: 0, frais: '0', unite: 'eur' }).source).toBe('frais')
  })
  it('accepte des chaînes, comme tout ce qui vient d’un formulaire', () => {
    const r = resoudreAchat({ brut: '499.87', prix: '38.11', qte: '13.090241', frais: '', unite: 'eur' })
    expect(r.fraisEur).toBe(1)
  })
})
