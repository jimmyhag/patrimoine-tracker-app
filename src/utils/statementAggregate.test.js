import { describe, expect, it } from 'vitest'
import { agreger, ajusterLoisirs, alertesEnregistrement, epargneParDefaut, finDeMois, fusionnerPeriodes, moisComplets, moisCouvertsParTous, retenir, trierReleves } from './statementAggregate'

// Fabrique un relevé « déjà lu » (sortie de parseStatement)
const releve = (du, au, operations, soldeFinal = 100, compte = 'CPT00001') => ({
  ok: true,
  compte,
  periode: { du, au },
  soldeInitial: { date: du, montant: 0 },
  soldeFinal: { date: au, montant: soldeFinal },
  soldesFinMois: [],
  operations,
})
const salaire = (date, montant) => ({ date, libelle: 'VIR RECU DE: SAS EXEMPLE MOTIF: PAYE', montant })
const sfr = (date, montant) => ({ date, libelle: 'PRELEVEMENT EUROPEEN DE: SFR', montant: -montant })
const resto = (date, montant) => ({ date, libelle: 'CARTE X0000 01/01 UBER * EATS', montant: -montant })

describe('finDeMois', () => {
  it('gère les mois de 30, 31 et 28 jours', () => {
    expect(finDeMois('2026-06')).toBe('2026-06-30')
    expect(finDeMois('2026-07')).toBe('2026-07-31')
    expect(finDeMois('2026-02')).toBe('2026-02-28')
  })
})

describe('fusionnerPeriodes', () => {
  it('recolle deux relevés qui se suivent', () => {
    expect(
      fusionnerPeriodes([
        { du: '2026-06-21', au: '2026-07-21' },
        { du: '2026-05-21', au: '2026-06-21' },
      ])
    ).toEqual([{ du: '2026-05-21', au: '2026-07-21' }])
  })
  it('garde deux blocs séparés quand il manque un relevé', () => {
    expect(
      fusionnerPeriodes([
        { du: '2026-05-21', au: '2026-06-21' },
        { du: '2026-08-21', au: '2026-09-21' },
      ])
    ).toHaveLength(2)
  })
})

describe('moisComplets', () => {
  it("un seul relevé 21→21 ne couvre AUCUN mois entier", () => {
    expect(moisComplets([{ du: '2026-06-21', au: '2026-07-21' }])).toEqual([])
  })
  it('deux relevés qui se suivent couvrent le mois du milieu', () => {
    expect(moisComplets([{ du: '2026-05-21', au: '2026-07-21' }])).toEqual(['2026-06'])
  })
  it('quatre relevés couvrent trois mois entiers', () => {
    expect(moisComplets([{ du: '2026-04-21', au: '2026-08-21' }])).toEqual(['2026-05', '2026-06', '2026-07'])
  })
})

describe('trierReleves', () => {
  it('écarte un relevé déposé deux fois', () => {
    const r = releve('2026-06-21', '2026-07-21', [])
    const { gardes, rejets } = trierReleves([r, { ...r }])
    expect(gardes).toHaveLength(1)
    expect(rejets[0].raison).toBe('doublon')
  })
  it('écarte un relevé qui chevauche un autre (sinon double comptage)', () => {
    const { gardes, rejets } = trierReleves([
      releve('2026-06-01', '2026-07-01', [], 10),
      releve('2026-06-15', '2026-07-15', [], 20),
    ])
    expect(gardes).toHaveLength(1)
    expect(rejets[0].raison).toBe('chevauchement')
  })
  it('accepte des relevés bout à bout', () => {
    const { gardes, rejets } = trierReleves([
      releve('2026-06-21', '2026-07-21', [], 10),
      releve('2026-05-21', '2026-06-21', [], 20),
    ])
    expect(gardes.map((g) => g.periode.du)).toEqual(['2026-05-21', '2026-06-21'])
    expect(rejets).toHaveLength(0)
  })
})

describe('plusieurs COMPTES — le cas de quelqu’un qui a deux banques', () => {
  it('garde les deux relevés d’avril quand ils viennent de comptes différents', () => {
    const { gardes, rejets } = trierReleves([
      releve('2026-04-01', '2026-04-30', [], 100, 'SG123456'),
      releve('2026-04-01', '2026-04-30', [], 250, 'FORT9876'),
    ])
    expect(gardes).toHaveLength(2)
    expect(rejets).toHaveLength(0)
  })

  it('écarte toujours le MÊME relevé déposé deux fois', () => {
    const r = releve('2026-04-01', '2026-04-30', [], 100, 'SG123456')
    const { gardes, rejets } = trierReleves([r, { ...r }])
    expect(gardes).toHaveLength(1)
    expect(rejets[0].raison).toBe('doublon')
  })

  it('écarte toujours deux périodes qui se chevauchent SUR LE MÊME compte', () => {
    const { rejets } = trierReleves([
      releve('2026-04-01', '2026-05-01', [], 10, 'SG123456'),
      releve('2026-04-15', '2026-05-15', [], 20, 'SG123456'),
    ])
    expect(rejets[0].raison).toBe('chevauchement')
  })

  it('un mois n’est complet que si TOUS les comptes le couvrent', () => {
    // La banque A s'arrête au 21 avril, la banque B couvre tout avril :
    // avril n'est pas complet, il manquerait dix jours côté A.
    expect(
      moisCouvertsParTous([
        releve('2026-03-21', '2026-04-21', [], 0, 'A'),
        releve('2026-04-01', '2026-04-30', [], 0, 'B'),
      ])
    ).toEqual([])
    // Les deux couvrent avril en entier ⇒ avril compte
    expect(
      moisCouvertsParTous([
        releve('2026-03-21', '2026-05-21', [], 0, 'A'),
        releve('2026-04-01', '2026-04-30', [], 0, 'B'),
      ])
    ).toEqual(['2026-04'])
  })

  it('additionne bien les revenus des deux comptes sur un mois commun', () => {
    const a = agreger([
      releve('2026-04-01', '2026-04-30', [{ date: '2026-04-05', libelle: 'VIR RECU MOTIF: SALAIRE', montant: 2000 }], 100, 'A'),
      releve('2026-04-01', '2026-04-30', [{ date: '2026-04-06', libelle: 'VIR RECU MOTIF: SALAIRE', montant: 500 }], 100, 'B'),
    ])
    expect(a.comptes).toHaveLength(2)
    expect(a.moisComplets).toEqual(['2026-04'])
    expect(a.stats.revenus.moy).toBe(2500)
  })
})

describe('agreger — plusieurs relevés', () => {
  // 3 relevés bout à bout ⇒ juin et juillet entièrement couverts
  const releves = [
    releve('2026-05-21', '2026-06-21', [salaire('2026-05-25', 2000), salaire('2026-06-01', 3000), sfr('2026-06-02', 30), resto('2026-06-03', 100)]),
    releve('2026-06-21', '2026-07-21', [sfr('2026-06-25', 30), resto('2026-06-26', 50), salaire('2026-07-01', 2000), sfr('2026-07-02', 40), resto('2026-07-03', 200)]),
    releve('2026-07-21', '2026-08-21', [resto('2026-07-25', 50), salaire('2026-08-01', 2500)]),
  ]
  const a = agreger(releves)

  it('ne calcule que sur les mois entièrement couverts', () => {
    expect(a.base).toBe('mois')
    expect(a.moisComplets).toEqual(['2026-06', '2026-07'])
  })

  it('affiche aussi les mois incomplets, mais les exclut des moyennes', () => {
    const mai = a.mois.find((m) => m.mois === '2026-05')
    expect(mai.complet).toBe(false)
    expect(mai.revenus).toBe(2000) // vu, mais pas compté
    expect(a.stats.revenus.moy).toBe(2500) // (3000 + 2000) / 2
  })

  it('recolle les opérations des différents relevés dans le bon mois', () => {
    const juin = a.mois.find((m) => m.mois === '2026-06')
    expect(juin.revenus).toBe(3000)
    expect(juin.obligatoire).toBe(60) // 30 du 1er relevé + 30 du 2e
    expect(juin.loisirs).toBe(150) // 100 + 50
  })

  it('donne le mois le plus bas et le plus haut, pas qu’une moyenne', () => {
    expect(a.stats.revenus).toEqual({ moy: 2500, min: 2000, max: 3000 })
    expect(a.stats.loisirs).toEqual({ moy: 200, min: 150, max: 250 })
  })
})

describe('agreger — un seul relevé', () => {
  const a = agreger([releve('2026-06-21', '2026-07-21', [salaire('2026-07-01', 3000), resto('2026-07-03', 300)])])

  it("retombe sur la période ramenée à un mois quand aucun mois n'est entier", () => {
    expect(a.base).toBe('periode')
    expect(a.moisComplets).toEqual([])
    expect(a.stats.revenus.moy).toBeCloseTo(3044, 0) // 3000 sur 30 jours → 30,44
  })
  it('ne prétend pas connaître une variation avec un seul relevé', () => {
    expect(a.stats.revenus.min).toBe(a.stats.revenus.max)
  })
})

describe('retenir', () => {
  const stats = {
    revenus: { moy: 2500, min: 2000, max: 3000 },
    obligatoire: { moy: 50, min: 40, max: 60 },
    loisirs: { moy: 200, min: 150, max: 250 },
  }
  it('mode moyenne', () => {
    expect(retenir(stats)).toEqual({ revenus: 2500, obligatoire: 50, loisirs: 200 })
  })
  it('mode prudent : le moins gagné, le plus dépensé', () => {
    expect(retenir(stats, true)).toEqual({ revenus: 2000, obligatoire: 60, loisirs: 250 })
  })
})

describe('ajusterLoisirs', () => {
  const base = { revenus: 3342, obligatoire: 565, loisirs: 1435 }

  it('ne touche à rien quand le plaisir laisse déjà de quoi placer', () => {
    // 3 342 − 565 − 1 200 = 1 577 € possibles pour le plaisir, or on en dépense 1 435
    const a = ajusterLoisirs({ ...base, epargneVoulue: 1200 })
    expect(a.recommande).toBe(1435)
    expect(a.suffisant).toBe(true)
    expect(a.effort).toBe(0)
  })

  it('chiffre l’effort quand le plaisir empêche de placer autant qu’on veut', () => {
    const a = ajusterLoisirs({ ...base, epargneVoulue: 2000 })
    expect(a.recommande).toBe(777) // 3 342 − 565 − 2 000
    expect(a.effort).toBe(658) // 1 435 − 777
    expect(a.suffisant).toBe(false)
  })

  it('ne propose JAMAIS de dépenser plus que ce qu’on dépense déjà', () => {
    const a = ajusterLoisirs({ revenus: 5000, obligatoire: 500, loisirs: 300, epargneVoulue: 500 })
    expect(a.recommande).toBe(300)
    expect(a.suffisant).toBe(true)
  })

  it('ne descend pas sous zéro même si l’obligatoire mange tout', () => {
    const a = ajusterLoisirs({ revenus: 1200, obligatoire: 1400, loisirs: 200, epargneVoulue: 300 })
    expect(a.recommande).toBe(0)
    expect(a.effort).toBe(200)
  })

  it('dit ce qu’on met de côté aujourd’hui, avant tout arbitrage', () => {
    expect(ajusterLoisirs({ ...base, epargneVoulue: 0 }).epargneActuelle).toBe(1342)
  })
})

describe('epargneParDefaut', () => {
  it('reprend l’objectif déjà fixé dans l’app', () => {
    expect(epargneParDefaut({ epargneMensuelle: 800 }, 3000)).toBe(800)
  })
  it('propose 20 % du revenu à défaut', () => {
    expect(epargneParDefaut({}, 3342)).toBe(668)
    expect(epargneParDefaut({ epargneMensuelle: 0 }, 3342)).toBe(668)
  })
})

describe('alertesEnregistrement — éviter d’écraser de bons chiffres', () => {
  const objectifs = { revenuMensuel: 3342, coutVieMensuel: 565, budgetLoisirs: 900 }

  it('prévient quand les relevés ne couvrent pas toutes les banques', () => {
    const a = alertesEnregistrement({
      valeurs: { revenus: 3342, obligatoire: 565, loisirs: 900 },
      objectifs,
      nbComptesApp: 3,
      nbComptesReleves: 1,
    })
    expect(a).toHaveLength(1)
    expect(a[0].titre).toMatch(/1 compte sur 3/)
  })

  it('prévient quand un chiffre s’effondre — le cas du relevé déposé seul', () => {
    const a = alertesEnregistrement({
      valeurs: { revenus: 0, obligatoire: 0, loisirs: 10 },
      objectifs,
      nbComptesApp: 1,
      nbComptesReleves: 1,
    })
    expect(a).toHaveLength(3)
    expect(a[0].titre).toMatch(/3342 € à 0 €/)
  })

  it('se tait quand les chiffres sont cohérents avec ce qui est déjà enregistré', () => {
    expect(
      alertesEnregistrement({
        valeurs: { revenus: 3400, obligatoire: 540, loisirs: 880 },
        objectifs,
        nbComptesApp: 2,
        nbComptesReleves: 2,
      })
    ).toEqual([])
  })

  it('se tait au tout premier import, quand rien n’est encore enregistré', () => {
    expect(
      alertesEnregistrement({ valeurs: { revenus: 0, obligatoire: 0, loisirs: 0 }, objectifs: {}, nbComptesApp: 1, nbComptesReleves: 1 })
    ).toEqual([])
  })

  it('ne prévient pas une hausse : seule une chute trahit un import partiel', () => {
    expect(
      alertesEnregistrement({ valeurs: { revenus: 9000, obligatoire: 565, loisirs: 900 }, objectifs, nbComptesApp: 1, nbComptesReleves: 1 })
    ).toEqual([])
  })
})
