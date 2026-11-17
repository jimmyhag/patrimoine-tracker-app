// Règle centrale : personne n'a de support imposé — une section historique
// n'existe que si elle contient des opérations.
import { describe, expect, it } from 'vitest'
import { cibleEffective, pochePresente, sectionPresente, sectionsPresentes } from './investSections'
import { computeGlobal } from './calculations'

const avecItems = (n) => ({ items: Array.from({ length: n }, (_, i) => ({ id: String(i) })) })

describe('sectionPresente / sectionsPresentes', () => {
  it('un nouveau venu n’a aucune section', () => {
    expect(sectionsPresentes({})).toEqual([])
    expect(sectionsPresentes({ bourse: { items: [], cours: 620 } })).toEqual([])
    expect(sectionPresente({ bourse: { items: [] } }, 'bourse')).toBe(false)
  })

  it('un compte existant garde exactement ses sections', () => {
    const data = { bourse: avecItems(3), cryptoEth: { items: [] }, cryptoBtc: avecItems(1) }
    expect(sectionsPresentes(data)).toEqual(['bourse', 'cryptoBtc'])
  })

  it('déclarer une opération fait apparaître la section', () => {
    expect(sectionsPresentes({ cryptoEth: avecItems(1) })).toEqual(['cryptoEth'])
  })
})

describe('cibleEffective', () => {
  it('annule la cible d’une section absente', () => {
    expect(cibleEffective({ cryptoEth: { items: [] } }, 'cryptoEth', 0.1)).toBe(0)
  })

  it('respecte la cible d’une section utilisée', () => {
    expect(cibleEffective({ cryptoEth: avecItems(2) }, 'cryptoEth', 0.1)).toBe(0.1)
  })
})

describe('pochePresente — aucune cible pour une poche qu’on ne possède pas', () => {
  it('la poche ETF & fonds suit la section historique OU un fonds ajouté', () => {
    expect(pochePresente({}, 'bourse')).toBe(false)
    expect(pochePresente({ bourse: avecItems(1) }, 'bourse')).toBe(true)
    expect(pochePresente({ investissements: [{ type: 'etf' }] }, 'bourse')).toBe(true)
    // Une action en direct a désormais SA poche : elle ne fait plus exister
    // celle des fonds (voir les tests plus bas).
    expect(pochePresente({ investissements: [{ type: 'action' }] }, 'bourse')).toBe(false)
    // Une crypto ajoutée ne fait pas exister la poche bourse
    expect(pochePresente({ investissements: [{ type: 'crypto' }] }, 'bourse')).toBe(false)
  })

  it('la poche Crypto regroupe ETH, BTC et les cryptos ajoutées', () => {
    expect(pochePresente({ investissements: [{ type: 'crypto' }] }, 'crypto')).toBe(true)
    expect(pochePresente({ cryptoEth: avecItems(3) }, 'crypto')).toBe(true)
    expect(pochePresente({ cryptoBtc: avecItems(1) }, 'crypto')).toBe(true)
    // Une action ajoutée ne fait pas exister la poche crypto
    expect(pochePresente({ investissements: [{ type: 'action' }] }, 'crypto')).toBe(false)
    expect(pochePresente({}, 'crypto')).toBe(false)
  })

  it('les sections historiques gardent la règle « des opérations dedans »', () => {
    expect(pochePresente({ cryptoBtc: avecItems(1) }, 'cryptoBtc')).toBe(true)
    expect(pochePresente({ cryptoBtc: { items: [] } }, 'cryptoBtc')).toBe(false)
  })
})

describe('pochePresente — actions en direct', () => {
  const avec = (...types) => ({ investissements: types.map((type, i) => ({ id: String(i), type })) })

  it('la poche actions n’existe que si l’on détient une action en direct', () => {
    expect(pochePresente(avec('action'), 'actions')).toBe(true)
    expect(pochePresente(avec('etf', 'crypto'), 'actions')).toBe(false)
  })

  it('une action ne fait plus exister la poche des fonds', () => {
    // Sinon on demanderait une cible « ETF & fonds » à quelqu'un qui n'a que
    // des actions en direct.
    expect(pochePresente(avec('action'), 'bourse')).toBe(false)
    expect(pochePresente(avec('etf'), 'bourse')).toBe(true)
  })
})

// 🎯 « Aucun support imposé » veut dire que l'APP n'impose rien — pas qu'elle
// efface ce que l'utilisateur a demandé. Fixer 5 % d'actions en direct dans
// son plan alors qu'on n'en détient aucune, c'est exactement dire « il faut
// que j'en prenne » : c'est l'écart qui porte l'information.
describe('pochePresente — une poche qu’on s’est fixée existe, même vide', () => {
  it('une cible venue du plan fait exister la poche actions', () => {
    expect(pochePresente({ parametres: { cibleActions: 0.05 } }, 'actions')).toBe(true)
    expect(pochePresente({ parametres: { cibleActions: 0 } }, 'actions')).toBe(false)
    expect(pochePresente({ parametres: {} }, 'actions')).toBe(false)
  })

  it('même règle pour les fonds et la crypto', () => {
    expect(pochePresente({ parametres: { cibleBourse: 0.6 } }, 'bourse')).toBe(true)
    expect(pochePresente({ parametres: { cibleCrypto: 0.1 } }, 'crypto')).toBe(true)
    // Comptes existants : la cible crypto était éclatée en ETH/BTC/ajoutées
    expect(pochePresente({ parametres: { cibleCryptoBtc: 0.1 } }, 'crypto')).toBe(true)
  })

  it('une cible sur une poche ne fait pas exister les autres', () => {
    const d = { parametres: { cibleActions: 0.05 } }
    expect(pochePresente(d, 'bourse')).toBe(false)
    expect(pochePresente(d, 'crypto')).toBe(false)
  })

  it('un nouveau venu sans cible n’a toujours aucune poche', () => {
    for (const k of ['bourse', 'actions', 'crypto']) expect(pochePresente({}, k)).toBe(false)
  })
})

// La conséquence qui compte : la cible traverse toute la chaîne. Elle était
// remise à zéro par computeGlobal, donc le Conseiller ne voyait rien et les
// Réglages cachaient la ligne — le plan disait 5 %, l'app disait rien.
describe('une cible fixée sans rien détenir traverse la chaîne', () => {
  it('computeGlobal garde la cible actions d’un plan encore non exécuté', () => {
    const g = computeGlobal(
      {
        comptes: [{ solde: 20000, taux: 0, type: 'Épargne', produit: 'livretA' }],
        bourse: { items: [{ date: '2026-01-01', montantBrut: 10000, prixAchat: 1, fraisPct: 0 }], cours: 1 },
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0.35, cibleBourse: 0.6, cibleActions: 0.05 },
      },
      { today: new Date(2026, 0, 15) }
    )
    const poche = g.allocation.find((a) => a.key === 'actions')
    expect(poche.cible).toBeCloseTo(0.05, 6)
    expect(poche.montant).toBe(0)
    // Et elle s'affiche : une poche à 0 € avec une cible non nulle est visible
    expect(g.allocationVisible.some((a) => a.key === 'actions')).toBe(true)
  })
})

// 🪤 LE PIÈGE CIRCULAIRE. Les Réglages n'enregistraient la cible d'une poche
// que si la poche existait DÉJÀ — or une poche n'existe que par sa cible. Une
// poche qu'on venait d'ouvrir se voyait donc remise à zéro en enregistrant, et
// disparaissait sans un mot. Ce test reproduit la règle attendue côté données ;
// l'écran, lui, enregistre exactement ce qu'il affiche.
describe('ouvrir une poche vide et lui donner une cible', () => {
  // Ce que fait l'écran Réglages au moment d'enregistrer.
  const enregistrer = (data, form, ouvertes = []) => ({
    ...data,
    parametres: {
      ...data.parametres,
      ...Object.fromEntries(
        Object.entries(form).map(([cle, poche]) => [
          cle,
          pochePresente(data, poche) || ouvertes.includes(poche) ? 0.05 : 0,
        ])
      ),
    },
  })

  it('la cible saisie survit à l’enregistrement, et fait vivre la poche', () => {
    const vide = { investissements: [{ id: 'e', type: 'etf' }], parametres: {} }
    expect(pochePresente(vide, 'actions')).toBe(false)

    const apres = enregistrer(vide, { cibleActions: 'actions' }, ['actions'])
    expect(apres.parametres.cibleActions).toBe(0.05)
    // …et à la relecture, la poche existe d'elle-même : plus besoin du bouton
    expect(pochePresente(apres, 'actions')).toBe(true)
  })

  it('sans l’avoir ouverte, une poche absente reste à zéro', () => {
    const vide = { investissements: [{ id: 'e', type: 'etf' }], parametres: {} }
    const apres = enregistrer(vide, { cibleActions: 'actions' })
    expect(apres.parametres.cibleActions).toBe(0)
    expect(pochePresente(apres, 'actions')).toBe(false)
  })
})

// Ce que l'utilisateur doit voir tant qu'il n'a rien acheté : la poche, à 0 €,
// avec sa cible. C'est l'écart qui dit qu'il reste quelque chose à faire.
describe('une poche visée mais encore vide s’affiche partout', () => {
  const pocket = (v) => ({ items: [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }], cours: 1 })
  const g = () =>
    computeGlobal(
      {
        comptes: [{ solde: 9000, taux: 0.03, type: 'Épargne', produit: 'livretA' },
                  { solde: 1500, taux: 0, type: 'Courant' }],
        bourse: pocket(20000),
        investissements: [],
        objectifs: { coutVieMensuel: 1500, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0.2, cibleBourse: 0.7, cibleActions: 0.05, cibleCrypto: 0.05 },
      },
      { today: new Date(2026, 0, 15) }
    )

  it('l’allocation la liste à 0 € avec sa cible', () => {
    const poche = g().allocation.find((a) => a.key === 'actions')
    expect(poche.montant).toBe(0)
    expect(poche.cible).toBeCloseTo(0.05, 6)
  })

  it('elle reste dans ce que l’écran affiche — c’est l’écart qui informe', () => {
    expect(g().allocationVisible.some((a) => a.key === 'actions')).toBe(true)
  })

  it('le donut sépare fonds et actions comme le reste de l’app', () => {
    expect(g().repartition.map((r) => r.key)).toEqual(['liquidites', 'epargne', 'bourse', 'actions', 'crypto', 'trading'])
    // Rien dedans pour l'instant : un camembert ne dessine pas une part nulle,
    // mais la poche existe et prendra sa place au premier achat.
    expect(g().repartition.find((r) => r.key === 'actions').montant).toBe(0)
  })

  it('le total du patrimoine ne bouge pas d’un euro pour autant', () => {
    expect(g().totalClasses).toBeCloseTo(9000 + 1500 + 20000, 2)
  })
})
