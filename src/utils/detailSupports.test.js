// L'app compte, elle ne juge pas : ce module n'a aucun seuil, aucun verdict.
import { describe, expect, it } from 'vitest'
import { detailSupports, supportsDeLaPoche } from './detailSupports'

const lignes = [
  { id: 'a', nom: 'Ethereum', poche: 'crypto', type: 'crypto', symbole: 'ETH', montant: 4300 },
  { id: 'b', nom: 'Bitcoin', poche: 'crypto', type: 'crypto', symbole: 'BTC', montant: 200 },
  { id: 'c', nom: 'MSCI World', poche: 'bourse', type: 'etf', montant: 5000 },
  { id: 'd', nom: 'Coherent', poche: 'actions', type: 'action', montant: 500 },
]

describe('detailSupports', () => {
  it('trie par montant et donne la part de chaque ligne', () => {
    const d = detailSupports(lignes, 10000)
    expect(d.map((l) => l.nom)).toEqual(['MSCI World', 'Ethereum', 'Coherent', 'Bitcoin'])
    expect(d[0].poids).toBeCloseTo(0.5, 6)
    expect(d.find((l) => l.nom === 'Ethereum').poids).toBeCloseTo(0.43, 6)
  })

  it('donne AUSSI la part dans sa poche — les deux réponses sont utiles', () => {
    const d = detailSupports(lignes, 10000)
    const eth = d.find((l) => l.nom === 'Ethereum')
    // « 43 % de tout » et « 95,6 % de ma crypto » ne disent pas la même chose
    expect(eth.poids).toBeCloseTo(0.43, 6)
    expect(eth.poidsPoche).toBeCloseTo(4300 / 4500, 6)
  })

  it('ne signale RIEN, quelle que soit la part', () => {
    // 43 points de crypto sur une cible de 45 : c'est un choix, pas une alerte.
    const d = detailSupports(lignes, 10000)
    for (const l of d) {
      expect(l).not.toHaveProperty('depassement')
      expect(l).not.toHaveProperty('alerte')
      expect(l).not.toHaveProperty('seuil')
    }
  })

  it('ignore les lignes vides et les entrées abîmées', () => {
    expect(detailSupports([null, { nom: 'X', montant: 0 }, { nom: 'Y', montant: -5 }], 100)).toEqual([])
  })

  it('sans base fournie, les parts se rapportent au total des lignes', () => {
    const d = detailSupports(lignes)
    expect(d.reduce((s, l) => s + l.poids, 0)).toBeCloseTo(1, 6)
  })

  it('une base à zéro ne casse rien', () => {
    for (const l of detailSupports(lignes, 0)) expect(Number.isFinite(l.poids)).toBe(true)
  })

  it('filtre par poche sans changer l’ordre', () => {
    const d = detailSupports(lignes, 10000)
    expect(supportsDeLaPoche(d, 'crypto').map((l) => l.nom)).toEqual(['Ethereum', 'Bitcoin'])
    expect(supportsDeLaPoche(d, 'actions').map((l) => l.nom)).toEqual(['Coherent'])
    expect(supportsDeLaPoche(d, 'inconnue')).toEqual([])
  })
})

// Le donut bascule entre poches et détail : les deux modes doivent faire le
// tour du MÊME camembert. Si le détail se rapportait au seul investi, ses
// parts dépasseraient 100 % dès qu'on ajoute le cash autour.
describe('les parts font le tour du même camembert que les poches', () => {
  it('détail + poches sans support = 100 % du patrimoine', () => {
    const patrimoine = 20000
    const placements = [
      { id: 'a', nom: 'MSCI World', poche: 'bourse', montant: 6000 },
      { id: 'b', nom: 'Ethereum', poche: 'crypto', symbole: 'ETH', montant: 4000 },
    ]
    const d = detailSupports(placements, patrimoine)
    const partPlacee = d.reduce((s, l) => s + l.poids, 0)
    // 10 000 € placés sur 20 000 € : le reste (cash) complète le tour
    expect(partPlacee).toBeCloseTo(0.5, 6)
    expect(d.find((l) => l.nom === 'MSCI World').poids).toBeCloseTo(0.3, 6)
  })

  it('la part dans la poche reste, elle, rapportée à la poche', () => {
    const d = detailSupports(
      [
        { id: 'a', nom: 'ETH', poche: 'crypto', montant: 4300 },
        { id: 'b', nom: 'BTC', poche: 'crypto', montant: 700 },
      ],
      50000
    )
    expect(d[0].poids).toBeCloseTo(4300 / 50000, 6)
    expect(d[0].poidsPoche).toBeCloseTo(4300 / 5000, 6)
  })
})

// poidsInvesti : la même question que poids, posée sur l'argent mis plutôt
// que sur la valeur du jour — le donut la lit en mode « Investi ».
describe('poidsInvesti — la part de CE support dans le donut entier, en argent mis', () => {
  const placements = [
    { id: 'a', nom: 'Ethereum', poche: 'crypto', montant: 4300, investi: 2000 }, // gain latent
    { id: 'b', nom: 'MSCI World', poche: 'bourse', montant: 5000, investi: 5000 }, // pas de gain
  ]

  it('se rapporte à baseInvesti, indépendamment de la base en valeur', () => {
    // Patrimoine (valeur) : 20 000. Argent mis : 12 000 (le reste en cash).
    const d = detailSupports(placements, 20000, 12000)
    const eth = d.find((l) => l.nom === 'Ethereum')
    expect(eth.poidsInvesti).toBeCloseTo(2000 / 12000, 6)
    // …différent de son poids en valeur, gonflé par le gain latent
    expect(eth.poids).toBeCloseTo(4300 / 20000, 6)
  })

  it('sans baseInvesti fournie, se rapporte au total investi des lignes', () => {
    const d = detailSupports(placements)
    // Total investi des deux lignes : 2000 + 5000 = 7000
    expect(d.find((l) => l.nom === 'Ethereum').poidsInvesti).toBeCloseTo(2000 / 7000, 6)
  })

  it('une base investie à zéro ne casse rien', () => {
    for (const l of detailSupports(placements, 20000, 0)) expect(Number.isFinite(l.poidsInvesti)).toBe(true)
  })

  it('reste distinct de poidsPocheInvesti, relative à la seule poche', () => {
    const d = detailSupports(placements, 20000, 12000)
    const eth = d.find((l) => l.nom === 'Ethereum')
    // Seul support de sa poche crypto : 100 % de la poche, mais pas du tout
    expect(eth.poidsPocheInvesti).toBeCloseTo(1, 6)
    expect(eth.poidsInvesti).toBeLessThan(1)
  })
})
