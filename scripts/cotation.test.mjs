// Le fichier publié /cours.json : chaque cours y garde l'heure de sa cotation
// (spec cours-publie-date). Sans elle, l'app datait un cours de clôture du
// vendredi de l'heure de publication, dans la nuit : un vieux cours passait
// pour un récent.
import { describe, expect, it } from 'vitest'
import { cotationPubliable, fichierCours } from './cotation.mjs'

// 17h35 à Paris le 27/11/2026 = 16h35 UTC (heure d'hiver)
const CLOTURE_VENDREDI = Date.UTC(2026, 10, 27, 16, 35) / 1000
// 01h16 à Paris le 28/11/2026 = 00h16 UTC, un passage nocturne du robot cours.yml
const PUBLICATION = new Date('2026-11-28T00:16:00.000Z')
const yahoo = (meta) => ({ chart: { result: [{ meta }] } })

describe('Un cours publié est daté de sa cotation', () => {
  it("Le fichier publié garde l'heure de chaque cotation", () => {
    const reponse = yahoo({ regularMarketPrice: 33.7725, currency: 'EUR', regularMarketTime: CLOTURE_VENDREDI })
    const fichier = fichierCours({
      cours: { 'ESE.PA': cotationPubliable(reponse) },
      usdEur: 0.86,
      publieLe: PUBLICATION,
    })
    expect(fichier.cours['ESE.PA']).toEqual({ price: 33.7725, currency: 'EUR', at: '2026-11-27T16:35:00.000Z' })
    // Le fichier, lui, reste daté de sa publication : c'est l'heure du taux USD → EUR
    expect(fichier.at).toBe('2026-11-28T00:16:00.000Z')
  })

  it("Un titre sans heure de cotation n'est pas publié", () => {
    // Le robot écarte tout titre dont la cotation lève (fetch-cours.mjs) :
    // comme un titre sans cours, jamais une heure devinée.
    for (const regularMarketTime of [undefined, null, '', 0, 'pas une heure']) {
      const reponse = yahoo({ regularMarketPrice: 33.7725, currency: 'EUR', regularMarketTime })
      expect(() => cotationPubliable(reponse)).toThrow('heure de cotation introuvable')
    }
  })
})
