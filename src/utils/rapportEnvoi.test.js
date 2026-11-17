import { describe, expect, it } from 'vitest'
import { MAX_OCTETS, preparerEnvoi, resumeRapport, signature } from './rapportEnvoi'

const item = (i) => ({ page: 1, x: 45.4, y: 700 - i, w: 96.1, str: 'XXXXXXXX 99,99' })

describe('preparerEnvoi', () => {
  it('laisse passer un rapport normal tel quel', () => {
    const rapport = { version: 2, items: [item(1), item(2)] }
    const { json, tronque, items } = preparerEnvoi(rapport)
    expect(tronque).toBe(false)
    expect(items).toBe(2)
    expect(JSON.parse(json).items).toHaveLength(2)
  })

  it('coupe la géométrie jusqu’à passer sous la limite', () => {
    const rapport = { version: 2, items: Array.from({ length: 4000 }, (_, i) => item(i)) }
    const { json, octets, tronque, items } = preparerEnvoi(rapport, 50_000)
    expect(tronque).toBe(true)
    expect(octets).toBeLessThanOrEqual(50_000)
    expect(items).toBeLessThan(4000)
    // Ce qui reste doit rester relisible : c'est tout l'intérêt de couper
    expect(JSON.parse(json).items[0]).toEqual(item(0))
  })

  it('dit qu’il est coupé, pour qu’on ne cherche pas une ligne absente', () => {
    const { json } = preparerEnvoi({ items: Array.from({ length: 2000 }, (_, i) => item(i)) }, 20_000)
    expect(JSON.parse(json).tronque).toBe(true)
  })

  it('garde la troncature déjà signalée par le rapport', () => {
    const { tronque } = preparerEnvoi({ tronque: true, items: [item(1)] })
    expect(tronque).toBe(true)
  })

  it('ne boucle pas indéfiniment sur un rapport sans géométrie', () => {
    const { json, tronque } = preparerEnvoi({ version: 2, erreur: 'x' }, 1)
    expect(tronque).toBe(false)
    expect(JSON.parse(json).erreur).toBe('x')
  })

  it('la limite reste sous le maximum d’un document Firestore', () => {
    expect(MAX_OCTETS).toBeLessThan(1_048_576)
  })
})

describe('resumeRapport', () => {
  it('résume en une ligne ce qui distingue la panne', () => {
    expect(
      resumeRapport({ banque: 'BoursoBank', lecture: 'deux-colonnes', ecart: 12.5, doc: { producteur: 'Xenos 3' } })
    ).toBe('BoursoBank · relevé · deux-colonnes · écart 12.5 € · Xenos 3')
  })
  it('distingue « aucune colonne » de « ça ne boucle pas »', () => {
    expect(resumeRapport({ candidats: [] })).toMatch(/aucune colonne repérée/)
    expect(resumeRapport({ candidats: ['une-colonne'] })).toMatch(/aucune lecture ne boucle/)
  })
  it('nomme le lecteur d’achats', () => {
    expect(resumeRapport({ source: 'achats' })).toMatch(/achats/)
  })
})

describe('signature', () => {
  it('rapproche deux relevés du même gabarit', () => {
    const a = { banque: 'LCL', doc: { producteur: 'Xenos 3.1' }, candidats: ['une-colonne'] }
    const b = { banque: 'LCL', doc: { producteur: 'Xenos 3.1' }, candidats: ['deux-colonnes'] }
    expect(signature(a)).toBe(signature(b))
  })
  it('sépare deux gabarits différents', () => {
    const a = { banque: 'LCL', doc: { producteur: 'Xenos 3.1' } }
    const b = { banque: 'LCL', doc: { producteur: 'iText 7' } }
    expect(signature(a)).not.toBe(signature(b))
  })
})
