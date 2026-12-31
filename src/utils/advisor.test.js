// Tests du Conseiller : plancher, priorité matelas, répartition au prorata des
// déficits vs cibles, plafond crypto, montant personnalisé, plan DCA.
import { describe, expect, it } from 'vitest'
import { buildAdvice } from './advisor'
import { computeGlobal } from './calculations'

// Poche d'invest de valeur v : 1 item qté v à cours 1 (montantBrut = v, sans frais)
const pocket = (v) => ({ items: v > 0 ? [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }] : [], cours: 1 })

// L'argent de secours doit être sur un LIVRET (le compte courant ne protège de
// rien) : par défaut tout est donc sur un livret. `courant` en met une partie
// sur le compte du quotidien, pour les cas où c'est ce qu'on veut tester.
// `today` est FIGÉ au jour de la paie : le budget « pour vivre jusqu'à la
// prochaine paie » fond au fil du mois, donc sans date fixe les montants
// attendus changeraient chaque jour (test rouge un matin sur deux).
// Le 1er mars 2027 est un lundi : un jour de paie un week-end ou férié est
// avancé au jour ouvré d'avant, un 1er ouvré garde la paie à sa date.
const makeG = ({
  liquidites = 10000,
  courant = 0,
  bourse = 2000,
  eth = 0,
  btc = 0,
  coutVie = 1000,
  mois = 3,
  epargneMensuelle = 0,
  parametres = {},
  jourPaie = 1,
  today = new Date(2027, 2, 1),
} = {}) =>
  computeGlobal(
    {
      comptes: [
        { solde: liquidites - courant, taux: 0, type: 'Épargne', produit: 'livretA' },
        ...(courant > 0 ? [{ solde: courant, taux: 0, type: 'Courant' }] : []),
      ],
      bourse: pocket(bourse),
      cryptoEth: pocket(eth),
      cryptoBtc: pocket(btc),
      historique: [],
      objectifs: { coutVieMensuel: coutVie, fondsSecuriteMois: mois, epargneMensuelle, jourPaie },
      parametres: {
        cibleLiquidites: 0.2,
        cibleBourse: 0.5,
        cibleCrypto: 0.3, // une seule poche crypto désormais
        cibleTrading: 0,
        seuilAlerteCrypto: 0.5,
        ...parametres,
      },
    },
    { today }
  )

describe('buildAdvice — plancher et priorité matelas', () => {
  it('bloque tout investissement tant que le matelas est incomplet', () => {
    const a = buildAdvice(makeG({ liquidites: 2000, coutVie: 1400, mois: 3, bourse: 0 }))
    expect(a.disponible).toBe(0)
    expect(a.manqueMatelas).toBeCloseTo(2200) // 4200 − 2000
    expect(a.actions).toEqual([])
  })

  it('additionne les deux piles à garder : matelas (livrets) + de quoi vivre (courant)', () => {
    // Matelas 3 × 1000 = 3000 sur les livrets ; sur le courant, le budget qui
    // reste jusqu'à la paie (1000, mois plein ici) — aucun pourcentage n'entre
    // dans ce calcul, même si le document en porte encore un.
    const a = buildAdvice(makeG({ parametres: { cibleLiquidites: 0.2 } }))
    expect(a.plancher).toBe(4000)
    expect(a.disponible).toBeCloseTo(6000)
  })

  // Le pourcentage a été retiré de l'app : un document qui en porte encore un
  // (compte créé avant) doit donner exactement le même résultat que sans.
  it('ignore une ancienne cible de liquidités restée dans le document', () => {
    const avec = buildAdvice(makeG({ parametres: { cibleLiquidites: 0.5 } }))
    const sans = buildAdvice(makeG({ parametres: { cibleLiquidites: 0 } }))
    expect(avec.plancher).toBe(sans.plancher)
    expect(avec.disponible).toBe(sans.disponible)
  })

  // Le coussin remplace le pourcentage. En EUROS : « 0,5 mois de dépenses »
  // obligeait à un calcul mental pour savoir ce qu'on gelait vraiment.
  it('ajoute le coussin choisi, à l’euro près', () => {
    const sans = buildAdvice(makeG({ parametres: { margeCourantEuros: 0 } }))
    const avec = buildAdvice(makeG({ parametres: { margeCourantEuros: 500 } }))
    expect(avec.plancher - sans.plancher).toBeCloseTo(500)
    expect(sans.disponible - avec.disponible).toBeCloseTo(500)
  })

  // Réglage écrit quand il s'exprimait en mois : converti à la lecture, sans
  // rien réécrire dans le document.
  it('relit un ancien coussin exprimé en mois de dépenses', () => {
    const ancien = buildAdvice(makeG({ parametres: { margeCourantMois: 0.5 } }))
    const neuf = buildAdvice(makeG({ parametres: { margeCourantEuros: 500 } }))
    expect(ancien.plancher).toBeCloseTo(neuf.plancher)
  })

  // Le bug que ça corrige : le compte courant gonfle le jour de la paie. Sans
  // réserve pour vivre, cet argent-là passait pour « disponible » et l'app
  // proposait d'investir le loyer le lendemain du virement.
  it('ne propose jamais d’investir le budget du mois qui vient d’arriver', () => {
    const avantPaie = buildAdvice(makeG({ liquidites: 3500, courant: 500, coutVie: 1000, mois: 3 }))
    const apresPaie = buildAdvice(makeG({ liquidites: 6000, courant: 3000, coutVie: 1000, mois: 3 }))
    // 3000 € sur le courant − 1000 € pour vivre = 2000 € réellement plaçables…
    expect(apresPaie.disponible).toBeLessThanOrEqual(2000)
    // …et le salaire n'est pas devenu disponible d'un coup : l'écart de
    // disponible reste inférieur à l'écart de solde (2500 €).
    expect(apresPaie.disponible - avantPaie.disponible).toBeLessThan(2500)
  })

  // Plus on approche de la paie, moins il reste de jours à vivre : garder un
  // mois plein le 28 immobilise de l'argent pour des dépenses déjà passées.
  it('la réserve « pour vivre » fond à mesure que la paie approche', () => {
    // Cible liquidités neutralisée : sinon c'est elle qui fixe le plancher.
    const opts = { liquidites: 10000, courant: 4000, coutVie: 1000, parametres: { cibleLiquidites: 0 } }
    const debut = buildAdvice(makeG({ ...opts, today: new Date(2027, 2, 1) }))
    const milieu = buildAdvice(makeG({ ...opts, today: new Date(2027, 2, 16) }))
    const veille = buildAdvice(makeG({ ...opts, today: new Date(2027, 2, 31) }))

    expect(debut.budgetRestant).toBeCloseTo(1000) // le mois entier reste à vivre
    expect(milieu.budgetRestant).toBeCloseTo((1000 * 16) / 31) // ~516 €
    expect(veille.budgetRestant).toBeCloseTo(1000 / 31) // ~32 €, la paie tombe demain
    expect(debut.joursAvantPaie).toBe(31)
    expect(veille.joursAvantPaie).toBe(1)

    // Conséquence directe : de plus en plus d'argent devient plaçable
    expect(milieu.disponible).toBeGreaterThan(debut.disponible)
    expect(veille.disponible).toBeGreaterThan(milieu.disponible)
  })

  it('respecte le jour de paie déclaré (payé le 25, pas le 1er)', () => {
    // Le 24, la paie tombe le lendemain : presque plus rien à couvrir.
    const veille = buildAdvice(
      makeG({ jourPaie: 25, today: new Date(2027, 0, 24), coutVie: 1000, parametres: { cibleLiquidites: 0 } })
    )
    // Le 26, on vient d'être payé : tout le cycle reste à tenir.
    const lendemain = buildAdvice(
      makeG({ jourPaie: 25, today: new Date(2027, 0, 26), coutVie: 1000, parametres: { cibleLiquidites: 0 } })
    )
    expect(veille.joursAvantPaie).toBe(1)
    expect(lendemain.joursAvantPaie).toBe(30) // 26 janvier → 25 février
    expect(lendemain.budgetRestant).toBeGreaterThan(veille.budgetRestant)
  })
})

// Deux écrans, un seul argent : la carte d'allocation dit « à placer X » et le
// Conseiller « tu peux placer Y ». Quand les livrets couvrent exactement le
// matelas, X et Y sont le MÊME montant — sinon l'app se contredit elle-même.
describe('cohérence allocation ↔ Conseiller', () => {
  const avecFacture = (montant) =>
    computeGlobal(
      {
        comptes: [
          { solde: 3000, taux: 0, type: 'Épargne', produit: 'livretA' }, // = matelas
          { solde: 4000, taux: 0, type: 'Courant' },
        ],
        bourse: pocket(2000),
        cryptoEth: pocket(0),
        cryptoBtc: pocket(0),
        historique: [],
        provisions: montant ? [{ id: 'v', libelle: 'Vacances', montant, mois: '2026-06' }] : [],
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, revenuMensuel: 2500, jourPaie: 1 },
        parametres: { cibleEpargne: 0.2, cibleBourse: 0.5, cibleCrypto: 0.3, seuilAlerteCrypto: 0.5 },
      },
      { today: new Date(2027, 2, 1) }
    )

  it('annonce le même montant plaçable des deux côtés', () => {
    const g = avecFacture(0)
    expect(g.cashAPlacer).toBeCloseTo(buildAdvice(g).disponible)
  })

  it('déduit une dépense promise des DEUX côtés, pas seulement du Conseiller', () => {
    const sans = avecFacture(0)
    const avec = avecFacture(800)
    expect(avec.promis).toBe(800)
    // Le Conseiller déduisait déjà les 800 € ; la carte d'allocation le fait aussi
    expect(sans.cashAPlacer - avec.cashAPlacer).toBeCloseTo(800)
    expect(avec.cashAPlacer).toBeCloseTo(buildAdvice(avec).disponible)
  })

  it('ne descend jamais sous zéro quand la promesse dépasse le cash libre', () => {
    const g = avecFacture(99999)
    expect(g.cashAPlacer).toBe(0)
    expect(buildAdvice(g).disponible).toBe(0)
  })
})

describe('buildAdvice — cascade livret (matelas) puis investissement', () => {
  // Liquidités 2000, matelas cible 4200 ⇒ il manque 2200
  const gManque = () => makeG({ liquidites: 2000, coutVie: 1400, mois: 3, bourse: 100 })

  // Le matelas ET la poche « Livrets » vont au même endroit : UNE seule ligne,
  // dont on isole la part d'argent de secours (dontMatelas).
  it('un montant saisi va d’abord au livret quand le matelas est incomplet', () => {
    const a = buildAdvice(gManque(), { montant: 1000 })
    expect(a.actions).toHaveLength(1)
    expect(a.actions[0]).toMatchObject({ key: 'epargne', montant: 1000, dontMatelas: 1000 })
  })

  it('au-delà du manque, le surplus part en investissement', () => {
    const a = buildAdvice(gManque(), { montant: 3000 })
    expect(a.actions[0]).toMatchObject({ key: 'epargne', montant: 2200, dontMatelas: 2200 })
    const invest = a.actions.filter((x) => x.key !== 'epargne').reduce((s, x) => s + x.montant, 0)
    expect(invest).toBeGreaterThan(245)
    expect(invest).toBeLessThanOrEqual(800)
  })

  it('ne dit jamais deux fois « mets X sur ton livret »', () => {
    // Cible épargne 40 % ⇒ la poche livrets est sous sa cible ET le matelas
    // est incomplet : autrefois deux lignes livret, une seule désormais.
    const a = buildAdvice(
      makeG({
        liquidites: 3000,
        courant: 3000, // tout sur le courant : les livrets sont vides
        coutVie: 500,
        mois: 3,
        bourse: 1000,
        parametres: { cibleLiquidites: 0.1, cibleEpargne: 0.4, cibleBourse: 0.5, cibleCrypto: 0 },
      }),
      { montant: 2000 }
    )
    const livret = a.actions.filter((x) => /livret/i.test(x.label) || x.key === 'epargne')
    expect(livret).toHaveLength(1)
    expect(livret[0].dontMatelas).toBeGreaterThan(0)
    // La ligne unique couvre bien le matelas ET la part d'allocation
    expect(livret[0].montant).toBeGreaterThanOrEqual(livret[0].dontMatelas)
    // Et le total distribué ne dépasse pas le montant confié
    expect(a.actions.reduce((s, x) => s + x.montant, 0)).toBeLessThanOrEqual(2000)
  })

  it('ne contredit pas son propre plan : pas de « ne plus renforcer » sur une poche recommandée', () => {
    // Livrets très au-dessus de leur cible (10 %) MAIS matelas incomplet :
    // l'app recommandait d'y verser 2 000 € tout en affichant « inutile d'en
    // rajouter ici : Livrets » dans la même fenêtre.
    const a = buildAdvice(
      makeG({
        liquidites: 12000,
        coutVie: 1000,
        mois: 14, // matelas 14 000 ⇒ il manque 2 000
        bourse: 500,
        parametres: { cibleLiquidites: 0.1, cibleEpargne: 0.1, cibleBourse: 0.6, cibleCrypto: 0.2 },
      }),
      { montant: 2000 }
    )
    const recommandees = new Set(a.actions.map((x) => x.key))
    expect(recommandees.has('epargne')).toBe(true)
    expect(a.surponderees.some((s) => recommandees.has(s.key))).toBe(false)
  })

  it('n’affiche jamais un poids supérieur à 100 % du patrimoine', () => {
    // Montant saisi bien au-delà du cash réel : la règle brute donnait 130 %
    const a = buildAdvice(gManque(), { montant: 50000 })
    for (const action of a.actions) if (action.poidsApres != null) expect(action.poidsApres).toBeLessThanOrEqual(1)
  })

  it('ne propose pas de virer sur un livret l’argent déjà promis', () => {
    // 6 000 € sur le courant, matelas plein, mais 4 000 € promis à une facture :
    // le « cash dormant » ne doit porter que sur ce qui reste vraiment libre.
    const g = makeG({
      liquidites: 12000,
      courant: 6000,
      coutVie: 1000,
      mois: 6, // matelas 6 000, couvert par les livrets
      bourse: 500,
      // Cibles basses : sinon le plan investit tout le disponible et il ne
      // reste rien à qualifier de « dormant ».
      parametres: { cibleBourse: 0.1, cibleCrypto: 0, cibleEpargne: 0 },
    })
    const sans = buildAdvice(g)
    const avec = buildAdvice({
      ...g,
      misesDeCote: { ...g.misesDeCote, reserve: 4000 },
    })
    expect(sans.cashDormant.montant).toBeGreaterThan(0)
    expect(avec.cashDormant.montant).toBeLessThan(sans.cashDormant.montant)
    // Jamais plus que ce qui reste vraiment libre sur le compte courant
    expect(avec.cashDormant.montant).toBeLessThanOrEqual(g.liquiditesCourantes - 4000)
  })

  it('le plan DCA comble aussi le matelas en premier', () => {
    const a = buildAdvice(makeG({ liquidites: 2000, coutVie: 1400, mois: 3, bourse: 0, epargneMensuelle: 500 }))
    expect(a.dca.lignes[0]).toMatchObject({ key: 'epargne', montant: 500, dontMatelas: 500 })
    expect(a.dca.lignes.filter((l) => l.key === 'epargne')).toHaveLength(1)
  })
})

describe('buildAdvice — répartition', () => {
  it('répartit le disponible au prorata des déficits vs cibles', () => {
    // Les trois poches doivent EXISTER pour être visées : une cible ne compte
    // que si l'utilisateur possède le support (règle utils/investSections).
    const a = buildAdvice(makeG({ eth: 1, btc: 1 }))
    const get = (k) => a.actions.find((x) => x.key === k)?.montant || 0
    const total = a.actions.reduce((s, x) => s + x.montant, 0)
    // Base des pourcentages : 10 000 de livrets − 3 000 de secours + 2 000 de
    // bourse + 2 de crypto ≈ 9 002 €. L'argent de secours n'en fait pas partie.
    // Déficits : bourse 50 % ⇒ 4 501 − 2 000 = 2 501 ; crypto 30 % ⇒ 2 700 − 2
    // = 2 698. Tout le déficit tient dans le disponible, donc il est comblé.
    expect(total).toBeCloseTo(5199.6, 1)
    expect(get('bourse') / total).toBeCloseTo(2501 / 5199, 2)
    expect(get('crypto') / total).toBeCloseTo(2698 / 5199, 2)
  })

  it('ne propose rien sur une poche ni détenue ni demandée', () => {
    // Aucune crypto détenue ET aucune cible fixée : l'app n'invente pas un
    // support. C'est la règle « aucun support imposé ».
    const a = buildAdvice(makeG({ parametres: { cibleCrypto: 0, cibleBourse: 0.8 } }))
    expect(a.actions.find((x) => x.key === 'crypto')).toBeUndefined()
    expect(a.actions.find((x) => x.key === 'bourse')).toBeDefined() // lui en a
  })

  it('propose une poche demandée mais encore vide — c’est tout l’intérêt', () => {
    // Fixer 30 % de crypto sans en détenir, c'est précisément dire « il faut
    // que j'en prenne ». Cacher la poche à cet instant la ferait disparaître
    // au moment exact où elle devient utile.
    const a = buildAdvice(makeG({ parametres: { cibleCrypto: 0.3 } }))
    const crypto = a.actions.find((x) => x.key === 'crypto')
    expect(crypto).toBeDefined()
    expect(crypto.montant).toBeGreaterThan(0)
  })

  // 🎯 LA CIBLE FAIT FOI. Il y avait ici un second seuil qui rabotait la
  // crypto : l'utilisateur demandait 30 %, l'app en proposait 20 et expliquait
  // qu'elle « limitait ». Deux réglages pour la même question, et c'est celui
  // qu'il n'avait pas choisi qui gagnait — l'app décidait à sa place.
  it('suit la cible crypto demandée, sans second avis', () => {
    const a = buildAdvice(makeG({ liquidites: 20000, eth: 1, btc: 1 }))
    const crypto = a.actions.find((x) => x.key === 'crypto')?.montant || 0
    // Cible 30 % : le déficit est comblé en entier, pas raboté
    expect(crypto).toBeGreaterThan(5000)
    // Et plus un mot sur une « limite » que l'app se serait donnée
    expect(a.warnings.some((w) => /limit/i.test(w))).toBe(false)
  })

  it('quand tout est à la cible, rien à renforcer', () => {
    // T = 10000 : liquidités 2000 (20 %), bourse 5000, ETH 2000, BTC 1000 — parfait
    const g = makeG({ liquidites: 2000, bourse: 5000, eth: 2000, btc: 1000, coutVie: 500, mois: 3 })
    const a = buildAdvice(g)
    expect(a.actions).toEqual([])
    expect(a.resteLiquidites).toBe(Math.round(a.aDeployer))
  })

  it('respecte un montant personnalisé', () => {
    const a = buildAdvice(makeG(), { montant: 1000 })
    expect(a.aDeployer).toBe(1000)
    const total = a.actions.reduce((s, x) => s + x.montant, 0)
    expect(total).toBeGreaterThan(995)
    expect(total).toBeLessThanOrEqual(1000)
  })
})

describe('buildAdvice — poche Épargne (livrets)', () => {
  it('recommande un versement livret quand la poche épargne est sous sa cible', () => {
    const g = computeGlobal({
      comptes: [
        { solde: 100, taux: 0, type: 'Épargne', produit: 'livretA' }, // matelas couvert
        { solde: 4900, taux: 0, type: 'Courant' },
      ],
      bourse: pocket(5000),
      cryptoEth: pocket(0),
      cryptoBtc: pocket(0),
      historique: [],
      objectifs: { coutVieMensuel: 100, fondsSecuriteMois: 1 },
      parametres: {
        cibleLiquidites: 0.1,
        cibleEpargne: 0.2,
        cibleBourse: 0.7,
        cibleCryptoEth: 0,
        cibleCryptoBtc: 0,
        cibleTrading: 0,
        seuilAlerteCrypto: 0.5,
      },
    })
    // T = 10000 ; plancher = max(matelas 100, cible liquidités 1000) = 1000 ; disponible 4000
    // Déficits : épargne 1900 (cible 20 %, détenu 100), bourse 2000 ⇒ tout est finançable
    const a = buildAdvice(g)
    const ep = a.actions.find((x) => x.key === 'epargne')
    const bourse = a.actions.find((x) => x.key === 'bourse')
    expect(ep.montant).toBeGreaterThan(1700)
    expect(bourse.montant).toBeGreaterThan(1700)
    expect(ep.label).toMatch(/livret/i)
  })
})

describe('buildAdvice — mises de côté à date imposée', () => {
  // Mois cible ~3 mois devant la date d'exécution du test (stable dans le temps).
  // Construit en heure LOCALE : toISOString (UTC) recule d'un mois entre minuit
  // et ~2 h du matin en France, ce qui faisait rougir le test à ces heures-là.
  const moisFutur = (() => {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() + 3)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })()

  it('retire le total des dépenses prévues du disponible', () => {
    const sans = buildAdvice(makeG())
    const avec = buildAdvice(
      computeGlobal({
        comptes: [{ solde: 10000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        provisions: [{ id: '1', libelle: 'Vacances', montant: 800, mois: moisFutur }],
        bourse: pocket(2000),
        cryptoEth: pocket(0),
        cryptoBtc: pocket(0),
        historique: [],
        // Même jour de paie et même « aujourd'hui » que makeG : la réserve
        // pour vivre fond au fil du mois, comparer deux dates différentes
        // mesurerait le calendrier au lieu de la facture.
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleBourse: 0.5, cibleCrypto: 0.3, cibleTrading: 0, seuilAlerteCrypto: 0.5 },
      }, { today: new Date(2027, 2, 1) })
    )
    // Une facture sortira en entier : elle est réservée en totalité
    expect(avec.reserveMisesDeCote).toBe(800)
    expect(avec.disponible).toBeCloseTo(sans.disponible - 800)
  })

  it('provisionne la mensualité en tête du plan DCA', () => {
    // Le livret porte juste le secours (3 × 1 000 €) : rien de libre sur les
    // comptes ne couvre la facture, sa mensualité est donc due en entier
    // (spec « facture couverte par les comptes »).
    const g = computeGlobal({
      comptes: [{ solde: 3000, taux: 0, type: 'Épargne', produit: 'livretA' }],
      provisions: [{ id: '1', libelle: 'Vacances', montant: 800, mois: moisFutur }],
      bourse: pocket(2000),
      cryptoEth: pocket(0),
      cryptoBtc: pocket(0),
      historique: [],
      objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, epargneMensuelle: 500 },
      parametres: { cibleLiquidites: 0.2, cibleBourse: 0.5, cibleCrypto: 0.3, cibleTrading: 0, seuilAlerteCrypto: 0.5 },
    })
    const a = buildAdvice(g)
    expect(a.dca.lignes[0].key).toBe('provisions')
    expect(a.dca.lignes[0].montant).toBe(200) // 800 ÷ 4 mois restants
    const total = a.dca.lignes.reduce((s, l) => s + l.montant, 0)
    expect(total + a.dca.resteMatelas).toBe(500)
  })
})

describe('buildAdvice — cash dormant (transfert vers livret)', () => {
  it('signale le cash dormant du courant même quand le matelas est couvert', () => {
    // Livret 3000 (matelas couvert) + courant 10000 ; le plan investit ~7000
    // et il faut ~1000 pour vivre le mois ⇒ ~2000 dorment encore sur le courant.
    // Pas de cible crypto ici : sinon le plan absorbe tout et rien ne dort.
    const a = buildAdvice(makeG({ liquidites: 13000, courant: 10000, parametres: { cibleCrypto: 0 } }))
    expect(a.cashDormant).not.toBeNull()
    expect(a.cashDormant.montant).toBeGreaterThan(1000)
    expect(a.cashDormant.ouvrirLivret).toBe(false) // un livret existe déjà
    expect(a.cashDormant.gainAnnuel).toBeGreaterThan(10)
  })

  it('plafonne le transfert à la capacité restante des livrets', () => {
    const g = computeGlobal({
      comptes: [
        { solde: 10000, taux: 0, type: 'Courant' },
        { solde: 22000, taux: 0, type: 'Épargne', produit: 'livretA' }, // capacité restante 950
      ],
      bourse: pocket(0),
      cryptoEth: pocket(0),
      cryptoBtc: pocket(0),
      historique: [],
      objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3 },
      parametres: { cibleLiquidites: 0, cibleEpargne: 0, cibleBourse: 0, cibleCrypto: 0, cibleTrading: 0, seuilAlerteCrypto: 0 },
    })
    const a = buildAdvice(g)
    expect(a.cashDormant.montant).toBe(950)
    expect(a.cashDormant.plafonne).toBe(true)
    expect(a.cashDormant.ouvrirLivret).toBe(false)
  })
})

describe('buildAdvice — plan DCA mensuel', () => {
  it('répartit la cible d’épargne selon les déficits', () => {
    const a = buildAdvice(makeG({ epargneMensuelle: 500 }))
    expect(a.dca).not.toBeNull()
    const total = a.dca.lignes.reduce((s, l) => s + l.montant, 0)
    expect(total + a.dca.resteMatelas).toBe(500)
    expect(a.dca.lignes.find((l) => l.key === 'bourse').montant).toBeGreaterThan(200)
  })

  it('en régime de croisière, répartit selon les cibles relatives', () => {
    const g = makeG({ liquidites: 2000, bourse: 5000, eth: 2000, btc: 1000, coutVie: 500, mois: 3, epargneMensuelle: 800 })
    const a = buildAdvice(g)
    const get = (k) => a.dca.lignes.find((l) => l.key === k)?.montant || 0
    // Cibles invest : bourse 50 %, crypto 30 % ⇒ 500 / 300
    expect(get('bourse')).toBe(500)
    expect(get('crypto')).toBe(300)
  })
})

describe('buildAdvice — mises de côté au rythme choisi', () => {
  // Matelas 3 000 € (3 × 1 000) couvert par 10 000 € de liquidités
  const avecProjets = (projets, parametres = {}) =>
    computeGlobal({
      comptes: [{ solde: 10000, taux: 0, type: 'Épargne', produit: 'livretA' }], // matelas couvert
      bourse: pocket(2000),
      cryptoEth: pocket(0),
      cryptoBtc: pocket(0),
      historique: [],
      projets,
      objectifs: {
        coutVieMensuel: 1000,
        fondsSecuriteMois: 3,
        epargneMensuelle: 500,
        revenuMensuel: 2000,
        budgetLoisirs: 200,
      },
      parametres: {
        cibleLiquidites: 0.2,
        cibleBourse: 0.5,
        cibleCrypto: 0.3,
        cibleTrading: 0,
        seuilAlerteCrypto: 0.5,
        ...parametres,
      },
    })

  it("n'investit pas l'argent déjà mis de côté pour un projet", () => {
    const sans = buildAdvice(avecProjets([]))
    const avec = buildAdvice(avecProjets([{ id: 'p1', montantCible: 3000, montantActuel: 1500 }]))
    // Un projet n'engage que ce qui est déjà fléché, pas son coût total
    expect(avec.reserveMisesDeCote).toBe(1500)
    expect(avec.disponible).toBe(sans.disponible - 1500)
  })

  it('réserve la part mensuelle des projets avant d’investir', () => {
    // capacité 800 € (2000 − 1000 − 200) × 40 % équilibré = 320 €/mois
    const a = buildAdvice(avecProjets([{ id: 'p1', montantCible: 5000, montantActuel: 0 }]))
    const ligne = a.dca.lignes.find((l) => l.key === 'projets')
    expect(ligne.montant).toBe(320)
    // Le total du plan mensuel reste égal à la cible d'épargne
    expect(a.dca.lignes.reduce((s, l) => s + l.montant, 0) + a.dca.resteMatelas).toBe(500)
  })

  it('ne réserve rien quand aucun projet n’est en cours', () => {
    const a = buildAdvice(avecProjets([{ id: 'p1', montantCible: 1000, montantActuel: 1000 }]))
    expect(a.reserveMisesDeCote).toBe(1000) // l'argent du projet financé reste réservé…
    expect(a.dca.lignes.find((l) => l.key === 'projets')).toBeUndefined() // …mais plus rien à verser
  })
})

// Le plan sait ouvrir une poche « actions en direct ». Le Conseiller doit la
// voir : sinon le plan affiche 5 % d'actions et le Conseiller n'en parle
// jamais — deux écrans qui décrivent le même patrimoine et se contredisent.
describe('buildAdvice — poche actions en direct', () => {
  // Une action ajoutée à la main : elle fait exister la poche `actions`.
  const avecAction = (valeur, parametres) =>
    computeGlobal(
      {
        comptes: [{ solde: 20000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(10000),
        investissements: [
          { id: 'a1', type: 'action', nom: 'Exemple SA', ticker: 'EXPL', ...pocket(valeur) },
        ],
        historique: [],
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { seuilAlerteCrypto: 0.5, ...parametres },
      },
      { today: new Date(2027, 2, 1) }
    )

  it('la cible actions donne bien une ligne dans le plan d’action', () => {
    const g = avecAction(1000, { cibleEpargne: 0.35, cibleBourse: 0.4, cibleActions: 0.25, cibleCrypto: 0 })
    const ligne = buildAdvice(g).actions.find((a) => a.key === 'actions')
    expect(ligne).toBeTruthy()
    expect(ligne.montant).toBeGreaterThan(0)
    expect(ligne.cible).toBeCloseTo(0.25, 6)
  })

  it('déplacer 5 points du livret vers les actions déplace le conseil', () => {
    // Exactement le geste de l'utilisateur : −5 sur les livrets, +5 en actions.
    const avant = buildAdvice(avecAction(1000, { cibleEpargne: 0.4, cibleBourse: 0.6, cibleActions: 0, cibleCrypto: 0 }))
    const apres = buildAdvice(avecAction(1000, { cibleEpargne: 0.35, cibleBourse: 0.6, cibleActions: 0.05, cibleCrypto: 0 }))
    const montant = (a, k) => a.actions.find((x) => x.key === k)?.montant || 0
    expect(montant(avant, 'actions')).toBe(0)
    expect(montant(apres, 'actions')).toBeGreaterThan(0)
    // L'argent des 5 points ne sort pas de nulle part : il dormait en
    // liquidités, sans que rien ne dise pourquoi il n'était pas placé.
    expect(apres.resteLiquidites).toBeLessThan(avant.resteLiquidites)
    // Ce qu'il y a à déployer, lui, ne bouge pas : on répartit, on n'invente pas
    expect(apres.aDeployer).toBeCloseTo(avant.aDeployer, 2)
    // Base : 31 000 € − 3 000 € d'argent de secours = 28 000 €.
    // 5 % = 1 400 €, dont 1 000 déjà détenus → 400 à verser.
    expect(montant(apres, 'actions')).toBeCloseTo(400, 2)
  })

  it('une poche actions au-dessus de sa cible est signalée, jamais renforcée', () => {
    const g = avecAction(9000, { cibleEpargne: 0.4, cibleBourse: 0.55, cibleActions: 0.05, cibleCrypto: 0 })
    const a = buildAdvice(g)
    expect(a.actions.some((x) => x.key === 'actions')).toBe(false)
    expect(a.surponderees.some((s) => s.key === 'actions')).toBe(true)
  })

  it('le versement mensuel la comprend aussi', () => {
    const g = computeGlobal(
      {
        comptes: [{ solde: 20000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: pocket(10000),
        investissements: [{ id: 'a1', type: 'action', nom: 'Exemple SA', ticker: 'EXPL', ...pocket(500) }],
        historique: [],
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, epargneMensuelle: 600, jourPaie: 1 },
        parametres: { seuilAlerteCrypto: 0.5, cibleEpargne: 0.35, cibleBourse: 0.4, cibleActions: 0.25, cibleCrypto: 0 },
      },
      { today: new Date(2027, 2, 1) }
    )
    const dca = buildAdvice(g).dca
    expect(dca.lignes.some((l) => l.key === 'actions' && l.montant > 0)).toBe(true)
  })
})

// Spec « Livret des projets » : le Conseiller lit la réserve, qui contient
// désormais l'argent que le livret attribue lui-même aux projets.
describe('Livret des projets — le Conseiller', () => {
  it('Le Conseiller ne propose plus d’investir l’argent d’un projet', () => {
    // Livret A 5 000 €, secours 3 000 € : 2 000 € au-delà ; le courant garde
    // exactement ses 1 000 € jusqu'à la paie.
    const g = (parametres) =>
      computeGlobal(
        {
          comptes: [
            { id: 'la', nom: 'Livret A', type: 'Épargne', solde: 5000, taux: 0 },
            { id: 'cc', nom: 'Compte courant', type: 'Courant', solde: 1000, taux: 0 },
          ],
          projets: [{ id: 'p1', nom: 'Japon', montantCible: 3500, montantActuel: 0, dateCible: '' }],
          historique: [],
          objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
          parametres,
        },
        { today: new Date(2027, 2, 1) }
      )
    const sansLivret = buildAdvice(g({}))
    const avecLivret = buildAdvice(g({ livretProjetsId: 'la' }))
    expect(sansLivret.disponible).toBeCloseTo(2000)
    expect(avecLivret.disponible).toBe(0)
  })
})

// Spec « La somme à placer donne leur part aux projets » : la même part fixe
// que pour l'épargne du mois, appliquée à ce qui reste après le matelas.
describe('La somme à placer donne leur part aux projets', () => {
  // Livret A 5 000 €, secours 3 000 € (3 × 1 000), courant 1 000 € gardés
  // jusqu'à la paie : 2 000 € à placer. Une seule poche visée (la bourse à
  // 100 %) : son déficit couvre tout ce qui reste à investir.
  const situation = ({
    livret = 5000,
    courant = 1000,
    bourse = 2000,
    crypto = 0,
    projets = [],
    profil,
    epargneMensuelle = 0,
    parametres = {},
  } = {}) =>
    computeGlobal(
      {
        comptes: [
          { id: 'la', nom: 'Livret A', type: 'Épargne', solde: livret, taux: 0 },
          { id: 'cc', nom: 'Compte courant', type: 'Courant', solde: courant, taux: 0 },
        ],
        bourse: pocket(bourse),
        cryptoEth: pocket(crypto),
        cryptoBtc: pocket(0),
        historique: [],
        projets,
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, epargneMensuelle, jourPaie: 1 },
        parametres: {
          cibleEpargne: 0,
          cibleBourse: 1,
          cibleCrypto: 0,
          cibleTrading: 0,
          seuilAlerteCrypto: 0.5,
          profilProjets: profil,
          ...parametres,
        },
      },
      { today: new Date(2027, 2, 1) }
    )
  const projet = (manque) => ({ id: 'p1', nom: 'Japon', montantCible: manque, montantActuel: 0, dateCible: '' })
  const ligneProjets = (a) => a.actions.find((x) => x.key === 'projets')
  const cts = (n) => Math.round(n * 100) / 100
  // Les placements : tout ce qui n'est ni l'argent de secours ni les projets
  const placements = (a) =>
    cts(a.actions.filter((x) => x.key !== 'projets').reduce((s, x) => s + x.montant - (x.dontMatelas || 0), 0))

  it('La somme à placer donne leur part aux projets', () => {
    const a = buildAdvice(situation({ projets: [projet(3000)], profil: 'equilibre' }))
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(a.manqueMatelas).toBe(0)
    expect(ligneProjets(a).montant).toBe(800)
    expect(placements(a)).toBe(1200)
  })

  it('Les projets ne reçoivent jamais plus que ce qui leur manque', () => {
    const a = buildAdvice(situation({ projets: [projet(300)], profil: 'equilibre' }))
    expect(ligneProjets(a).montant).toBe(300)
    expect(placements(a)).toBe(1700)
  })

  it('Sans projet à financer, tout va aux placements', () => {
    // Un projet déjà au complet n'a plus rien à recevoir ; son argent, réservé,
    // est compensé par 1 000 € de plus sur le livret.
    const complet = { id: 'p2', nom: 'Vélo', montantCible: 1000, montantActuel: 1000, dateCible: '' }
    const a = buildAdvice(situation({ livret: 6000, projets: [complet], profil: 'equilibre' }))
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a)).toBeUndefined()
    expect(placements(a)).toBe(2000)
  })

  it("Le matelas passe d'abord, les projets prennent leur part sur le reste", () => {
    // Livret 2 500 € pour 3 000 € de secours : il en manque 500
    const a = buildAdvice(situation({ livret: 2500, courant: 3500, projets: [projet(3000)], profil: 'equilibre' }))
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(a.manqueMatelas).toBe(500)
    expect(a.actions.find((x) => x.key === 'epargne').dontMatelas).toBe(500)
    expect(ligneProjets(a).montant).toBe(600)
    expect(placements(a)).toBe(900)
  })

  it("Tant que le matelas n'est pas comblé, les projets attendent", () => {
    // Aucun livret garni : les 3 000 € de secours manquent en entier. Même le
    // rythme 🔥, qui garde sa part chaque mois, attend pour une somme ponctuelle.
    const a = buildAdvice(situation({ livret: 0, courant: 6000, projets: [projet(3000)], profil: 'agressif' }))
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(a.manqueMatelas).toBe(3000)
    expect(a.actions.find((x) => x.key === 'epargne').dontMatelas).toBe(2000)
    expect(ligneProjets(a)).toBeUndefined()
  })

  it('Une facture ne reçoit rien de la somme à placer', () => {
    const facture = { id: 'f1', nom: 'Impôts', montantCible: 900, montantActuel: 0, imposee: true, dateCible: '2026-06' }
    // 900 € de plus sur le courant : la facture les réserve en entier
    const a = buildAdvice(situation({ courant: 1900, projets: [facture], profil: 'equilibre' }))
    expect(a.reserveMisesDeCote).toBe(900)
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a)).toBeUndefined()
  })

  it('Les lignes totalisent exactement la somme à placer', () => {
    const a = buildAdvice(situation({ livret: 5066.89, projets: [projet(3000)], profil: 'equilibre' }))
    expect(a.aDeployer).toBeCloseTo(2066.89, 2)
    expect(cts(a.actions.reduce((s, x) => s + x.montant, 0))).toBe(2066.89)
    expect(a.resteLiquidites).toBe(0)
  })

  it('Changer le montant recalcule la part des projets', () => {
    const a = buildAdvice(situation({ projets: [projet(3000)], profil: 'equilibre' }), { montant: 1000 })
    expect(ligneProjets(a).montant).toBe(400)
  })

  it("L'argent des projets ne compte pas dans les cibles des placements", () => {
    const a = buildAdvice(situation({ projets: [projet(3000)], profil: 'equilibre' }))
    expect(ligneProjets(a).montant).toBe(800)
    expect(a.actions.find((x) => x.key === 'bourse').montant).toBe(1200)
    expect(a.resteLiquidites).toBe(0)
  })

  it("La base des cibles ne compte pas l'argent promis aux projets", () => {
    // Le livret ne porte que le secours ; les 1 000 € à placer sont sur le
    // courant. Base sans les projets : 1 000 + 1 800 de bourse + 1 200 de
    // crypto − 400 promis aux projets = 3 600 €. La bourse y est déjà à 50 %.
    const a = buildAdvice(
      situation({
        livret: 3000,
        courant: 2000,
        bourse: 1800,
        crypto: 1200,
        projets: [projet(3000)],
        profil: 'equilibre',
        parametres: { cibleBourse: 0.5, cibleCrypto: 0.5 },
      })
    )
    expect(a.aDeployer).toBeCloseTo(1000, 2)
    expect(ligneProjets(a).montant).toBe(400)
    // Sur 4 000 € (projets compris), elle aurait réclamé 200 € de plus
    expect(a.actions.find((x) => x.key === 'bourse')).toBeUndefined()
    expect(a.actions.find((x) => x.key === 'crypto').montant).toBe(600)
  })

  it('Le plan mensuel ne change pas avec la ligne Projets', () => {
    // 600 € à placer sur le courant ; bourse et crypto à 2 000 € chacune
    const g = situation({
      livret: 3000,
      courant: 1600,
      crypto: 2000,
      projets: [projet(3000)],
      profil: 'equilibre',
      epargneMensuelle: 500,
      parametres: { cibleBourse: 0.5, cibleCrypto: 0.5 },
    })
    const avec = buildAdvice(g)
    const sans = buildAdvice(g, { montant: 0 })
    expect(ligneProjets(avec).montant).toBe(240)
    expect(ligneProjets(sans)).toBeUndefined()
    expect(avec.dca).toEqual(sans.dca)
    expect(avec.dca.resteMatelas).toBe(0)
    expect(cts(avec.dca.lignes.reduce((s, l) => s + l.montant, 0))).toBe(500)
  })
})

// Spec « La part des projets ne tourne plus en boucle » : les projets doivent
// DÉTENIR leur part de l'argent libre (ce qu'ils ont déjà + ce qui reste à
// placer après le matelas) ; le Conseiller ne propose que ce qui manque.
describe('La part des projets ne tourne plus en boucle', () => {
  // Secours 3 000 € (3 × 1 000), courant gardé 1 000 € jusqu'à la paie. Une
  // seule poche visée (la bourse à 100 %) : elle absorbe tout le reste.
  const situation = ({ livret = 3000, courant = 1000, projets = [], profil = 'equilibre', parametres = {} } = {}) =>
    computeGlobal(
      {
        comptes: [
          { id: 'la', nom: 'Livret A', type: 'Épargne', solde: livret, taux: 0 },
          { id: 'cc', nom: 'Compte courant', type: 'Courant', solde: courant, taux: 0 },
        ],
        bourse: pocket(2000),
        cryptoEth: pocket(0),
        cryptoBtc: pocket(0),
        historique: [],
        projets,
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: {
          cibleEpargne: 0,
          cibleBourse: 1,
          cibleCrypto: 0,
          cibleTrading: 0,
          seuilAlerteCrypto: 0.5,
          profilProjets: profil,
          ...parametres,
        },
      },
      { today: new Date(2027, 2, 1) }
    )
  // `manque` : ce qui manque ENCORE au projet, en plus de ce qu'il a déjà
  const projet = (manque, deja = 0) => ({
    id: 'p1',
    nom: 'Japon',
    montantCible: manque + deja,
    montantActuel: deja,
    dateCible: '',
  })
  const ligneProjets = (a) => a.actions.find((x) => x.key === 'projets')
  const cts = (n) => Math.round(n * 100) / 100
  // Les placements : tout ce qui n'est ni l'argent de secours ni les projets
  const placements = (a) =>
    cts(a.actions.filter((x) => x.key !== 'projets').reduce((s, x) => s + x.montant - (x.dontMatelas || 0), 0))
  const livretDesProjets = { livretProjetsId: 'la' }

  it('Suivre le conseil des projets le fait taire', () => {
    // Comme chez le propriétaire : le Livret A est le livret des projets et
    // porte le secours ; la somme à placer est sur le courant.
    const avant = buildAdvice(situation({ courant: 3066.89, projets: [projet(3500)], parametres: livretDesProjets }))
    expect(avant.manqueMatelas).toBe(0)
    expect(avant.aDeployer).toBeCloseTo(2066.89, 2)
    expect(ligneProjets(avant).montant).toBe(826.76)

    // Le virement courant → Livret A : le livret attribue lui-même les
    // 826,76 € au projet, et il ne reste que 1 240,13 € à placer.
    const apres = buildAdvice(
      situation({ livret: 3826.76, courant: 2240.13, projets: [projet(3500)], parametres: livretDesProjets })
    )
    expect(apres.manqueMatelas).toBe(0)
    expect(apres.aDeployer).toBeCloseTo(1240.13, 2)
    expect(ligneProjets(apres)).toBeUndefined()
    expect(placements(apres)).toBe(1240.13)
  })

  it("Le premier conseil est le même qu'avant", () => {
    const a = buildAdvice(situation({ livret: 5000, projets: [projet(3000)] }))
    expect(a.manqueMatelas).toBe(0)
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a).montant).toBe(800)
  })

  it('Des projets déjà en partie servis ne reçoivent que le complément', () => {
    // Les 300 € mis de côté sont réservés : 300 € de plus sur le livret
    const a = buildAdvice(situation({ livret: 5300, projets: [projet(3000, 300)] }))
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a).montant).toBe(620)
  })

  it('Des projets qui ont déjà leur part ne reçoivent rien', () => {
    const a = buildAdvice(situation({ livret: 10000, projets: [projet(1000, 5000)] }))
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a)).toBeUndefined()
    expect(placements(a)).toBe(2000)
  })

  it('Le complément ne dépasse jamais ce qui manque aux projets', () => {
    const a = buildAdvice(situation({ livret: 5100, projets: [projet(200, 100)], profil: 'agressif' }))
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a).montant).toBe(200)
  })

  it("L'argent d'un projet financé ailleurs compte dans ce que les projets ont déjà", () => {
    // Le Livret A, livret des projets, ne porte que le secours : le projet
    // suivi n'a rien. Les 800 € notés du projet financé ailleurs sont réservés
    // sur le courant, à côté des 2 000 € à placer.
    const ailleurs = { id: 'p2', nom: 'Vélo', montantCible: 2000, montantActuel: 800, dateCible: '', financeAilleurs: true }
    const g = situation({ courant: 3800, projets: [ailleurs, projet(3000)], parametres: livretDesProjets })
    const suivi = g.misesDeCote.souples.find((m) => m.id === 'p1')
    expect(suivi.suiviPar).not.toBeNull()
    expect(suivi.montantActuel).toBe(0)
    const a = buildAdvice(g)
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a).montant).toBe(320)
  })

  it('Une facture ne compte pas dans ce que les projets ont déjà', () => {
    const facture = { id: 'f1', nom: 'Impôts', montantCible: 900, montantActuel: 900, imposee: true, dateCible: '2026-06' }
    // 900 € de plus sur le courant : la facture les réserve en entier
    const a = buildAdvice(situation({ livret: 5000, courant: 1900, projets: [facture, projet(3000)] }))
    expect(a.reserveMisesDeCote).toBe(900)
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a).montant).toBe(800)
  })

  it("Un projet au complet en attente d'achat ne bloque pas les autres", () => {
    // Les 5 000 € du projet au complet sont réservés : 5 000 € de plus sur le livret
    const complet = { id: 'p2', nom: 'Voiture', montantCible: 5000, montantActuel: 5000, dateCible: '' }
    const g = situation({ livret: 10000, projets: [complet, projet(3000)] })
    expect(g.misesDeCote.souples.find((m) => m.id === 'p2').finance).toBe(true)
    const a = buildAdvice(g)
    expect(a.aDeployer).toBeCloseTo(2000, 2)
    expect(ligneProjets(a).montant).toBe(800)
    expect(ligneProjets(a).dejaProjets).toBe(0)
  })
})
