// Le fichier publié /cours.json : chaque cours y garde l'heure de sa cotation
// (spec cours-publie-date). Sans elle, l'app datait un cours de clôture du
// vendredi de l'heure de publication, dans la nuit : un vieux cours passait
// pour un récent.
import { describe, expect, it } from 'vitest'
import { coterPourPublier, fichierCours } from './cotation.mjs'

// 17h35 à Paris le 27/11/2026 = 16h35 UTC (heure d'hiver)
const CLOTURE_VENDREDI = Date.UTC(2026, 10, 27, 16, 35) / 1000
// 01h16 à Paris le 28/11/2026 = 00h16 UTC, un passage nocturne du robot cours.yml
const PUBLICATION = new Date('2026-11-28T00:16:00.000Z')
const yahoo = (meta) => ({ chart: { result: [{ meta }] } })
const cote = (regularMarketTime, regularMarketPrice = 33.7725) =>
  yahoo({ regularMarketPrice, currency: 'EUR', regularMarketTime })

// Le robot, sans réseau : `reponses` donne la réponse Yahoo de chaque ticker
const publier = async (reponses) => {
  const { cours } = await coterPourPublier(Object.keys(reponses), {
    lireJson: async (ticker) => reponses[ticker],
    maintenant: () => PUBLICATION,
  })
  return fichierCours({ cours, usdEur: 0.86, publieLe: PUBLICATION })
}

describe('Un cours publié est daté de sa cotation', () => {
  it("Le fichier publié garde l'heure de chaque cotation", async () => {
    const fichier = await publier({ 'ESE.PA': cote(CLOTURE_VENDREDI) })
    expect(fichier.cours['ESE.PA']).toEqual({ price: 33.7725, currency: 'EUR', at: '2026-11-27T16:35:00.000Z' })
    // Le fichier, lui, reste daté de sa publication : c'est l'heure du taux USD → EUR
    expect(fichier.at).toBe('2026-11-28T00:16:00.000Z')
  })

  it("Un titre sans heure de cotation n'est pas publié", async () => {
    // Jamais une heure devinée : absente, vide, nulle ou illisible, le titre
    // est écarté comme un titre sans cours ; les autres sont publiés.
    const fichier = await publier({
      'ESE.PA': cote(CLOTURE_VENDREDI),
      ABSENTE: cote(undefined),
      NULLE: cote(null),
      VIDE: cote(''),
      ZERO: cote(0),
      ILLISIBLE: cote('pas une heure'),
      'CW8.PA': cote(CLOTURE_VENDREDI, 512.4),
    })
    expect(Object.keys(fichier.cours).sort()).toEqual(['CW8.PA', 'ESE.PA'])
  })

  it("Un titre coté dans le futur n'est pas publié", async () => {
    // Coté à 01h20 pour une publication à 01h16 : une heure future bloquerait
    // ensuite, dans l'app, tout cours de ce titre jusqu'à cette heure-là.
    const fichier = await publier({
      'ESE.PA': cote(CLOTURE_VENDREDI),
      FUTUR: cote(Date.UTC(2026, 10, 28, 0, 20) / 1000),
    })
    expect(Object.keys(fichier.cours)).toEqual(['ESE.PA'])
  })
})
