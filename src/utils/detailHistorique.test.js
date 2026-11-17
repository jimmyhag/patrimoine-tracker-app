// L'app sait ce qu'on détenait chaque mois : le journal d'achats le dit. Elle
// n'a donc pas à attendre de nouveaux snapshots pour détailler le passé.
import { describe, expect, it } from 'vitest'
import {
  detailDuMois, detailParMois, investiAu, prixEstime, prixObserves, quantiteAu, valeurAu,
} from './detailHistorique'

const achat = (date, montantBrut, fraisPct = 0) => ({ date, montantBrut, fraisPct })
const vente = (date, montantBrut) => ({ date, montantBrut, type: 'vente' })

const SUPPORTS = [
  { id: 'w', nom: 'MSCI World', poche: 'bourse', items: [achat('2025-06-10', 3000)] },
  { id: 's', nom: 'S&P 500', poche: 'bourse', items: [achat('2026-01-15', 1000)] },
  { id: 'x', nom: 'IonQ', poche: 'actions', items: [achat('2025-06-10', 1000)] },
  { id: 'e', nom: 'Ethereum', poche: 'crypto', symbole: 'ETH', items: [achat('2025-06-10', 800)] },
  { id: 'b', nom: 'Bitcoin', poche: 'crypto', symbole: 'BTC', items: [achat('2025-06-10', 200)] },
]

describe('investiAu', () => {
  it('ne compte que ce qui était acheté à cette date', () => {
    expect(investiAu([achat('2025-06-10', 1000)], '2025-05')).toBe(0)
    expect(investiAu([achat('2025-06-10', 1000)], '2025-06')).toBe(1000)
    expect(investiAu([achat('2025-06-10', 1000)], '2026-01')).toBe(1000)
  })

  it('déduit les frais : c’est l’argent réellement placé', () => {
    expect(investiAu([achat('2025-06-10', 1000, 0.01)], '2025-06')).toBe(990)
  })

  it('une ligne vendue cesse de peser', () => {
    const items = [achat('2025-06-10', 1000), vente('2025-08-01', 1000)]
    expect(investiAu(items, '2025-07')).toBe(1000)
    expect(investiAu(items, '2025-08')).toBe(0)
  })

  it('ne descend jamais sous zéro, même si la vente dépasse l’achat', () => {
    expect(investiAu([achat('2025-06-10', 100), vente('2025-07-01', 400)], '2025-07')).toBe(0)
  })
})

describe('detailDuMois — un vieux mois se détaille quand même', () => {
  // Snapshot du schéma v1 : pas de clé `actions`, pas de `details`.
  const vieux = { date: '2025-09-30', liquidites: 5000, bourse: 8000, crypto: 2000, trading: 0 }

  it('découpe la poche marché entre les lignes détenues À CETTE DATE', () => {
    const l = detailDuMois(vieux, SUPPORTS)
    // Le S&P 500 n'est acheté qu'en janvier : il n'existe pas en septembre
    expect(l.map((x) => x.nom)).not.toContain('S&P 500')
    // Investi à l'époque : World 3 000 + IonQ 1 000 ⇒ 75 % / 25 % des 8 000 €
    expect(l.find((x) => x.nom === 'MSCI World').montant).toBeCloseTo(6000, 6)
    expect(l.find((x) => x.nom === 'IonQ').montant).toBeCloseTo(2000, 6)
  })

  it('découpe la crypto de la même façon', () => {
    const l = detailDuMois(vieux, SUPPORTS)
    expect(l.find((x) => x.nom === 'Ethereum').montant).toBeCloseTo(1600, 6)
    expect(l.find((x) => x.nom === 'Bitcoin').montant).toBeCloseTo(400, 6)
  })

  it('le total du mois reste EXACT — on découpe, on n’ajoute rien', () => {
    const somme = detailDuMois(vieux, SUPPORTS).reduce((s, x) => s + x.montant, 0)
    expect(somme).toBeCloseTo(vieux.bourse + vieux.crypto, 6)
  })

  it('un mois plus récent voit apparaître la ligne achetée entre-temps', () => {
    const l = detailDuMois({ date: '2026-02-28', bourse: 8000, crypto: 2000 }, SUPPORTS)
    expect(l.map((x) => x.nom)).toContain('S&P 500')
  })
})

describe('detailDuMois — quand le mois sait séparer fonds et actions', () => {
  it('respecte les deux totaux plutôt que de les mélanger', () => {
    const mois = { date: '2026-02-28', bourse: 8000, actions: 2000, crypto: 0 }
    const l = detailDuMois(mois, SUPPORTS)
    // 2 000 € vont aux actions en direct, 6 000 € se partagent entre les fonds
    expect(l.find((x) => x.nom === 'IonQ').montant).toBeCloseTo(2000, 6)
    const fonds = l.filter((x) => x.poche === 'bourse').reduce((s, x) => s + x.montant, 0)
    expect(fonds).toBeCloseTo(6000, 6)
  })
})

describe('detailDuMois — ce que le snapshot sait de lui-même fait foi', () => {
  it('les détails enregistrés priment sur toute déduction', () => {
    const mois = {
      date: '2026-02-28',
      bourse: 8000,
      crypto: 2000,
      details: [{ id: 'w', nom: 'MSCI World', poche: 'bourse', montant: 7777 }],
    }
    const l = detailDuMois(mois, SUPPORTS)
    expect(l).toHaveLength(1)
    expect(l[0].montant).toBe(7777)
  })
})

describe('detailDuMois — les cas où l’on refuse de découper', () => {
  it('sans aucune ligne connue, la poche reste entière plutôt qu’inventée', () => {
    expect(detailDuMois({ date: '2025-09-30', bourse: 8000 }, [])).toEqual([])
  })

  it('un mois antérieur à tout achat ne produit rien', () => {
    expect(detailDuMois({ date: '2025-01-31', bourse: 8000, crypto: 500 }, SUPPORTS)).toEqual([])
  })

  it('une poche à zéro ne crée pas de lignes fantômes', () => {
    const l = detailDuMois({ date: '2026-02-28', bourse: 0, crypto: 1000 }, SUPPORTS)
    expect(l.every((x) => x.poche === 'crypto')).toBe(true)
  })
})

describe('detailParMois', () => {
  it('rend une entrée par mois, dans l’ordre reçu', () => {
    const entries = [
      { date: '2025-09-30', bourse: 8000, crypto: 2000 },
      { date: '2026-02-28', bourse: 9000, crypto: 2500 },
    ]
    const r = detailParMois(entries, SUPPORTS)
    expect(r).toHaveLength(2)
    expect(r[0].h.date).toBe('2025-09-30')
    // Chaque mois totalise bien le sien
    for (const { h, lignes } of r)
      expect(lignes.reduce((s, x) => s + x.montant, 0)).toBeCloseTo(h.bourse + h.crypto, 6)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// L'app connaît la QUANTITÉ exacte à toute date, et le PRIX à chaque date
// d'opération plus celui d'aujourd'hui. Le partage entre deux lignes d'une même
// poche suit donc leur valeur estimée, pas leur coût d'achat — une ligne qui a
// doublé pèse le double.

const op = (date, qte, prixAchat) => ({ date, qte, prixAchat, montantBrut: qte * prixAchat, fraisPct: 0 })
const revente = (date, qte, prixVente) => ({ date, qte, prixVente, type: 'vente', fraisPct: 0 })

describe('quantiteAu', () => {
  it('additionne les achats jusqu’à la date, pas au-delà', () => {
    const items = [op('2025-06-10', 2, 100), op('2026-01-10', 3, 200)]
    expect(quantiteAu(items, '2025-12')).toBe(2)
    expect(quantiteAu(items, '2026-01')).toBe(5)
  })

  it('retranche les ventes', () => {
    expect(quantiteAu([op('2025-06-10', 5, 100), revente('2025-09-01', 2, 150)], '2025-09')).toBe(3)
  })

  it('déduit la quantité du montant quand elle n’est pas saisie', () => {
    expect(quantiteAu([{ date: '2025-06-10', montantBrut: 1000, prixAchat: 250, fraisPct: 0 }], '2025-06')).toBe(4)
  })
})

describe('prixObserves — ce qui a VRAIMENT été relevé', () => {
  it('un point par opération, plus le cours d’aujourd’hui', () => {
    const p = prixObserves({ items: [op('2025-06-10', 1, 100), revente('2025-09-01', 1, 150)], cours: 200 }, '2026-03')
    expect(p).toEqual([
      { mois: '2025-06', prix: 100 },
      { mois: '2025-09', prix: 150 },
      { mois: '2026-03', prix: 200 },
    ])
  })

  it('ignore les opérations sans prix unitaire — rien n’a été observé', () => {
    expect(prixObserves({ items: [{ date: '2025-06-10', montantBrut: 500, qte: 2 }], cours: 0 })).toEqual([])
  })
})

describe('prixEstime — on interpole entre deux points réels, jamais au-delà', () => {
  const points = [
    { mois: '2025-01', prix: 100 },
    { mois: '2025-05', prix: 300 },
  ]

  it('rend le prix exact sur un mois observé', () => {
    expect(prixEstime(points, '2025-01')).toBe(100)
    expect(prixEstime(points, '2025-05')).toBe(300)
  })

  it('interpole entre les deux', () => {
    expect(prixEstime(points, '2025-03')).toBe(200) // pile au milieu
  })

  it('hors de l’intervalle, tient le point le plus proche — pas de tendance inventée', () => {
    expect(prixEstime(points, '2024-06')).toBe(100)
    expect(prixEstime(points, '2026-12')).toBe(300)
  })

  it('sans aucune observation, aucun prix', () => {
    expect(prixEstime([], '2025-03')).toBe(0)
  })
})

describe('valeurAu', () => {
  it('quantité exacte × prix estimé', () => {
    const s = { items: [op('2025-01-10', 2, 100)], cours: 300 } // 100 en janv, 300 aujourd'hui
    expect(valeurAu(s, '2025-01', '2025-05')).toBe(200) // 2 × 100
    expect(valeurAu(s, '2025-05', '2025-05')).toBe(600) // 2 × 300
    expect(valeurAu(s, '2025-03', '2025-05')).toBe(400) // 2 × 200 (interpolé)
  })

  it('sans prix connu, on retombe sur l’argent investi', () => {
    const s = { items: [{ date: '2025-01-10', montantBrut: 500, qte: 2, fraisPct: 0 }], cours: 0 }
    expect(valeurAu(s, '2025-06', '2025-06')).toBe(500)
  })
})

describe('detailDuMois — la ligne qui a monté pèse plus lourd', () => {
  // Deux lignes achetées 1 000 € chacune. L'une a triplé, l'autre stagne.
  const supports = [
    { id: 'up', nom: 'Montée', poche: 'crypto', items: [op('2025-01-10', 10, 100)], cours: 300 },
    { id: 'flat', nom: 'Stable', poche: 'crypto', items: [op('2025-01-10', 10, 100)], cours: 100 },
  ]

  it('répartit selon la valeur du moment, pas selon le coût d’achat', () => {
    const l = detailDuMois({ date: '2026-01-31', crypto: 4000 }, supports, '2026-01')
    // Valeurs estimées : 3 000 et 1 000 ⇒ 75 % / 25 % des 4 000 €
    expect(l.find((x) => x.nom === 'Montée').montant).toBeCloseTo(3000, 6)
    expect(l.find((x) => x.nom === 'Stable').montant).toBeCloseTo(1000, 6)
  })

  it('au mois de l’achat, les deux pesaient pareil — et c’était vrai', () => {
    const l = detailDuMois({ date: '2025-01-31', crypto: 2000 }, supports, '2026-01')
    expect(l.find((x) => x.nom === 'Montée').montant).toBeCloseTo(1000, 6)
    expect(l.find((x) => x.nom === 'Stable').montant).toBeCloseTo(1000, 6)
  })

  it('le total du mois reste exact, quoi qu’il arrive à l’estimation', () => {
    for (const mois of ['2025-01-31', '2025-07-31', '2026-01-31']) {
      const somme = detailDuMois({ date: mois, crypto: 4000 }, supports, '2026-01').reduce((s, x) => s + x.montant, 0)
      expect(somme).toBeCloseTo(4000, 6)
    }
  })
})
