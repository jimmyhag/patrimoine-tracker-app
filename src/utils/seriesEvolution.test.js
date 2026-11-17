// La courbe descend au niveau des lignes, comme le donut — mais elle ne peut
// pas inventer le passé : les mois d'avant le détail restent agrégés.
import { describe, expect, it } from 'vitest'
import { pochesDuMois, seriesEvolution } from './seriesEvolution'

const mois = (date, v) => ({ date, trading: 0, ...v })
const total = (d) => Object.values(d.valeurs).reduce((s, x) => s + x, 0)

describe('pochesDuMois', () => {
  it('sort les actions en direct de la poche bourse', () => {
    expect(pochesDuMois({ liquidites: 100, bourse: 1000, actions: 300, crypto: 50 })).toEqual({
      liquidites: 100,
      bourse: 700,
      actions: 300,
      crypto: 50,
      trading: 0,
    })
  })

  it('un vieux mois sans clé « actions » garde tout du côté des fonds', () => {
    // C'est ce qu'il affirmait à l'époque : on ne réécrit pas son sens.
    const p = pochesDuMois({ liquidites: 100, bourse: 1000, crypto: 50 })
    expect(p.bourse).toBe(1000)
    expect(p.actions).toBe(0)
  })

  it('le capital trading a SA poche — plus fondu dans la crypto', () => {
    // La colonne v1 reprend du service avec le carnet de trading : la fondre
    // dans la crypto mélangeait deux argents qui n'ont rien à voir.
    const p = pochesDuMois({ crypto: 100, trading: 40 })
    expect(p.crypto).toBe(100)
    expect(p.trading).toBe(40)
  })
})

describe('seriesEvolution — mode poches', () => {
  const entries = [
    mois('2026-01-31', { liquidites: 1000, bourse: 2000, actions: 0, crypto: 500 }),
    mois('2026-02-28', { liquidites: 1200, bourse: 2500, actions: 400, crypto: 600 }),
  ]

  it('empile du plus sûr au plus volatil, et n’invente pas de poche vide', () => {
    const { series } = seriesEvolution(entries, 'poches')
    expect(series.map((s) => s.key)).toEqual(['liquidites', 'bourse', 'actions', 'crypto'])
  })

  it('les montants empilés totalisent le patrimoine du mois', () => {
    const { data } = seriesEvolution(entries, 'poches')
    expect(total(data[0])).toBe(3500)
    // `bourse` contient déjà les actions en direct : 1 200 + 2 500 + 600.
    // Les sortir de la poche ne crée pas d'argent, il change juste d'étage.
    expect(total(data[1])).toBe(4300)
  })

  it('une poche jamais utilisée n’apparaît pas', () => {
    const sansCrypto = [mois('2026-01-31', { liquidites: 1000, bourse: 2000, actions: 0, crypto: 0 })]
    expect(seriesEvolution(sansCrypto, 'poches').series.map((s) => s.key)).toEqual(['liquidites', 'bourse'])
  })
})

describe('seriesEvolution — mode détail', () => {
  const ancien = mois('2026-01-31', { liquidites: 1000, bourse: 2000, actions: 0, crypto: 500 })
  const recent = mois('2026-02-28', {
    liquidites: 1200,
    bourse: 2900,
    actions: 400,
    crypto: 600,
    details: [
      { id: 'w', nom: 'MSCI World', poche: 'bourse', montant: 1500 },
      { id: 's', nom: 'S&P 500', poche: 'bourse', montant: 1000 },
      { id: 'x', nom: 'IonQ', poche: 'actions', montant: 400 },
      { id: 'e', nom: 'Ethereum', poche: 'crypto', symbole: 'ETH', montant: 600 },
    ],
  })

  it('une série par ligne détenue, plus les liquidités', () => {
    const { series } = seriesEvolution([recent], 'detail')
    expect(series.map((s) => s.label)).toEqual([
      'Liquidités', 'MSCI World', 'S&P 500', 'IonQ', 'Ethereum',
    ])
  })

  it('le total du mois détaillé reste exact, au centime', () => {
    const { data } = seriesEvolution([recent], 'detail')
    expect(total(data[0])).toBe(1200 + 2900 + 600)
  })

  it('un mois SANS détail enregistré se découpe quand même, via le journal', () => {
    // C'est tout l'intérêt : pas besoin d'attendre de nouveaux snapshots.
    const supports = [
      { id: 'w', nom: 'MSCI World', poche: 'bourse', items: [{ date: '2025-01-01', montantBrut: 1500, fraisPct: 0 }] },
      { id: 's', nom: 'S&P 500', poche: 'bourse', items: [{ date: '2025-01-01', montantBrut: 500, fraisPct: 0 }] },
      { id: 'e', nom: 'Ethereum', poche: 'crypto', symbole: 'ETH', items: [{ date: '2025-01-01', montantBrut: 400, fraisPct: 0 }] },
    ]
    const { series, data } = seriesEvolution([ancien], 'detail', supports)
    expect(series.map((s) => s.label)).toEqual(['Liquidités', 'MSCI World', 'S&P 500', 'Ethereum'])
    // 2 000 € de bourse découpés 75/25 selon l'investi
    expect(data[0].valeurs.w).toBeCloseTo(1500, 6)
    expect(data[0].valeurs.s).toBeCloseTo(500, 6)
    expect(total(data[0])).toBeCloseTo(3500, 6)
    // Chaque série existe à chaque mois : une clé manquante fendrait l'aire
    // empilée et donnerait à lire une chute qui n'a pas eu lieu.
    for (const point of data) for (const s of series) expect(point.valeurs[s.key]).toBeTypeOf('number')
  })

  it('le total de CHAQUE mois reste juste', () => {
    const { data } = seriesEvolution([ancien, recent], 'detail')
    // Sans support fourni, le vieux mois n'a rien à découper : ses liquidités
    // seules répondent présent, le reste de la poche n'est pas inventé.
    expect(total(data[1])).toBe(4700)
  })

  it('une ligne vendue garde sa série, à zéro — la courbe ne se troue pas', () => {
    const apres = mois('2026-03-31', {
      liquidites: 1200, bourse: 1500, actions: 0, crypto: 600,
      details: [
        { id: 'w', nom: 'MSCI World', poche: 'bourse', montant: 1500 },
        { id: 'e', nom: 'Ethereum', poche: 'crypto', symbole: 'ETH', montant: 600 },
      ],
    })
    const { series, data } = seriesEvolution([recent, apres], 'detail')
    expect(series.map((s) => s.key)).toContain('s') // le S&P 500 reste listé
    expect(data[1].valeurs.s).toBe(0) // et vaut zéro ce mois-là
    expect(total(data[1])).toBe(3300)
  })

  it('chaque ligne d’une même poche a une couleur distincte', () => {
    const { series } = seriesEvolution([recent], 'detail')
    const fonds = series.filter((s) => s.poche === 'bourse').map((s) => s.color)
    expect(new Set(fonds).size).toBe(fonds.length)
  })

  it('sans aucun historique, rien à tracer et rien qui casse', () => {
    expect(seriesEvolution([], 'detail')).toEqual({ series: [], data: [] })
  })
})
