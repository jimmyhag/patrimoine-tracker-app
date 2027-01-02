// Tests du cœur métier : PRU, PnL, ventes, cadeaux, historique, projections.
// Ces formules font foi pour toute l'app — un échec ici bloque le déploiement.
import { describe, expect, it } from 'vitest'
import {
  aggregateAccounts,
  aggregatePurchases,
  avgSavings,
  budgetJusquaPaie,
  cashImpact,
  computeBudget,
  computeGlobal,
  cyclePaie,
  groupPurchasesByMonth,
  monthlyInvestFlows,
  monthlyInvestRate,
  monthsToTarget,
  objectifCrypto,
  planPourEcheance,
  platformTotals,
  priceBuckets,
  processHistory,
  rebalanceSuggestions,
  revenuMoyen,
  splitPatrimoine,
  splitSavings,
} from './calculations'
import { buildAdvice } from './advisor'
import { moisRestants } from './misesDeCote'
import { valeursDuMois } from './operations'

const achat = (date, montantBrut, prixAchat, fraisPct = 0) => ({ date, montantBrut, prixAchat, fraisPct })

describe('aggregateAccounts — soldes négatifs (découvert)', () => {
  it('somme les soldes en tenant compte du découvert', () => {
    const a = aggregateAccounts([
      { nom: 'Courant', type: 'Courant', banque: 'BNP', solde: -150, taux: 0 },
      { nom: 'Livret', type: 'Épargne', banque: 'BNP', solde: 1000, taux: 0.03 },
    ])
    expect(a.totalSolde).toBe(850)
    expect(a.totalRendement).toBeCloseTo(30)
    expect(a.parType.find((t) => t.label === 'Courant').montant).toBe(-150)
  })
})

describe('aggregatePurchases — achats seuls (rétro-compat v1)', () => {
  it('calcule PRU, quantité, valeur et PnL', () => {
    const a = aggregatePurchases([achat('2026-01-10', 100, 10), achat('2026-02-10', 200, 20)], 20)
    expect(a.qte).toBeCloseTo(20)
    expect(a.pru).toBeCloseTo(15)
    expect(a.valeur).toBeCloseTo(400)
    expect(a.pnlNet).toBeCloseTo(100)
    expect(a.pnlRealise).toBe(0)
    expect(a.nbVentes).toBe(0)
  })

  it('déduit les frais du net investi', () => {
    const a = aggregatePurchases([achat('2026-01-10', 100, 10, 0.01)], 10)
    expect(a.frais).toBeCloseTo(1)
    expect(a.investiNet).toBeCloseTo(99)
    expect(a.qte).toBeCloseTo(9.9)
  })

  it('respecte une quantité stockée explicitement', () => {
    const a = aggregatePurchases([{ date: '2026-01-10', montantBrut: 100, prixAchat: 10, fraisPct: 0, qte: 9.5 }], 10)
    expect(a.qte).toBeCloseTo(9.5)
  })
})

describe('aggregatePurchases — ventes', () => {
  const base = [achat('2026-01-10', 100, 10)] // 10 u @ PRU 10

  it('sort au PRU et calcule le PnL réalisé', () => {
    const a = aggregatePurchases([...base, { date: '2026-03-01', type: 'vente', qte: 5, prixVente: 14, fraisPct: 0 }], 12)
    expect(a.qte).toBeCloseTo(5)
    expect(a.pru).toBeCloseTo(10) // PRU inchangé par une vente
    expect(a.pnlRealise).toBeCloseTo(20)
    expect(a.pnlLatent).toBeCloseTo(10)
    expect(a.pnlNet).toBeCloseTo(30)
    expect(a.encaisse).toBeCloseTo(70)
  })

  it('déduit les frais de vente du réalisé', () => {
    const a = aggregatePurchases([...base, { date: '2026-03-01', type: 'vente', qte: 2, prixVente: 20, fraisPct: 0.01 }], 10)
    expect(a.pnlRealise).toBeCloseTo(40 - 0.4 - 20)
  })

  it('borne une survente à la quantité détenue', () => {
    const a = aggregatePurchases([...base, { date: '2026-02-01', type: 'vente', qte: 15, prixVente: 12, fraisPct: 0 }], 12)
    expect(a.qte).toBe(0)
    expect(a.valeur).toBe(0)
    expect(a.pnlRealise).toBeCloseTo(80) // base sortie bornée à 100
  })

  it("traite l'achat avant la vente le même jour", () => {
    const a = aggregatePurchases(
      [{ date: '2026-01-10', type: 'vente', qte: 2, prixVente: 20, fraisPct: 0 }, achat('2026-01-10', 100, 10)],
      10
    )
    expect(a.qte).toBeCloseTo(8)
    expect(a.pnlRealise).toBeCloseTo(20)
  })
})

describe('aggregatePurchases — cadeaux', () => {
  it('dilue le PRU et compte la valeur en gain intégral', () => {
    const a = aggregatePurchases(
      [achat('2026-01-10', 500, 50000), { date: '2026-02-01', type: 'don', qte: 0.01 }],
      60000
    )
    expect(a.qte).toBeCloseTo(0.02)
    expect(a.pru).toBeCloseTo(25000)
    expect(a.investiBrut).toBeCloseTo(500) // le cadeau n'est pas un investissement
    expect(a.pnlNet).toBeCloseTo(700) // 100 de gain achat + 600 de cadeau
  })

  it('vend au PRU dilué après un cadeau', () => {
    const a = aggregatePurchases(
      [
        achat('2026-01-10', 500, 50000),
        { date: '2026-02-01', type: 'don', qte: 0.01 },
        { date: '2026-03-01', type: 'vente', qte: 0.01, prixVente: 60000, fraisPct: 0 },
      ],
      60000
    )
    expect(a.pnlRealise).toBeCloseTo(350) // 600 encaissés − base 250
    expect(a.pru).toBeCloseTo(25000)
  })
})

describe('groupements et répartitions', () => {
  const rows = aggregatePurchases(
    [
      achat('2026-01-05', 100, 10),
      achat('2026-01-20', 50, 12),
      { date: '2026-01-25', type: 'vente', qte: 3, prixVente: 15, fraisPct: 0 },
      { date: '2026-01-28', type: 'don', qte: 1 },
    ],
    12
  ).rows

  it('groupe par mois avec sous-totaux achats/cadeaux/ventes', () => {
    const [g] = groupPurchasesByMonth(rows)
    expect(g.nbAchats).toBe(2)
    expect(g.nbDons).toBe(1)
    expect(g.nbVentes).toBe(1)
    expect(g.totalBrut).toBeCloseTo(150)
    expect(g.totalEncaisse).toBeCloseTo(45)
  })

  it('exclut ventes et cadeaux des tranches de prix et des plateformes', () => {
    const buckets = priceBuckets(rows, [0, 11, 20])
    expect(buckets.reduce((s, b) => s + b.nb, 0)).toBe(2)
    expect(platformTotals(rows).reduce((s, p) => s + p.montant, 0)).toBeCloseTo(150)
  })
})

describe('cashImpact — mouvement de trésorerie d’une opération', () => {
  it("l'achat sort le brut, la vente rentre le net, le cadeau ne bouge rien", () => {
    expect(cashImpact({ montantBrut: 100, prixAchat: 10, fraisPct: 0.01 })).toBe(-100)
    expect(cashImpact({ type: 'vente', qte: 2, prixVente: 50, fraisPct: 0.01 })).toBeCloseTo(99)
    expect(cashImpact({ type: 'don', qte: 1 })).toBe(0)
  })
})

describe('processHistory & avgSavings', () => {
  const histo = [
    { date: '2026-01-31', liquidites: 1000, bourse: 500, crypto: 200, trading: 0 },
    { date: '2026-02-28', liquidites: 1100, bourse: 600, crypto: 200, trading: 0 },
    { date: '2026-03-31', liquidites: 1200, bourse: 700, crypto: 300, trading: 0 },
  ]

  it('calcule net et delta mensuel', () => {
    const p = processHistory(histo)
    expect(p[0].net).toBe(1700)
    expect(p[0].epargne).toBeNull()
    expect(p[1].epargne).toBe(200)
    expect(p[2].epargne).toBe(300)
  })

  it('moyenne les deltas connus', () => {
    expect(avgSavings(processHistory(histo), 6)).toBe(250)
  })

  it('calcule le Δ même depuis un patrimoine nul, mais pas l’évolution %', () => {
    const p = processHistory([
      { date: '2026-01-31', liquidites: 0, bourse: 0, crypto: 0, trading: 0 },
      { date: '2026-02-28', liquidites: 500, bourse: 0, crypto: 0, trading: 0 },
    ])
    expect(p[1].epargne).toBe(500)
    expect(p[1].evolPct).toBeNull()
  })
})

describe('computeBudget — formules partagées guide/objectifs', () => {
  it('calcule capacité et matelas cible', () => {
    const b = computeBudget({ revenuMensuel: 2400, coutVieMensuel: 1500, budgetLoisirs: 250, fondsSecuriteMois: 6 })
    expect(b.capacite).toBe(650)
    expect(b.matelasCible).toBe(9000)
  })

  it('capacité null tant que revenu ou coût de vie manquent', () => {
    expect(computeBudget({ revenuMensuel: 2400 }).capacite).toBeNull()
    expect(computeBudget({}).capacite).toBeNull()
  })
})

describe('monthlyInvestFlows & splitSavings — épargne réelle vs effet marché', () => {
  const sections = [
    [
      achat('2026-02-05', 150, 10), // bourse : 150 investis en février
      { date: '2026-03-10', type: 'vente', qte: 5, prixVente: 20, fraisPct: 0.01 }, // 99 encaissés en mars
      { date: '2026-02-20', type: 'don', qte: 1 }, // cadeau : 0 flux
    ],
    [achat('2026-02-15', 50, 100)], // crypto : 50 investis en février
  ]

  it('agrège les flux par mois (achats − ventes, cadeaux à 0)', () => {
    const flows = monthlyInvestFlows(sections)
    expect(flows.get('2026-02')).toBeCloseTo(200)
    expect(flows.get('2026-03')).toBeCloseTo(-99)
  })

  it('décompose le Δ mensuel et vérifie épargne + marché = Δ', () => {
    const histo = processHistory([
      { date: '2026-01-31', liquidites: 1000, bourse: 500, crypto: 200, trading: 0 },
      // Février : 200 partis des liquidités vers l'investi, +100 d'épargne fraîche, marché +80
      { date: '2026-02-28', liquidites: 900, bourse: 730, crypto: 250, trading: 0 },
      // Mars : vente 99 revenus en liquidités, +50 d'épargne fraîche, marché −60
      { date: '2026-03-31', liquidites: 1049, bourse: 580, crypto: 241, trading: 0 },
    ])
    const rows = splitSavings(histo, monthlyInvestFlows(sections))
    expect(rows[0].epargneReelle).toBeNull()
    expect(rows[1].epargneReelle).toBeCloseTo(100) // Δ liquidités −100 + 200 investis
    expect(rows[1].effetMarche).toBeCloseTo(80)
    expect(rows[2].epargneReelle).toBeCloseTo(50) // Δ liquidités +149 − 99 encaissés
    expect(rows[2].effetMarche).toBeCloseTo(-60)
    for (const r of rows.slice(1)) expect(r.epargneReelle + r.effetMarche).toBeCloseTo(r.epargne)
  })
})

// 🛟 L'ARGENT DE SECOURS N'EST PAS UN POURCENTAGE. C'est un montant en euros
// dicté par les dépenses : trois mois font 4 500 € qu'on ait 20 000 € ou
// 200 000 € de patrimoine. Il ne bouge que si le niveau de vie bouge. Il sort
// donc de la base des pourcentages, exactement comme la réserve du compte
// courant — et il ne peut plus, par construction, être « au-dessus de sa
// cible » ni proposé au redéploiement.
describe('l’argent de secours sort du système des pourcentages', () => {
  const pocket = (v) => ({ items: v > 0 ? [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }] : [], cours: 1 })
  const monde = (livret) =>
    computeGlobal(
      {
        comptes: [
          { solde: livret, taux: 0.03, type: 'Épargne', produit: 'livretA' },
          { solde: 2000, taux: 0, type: 'Courant' },
        ],
        bourse: pocket(12000),
        investissements: [{ id: 'a1', type: 'action', nom: 'Exemple SA', ...pocket(2000) }],
        historique: [],
        objectifs: { coutVieMensuel: 1500, budgetLoisirs: 300, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: {
          cibleEpargne: 0.1, cibleBourse: 0.6, cibleActions: 0.2, cibleCrypto: 0.1,
          seuilAlerteCrypto: 0.5, seuilRebalancement: 0.05,
        },
      },
      { today: new Date(2026, 0, 15) }
    )

  it('se calcule sur les dépenses OBLIGATOIRES, pas sur le patrimoine', () => {
    // 3 mois × 1 500 € de coût de vie. Les loisirs n'y sont pas : en cas de
    // coup dur on les coupe, et « mois couverts » se lit sur la même base.
    expect(monde(4500).fondsCibleMontant).toBe(4500)
    expect(monde(4500).moisCouverts).toBeCloseTo(3, 6)
    // Le patrimoine double : le matelas, lui, ne bouge pas d'un euro
    expect(monde(40000).fondsCibleMontant).toBe(4500)
  })

  it('est réservé avant tout partage, comme la trésorerie du courant', () => {
    const g = monde(4500)
    expect(g.matelasReserve).toBe(4500)
    expect(g.totalAllocable).toBeCloseTo(g.patrimoineNet - g.reserveCourant - 4500, 2)
  })

  it('un livret pile au niveau du matelas ne pèse rien dans la répartition', () => {
    const g = monde(4500)
    // La poche « livrets » ne contient que ce qui dépasse le secours : rien ici.
    expect(g.allocation.find((a) => a.key === 'epargne').montant).toBe(0)
    // Donc plus jamais « à placer 2 499 € » sur l'argent de secours : le cas ne
    // peut plus se produire, il n'y a plus de pourcentage à dépasser. La poche
    // peut encore dire « renforcer » — vouloir des livrets EN PLUS du secours
    // est un vrai choix —, jamais « redéployer ».
    expect(g.rebalancement.find((r) => r.key === 'epargne')?.action).not.toBe('redeployer')
  })

  it('ce qui dépasse le secours reste, lui, un vrai choix de répartition', () => {
    const g = monde(12000)
    // 12 000 − 4 500 de secours = 7 500 € qu'on a CHOISI de garder garantis
    expect(g.matelasReserve).toBe(4500)
    expect(g.allocation.find((a) => a.key === 'epargne').montant).toBe(7500)
  })

  it('un matelas incomplet n’immobilise que ce qui est là', () => {
    const g = monde(1000)
    expect(g.matelasReserve).toBe(1000) // pas 4 500 : on ne réserve pas du vide
    expect(g.allocation.find((a) => a.key === 'epargne').montant).toBe(0)
  })

  it('ni l’Accueil ni le Conseiller ne proposent de toucher au matelas', () => {
    for (const livret of [1000, 4500, 12000]) {
      const g = monde(livret)
      const a = buildAdvice(g)
      // Personne ne propose d'en RETIRER
      expect(g.rebalancement.some((r) => r.key === 'epargne' && r.action === 'redeployer' && r.montant <= 4500)).toBe(false)
      // Et le Conseiller ne recommande jamais un versement négatif
      for (const x of a.actions) expect(x.montant).toBeGreaterThan(0)
    }
  })
})

describe('rebalanceSuggestions — alerte de rééquilibrage', () => {
  const allocation = [
    { key: 'liquidites', label: 'Liquidités', montant: 3000, cible: 0.2, poids: 0.3 },
    { key: 'bourse', label: 'Bourse', montant: 6500, cible: 0.65, poids: 0.65 },
    { key: 'cryptoEth', label: 'ETH', montant: 500, cible: 0.13, poids: 0.05 },
    { key: 'trading', label: 'Trading', montant: 0, cible: 0, poids: 0 },
  ]

  it('signale les poches au-delà du seuil avec le montant à déplacer', () => {
    const r = rebalanceSuggestions(allocation, 10000, 0.05)
    expect(r.map((a) => a.key)).toEqual(['liquidites', 'cryptoEth']) // tri par écart décroissant
    expect(r[0].ecart).toBeCloseTo(0.1)
    expect(r[0].ajustement).toBeCloseTo(-1000) // 1 000 € au-dessus de la cible
    expect(r[1].ajustement).toBeCloseTo(800) // renforcer de 800 €
  })

  // Règle de la maison : un investissement fait est fait. L'app peut dire
  // « ne renforce plus », jamais « vends ».
  it('ne propose JAMAIS d’alléger une poche investie, seulement de la mettre en pause', () => {
    const trop = [
      { key: 'bourse', label: 'Bourse', montant: 9000, cible: 0.5, poids: 0.9 },
      { key: 'crypto', label: 'Crypto', montant: 1000, cible: 0.5, poids: 0.1 },
    ]
    const r = rebalanceSuggestions(trop, 10000, 0.05)
    const bourse = r.find((a) => a.key === 'bourse')
    expect(bourse.investie).toBe(true)
    expect(bourse.action).toBe('pause') // et surtout pas « alléger »
    expect(r.find((a) => a.key === 'crypto').action).toBe('renforcer')
    // Aucune poche investie ne peut ressortir avec une action de retrait
    for (const a of r) if (a.investie) expect(a.action).not.toBe('redeployer')
  })

  // Une action en direct est un investissement fait, exactement comme un ETF.
  // Elle manquait à la liste des poches investies : au-dessus de sa cible,
  // l'Accueil affichait « à placer : 15 197 € » sur de l'argent qui EST déjà
  // placé — et contredisait le Conseiller, qui disait « ne plus renforcer ».
  it('traite les actions en direct comme un investissement, pas comme du cash', () => {
    const trop = [
      { key: 'actions', label: 'Actions en direct', montant: 9000, cible: 0.5, poids: 0.9 },
      { key: 'bourse', label: 'ETF & fonds', montant: 1000, cible: 0.5, poids: 0.1 },
    ]
    const actions = rebalanceSuggestions(trop, 10000, 0.05).find((a) => a.key === 'actions')
    expect(actions.investie).toBe(true)
    expect(actions.action).toBe('pause')
  })

  it('chiffre l’apport ailleurs qui rétablit la cible sans rien vendre', () => {
    const trop = [
      { key: 'bourse', label: 'Bourse', montant: 9000, cible: 0.5, poids: 0.9 },
      { key: 'crypto', label: 'Crypto', montant: 1000, cible: 0.5, poids: 0.1 },
    ]
    const bourse = rebalanceSuggestions(trop, 10000, 0.05).find((a) => a.key === 'bourse')
    // 9 000 € doivent peser 50 % ⇒ total de 18 000 ⇒ 8 000 € versés ailleurs
    expect(bourse.apportAilleurs).toBeCloseTo(8000)
  })

  it('laisse le cash et les livrets redéployables : y puiser n’est pas défaire un placement', () => {
    const r = rebalanceSuggestions(
      [
        { key: 'liquidites', label: 'Liquidités', montant: 5000, cible: 0.1, poids: 0.5 },
        { key: 'bourse', label: 'Bourse', montant: 5000, cible: 0.9, poids: 0.5 },
      ],
      10000,
      0.05
    )
    const liq = r.find((a) => a.key === 'liquidites')
    expect(liq.investie).toBe(false)
    expect(liq.action).toBe('redeployer')
  })

  it('ne chiffre aucun apport quand la cible est nulle (aucun montant fini n’y suffirait)', () => {
    const r = rebalanceSuggestions([{ key: 'crypto', label: 'Crypto', montant: 2000, cible: 0, poids: 0.2 }], 10000, 0.05)
    expect(r[0].action).toBe('pause')
    expect(r[0].apportAilleurs).toBeNull()
  })

  it('reste silencieux sous le seuil ou sans patrimoine', () => {
    expect(rebalanceSuggestions(allocation, 10000, 0.1)).toHaveLength(0)
    expect(rebalanceSuggestions(allocation, 0, 0.05)).toHaveLength(0)
  })

  it('est exposé par computeGlobal avec le seuil par défaut', () => {
    const g = computeGlobal({
      comptes: [{ solde: 5000, taux: 0 }],
      // ⚠️ `bourse` était déclaré DEUX fois dans cet objet (audit, ESLint
      // no-dupe-keys) : la première version, vide, était silencieusement
      // écrasée. Le test passait mais ne testait pas ce qu'il annonçait.
      bourse: { items: [{ date: '2026-01-01', montantBrut: 10, prixAchat: 1, fraisPct: 0 }], cours: 1 },
      cryptoEth: { items: [], cours: 0 },
      cryptoBtc: { items: [], cours: 0 },
      historique: [],
      objectifs: {},
      parametres: { cibleLiquidites: 0.2, cibleBourse: 0.8 },
    })
    expect(g.seuilRebalancement).toBe(0.05)
    // Compte courant surpondéré, bourse quasi nulle vs 80 % : à renforcer
    expect(g.rebalancement.map((a) => a.key).sort()).toEqual(['bourse', 'liquidites'])
    // Aucune dépense déclarée (objectifs vides) ⇒ l'app ne peut pas calculer de
    // besoin de trésorerie : la réserve est nulle, donc tout le cash est
    // allocable. Le Conseiller le signale par un avertissement plutôt que de
    // faire semblant de savoir.
    expect(g.reserveCourant).toBe(0)
    expect(g.rebalancement.find((a) => a.key === 'liquidites').ajustement).toBeCloseTo(-5000)
  })
})

describe('computeGlobal — revenu, capacité et fonds de sécurité', () => {
  const data = {
    comptes: [{ solde: 3000, taux: 0 }],
    bourse: { items: [], cours: 0 },
    cryptoEth: { items: [], cours: 0 },
    cryptoBtc: { items: [], cours: 0 },
    historique: [
      { date: '2026-01-31', liquidites: 1000, bourse: 500, crypto: 200, trading: 0 },
      { date: '2026-02-28', liquidites: 1100, bourse: 600, crypto: 200, trading: 0 },
      { date: '2026-03-31', liquidites: 1200, bourse: 700, crypto: 300, trading: 0 },
    ],
    objectifs: { revenuMensuel: 2000, coutVieMensuel: 1400, budgetLoisirs: 200, fondsSecuriteMois: 3 },
    parametres: {},
  }
  const g = computeGlobal(data)

  it('calcule capacité d’épargne (loisirs déduits) et taux d’épargne', () => {
    expect(g.capaciteEpargne).toBe(400) // 2000 − 1400 − 200
    // ⚠️ Ces données SONT le piège : la bourse passe de 500 à 700 € et la
    // crypto de 200 à 300 € sans le moindre achat — c'est le marché, pas de
    // l'épargne. Seules les liquidités montent vraiment, de 100 €/mois.
    expect(g.epargneMoy6m).toBeCloseTo(100)
    expect(g.tauxEpargne).toBeCloseTo(100 / 2000) // 5 %, pas 12,5 %
    // La variation du patrimoine, elle, vaut bien 250 €/mois — mais c'est une
    // autre grandeur, et elle ne répond pas à « tu épargnes combien ? »
    expect(g.variationMoy6m).toBeCloseTo(250)
  })

  it('distingue « rythme non mesurable » de « rythme nul »', () => {
    // Une seule photo ⇒ aucun écart calculable. Afficher « 0 € par mois » se
    // lirait « tu n'épargnes rien », ce qui est faux : on ne sait pas encore.
    const uneSeule = computeGlobal({
      ...data,
      historique: [{ date: '2026-01-31', liquidites: 1000, bourse: 0, crypto: 0, trading: 0 }],
    })
    expect(uneSeule.moisMesures).toBe(0)
    expect(uneSeule.epargneMoy6m).toBe(0)
    expect(g.moisMesures).toBe(2) // trois photos ⇒ deux écarts
  })

  it('ne prend pas une hausse des marchés pour de l’épargne', () => {
    // Personne ne verse rien, les cours doublent : l'épargne moyenne vaut ZÉRO.
    const marcheSeul = computeGlobal({
      ...data,
      historique: [
        { date: '2026-01-31', liquidites: 1000, bourse: 1000, crypto: 0, trading: 0 },
        { date: '2026-02-28', liquidites: 1000, bourse: 1800, crypto: 0, trading: 0 },
        { date: '2026-03-31', liquidites: 1000, bourse: 2600, crypto: 0, trading: 0 },
      ],
    })
    expect(marcheSeul.epargneMoy6m).toBe(0)
    expect(marcheSeul.variationMoy6m).toBeCloseTo(800) // le patrimoine, lui, a bien grimpé
  })

  it('compte l’argent investi comme de l’épargne, pas comme une dépense', () => {
    // 300 € quittent le compte pour acheter des actions : c'est de l'épargne,
    // même si les liquidités baissent.
    const avecAchat = computeGlobal({
      ...data,
      bourse: {
        items: [{ date: '2026-03-10', montantBrut: 300, prixAchat: 1, fraisPct: 0 }],
        cours: 1,
      },
      historique: [
        { date: '2026-02-28', liquidites: 1000, bourse: 0, crypto: 0, trading: 0 },
        { date: '2026-03-31', liquidites: 800, bourse: 300, crypto: 0, trading: 0 },
      ],
    })
    // −200 de liquidités + 300 investis = 100 € réellement mis de côté
    expect(avecAchat.epargneMoy6m).toBeCloseTo(100)
  })

  it('applique automatiquement le taux officiel des livrets réglementés', () => {
    const g2 = computeGlobal({
      ...data,
      comptes: [
        { solde: 10000, taux: 0, type: 'Épargne', produit: 'livretA' }, // 1,7 % officiel
        { solde: 5000, taux: 0, type: 'Épargne', produit: 'lep' }, // 2,5 % officiel
        { solde: 1000, taux: 0.02, type: 'Épargne', produit: 'autre' }, // taux manuel conservé
      ],
    })
    const rows = g2.comptes.rows
    expect(rows[0].taux).toBeCloseTo(0.017)
    expect(rows[0].tauxAuto).toBe(true)
    expect(rows[1].taux).toBeCloseTo(0.025)
    expect(rows[2].taux).toBeCloseTo(0.02)
    expect(rows[2].tauxAuto).toBe(false)
    expect(g2.comptes.totalRendement).toBeCloseTo(10000 * 0.017 + 5000 * 0.025 + 1000 * 0.02)
  })

  it('signale un solde au-dessus du plafond du livret', () => {
    const g2 = computeGlobal({
      ...data,
      comptes: [{ solde: 25000, taux: 0, type: 'Épargne', produit: 'livretA' }], // plafond 22 950
    })
    expect(g2.comptes.rows[0].plafondDepasse).toBe(true)
  })

  it('sépare l’épargne sécurisée (livrets) des liquidités courantes', () => {
    const g2 = computeGlobal({
      ...data,
      comptes: [
        { solde: 2000, taux: 0, type: 'Courant' },
        { solde: 1000, taux: 0.03, type: 'Épargne' },
      ],
    })
    expect(g2.epargneSecurisee).toBe(1000)
    expect(g2.liquiditesCourantes).toBe(2000)
    expect(g2.liquidites).toBe(3000) // le total cash reste la référence (matelas, héros)
    // La RÉPARTITION (le donut) montre l'argent tel qu'il est, réserve comprise
    expect(g2.repartition.find((a) => a.key === 'epargne').montant).toBe(1000)
    expect(g2.repartition.find((a) => a.key === 'liquidites').montant).toBe(2000)
    // L'ALLOCATION, elle, ne compte du compte courant que l'excédent : la
    // réserve pour vivre n'est pas un choix de répartition.
    const aPlacer = g2.allocation.find((a) => a.key === 'liquidites')
    expect(aPlacer.montant).toBeCloseTo(2000 - g2.reserveCourant)
    expect(aPlacer.cible).toBe(0)
    // …ni l'argent de secours, pour la même raison : un besoin dicté par les
    // dépenses n'est pas un choix de répartition.
    expect(g2.totalAllocable).toBeCloseTo(g2.totalClasses - g2.reserveCourant - g2.matelasReserve)
    expect(g2.matelasReserve).toBe(1000) // tout le livret y passe, il en manque encore
  })

  it('mesure le matelas sur les LIVRETS, pas sur le compte courant', () => {
    // 3 000 € sur un compte courant ne protègent de rien : le matelas est à zéro
    expect(g.fondsCibleMontant).toBe(4200)
    expect(g.surplusSecurite).toBe(-4200)
    expect(g.moisCouverts).toBe(0)
  })

  it('compte les livrets comme argent de secours', () => {
    const avecLivret = computeGlobal({
      comptes: [{ solde: 3000, taux: 0, type: 'Épargne', produit: 'livretA' }],
      bourse: { items: [], cours: 0 },
      cryptoEth: { items: [], cours: 0 },
      cryptoBtc: { items: [], cours: 0 },
      historique: [],
      objectifs: { coutVieMensuel: 1400, fondsSecuriteMois: 3 },
      parametres: {},
    })
    expect(avecLivret.surplusSecurite).toBe(-1200) // 3000 sur livret − 4200 de cible
    expect(avecLivret.moisCouverts).toBeCloseTo(3000 / 1400)
  })
})

describe('computeGlobal — le mois en cours (photo partielle) est exclu des moyennes', () => {
  const moisCourant = new Date().toISOString().slice(0, 7)
  const base = {
    comptes: [{ solde: 1300, taux: 0 }],
    bourse: { items: [], cours: 0 },
    cryptoEth: { items: [], cours: 0 },
    cryptoBtc: { items: [], cours: 0 },
    objectifs: { revenuMensuel: 2000, coutVieMensuel: 1000, budgetLoisirs: 200 },
    parametres: {},
  }
  const moisClos = [
    { date: '2026-05-31', liquidites: 1000, bourse: 0, crypto: 0, trading: 0 },
    { date: '2026-06-30', liquidites: 1100, bourse: 0, crypto: 0, trading: 0 },
    { date: '2026-07-31', liquidites: 1200, bourse: 0, crypto: 0, trading: 0 },
  ]

  it('ignore le mois en cours, même incomplet, dans les moyennes', () => {
    const sans = computeGlobal({ ...base, historique: moisClos })
    // +10 € seulement à ce stade du mois en cours : ne doit RIEN changer
    const avec = computeGlobal({
      ...base,
      historique: [...moisClos, { date: `${moisCourant}-10`, liquidites: 1210, bourse: 0, crypto: 0, trading: 0 }],
    })
    expect(avec.epargneMoy6m).toBe(sans.epargneMoy6m)
    expect(avec.epargneReelleMoy3m).toBe(sans.epargneReelleMoy3m)
    expect(avec.depensesReellesMoy).toBe(sans.depensesReellesMoy)
    expect(sans.epargneMoy6m).toBe(100) // 2 deltas de +100
  })
})

describe('computeGlobal — contrôle de réalité des budgets', () => {
  it('déduit les dépenses réelles de l’historique et signale un écart', () => {
    const g = computeGlobal({
      comptes: [{ solde: 1200, taux: 0 }],
      bourse: { items: [], cours: 0 },
      cryptoEth: { items: [], cours: 0 },
      cryptoBtc: { items: [], cours: 0 },
      historique: [
        { date: '2026-05-31', liquidites: 1000, bourse: 0, crypto: 0, trading: 0 },
        { date: '2026-06-30', liquidites: 1100, bourse: 0, crypto: 0, trading: 0 },
        { date: '2026-07-31', liquidites: 1200, bourse: 0, crypto: 0, trading: 0 },
      ],
      objectifs: { revenuMensuel: 2000, coutVieMensuel: 1000, budgetLoisirs: 200 },
      parametres: {},
    })
    expect(g.epargneReelleMoy3m).toBeCloseTo(100) // +100 €/mois de cash, zéro investi
    expect(g.depensesReellesMoy).toBeCloseTo(1900) // 2000 − 100
    expect(g.loisirsReelsMoy).toBeCloseTo(900) // 1900 − 1000 d'obligatoire déclaré
    expect(g.ecartBudgets).toBeCloseTo(700) // 1900 réels vs 1200 déclarés
  })
})

describe('computeGlobal — supports personnalisés (investissements)', () => {
  const g = computeGlobal({
    comptes: [{ solde: 1000, taux: 0 }],
    bourse: { items: [{ date: '2026-01-10', montantBrut: 100, prixAchat: 10, fraisPct: 0 }], cours: 12 }, // vaut 120
    cryptoEth: { items: [], cours: 0 },
    cryptoBtc: { items: [], cours: 0 },
    investissements: [
      {
        id: 'i1', nom: 'Solana', type: 'crypto', symbole: 'SOL', cours: 200,
        items: [{ date: '2026-02-01', montantBrut: 100, prixAchat: 100, fraisPct: 0 }], // 1 SOL → vaut 200
      },
      {
        id: 'i2', nom: 'Apple', type: 'action', ticker: 'AAPL', cours: 250,
        items: [{ date: '2026-03-01', montantBrut: 500, prixAchat: 250, fraisPct: 0 }], // 2 parts → vaut 500
      },
    ],
    historique: [],
    objectifs: {},
    parametres: { seuilAlerteCrypto: 0.1 },
  })

  it('range chaque support dans la bonne poche (bourse ou crypto)', () => {
    expect(g.valBourse).toBeCloseTo(120 + 500) // ETF historique + action perso
    expect(g.valCryptoAutres).toBeCloseTo(200)
    expect(g.valCrypto).toBeCloseTo(200) // pas d'ETH/BTC ici
    expect(g.patrimoineNet).toBeCloseTo(1000 + 620 + 200)
  })

  it('compte les supports dans les totaux investis et le PnL global', () => {
    expect(g.totalInvesti).toBeCloseTo(100 + 100 + 500)
    expect(g.pnlGlobal).toBeCloseTo(20 + 100 + 0) // ETF +20, SOL +100, Apple 0
  })

  it('range toute la crypto dans une seule poche d’allocation', () => {
    const crypto = g.allocation.find((a) => a.key === 'crypto')
    expect(crypto.montant).toBeCloseTo(200) // la crypto ajoutée, seule ici
    expect(g.allocation.map((a) => a.key)).toEqual(['liquidites', 'epargne', 'bourse', 'actions', 'crypto'])
    expect(g.totalClasses).toBeCloseTo(g.patrimoineNet)
  })

  it('inclut les cryptos perso dans la part crypto', () => {
    expect(g.partCrypto).toBeCloseTo(200 / 1820)
  })

  it('reste neutre sans supports personnalisés (rétro-compat)', () => {
    const sans = computeGlobal({
      comptes: [{ solde: 1000, taux: 0 }],
      bourse: { items: [], cours: 0 },
      cryptoEth: { items: [], cours: 0 },
      cryptoBtc: { items: [], cours: 0 },
      historique: [],
      objectifs: {},
      parametres: {},
    })
    expect(sans.customs).toEqual([])
    expect(sans.valCryptoAutres).toBe(0)
    expect(sans.patrimoineNet).toBe(1000)
  })
})

describe('projections', () => {
  it('calcule le rythme mensuel sur la fenêtre (ventes/cadeaux exclus)', () => {
    const items = [
      achat('2026-07-01', 100, 10),
      achat('2026-05-01', 200, 10),
      achat('2025-01-01', 999, 10), // hors fenêtre
      { date: '2026-06-01', type: 'vente', qte: 1, prixVente: 15, fraisPct: 0 },
      { date: '2026-06-15', type: 'don', qte: 1 },
    ]
    expect(monthlyInvestRate(items, { months: 6, today: '2026-08-08' })).toBeCloseTo(50)
  })

  it('projette les mois restants', () => {
    expect(monthsToTarget(500, 1000, 100)).toBeCloseTo(5)
    expect(monthsToTarget(1000, 1000, 100)).toBe(0)
    expect(monthsToTarget(500, 1000, 0)).toBeNull()
    expect(monthsToTarget(500, 0, 100)).toBeNull()
  })
})

describe('cyclePaie — où en est-on avant la prochaine paie', () => {
  it('le jour de la paie, tout le cycle reste à vivre', () => {
    const c = cyclePaie(1, new Date(2026, 0, 1))
    expect(c.restants).toBe(31) // 1er janvier → 1er février
    expect(c.part).toBe(1)
  })

  it('décompte les jours au fil du mois', () => {
    expect(cyclePaie(1, new Date(2026, 0, 16)).restants).toBe(16)
    expect(cyclePaie(1, new Date(2026, 0, 31)).restants).toBe(1)
    expect(cyclePaie(1, new Date(2026, 0, 16)).part).toBeCloseTo(16 / 31)
  })

  it('suit le jour de paie déclaré, avant comme après', () => {
    expect(cyclePaie(25, new Date(2026, 0, 24)).restants).toBe(1) // payé demain
    expect(cyclePaie(25, new Date(2026, 0, 25)).restants).toBe(31) // payé aujourd'hui
    expect(cyclePaie(25, new Date(2026, 0, 26)).restants).toBe(30) // 25 février
  })

  it('ramène une paie au 31 sur les mois plus courts', () => {
    // Payé le 31 : en février la paie tombe le 28 — 4 jours à tenir depuis le 24
    expect(cyclePaie(31, new Date(2026, 1, 24)).restants).toBe(4)
  })

  it('se rabat sur le 1er quand le jour est absent ou aberrant', () => {
    expect(cyclePaie(0, new Date(2026, 0, 16)).restants).toBe(16)
    expect(cyclePaie(undefined, new Date(2026, 0, 16)).restants).toBe(16)
    expect(cyclePaie(99, new Date(2026, 0, 16)).restants).toBe(15) // ramené au 31 janvier
  })
})

describe('budgetJusquaPaie — ce qu’il reste à vivre', () => {
  it('donne le budget du mois au prorata des jours restants', () => {
    const b = (day) =>
      budgetJusquaPaie({ coutVie: 1200, budgetLoisirs: 300, jourPaie: 1, today: new Date(2027, 2, day) })
    expect(b(1).montant).toBeCloseTo(1500) // mois entier à vivre
    expect(b(16).montant).toBeCloseTo((1500 * 16) / 31)
    expect(b(31).montant).toBeCloseTo(1500 / 31)
    expect(b(16).budgetMois).toBe(1500)
  })

  it('vaut zéro sans budget déclaré', () => {
    expect(budgetJusquaPaie({ today: new Date(2026, 0, 16) }).montant).toBe(0)
  })
})

// Spec « Une paie reçue avant le 1er compte dans le mois suivant »
// (docs/specs/paie-du-mois-suivant.md). 5 000 € sur les comptes, dont 2 000 €
// de paie de janvier ; fin novembre : 2 900 €.
describe('Une paie reçue avant le 1er compte dans le mois suivant', () => {
  const g = (today, objectifs) =>
    computeGlobal(
      {
        comptes: [{ id: 'c', nom: 'Courant', type: 'Courant', solde: 5000 }],
        historique: [{ id: 'nov', date: '2026-11-30', liquidites: 2900, bourse: 0, crypto: 0 }],
        objectifs: { jourPaie: 1, ...objectifs },
      },
      { today }
    )
  const declaree = { paieRecueLe: '2026-12-30', paieRecueMontant: 2000 }

  it('la photo de décembre ne compte pas la paie de janvier', () => {
    expect(valeursDuMois(g(new Date(2026, 11, 30), declaree))).toMatchObject({ liquidites: 3000, paieMiseAPart: 2000 })
  })

  it('la photo de janvier compte la paie reçue fin décembre', () => {
    const photo = valeursDuMois(g(new Date(2027, 0, 1), declaree))
    expect(photo.liquidites).toBe(5000)
    expect(photo).not.toHaveProperty('paieMiseAPart')
  })

  it("l'accueil ne compte pas la paie de janvier dans décembre", () => {
    const d = g(new Date(2026, 11, 30), declaree)
    expect(d.variationMois).toBe(100)
    expect(d.epargneMoisCourant).toBe(100)
    expect(d.marcheMoisCourant).toBe(0)
    expect(d.patrimoineNet).toBe(5000)
    expect(d.liquidites).toBe(5000)
  })

  it('une paie avancée au 31 peut encore être déclarée', () => {
    const le31 = g(new Date(2026, 11, 31))
    expect(le31.paieDeclarable).toBe(true)
    expect(le31.paieMoisSuivant).toEqual({ mois: '2027-01', montant: 0 })
    const lendemain = g(new Date(2026, 11, 31), declaree)
    expect(lendemain.paieRecueLe).toBe('2026-12-30')
    expect(lendemain.paieDeclarable).toBe(false)
    expect(lendemain.paieMoisSuivant.montant).toBe(2000)
  })

  it("une paie du mois en cours n'est pas mise à part", () => {
    const d = g(new Date(2026, 11, 22), { jourPaie: 25, paieRecueLe: '2026-12-22', paieRecueMontant: 2000 })
    expect(d.paieRecueLe).toBe('2026-12-22')
    expect(d.paieMoisSuivant).toBeNull()
    expect(valeursDuMois(d).liquidites).toBe(5000)
  })

  it('une paie déclarée sans montant ne change pas la photo', () => {
    const photo = valeursDuMois(g(new Date(2026, 11, 30), { paieRecueLe: '2026-12-30' }))
    expect(photo.liquidites).toBe(5000)
    expect(photo).not.toHaveProperty('paieMiseAPart')
  })

  it('en milieu de mois, la paie qui vient ne se déclare pas', () => {
    const d = g(new Date(2026, 11, 20))
    expect(d.paieDeclarable).toBe(false)
    expect(d.paieMoisSuivant).toBeNull()
  })
})

// Spec « Une paie arrivée en avance n'est pas de l'argent à placer »
// (docs/specs/paie-en-avance.md). Budget du mois : 1 000 € d'obligatoire et
// 500 € de loisirs ; jour de paie réglé : le 1er.
describe("Une paie arrivée en avance n'est pas de l'argent à placer", () => {
  const vivre = (today, paieRecueLe) =>
    budgetJusquaPaie({ coutVie: 1000, budgetLoisirs: 500, jourPaie: 1, paieRecueLe, today })

  it("la paie reçue en avance n'est pas comptée comme de l'argent à placer", () => {
    const b = vivre(new Date(2026, 11, 30), '2026-12-30')
    expect(b.montant).toBeCloseTo(1500)
    expect(b.joursRestants).toBe(33)
    expect(b.prochainePaie).toBe('2027-02-01')
  })

  it('sans paie déclarée, la veille de la paie ne garde que la fin du mois', () => {
    const b = vivre(new Date(2026, 11, 30))
    expect(b.joursRestants).toBe(1)
    expect(b.prochainePaie).toBe('2026-12-31')
    expect(b.montant).toBeCloseTo((1500 * 1) / 30)
    expect(b.montant).toBeCloseTo(50)
  })

  it("un jour de paie férié avance la paie au jour ouvré d'avant", () => {
    const b = vivre(new Date(2026, 11, 31))
    expect(b.montant).toBeCloseTo(1500)
    expect(b.joursRestants).toBe(32)
    expect(b.prochainePaie).toBe('2027-02-01')
  })

  it('un jour de paie un dimanche avance la paie au vendredi', () => {
    const b = vivre(new Date(2027, 6, 30))
    expect(b.montant).toBeCloseTo(1500)
    expect(b.joursRestants).toBe(33)
    expect(b.prochainePaie).toBe('2027-09-01')
  })

  it("une paie déclarée le mois d'avant est ignorée", () => {
    const b = vivre(new Date(2026, 11, 30), '2026-11-30')
    expect(b).toEqual(vivre(new Date(2026, 11, 30)))
    expect(b.montant).toBeCloseTo(50)
    expect(b.joursRestants).toBe(1)
  })

  it('une paie déclarée dans le futur est ignorée', () => {
    expect(vivre(new Date(2026, 11, 28), '2026-12-30')).toEqual(vivre(new Date(2026, 11, 28)))
  })

  it('les dépenses du mois gardent le jour de paie réglé', () => {
    const g = computeGlobal(
      {
        comptes: [{ id: 'cc', nom: 'Compte courant', type: 'Courant', solde: 3000, taux: 0 }],
        historique: [],
        objectifs: { coutVieMensuel: 1000, budgetLoisirs: 500, fondsSecuriteMois: 3, jourPaie: 1, paieRecueLe: '2026-12-30' },
      },
      { today: new Date(2026, 11, 30) }
    )
    // Le bilan compte jusqu'au 01/01/2027, jour réglé, sans avance ni déclaration…
    expect(g.bilanMois.joursAvantPaie).toBe(2)
    // …quand le Conseiller, lui, compte jusqu'à la paie d'après la paie déclarée
    expect(g.joursAvantPaie).toBe(33)
  })
})

describe('splitPatrimoine — dispo / investi affiché sur l’Accueil', () => {
  // 💶 Les montants du héro sont l'ARGENT MIS (coût de ce qui est détenu) :
  // les gains latents et la valeur du jour sont portés à part (latent, valeur),
  // jamais fondus dedans. Ici : 20 000 € posés en fonds qui en valent 24 000,
  // 7 000 € posés en crypto qui en valent 6 000.
  const base = {
    liquiditesCourantes: 2000,
    epargneSecurisee: 8000,
    valFonds: 24000,
    valCrypto: 6000,
    pnlFonds: 4000,
    pnlCrypto: -1000,
    investiFonds: 20000,
    investiCrypto: 7000,
    coutFonds: 20000,
    coutCrypto: 7000,
  }

  it('sépare en deux groupes dont les parts font 100 % de l’argent posé', () => {
    const s = splitPatrimoine(base)
    // 2 000 + 8 000 de cash + 27 000 posés en placements
    expect(s.total).toBe(37000)
    expect(s.groupes.map((g) => g.key)).toEqual(['liquidites', 'investi'])
    expect(s.groupes[0].montant).toBe(10000)
    expect(s.groupes[1].montant).toBe(27000)
    expect(s.groupes[0].poids + s.groupes[1].poids).toBeCloseTo(1)
    expect(s.groupes[0].poids).toBeCloseTo(10000 / 37000)
  })

  it('dit à part les gains latents et la valeur du jour', () => {
    const investi = splitPatrimoine(base).groupes[1]
    expect(investi.montant).toBe(27000) // posé
    expect(investi.valeur).toBe(30000) // ce que ça vaut
    expect(investi.latent).toBe(3000) // l'écart, dû aux marchés
  })

  it('les cours qui bougent ne déplacent pas les proportions', () => {
    // Même argent posé, crypto qui double : la barre ne bouge pas d'un pixel.
    const calme = splitPatrimoine(base)
    const pompe = splitPatrimoine({ ...base, valCrypto: 12000 })
    expect(pompe.groupes[1].poids).toBeCloseTo(calme.groupes[1].poids, 10)
    expect(pompe.groupes[1].parts.map((p) => p.largeur)).toEqual(
      calme.groupes[1].parts.map((p) => p.largeur)
    )
    // Seul le latent a changé
    expect(pompe.groupes[1].latent).toBe(9000)
  })

  it('détaille chaque groupe et donne la performance par poche', () => {
    const s = splitPatrimoine(base)
    const [dispo, investi] = s.groupes
    expect(dispo.parts.map((p) => p.label)).toEqual(['Compte courant', 'Livrets'])
    const [bourse, crypto] = investi.parts
    expect(bourse.pnlPct).toBeCloseTo(4000 / 20000)
    expect(crypto.pnlPct).toBeCloseTo(-1000 / 7000)
    expect(investi.pnl).toBe(3000)
    // Les parts se rapportent au TOTAL posé, pas à leur groupe : sinon la
    // pastille de la barre et le pourcentage ne parleraient pas de la même chose.
    expect(bourse.poids).toBeCloseTo(20000 / 37000)
    expect(bourse.montant).toBe(20000)
    expect(bourse.valeur).toBe(24000)
  })

  // Le héro était le dernier endroit de l'app où un indice large et une seule
  // société valaient pareil : « Bourse & ETF », un seul chiffre, une seule
  // couleur. Partout ailleurs (donut, Conseiller, réglages, plan) ils sont
  // distingués depuis qu'ils ont chacun leur cible.
  it('sépare les fonds des actions en direct, avec leur performance propre', () => {
    const s = splitPatrimoine({
      ...base,
      valFonds: 18000,
      valActions: 6000,
      pnlFonds: 3000,
      pnlActions: 1000,
      investiFonds: 15000,
      investiActions: 5000,
      coutFonds: 15000,
      coutActions: 5000,
    })
    const investi = s.groupes[1]
    expect(investi.parts.map((p) => p.label)).toEqual(['ETF & fonds', 'Actions en direct', 'Crypto'])
    const actions = investi.parts[1]
    expect(actions.montant).toBe(5000) // posé
    expect(actions.valeur).toBe(6000) // ce que ça vaut
    expect(actions.pnlPct).toBeCloseTo(1000 / 5000)
    // Le total du groupe ne change pas : on détaille, on n'ajoute rien
    expect(investi.montant).toBe(27000)
    expect(investi.pnl).toBe(3000)
    expect(investi.parts.reduce((a, p) => a + p.montant, 0)).toBe(investi.montant)
  })

  it('sans action en direct, la ligne n’apparaît pas', () => {
    const investi = splitPatrimoine(base).groupes[1]
    expect(investi.parts.map((p) => p.key)).toEqual(['bourse', 'crypto'])
  })

  // Bug #1 (audit) : une ligne négative était supprimée de l'affichage alors
  // que son montant restait dans le total du groupe.
  it('garde un compte à découvert visible, et les lignes somment au groupe', () => {
    const s = splitPatrimoine({ ...base, liquiditesCourantes: -200, epargneSecurisee: 5000 })
    const dispo = s.groupes[0]
    expect(dispo.montant).toBe(4800)
    expect(dispo.parts.map((p) => p.montant)).toEqual([-200, 5000])
    expect(dispo.parts.reduce((a, p) => a + p.montant, 0)).toBe(dispo.montant)
  })

  // Bug #2 (audit) : tout le cash négatif faisait disparaître le groupe entier,
  // et le total annonçait plus d'argent qu'il n'y en avait.
  it('ne perd pas un groupe entièrement négatif', () => {
    const s = splitPatrimoine({
      liquiditesCourantes: -300,
      epargneSecurisee: 0,
      valFonds: 1000,
      coutFonds: 1000,
      valCrypto: 0,
    })
    expect(s.total).toBe(700)
    expect(s.groupes.map((g) => g.key)).toEqual(['liquidites', 'investi'])
  })

  it('ne produit jamais une largeur de barre négative ou supérieure à 100 %', () => {
    const s = splitPatrimoine({ ...base, liquiditesCourantes: -200, epargneSecurisee: 5000 })
    for (const g of s.groupes)
      for (const p of g.parts) {
        expect(p.largeur).toBeGreaterThanOrEqual(0)
        expect(p.largeur).toBeLessThanOrEqual(1)
      }
    // La somme des largeurs d'un groupe fait exactement 100 % de la pilule
    expect(s.groupes[0].parts.reduce((a, p) => a + p.largeur, 0)).toBeCloseTo(1)
  })

  it('masque une poche vide plutôt que d’afficher une ligne à 0 €', () => {
    // Vide = ni argent posé NI valeur : une poche soldée à 0 € posé mais qui
    // vaut encore quelque chose resterait visible, et inversement.
    const s = splitPatrimoine({ ...base, valCrypto: 0, coutCrypto: 0, epargneSecurisee: 0 })
    expect(s.groupes[0].parts.map((p) => p.key)).toEqual(['liquidites'])
    expect(s.groupes[1].parts.map((p) => p.key)).toEqual(['bourse'])
  })

  it('ne garde aucun groupe quand rien n’est renseigné', () => {
    expect(splitPatrimoine().groupes).toEqual([])
    expect(splitPatrimoine().total).toBe(0)
  })

  it('n’affiche « investi » que s’il y a vraiment quelque chose de placé', () => {
    const s = splitPatrimoine({ liquiditesCourantes: 1500 })
    expect(s.groupes.map((g) => g.key)).toEqual(['liquidites'])
    expect(s.groupes[0].poids).toBe(1)
  })

  it('un découvert ne gonfle pas la part des autres poches ni ne casse la barre', () => {
    const s = splitPatrimoine({ liquiditesCourantes: -300, epargneSecurisee: 1000, valFonds: 1000 })
    // Le groupe dispo vaut 700 € et le DIT : la ligne négative reste affichée.
    // Masquer le découvert donnait « Disponible 700 € » sous une seule ligne
    // « Livrets 1 000 € » — le lecteur ne pouvait que conclure à une erreur.
    // La barre, elle, ne se dessine pas à l'envers : c'est `largeur` qui la
    // pilote, et elle vaut 0 pour un montant négatif.
    expect(s.groupes[0].montant).toBe(700)
    expect(s.groupes[0].parts.map((p) => p.key)).toEqual(['liquidites', 'epargne'])
    expect(s.groupes[0].parts.reduce((a, p) => a + p.montant, 0)).toBe(700)
    expect(s.groupes[0].parts[0].largeur).toBe(0)
    s.groupes.forEach((g) => expect(g.poids).toBeGreaterThanOrEqual(0))
    expect(s.groupes[0].poids + s.groupes[1].poids).toBeCloseTo(1)
  })

  it('remonte l’argent promis avec les liquidités', () => {
    const s = splitPatrimoine({ ...base, promis: 1200 })
    expect(s.groupes[0].promis).toBe(1200)
    expect(s.groupes[1].promis).toBeUndefined()
  })

  it('computeGlobal expose le split, cohérent avec le patrimoine net', () => {
    const g = computeGlobal({
      comptes: [
        { nom: 'Courant', type: 'Courant', solde: 2000 },
        { nom: 'Livret A', type: 'Épargne', solde: 8000 },
      ],
      bourse: { items: [achat('2025-01-10', 1000, 100)], cours: 150 },
    })
    // Les montants du héro sont l'argent posé : posé + latent = patrimoine net
    const somme = g.split.groupes.reduce((s, x) => s + x.montant, 0)
    expect(somme + g.split.groupes[1].latent).toBeCloseTo(g.patrimoineNet)
    expect(g.split.groupes[1].parts[0].valeur).toBeCloseTo(g.valFonds)
    expect(g.split.groupes[1].parts[0].montant).toBeCloseTo(g.valFonds - g.split.groupes[1].latent)
  })
})

describe('objectifCrypto — une seule cible crypto, sans perdre les anciennes', () => {
  it('additionne les vieilles cibles ETH + BTC tant que la nouvelle est vide', () => {
    expect(objectifCrypto({ cryptoEth: 3000, cryptoBtc: 2000 })).toBe(5000)
  })

  it('la cible unique fait foi dès qu’elle est réglée', () => {
    expect(objectifCrypto({ crypto: 4000, cryptoEth: 3000, cryptoBtc: 2000 })).toBe(4000)
  })

  it('vaut zéro quand rien n’a jamais été saisi', () => {
    expect(objectifCrypto()).toBe(0)
    expect(objectifCrypto({})).toBe(0)
  })
})

describe('planPourEcheance — « combien par mois pour y être à la date voulue »', () => {
  const today = new Date(2026, 0, 15) // 15 janvier 2026

  it('traduit une cible datée en euros par mois', () => {
    const p = planPourEcheance({ actuel: 8000, cible: 20000, echeance: '2027-01', rythme: 800, today })
    expect(p.moisRestants).toBe(12) // l'écart affiché : « dans 12 mois »
    expect(p.manque).toBe(12000)
    // …mais 13 versements possibles : celui de ce mois-ci compte, comme dans
    // « De côté » (misesDeCote.moisRestants). Diviser par 12 réclamait 1 000 €
    // là où 923,08 € suffisent — et contredisait l'autre écran.
    expect(p.versements).toBe(13)
    expect(p.requis).toBeCloseTo(12000 / 13)
    expect(p.ecart).toBeCloseTo(12000 / 13 - 800)
    expect(p.tenable).toBe(false)
  })

  it('dit que c’est tenable quand le rythme suffit', () => {
    const p = planPourEcheance({ actuel: 8000, cible: 20000, echeance: '2027-01', rythme: 1200, today })
    expect(p.tenable).toBe(true)
    expect(p.ecart).toBeLessThan(0)
  })

  it('le mois de l’échéance compte pour entier — jamais de division par zéro', () => {
    const p = planPourEcheance({ actuel: 900, cible: 1000, echeance: '2026-01', rythme: 50, today })
    expect(p.moisRestants).toBe(0)
    expect(p.requis).toBe(100) // tout est dû ce mois-ci
    expect(Number.isFinite(p.requis)).toBe(true)
  })

  it('signale une échéance dépassée sans étaler le manque', () => {
    const p = planPourEcheance({ actuel: 500, cible: 1000, echeance: '2025-10', rythme: 100, today })
    expect(p.enRetard).toBe(true)
    expect(p.moisRestants).toBe(-3)
    expect(p.requis).toBe(500)
    expect(p.tenable).toBe(false)
  })

  it('une cible déjà atteinte l’emporte sur la date', () => {
    const p = planPourEcheance({ actuel: 25000, cible: 20000, echeance: '2025-10', rythme: 0, today })
    expect(p.atteint).toBe(true)
    expect(p.enRetard).toBeUndefined()
    expect(p.manque).toBe(0)
  })

  it('ne dit rien sans cible ou sans date valable', () => {
    expect(planPourEcheance({ actuel: 0, cible: 0, echeance: '2027-01', today })).toBeNull()
    expect(planPourEcheance({ actuel: 0, cible: 1000, echeance: '', today })).toBeNull()
    expect(planPourEcheance({ actuel: 0, cible: 1000, echeance: '2027', today })).toBeNull()
    expect(planPourEcheance()).toBeNull()
  })
})

describe('revenuMoyen — salaire fixe + primes lissées', () => {
  it('lisse les primes sur douze mois', () => {
    // Prime trimestrielle de 900 € = 3 600 €/an = 300 €/mois
    expect(revenuMoyen({ revenuMensuel: 2400, primesAnnuelles: 3600 })).toBe(2700)
  })

  it('ne change rien pour un salaire fixe seul', () => {
    expect(revenuMoyen({ revenuMensuel: 2400 })).toBe(2400)
    expect(revenuMoyen({ revenuMensuel: 2400, primesAnnuelles: 0 })).toBe(2400)
    expect(revenuMoyen({})).toBe(0)
    expect(revenuMoyen()).toBe(0)
  })

  it('nourrit la capacité d’épargne et le taux d’épargne', () => {
    const b = computeBudget({
      revenuMensuel: 2000,
      primesAnnuelles: 2400, // +200 €/mois
      coutVieMensuel: 1400,
      budgetLoisirs: 200,
    })
    expect(b.revenu).toBe(2200)
    expect(b.capacite).toBe(600) // 2200 − 1400 − 200, et non 400
  })

  it('computeGlobal retient le revenu lissé', () => {
    const g = computeGlobal({
      objectifs: { revenuMensuel: 2000, primesAnnuelles: 1200, coutVieMensuel: 1000 },
      historique: [
        { date: '2026-01-31', liquidites: 1000, bourse: 0, crypto: 0, trading: 0 },
        { date: '2026-02-28', liquidites: 1100, bourse: 0, crypto: 0, trading: 0 },
      ],
    })
    expect(g.revenuMensuel).toBe(2100)
    expect(g.tauxEpargne).toBeCloseTo(100 / 2100)
  })
})

describe('audit — cohérence entre écrans et cas du découvert', () => {
  // Bug #4 : le donut masque les poches négatives, mais les pourcentages
  // restaient calculés sur un total amputé du découvert ⇒ légende à 103 %.
  it('donne une répartition dont les parts affichées font 100 %', () => {
    const g = computeGlobal(
      {
        comptes: [
          { id: 'c1', nom: 'Courant', type: 'Courant', solde: -150 },
          { id: 'c2', nom: 'Livret', type: 'Épargne', produit: 'livretA', solde: 4000 },
        ],
        bourse: { items: [{ date: '2026-01-01', montantBrut: 1000, prixAchat: 100, fraisPct: 0 }], cours: 120 },
        cryptoEth: { items: [], cours: 0 },
        cryptoBtc: { items: [], cours: 0 },
        historique: [],
        objectifs: { coutVieMensuel: 1000, budgetLoisirs: 200, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: {},
      },
      { today: new Date(2026, 7, 15) }
    )
    const visibles = g.repartition.filter((p) => p.montant > 0)
    expect(visibles.reduce((s, p) => s + p.poids, 0)).toBeCloseTo(1)
    // La poche à découvert reste listée, avec son vrai montant
    const courant = g.repartition.find((p) => p.key === 'liquidites')
    expect(courant.montant).toBe(-150)
    expect(courant.poids).toBe(0)
    // Le patrimoine, lui, tient compte du découvert…
    expect(g.patrimoineNet).toBe(5050)
    // …et le héro compte en argent posé : net − 200 € de gains latents
    expect(g.split.total).toBe(g.patrimoineNet - g.split.groupes[1].latent)
    expect(g.split.groupes[1].latent).toBe(200)
  })
})

describe('audit — cours indisponible : ne jamais présenter un faux chiffre', () => {
  it('signale un support détenu sans cours connu', () => {
    const a = aggregatePurchases([{ date: '2026-01-01', montantBrut: 500, prixAchat: 100, fraisPct: 0 }], 0)
    expect(a.coursInconnu).toBe(true)
    expect(a.qte).toBe(5)
    expect(a.investiBrut).toBe(500)
  })

  it('ne le signale pas quand le cours est connu, ni sans position', () => {
    expect(aggregatePurchases([{ date: '2026-01-01', montantBrut: 500, prixAchat: 100, fraisPct: 0 }], 120).coursInconnu).toBe(false)
    expect(aggregatePurchases([], 0).coursInconnu).toBe(false)
  })
})

describe('audit B-03 — une échéance, une seule mensualité', () => {
  // Les deux écrans répondent à la même question et doivent donner le même
  // chiffre : « De côté » pour une facture, « Objectifs » pour une cible datée.
  it('Objectifs et De côté comptent les versements pareil', () => {
    const today = new Date(2026, 7, 15) // 15 août 2026
    const versementsDeCote = moisRestants('2027-03', '2026-08-15') // 8 (août → mars inclus)
    const p = planPourEcheance({ actuel: 0, cible: 3000, echeance: '2027-03', rythme: 0, today })
    expect(p.versements).toBe(versementsDeCote)
    expect(p.requis).toBeCloseTo(3000 / versementsDeCote) // 375 €, des deux côtés
  })

  it('reste juste sur les bords : ce mois-ci, le mois prochain, le mois passé', () => {
    const today = new Date(2026, 7, 15)
    const ceMois = planPourEcheance({ actuel: 0, cible: 900, echeance: '2026-08', rythme: 0, today })
    expect(ceMois.versements).toBe(1)
    expect(ceMois.requis).toBe(900) // tout est dû ce mois-ci, jamais de division par zéro

    const moisProchain = planPourEcheance({ actuel: 0, cible: 900, echeance: '2026-09', rythme: 0, today })
    expect(moisProchain.versements).toBe(2)
    expect(moisProchain.requis).toBe(450)

    const passe = planPourEcheance({ actuel: 100, cible: 900, echeance: '2026-06', rythme: 0, today })
    expect(passe.enRetard).toBe(true)
    expect(passe.requis).toBe(800) // dû tout de suite, pas étalé
  })

  it('computeGlobal transmet sa date au plan des mises de côté', () => {
    // Le 15 août 2026, une facture de mars 2027 a 8 mensualités devant elle,
    // quel que soit le jour où le test tourne.
    const g = computeGlobal(
      { projets: [{ id: 'f', nom: 'Impôts', montantCible: 800, montantActuel: 0, imposee: true, dateCible: '2027-03' }] },
      { today: new Date(2026, 7, 15) }
    )
    expect(g.misesDeCote.imposees[0].moisAvantEcheance).toBe(8)
    expect(g.misesDeCote.mensualiteImposee).toBe(100)
  })
})

// 🎯 Une action en direct n'est pas un fonds. 3 000 € de MSCI World et 3 000 €
// d'une seule société étaient le même chiffre pour l'app : même poche, même
// cible, même alerte — alors que détenir 1 600 entreprises et en détenir une
// n'a rien à voir.
describe('computeGlobal — actions en direct, poche à part', () => {
  const base = (investissements, parametres = {}) => ({
    comptes: [{ id: 'c', type: 'Courant', solde: 1000 }],
    investissements,
    parametres: { cibleBourse: 0.5, ...parametres },
  })
  const support = (id, type, valeur) => ({
    id,
    nom: id,
    type,
    ticker: id.toUpperCase(),
    cours: valeur,
    items: [{ id: 'a', date: '2026-01-01', montantBrut: valeur, prixAchat: valeur, fraisPct: 0, qte: 1 }],
  })

  it('sépare les actions des fonds', () => {
    const g = computeGlobal(base([support('ionq', 'action', 500), support('world', 'etf', 2000)]))
    expect(g.allocation.find((a) => a.key === 'actions').montant).toBeCloseTo(500)
    expect(g.allocation.find((a) => a.key === 'bourse').montant).toBeCloseTo(2000)
    // Le total bourse ne bouge pas : c'est une répartition, pas une addition
    expect(g.valBourse).toBeCloseTo(2500)
  })

  it('la poche « actions » reste invisible sans action en direct', () => {
    const g = computeGlobal(base([support('world', 'etf', 2000)]))
    expect(g.allocationVisible.map((a) => a.key)).not.toContain('actions')
  })

  // 🔬 L'app COMPTE, elle ne juge plus. Il y avait ici une règle de
  // concentration qui signalait « cette ligne pèse trop lourd ». Décider qu'une
  // part est excessive n'appartient pas à l'app : viser 45 % de crypto et en
  // mettre 43 sur ETH est un choix, pas une erreur.
  it('détaille chaque ligne détenue, sans en signaler aucune', () => {
    const g = computeGlobal(base([support('ionq', 'action', 2200), support('world', 'etf', 1500)]))
    const ionq = g.details.find((d) => d.nom === 'ionq')
    // Part rapportée au patrimoine ENTIER : c'est la base du donut, dont le
    // mode détail doit faire le tour exactement comme le mode poches.
    expect(ionq.poids).toBeCloseTo(2200 / g.totalClasses, 6)
    expect(ionq.poidsPoche).toBeCloseTo(1, 6) // seule ligne de sa poche
    // Aucun verdict n'est rendu, à aucun poids
    expect(g.concentration).toBeUndefined()
    expect(g.alerteCrypto).toBeUndefined()
    expect(g.seuilConcentration).toBeUndefined()
  })

  it('les fonds figurent au détail comme les autres', () => {
    // L'ancienne règle les excluait (un ETF est déjà mille entreprises) ; le
    // détail, lui, montre TOUT ce qui est détenu — c'est une photo, pas un juge.
    const g = computeGlobal(base([support('ionq', 'action', 2200), support('world', 'etf', 1500)]))
    expect(g.details.map((d) => d.nom).sort()).toContain('world')
  })
})

// 🎯 L'argent déjà promis dort sur un LIVRET, pas sur le compte courant : c'est
// là que tout le monde met celui d'un projet ou d'une facture à venir. Ne le
// déduire que du courant laissait l'Accueil proposer de placer les 5 000 € de
// la voiture, pendant que le Conseiller refusait d'y toucher.
describe('l’argent déjà promis n’est pas non plus à répartir', () => {
  const pocket = (v) => ({ items: [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }], cours: 1 })
  const monde = (projets = []) =>
    computeGlobal(
      {
        comptes: [
          { solde: 9500, taux: 0.03, type: 'Épargne', produit: 'livretA' },
          { solde: 1500, taux: 0, type: 'Courant' },
        ],
        bourse: pocket(30000),
        projets,
        objectifs: { coutVieMensuel: 1500, budgetLoisirs: 300, fondsSecuriteMois: 3, jourPaie: 1, epargneMensuelle: 500 },
        // 0 % au-delà du secours : « le but du livret, c'est le secours »
        parametres: { cibleEpargne: 0, cibleBourse: 1, seuilRebalancement: 0.05, seuilAlerteCrypto: 0.5 },
      },
      { today: new Date(2027, 2, 15) }
    )
  const voiture = [{ id: 'p1', nom: 'Voiture', montantCible: 5000, montantActuel: 5000, dateCible: '2027-06' }]

  it('sans promesse, le surplus des livrets est bien redéployable', () => {
    const g = monde()
    // 9 500 − 4 500 de secours = 5 000 € libres, et une cible à 0 %
    expect(g.livretsAuDela).toBe(5000)
    expect(g.rebalancement.find((r) => r.key === 'epargne').action).toBe('redeployer')
  })

  it('l’argent d’un projet posé sur le livret n’est plus proposé au placement', () => {
    const g = monde(voiture)
    expect(g.misesDeCote.reserve).toBe(5000)
    // La promesse se sert d'abord sur l'excédent du courant (~513 €), puis sur
    // le livret pour les ~4 487 € restants. Ce qui reste vraiment libre, c'est
    // donc ~513 € — et pas les 5 000 € qu'affichait l'Accueil.
    const libre = g.allocation.find((a) => a.key === 'liquidites').montant + g.livretsAuDela
    expect(libre).toBeCloseTo(9500 - 4500 + 1500 - g.reserveCourant - 5000, 2)
    expect(libre).toBeLessThan(600)
    expect(g.rebalancement.find((r) => r.key === 'epargne')).toBeUndefined()
  })

  it('l’Accueil ne propose jamais de placer plus que le Conseiller n’en trouve', () => {
    // Les deux écrans ne font pas le même travail — l'Accueil ne signale que
    // les écarts au-delà du seuil, le Conseiller planifie chaque euro — mais
    // ils regardent le même argent. L'Accueil ne peut donc pas proposer de
    // redéployer une somme que le Conseiller sait promise ailleurs.
    const g = monde(voiture)
    const a = buildAdvice(g)
    const aRedeployer = g.rebalancement
      .filter((r) => r.action === 'redeployer')
      .reduce((s, r) => s + Math.abs(r.ajustement), 0)
    expect(aRedeployer).toBeLessThanOrEqual(a.aDeployer + 0.01)
  })
})

// 💶 DEUX LECTURES, JAMAIS MÉLANGÉES. « Investi » = le prix payé pour ce qu'on
// détient encore ; « valeur » = ce que le marché en a fait. L'allocation
// portait la seule valeur du jour : impossible de voir « où j'ai mis mon
// argent » sans que les gains latents ne s'invitent dans les pourcentages.
describe('allocation — la lecture « investi », sans les gains latents', () => {
  // 2 000 € payés d'ETH qui en valent 2 600, 3 000 € payés d'ETF restés à 3 000.
  const pocket = (paye, cours) => ({
    items: [{ date: '2026-01-01', montantBrut: paye, prixAchat: 1, fraisPct: 0 }],
    cours,
  })
  const g = () =>
    computeGlobal(
      {
        comptes: [{ solde: 5000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(3000, 1),
        cryptoEth: pocket(2000, 1.3),
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0.2, cibleBourse: 0.5, cibleCrypto: 0.3 },
      },
      { today: new Date(2026, 0, 15) }
    )

  it('chaque poche porte les deux montants, et valeur = investi + latent', () => {
    const crypto = g().allocation.find((a) => a.key === 'crypto')
    expect(crypto.investi).toBe(2000)
    expect(crypto.montant).toBeCloseTo(2600, 2)
    const bourse = g().allocation.find((a) => a.key === 'bourse')
    expect(bourse.investi).toBe(3000)
    expect(bourse.montant).toBeCloseTo(3000, 2)
  })

  it('les poids « investi » se calculent sur la base investie, pas sur la valeur', () => {
    const r = g()
    const crypto = r.allocation.find((a) => a.key === 'crypto')
    // Base investie : livrets au-delà du secours 2 000 + fonds 3 000 + ETH 2 000
    expect(r.totalAllocableInvesti).toBeCloseTo(7000, 2)
    expect(crypto.poidsInvesti).toBeCloseTo(2000 / 7000, 6)
    // …différent du poids en valeur (2 600 / 7 600)
    expect(crypto.poids).toBeCloseTo(2600 / 7600, 6)
  })

  it('le cash n’a pas de gains latents : son investi EST son montant', () => {
    const ep = g().allocation.find((a) => a.key === 'epargne')
    expect(ep.investi).toBe(ep.montant)
  })

  it('la somme des poids fait 1 dans les deux lectures', () => {
    const r = g()
    expect(r.allocation.reduce((s, a) => s + a.poids, 0)).toBeCloseTo(1, 6)
    expect(r.allocation.reduce((s, a) => s + a.poidsInvesti, 0)).toBeCloseTo(1, 6)
  })

  it('le détail ligne par ligne porte aussi les deux chiffres', () => {
    const eth = g().details.find((d) => d.id === 'sec:eth')
    expect(eth.montant).toBeCloseTo(2600, 2)
    expect(eth.investi).toBe(2000)
  })
})

// Même lecture, portée jusqu'au donut « Répartition du patrimoine » — les
// CINQ poches réelles (compte courant compris), pas seulement les trois
// allouables. Le cash s'y répartit aussi, à l'identique dans les deux modes.
describe('répartition (donut) — la même lecture « investi »', () => {
  const pocket = (paye, cours) => ({
    items: [{ date: '2026-01-01', montantBrut: paye, prixAchat: 1, fraisPct: 0 }],
    cours,
  })
  const g = () =>
    computeGlobal(
      {
        comptes: [{ solde: 5000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(3000, 1),
        cryptoEth: pocket(2000, 1.3),
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0.2, cibleBourse: 0.5, cibleCrypto: 0.3 },
      },
      { today: new Date(2026, 0, 15) }
    )

  it('chaque poche du donut porte montant ET montantInvesti', () => {
    const crypto = g().repartition.find((p) => p.key === 'crypto')
    expect(crypto.montantInvesti).toBe(2000)
    expect(crypto.montant).toBeCloseTo(2600, 2)
  })

  it("une hausse de cours grossit la poche en valeur, jamais en investi", () => {
    // Même fixture, ETH à 1.3 : ce qui compte est que poidsInvesti ne bouge
    // pas quand on compare à un cours resté à 1 (aucun latent).
    const plat = computeGlobal(
      {
        comptes: [{ solde: 5000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(3000, 1),
        cryptoEth: pocket(2000, 1), // pas de gain latent ici
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0.2, cibleBourse: 0.5, cibleCrypto: 0.3 },
      },
      { today: new Date(2026, 0, 15) }
    )
    const cryptoMontee = g().repartition.find((p) => p.key === 'crypto')
    const cryptoPlate = plat.repartition.find((p) => p.key === 'crypto')
    expect(cryptoMontee.poidsInvesti).toBeCloseTo(cryptoPlate.poidsInvesti, 6)
    expect(cryptoMontee.poids).toBeGreaterThan(cryptoPlate.poids)
  })

  it('le cash porte le même montant dans les deux lectures', () => {
    const liquidites = g().repartition.find((p) => p.key === 'liquidites')
    const epargne = g().repartition.find((p) => p.key === 'epargne')
    expect(liquidites.montantInvesti).toBe(liquidites.montant)
    expect(epargne.montantInvesti).toBe(epargne.montant)
  })

  it('la somme des poids fait 1 dans les deux lectures', () => {
    const r = g()
    expect(r.repartition.reduce((s, p) => s + p.poids, 0)).toBeCloseTo(1, 6)
    expect(r.repartition.reduce((s, p) => s + p.poidsInvesti, 0)).toBeCloseTo(1, 6)
  })

  it('le détail ligne par ligne porte un poids global investi, distinct du poids « poche »', () => {
    const eth = g().details.find((d) => d.id === 'sec:eth')
    // Base investie du donut ENTIER : 5000 (livret) + 3000 (fonds) + 2000 (ETH) = 10000
    expect(eth.poidsInvesti).toBeCloseTo(2000 / 10000, 6)
    // …différent de sa part DANS la seule poche crypto (ici 100 %, ETH seul)
    expect(eth.poidsPocheInvesti).toBeCloseTo(1, 6)
  })

  // 🐛 Piège trouvé en vérifiant à l'écran : deux « investi » coexistent dans ce
  // fichier — investiFonds (basé sur investiNet, sert au % de rendement du
  // héro) et coutFonds (basé sur coutDetenu, sert à CETTE lecture). Le donut
  // avait d'abord pris le premier par erreur : silencieux sur un fixture sans
  // vente, où les deux se valent, mais faux dès qu'une vente les sépare.
  it('la poche du donut vaut exactement celle de l’allocation : même prix payé', () => {
    const r = computeGlobal(
      {
        comptes: [{ solde: 5000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        // Achat de 10 parts à 100 €, vente de 4 à 140 € : le coût des parts
        // vendues sort de « investi », investiNet (lui) ne bouge pas pareil.
        bourse: {
          items: [
            { date: '2026-01-01', montantBrut: 1000, prixAchat: 100, fraisPct: 0 },
            { date: '2026-02-01', type: 'vente', qte: 4, prixVente: 140, fraisPct: 0 },
          ],
          cours: 150,
        },
        cryptoEth: pocket(2000, 1.3),
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0.2, cibleBourse: 0.5, cibleCrypto: 0.3 },
      },
      { today: new Date(2026, 2, 1) }
    )
    const donut = r.repartition.find((p) => p.key === 'bourse')
    const cible = r.allocation.find((a) => a.key === 'bourse')
    expect(donut.montantInvesti).toBeCloseTo(cible.investi, 6)
    expect(donut.montantInvesti).toBeCloseTo(600, 2) // 6 parts restantes × 100 € payés
  })
})

// Une vente ne doit pas ressusciter dans « investi » : le coût des unités
// vendues sort de la base, seul reste le prix payé pour ce qu'on détient ENCORE.
describe('coutDetenu — le prix payé pour ce qui reste', () => {
  it('après une vente partielle, seul le coût des unités restantes compte', () => {
    const agg = aggregatePurchases(
      [
        { date: '2026-01-01', montantBrut: 1000, prixAchat: 10, fraisPct: 0 }, // 100 unités à 10
        { date: '2026-02-01', qte: 40, prixVente: 15, type: 'vente', fraisPct: 0 },
      ],
      12
    )
    expect(agg.coutDetenu).toBeCloseTo(600, 2) // 60 unités × 10 € payés
    expect(agg.valeur).toBeCloseTo(720, 2) // 60 × 12
    expect(agg.valeur - agg.coutDetenu).toBeCloseTo(agg.pnlLatent, 2)
  })
})

// 🤫 Pas de règle, pas de rappel à la règle : tant qu'aucune cible n'est
// réglée, chaque poche « dépasserait » un zéro que personne n'a choisi, et
// l'écran disait « ne plus renforcer » sur tout à un compte tout neuf.
describe('rééquilibrage muet tant qu’aucune cible n’est réglée', () => {
  const pocket = (v) => ({ items: [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }], cours: 1 })
  const monde = (parametres) =>
    computeGlobal(
      {
        comptes: [{ solde: 5000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(3000),
        cryptoEth: pocket(1000),
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres,
      },
      { today: new Date(2026, 0, 15) }
    )

  it('aucune cible → aucune suggestion, quel que soit le poids des poches', () => {
    const g = monde({})
    expect(g.sommeCibles).toBe(0)
    expect(g.rebalancement).toEqual([])
  })

  it('dès qu’une cible existe, les suggestions reviennent', () => {
    const g = monde({ cibleBourse: 0.8, cibleCrypto: 0.2, seuilRebalancement: 0.05 })
    expect(g.sommeCibles).toBeGreaterThan(0)
    expect(g.rebalancement.length).toBeGreaterThan(0)
  })
})

// 📈 « Ça a bougé comment ? » — la variation du mois en cours, face au dernier
// mois clos, avec la décomposition de l'Historique : argent frais vs marché.
describe('variation du mois en cours', () => {
  const pocket = (v, cours = 1) => ({ items: [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }], cours })
  const monde = ({ cours = 1, historique = [] }) =>
    computeGlobal(
      {
        comptes: [{ solde: 5000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(3000, cours),
        historique,
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: {},
      },
      { today: new Date(2026, 1, 15) } // 15 février
    )

  it('sans mois clos, pas de comparaison — on ne compare pas à du vide', () => {
    expect(monde({}).variationMois).toBeNull()
  })

  it('compare le patrimoine du jour au dernier mois clos', () => {
    // Fin janvier : 5 000 de cash + 3 000 investis = 8 000. Aujourd'hui les
    // cours ont pris 10 % : patrimoine 8 300, variation +300, tout de marché.
    const g = monde({
      cours: 1.1,
      historique: [{ id: 'h1', date: '2026-01-31', liquidites: 5000, bourse: 3000, crypto: 0, trading: 0 }],
    })
    expect(g.variationMois).toBeCloseTo(300, 2)
    expect(g.epargneMoisCourant).toBeCloseTo(0, 2)
    expect(g.marcheMoisCourant).toBeCloseTo(300, 2)
  })

  it('sépare l’argent frais de l’effet des cours', () => {
    // Même chose, mais le mois dernier le livret n'avait que 4 500 € : les
    // 500 € arrivés depuis sont de l'épargne, pas du marché.
    const g = monde({
      cours: 1.1,
      historique: [{ id: 'h1', date: '2026-01-31', liquidites: 4500, bourse: 3000, crypto: 0, trading: 0 }],
    })
    expect(g.variationMois).toBeCloseTo(800, 2)
    expect(g.epargneMoisCourant).toBeCloseTo(500, 2)
    expect(g.marcheMoisCourant).toBeCloseTo(300, 2)
  })
})

// Le héro marque désormais TOUTES les réserves du cash, pas seulement le promis.
describe('splitPatrimoine — secours et « vraiment libre »', () => {
  it('porte le secours et le solde libre sur le groupe cash', () => {
    const s = splitPatrimoine({
      liquiditesCourantes: 2000,
      epargneSecurisee: 8000,
      valFonds: 1000,
      coutFonds: 1000,
      promis: 1500,
      secours: 4500,
      libre: 3200,
    })
    const dispo = s.groupes[0]
    expect(dispo.promis).toBe(1500)
    expect(dispo.secours).toBe(4500)
    expect(dispo.libre).toBe(3200)
    // …et rien de tout ça sur le groupe investi
    expect(s.groupes[1].secours).toBeUndefined()
  })
})

// 💹 Le carnet de trading : COMPTÉ, HORS PILOTAGE. Sa balance est de l'argent
// réel — l'exclure mentirait sur le total — mais ni les cibles ni le
// Conseiller n'y touchent.
describe('trading — compté dans le patrimoine, hors pilotage', () => {
  const pocket = (v) => ({ items: [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }], cours: 1 })
  const monde = (trading) =>
    computeGlobal(
      {
        comptes: [{ solde: 5000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(3000),
        trading,
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0.2, cibleBourse: 0.8 },
      },
      { today: new Date(2026, 0, 15) }
    )
  const carnet = {
    mouvements: [{ id: 'm1', date: '2026-01-02', montant: 500, type: 'depot' }],
    resultats: [{ id: 'r1', date: '2026-01-05', montant: 100 }],
  }

  it('la balance entre dans le patrimoine net', () => {
    expect(monde(carnet).patrimoineNet - monde(undefined).patrimoineNet).toBeCloseTo(600, 2)
  })

  it('sa propre ligne dans la répartition : balance en valeur, posé en investi', () => {
    const r = monde(carnet).repartition.find((p) => p.key === 'trading')
    expect(r.montant).toBe(600)
    expect(r.montantInvesti).toBe(500) // les 100 € d'écart sont les gains réalisés
  })

  it('mais AUCUNE place dans le pilotage : ni allocation, ni rééquilibrage', () => {
    const g = monde(carnet)
    expect(g.allocation.some((a) => a.key === 'trading')).toBe(false)
    expect(g.rebalancement.some((a) => a.key === 'trading')).toBe(false)
    // La base des cibles ne bouge pas d'un euro
    expect(g.totalAllocable).toBeCloseTo(monde(undefined).totalAllocable, 2)
  })

  it('le héro a son groupe : la BALANCE en montant, l’origine en détail', () => {
    // La balance et pas le « posé net » : celui-ci devient négatif dès qu'on
    // retire plus qu'on n'a déposé — c'est-à-dire quand on retire ses gains —
    // et « −150 € » en tête de groupe se lisait comme une perte alors que
    // c'est une victoire. Vu en vrai sur l'écran de l'utilisateur.
    const gr = monde(carnet).split.groupes.find((x) => x.key === 'trading')
    expect(gr.montant).toBe(600) // la balance : de l'argent réel, gains réalisés compris
    expect(gr.depose).toBe(500)
    expect(gr.retire).toBe(0)
    expect(gr.realise).toBe(100)
    // Vérifiable sur la carte : déposé − retiré + réalisé = balance
    expect(gr.depose - gr.retire + gr.realise).toBe(gr.montant)
  })

  it('retirer plus que déposé n’affiche jamais un montant négatif trompeur', () => {
    // Le cas réel : aucun dépôt enregistré, 150 € retirés, 704 € de gains.
    const g = monde({
      mouvements: [{ id: 'm1', date: '2026-01-02', montant: 150, type: 'retrait' }],
      resultats: [{ id: 'r1', date: '2026-01-05', montant: 704 }],
    })
    const gr = g.split.groupes.find((x) => x.key === 'trading')
    expect(gr.montant).toBe(554) // la balance, pas « −150 »
    expect(gr.depose).toBe(0)
    expect(gr.retire).toBe(150)
    expect(gr.realise).toBe(704)
    // …et sa part de la barre n'est plus écrasée à zéro
    expect(gr.poids).toBeGreaterThan(0)
  })

  it('sans carnet, rien n’apparaît nulle part', () => {
    const g = monde(undefined)
    expect(g.split.groupes.some((x) => x.key === 'trading')).toBe(false)
    expect(g.repartition.find((p) => p.key === 'trading').montant).toBe(0)
  })
})

// 🔁 Un dépôt trading est un FLUX : l'argent change de poche, il ne naît pas.
// Sans ça, déposer 500 € se lisait « −500 € d'épargne, +500 € de marché ».
describe('trading — les dépôts sont des flux, les gains de la performance', () => {
  const monde = ({ livret, trading, historique = [] }) =>
    computeGlobal(
      {
        comptes: [{ solde: livret, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: { items: [], cours: 0 },
        trading,
        historique,
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: {},
      },
      { today: new Date(2026, 1, 15) } // 15 février
    )
  const ref = [{ id: 'h1', date: '2026-01-31', liquidites: 5000, bourse: 0, crypto: 0, trading: 0 }]

  it('un dépôt débité d’un compte laisse la variation du mois à zéro', () => {
    // 500 € sont partis du livret (5 000 → 4 500) vers le trading : rien n'a
    // été gagné, rien n'a été épargné, rien ne vient du marché.
    const g = monde({
      livret: 4500,
      historique: ref,
      trading: { mouvements: [{ id: 'm', date: '2026-02-03', montant: 500, type: 'depot', compteId: 'c1' }], resultats: [] },
    })
    expect(g.variationMois).toBeCloseTo(0, 2)
    expect(g.epargneMoisCourant).toBeCloseTo(0, 2)
    expect(g.marcheMoisCourant).toBeCloseTo(0, 2)
  })

  it('le résultat du trading, lui, compte dans « dont marché »', () => {
    const g = monde({
      livret: 4500,
      historique: ref,
      trading: {
        mouvements: [{ id: 'm', date: '2026-02-03', montant: 500, type: 'depot' }],
        resultats: [{ id: 'r', date: '2026-02-10', montant: 100 }],
      },
    })
    expect(g.variationMois).toBeCloseTo(100, 2)
    expect(g.marcheMoisCourant).toBeCloseTo(100, 2)
  })

  it('un dépôt « hors app » est de l’argent frais : de l’épargne, pas du marché', () => {
    const g = monde({
      livret: 5000, // les liquidités n'ont pas bougé : l'argent vient d'ailleurs
      historique: ref,
      trading: { mouvements: [{ id: 'm', date: '2026-02-03', montant: 500, type: 'depot', compteId: null }], resultats: [] },
    })
    expect(g.variationMois).toBeCloseTo(500, 2)
    expect(g.epargneMoisCourant).toBeCloseTo(500, 2)
    expect(g.marcheMoisCourant).toBeCloseTo(0, 2)
  })

  it('le PnL global compte les gains réalisés du trading', () => {
    const sans = monde({ livret: 5000, trading: undefined })
    const avec = monde({
      livret: 5000,
      trading: {
        mouvements: [{ id: 'm', date: '2026-01-02', montant: 500, type: 'depot' }],
        resultats: [{ id: 'r', date: '2026-01-10', montant: 100 }],
      },
    })
    expect(avec.pnlGlobal - sans.pnlGlobal).toBeCloseTo(100, 2)
    expect(avec.pnlGlobalPct).toBeCloseTo(100 / 500, 6)
  })
})

// Spec « Livret des projets » : sur le livret désigné, l'argent au-delà du
// secours et des factures remplit les projets tout seul. Le 1er janvier, jour
// de paie : le compte courant doit garder 1 000 € (un mois plein), le secours
// visé est de 3 × 1 000 € = 3 000 €.
describe('Livret des projets', () => {
  const livretA = (solde) => ({ id: 'la', nom: 'Livret A', type: 'Épargne', solde, taux: 0 })
  const ldds = (solde) => ({ id: 'ldds', nom: 'LDDS', type: 'Épargne', solde, taux: 0 })
  const projetDe = (id, montantCible, extra = {}) => ({ id, nom: id, emoji: '🎯', montantCible, montantActuel: 0, dateCible: '', ...extra })
  const monde = ({ livrets = [livretA(5000)], courant = 1000, livretProjetsId = 'la', projets = [] } = {}) =>
    computeGlobal(
      {
        comptes: [...livrets, { id: 'cc', nom: 'Compte courant', type: 'Courant', solde: courant, taux: 0 }],
        projets,
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: livretProjetsId ? { cibleEpargne: 0, livretProjetsId } : { cibleEpargne: 0 },
      },
      { today: new Date(2027, 2, 1) }
    )
  const ligne = (g, id) => g.misesDeCote.lignes.find((m) => m.id === id)

  it('Sans livret des projets, rien ne change', () => {
    const g = monde({ livretProjetsId: null, projets: [projetDe('Japon', 3500, { montantActuel: 1200 })] })
    expect(ligne(g, 'Japon').montantActuel).toBe(1200)
    expect(ligne(g, 'Japon').suiviPar).toBeNull()
  })

  it('Le surplus du livret au-delà du secours remplit le projet', () => {
    const g = monde({ projets: [projetDe('Japon', 3500)] })
    expect(g.reserveCourant).toBe(1000) // aucun excédent sur le compte courant
    expect(g.fondsCibleMontant).toBe(3000)
    expect(ligne(g, 'Japon').montantActuel).toBe(2000)
    expect(ligne(g, 'Japon').suiviPar).toEqual({ id: 'la', nom: 'Livret A' })
  })

  it('Verser sur le livret fait monter le projet tout seul', () => {
    const g = monde({ livrets: [livretA(5300)], projets: [projetDe('Japon', 3500)] })
    expect(ligne(g, 'Japon').montantActuel).toBe(2300)
  })

  it('Retirer du livret fait descendre le projet, jamais sous zéro', () => {
    const g = monde({ livrets: [livretA(2500)], projets: [projetDe('Japon', 3500)] })
    expect(ligne(g, 'Japon').montantActuel).toBe(0)
    expect(ligne(g, 'Japon').suiviPar).toEqual({ id: 'la', nom: 'Livret A' })
  })

  it('Les projets datés sont servis d’abord, chacun jusqu’à sa cible', () => {
    const g = monde({
      livrets: [livretA(5500)], // 2 500 € au-delà du secours
      projets: [projetDe('Vélo', 1800), projetDe('Ski', 1000, { dateCible: '2026-04-01' })],
    })
    expect(g.dispoProjets).toBe(2500)
    expect(ligne(g, 'Ski').montantActuel).toBe(1000)
    expect(ligne(g, 'Vélo').montantActuel).toBe(1500)
  })

  it('Ce qui dépasse tous les projets redevient libre', () => {
    const g = monde({ livrets: [livretA(8000)], projets: [projetDe('Vélo', 1000)] })
    expect(g.dispoProjets).toBe(5000)
    expect(ligne(g, 'Vélo').montantActuel).toBe(1000)
    expect(g.livretsAuDela).toBe(4000)
  })

  it('Les factures passent avant les projets sur le livret', () => {
    const g = monde({
      projets: [projetDe('Impôts', 900, { imposee: true, dateCible: '2026-06' }), projetDe('Japon', 3500)],
    })
    expect(g.facturesSurLivrets).toBe(900)
    expect(ligne(g, 'Japon').montantActuel).toBe(1100)
    // La facture n'est pas suivie : son « déjà mis de côté » reste à la main
    expect(ligne(g, 'Impôts').suiviPar).toBeNull()
  })

  it('Le secours se compte d’abord sur les autres livrets', () => {
    const g = monde({ livrets: [ldds(3000), livretA(2000)], projets: [projetDe('Japon', 3500)] })
    expect(ligne(g, 'Japon').montantActuel).toBe(2000)
  })

  it('Un projet financé ailleurs garde sa saisie à la main', () => {
    // 1 000 € d'excédent sur le courant : les 400 € y tiennent, le livret reste entier
    const g = monde({
      courant: 2000,
      projets: [projetDe('Moto', 2000, { montantActuel: 400, financeAilleurs: true }), projetDe('Japon', 3500)],
    })
    expect(ligne(g, 'Moto').montantActuel).toBe(400)
    expect(ligne(g, 'Moto').suiviPar).toBeNull()
    expect(g.ailleursSurLivrets).toBe(0)
    expect(ligne(g, 'Japon').montantActuel).toBe(2000)
  })

  it('L’argent d’un projet financé ailleurs n’est pas compté deux fois', () => {
    const g = monde({
      projets: [projetDe('Moto', 2000, { montantActuel: 400, financeAilleurs: true }), projetDe('Japon', 3500)],
    })
    expect(g.ailleursSurLivrets).toBe(400)
    expect(ligne(g, 'Moto').montantActuel).toBe(400)
    expect(ligne(g, 'Japon').montantActuel).toBe(1600)
    // Plus rien de libre sur le livret : 5 000 − 3 000 − 400 − 1 600
    expect(g.livretsAuDela).toBe(0)
  })

  it('L’argent des projets suivis sort du livret, pas du compte courant', () => {
    const g = monde({ courant: 2000, projets: [projetDe('Japon', 3500)] })
    expect(ligne(g, 'Japon').montantActuel).toBe(2000)
    expect(g.cashAPlacer).toBe(1000)
    expect(g.livretsAuDela).toBe(0)
  })

  it('Un projet réglé ne prend plus rien sur le livret', () => {
    const g = monde({
      projets: [projetDe('Vélo', 1000, { payeLe: '2025-12-20', montantPaye: 1000 }), projetDe('Japon', 3500)],
    })
    expect(ligne(g, 'Japon').montantActuel).toBe(2000)
  })

  it('Un livret supprimé ou devenu courant redonne la saisie à la main', () => {
    const japon = projetDe('Japon', 3500, { montantActuel: 1200 })
    const devenuCourant = monde({ livrets: [{ ...livretA(5000), type: 'Courant' }], projets: [japon] })
    expect(ligne(devenuCourant, 'Japon').montantActuel).toBe(1200)
    expect(ligne(devenuCourant, 'Japon').suiviPar).toBeNull()
    const supprime = monde({ livrets: [ldds(5000)], projets: [japon] })
    expect(ligne(supprime, 'Japon').montantActuel).toBe(1200)
    expect(ligne(supprime, 'Japon').suiviPar).toBeNull()
  })
})
