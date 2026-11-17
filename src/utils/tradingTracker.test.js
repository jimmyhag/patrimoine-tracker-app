// Le tracker rejoue tout chronologiquement : la balance d'aujourd'hui doit
// être exactement « déposé − retiré + résultats », quel que soit l'ordre de
// saisie — on corrige souvent un vieux jour après coup.
import { describe, expect, it } from 'vitest'
import { etatTrading } from './tradingTracker'

const depot = (date, montant) => ({ id: `d${date}`, date, montant, type: 'depot' })
const retrait = (date, montant) => ({ id: `r${date}`, date, montant, type: 'retrait' })
const res = (date, montant) => ({ id: `g${date}-${montant}`, date, montant })

describe('etatTrading — la balance suit les jours', () => {
  const t = {
    mouvements: [depot('2026-01-01', 1000)],
    resultats: [res('2026-01-02', 50), res('2026-01-03', -30), res('2026-01-05', 80)],
  }

  it('balance = déposé + somme des résultats', () => {
    const e = etatTrading(t)
    expect(e.totalDepose).toBe(1000)
    expect(e.pnlTotal).toBe(100)
    expect(e.balance).toBe(1100)
  })

  it('le % total se rapporte au déposé, le % du jour à la balance du matin', () => {
    const e = etatTrading(t)
    expect(e.pnlPct).toBeCloseTo(0.1, 6)
    const j2 = e.jours.find((j) => j.date === '2026-01-02')
    expect(j2.pctDuJour).toBeCloseTo(50 / 1000, 6)
    // Le 3, la balance du matin était 1 050 : le % du jour se mesure dessus
    const j3 = e.jours.find((j) => j.date === '2026-01-03')
    expect(j3.pctDuJour).toBeCloseTo(-30 / 1050, 6)
  })

  it('le journal est antichronologique, la courbe chronologique', () => {
    const e = etatTrading(t)
    expect(e.jours[0].date).toBe('2026-01-05')
    expect(e.courbe.map((p) => p.date)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05'])
    expect(e.courbe[e.courbe.length - 1].balance).toBe(1100)
  })

  it('compte les jours gagnants et perdants', () => {
    const e = etatTrading(t)
    expect(e.joursGagnants).toBe(2)
    expect(e.joursPerdants).toBe(1)
  })
})

describe('etatTrading — dépôts et retraits ne sont pas des performances', () => {
  it('retirer ses gains ne gonfle pas le %', () => {
    const e = etatTrading({
      mouvements: [depot('2026-01-01', 1000), retrait('2026-02-01', 500)],
      resultats: [res('2026-01-15', 200)],
    })
    expect(e.balance).toBe(700)
    expect(e.capitalNet).toBe(500)
    // 200 gagnés sur 1 000 déposés = 20 %, pas 200/500
    expect(e.pnlPct).toBeCloseTo(0.2, 6)
  })

  it('un dépôt en cours de route agrandit la base du jour même', () => {
    const e = etatTrading({
      mouvements: [depot('2026-01-01', 1000), depot('2026-01-10', 1000)],
      resultats: [res('2026-01-10', 100)],
    })
    const j = e.jours.find((x) => x.date === '2026-01-10')
    // Le dépôt du matin travaille : 100 sur 2 000, pas sur 1 000
    expect(j.pctDuJour).toBeCloseTo(0.05, 6)
    expect(j.balanceApres).toBe(2100)
  })

  it('un jour avec seulement un mouvement n’a pas de % — rien n’a été tradé', () => {
    const e = etatTrading({
      mouvements: [depot('2026-01-01', 1000), depot('2026-01-05', 500)],
      resultats: [],
    })
    expect(e.jours.every((j) => j.pctDuJour === null)).toBe(true)
    expect(e.pnlPct).toBeNull() // pas de résultat ⇒ 0 / déposé… mais 0 % serait une info, pas une absence
  })
})

describe('etatTrading — robustesse de saisie', () => {
  it('corriger un vieux jour se replace au bon endroit de la chronologie', () => {
    // Saisi dans le désordre : le 5 d'abord, puis le 2 après coup
    const e = etatTrading({
      mouvements: [depot('2026-01-01', 1000)],
      resultats: [res('2026-01-05', 80), res('2026-01-02', 50)],
    })
    expect(e.courbe.map((p) => p.date)).toEqual(['2026-01-01', '2026-01-02', '2026-01-05'])
    expect(e.jours.find((j) => j.date === '2026-01-05').balanceApres).toBe(1130)
  })

  it('deux résultats le même jour s’additionnent en un seul jour', () => {
    const e = etatTrading({
      mouvements: [depot('2026-01-01', 1000)],
      resultats: [
        { id: 'a', date: '2026-01-02', montant: 50 },
        { id: 'b', date: '2026-01-02', montant: -20 },
      ],
    })
    const j = e.jours.find((x) => x.date === '2026-01-02')
    expect(j.montant).toBe(30)
    expect(j.resultats).toHaveLength(2)
    expect(e.jours.filter((x) => x.date === '2026-01-02')).toHaveLength(1)
  })

  it('vide ou abîmé : zéro partout, rien ne casse', () => {
    expect(etatTrading().balance).toBe(0)
    expect(etatTrading({}).jours).toEqual([])
    const e = etatTrading({ mouvements: [null, { montant: 0 }], resultats: [null, { montant: 0 }] })
    expect(e.balance).toBe(0)
    expect(e.pnlPct).toBeNull()
  })

  it('une balance peut devenir négative : on ne maquille pas une ruine', () => {
    const e = etatTrading({
      mouvements: [depot('2026-01-01', 100)],
      resultats: [res('2026-01-02', -150)],
    })
    expect(e.balance).toBe(-50)
  })
})
