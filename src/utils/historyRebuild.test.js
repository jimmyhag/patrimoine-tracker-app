import { describe, expect, it } from 'vitest'
import { finDeMois, fusionnerHistorique, preparerReconstitution, quantiteA } from './historyRebuild'
import { currentMonthKey } from './format'

const achat = (date, qte) => ({ id: date, date, montantBrut: 100, prixAchat: 10, qte })
const vente = (date, qte) => ({ id: 'v' + date, date, type: 'vente', qte, prixVente: 20 })

describe('quantiteA', () => {
  const items = [achat('2026-03-10', 5), achat('2026-04-15', 3), vente('2026-05-20', 2)]

  it('compte ce qui est détenu à une date, pas plus tard', () => {
    expect(quantiteA(items, '2026-03-31')).toBe(5)
    expect(quantiteA(items, '2026-04-30')).toBe(8)
    expect(quantiteA(items, '2026-05-31')).toBe(6)
  })
  it('renvoie 0 avant le premier achat', () => {
    expect(quantiteA(items, '2026-01-31')).toBe(0)
  })
  it('un achat et une vente le même jour : on achète avant de vendre', () => {
    expect(quantiteA([achat('2026-06-01', 4), vente('2026-06-01', 4)], '2026-06-01')).toBe(0)
  })
  it('déduit la quantité du montant quand elle n’est pas saisie', () => {
    // 100 € bruts, 1 % de frais, prix 10 € → 99 / 10 = 9,9 parts
    expect(quantiteA([{ date: '2026-03-01', montantBrut: 100, prixAchat: 10, fraisPct: 0.01 }], '2026-03-31')).toBeCloseTo(9.9, 6)
  })
})

describe('finDeMois', () => {
  it('donne le dernier jour, années bissextiles comprises', () => {
    expect(finDeMois('2026-04')).toBe('2026-04-30')
    expect(finDeMois('2026-12')).toBe('2026-12-31')
    expect(finDeMois('2024-02')).toBe('2024-02-29')
  })
})

describe('preparerReconstitution', () => {
  const data = {
    bourse: { ticker: 'ESE.PA', items: [achat('2026-03-10', 10)] },
    cryptoEth: { items: [achat('2026-04-05', 2)] },
    cryptoBtc: { items: [] },
    historique: [{ id: 'vieux', date: '2026-04-30', liquidites: 999, bourse: 1, crypto: 1, trading: 0 }],
  }
  const cours = {
    'ESE.PA': { mensuel: { '2026-03': 30, '2026-04': 32 } },
    ETH: { mensuel: { '2026-04': 2500 } },
  }

  const r = preparerReconstitution({
    data,
    soldesParMois: { '2026-03': 500, '2026-04': 800 },
    coursHistorique: cours,
    autresComptes: 200,
  })

  it('valorise les quantités de l’époque au cours de l’époque', () => {
    const mars = r.mois.find((m) => m.mois === '2026-03')
    expect(mars.bourse).toBe(300) // 10 parts × 30 €
    expect(mars.crypto).toBe(0) // pas encore d'ETH en mars
    const avril = r.mois.find((m) => m.mois === '2026-04')
    expect(avril.bourse).toBe(320) // 10 × 32
    expect(avril.crypto).toBe(5000) // 2 ETH × 2 500
  })

  it('ajoute les comptes non couverts par un relevé aux liquidités', () => {
    expect(r.mois.find((m) => m.mois === '2026-03').liquidites).toBe(700) // 500 + 200
  })

  it('réutilise l’identifiant du mois déjà présent au lieu d’en créer un doublon', () => {
    const avril = r.pretes.find((e) => e.date === '2026-04-30')
    expect(avril.id).toBe('vieux')
  })

  it('chiffre l’écart avec ce qui était enregistré', () => {
    const avril = r.mois.find((m) => m.mois === '2026-04')
    expect(avril.ecart).toBe(1000 + 320 + 5000 - 1001)
    expect(r.mois.find((m) => m.mois === '2026-03').ecart).toBeNull() // mois absent avant
  })

  it('NE TOUCHE JAMAIS au mois en cours', () => {
    const courant = currentMonthKey()
    const r2 = preparerReconstitution({
      data,
      soldesParMois: { '2026-03': 500, [courant]: 1234 },
      coursHistorique: cours,
    })
    expect(r2.mois.some((m) => m.mois === courant)).toBe(false)
    expect(r2.pretes.some((e) => e.date.startsWith(courant))).toBe(false)
  })

  it('refuse un mois dont le cours manque, et dit lequel', () => {
    const r3 = preparerReconstitution({
      data,
      soldesParMois: { '2026-05': 900 },
      coursHistorique: cours, // pas de mai
    })
    const mai = r3.mois[0]
    expect(mai.ok).toBe(false)
    expect(mai.manque).toEqual(['cours ESE.PA', 'cours ETH'])
    expect(r3.pretes).toHaveLength(0)
  })

  it('ne réclame pas un cours pour un actif qu’on ne détenait pas encore', () => {
    // Le BTC n'a jamais été acheté : son cours absent ne doit bloquer aucun mois
    expect(r.mois.every((m) => m.ok)).toBe(true)
  })
})

describe('fusionnerHistorique', () => {
  it('remplace les mois reconstitués et garde les autres intacts', () => {
    const avant = [
      { id: 'a', date: '2026-03-31', liquidites: 1 },
      { id: 'b', date: '2026-04-30', liquidites: 2 },
      { id: 'c', date: '2026-08-11', liquidites: 3 },
    ]
    const apres = fusionnerHistorique(avant, [{ id: 'b', date: '2026-04-30', liquidites: 999 }])
    expect(apres.map((h) => h.liquidites)).toEqual([1, 999, 3])
    expect(apres.map((h) => h.date)).toEqual(['2026-03-31', '2026-04-30', '2026-08-11'])
  })
  it('remplace même si le jour du mois diffère', () => {
    const apres = fusionnerHistorique(
      [{ id: 'a', date: '2026-04-03', liquidites: 1 }],
      [{ id: 'a', date: '2026-04-30', liquidites: 50 }]
    )
    expect(apres).toHaveLength(1)
    expect(apres[0].liquidites).toBe(50)
  })
})
