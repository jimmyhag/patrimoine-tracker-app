// 🔄 LE CYCLE COMPLET : de l'argent arrive, les pourcentages décident où il va,
// et le calcul se réadapte quand les poches gonflent toutes seules.
//
// Ces tests ne vérifient pas une fonction mais un ENCHAÎNEMENT — computeGlobal
// puis buildAdvice, comme l'app les appelle. C'est le seul endroit où l'on
// puisse constater qu'une poche atteint vraiment sa cible après le versement
// conseillé : chaque moitié peut être juste et le raccord faux.
import { describe, expect, it } from 'vitest'
import { computeGlobal } from './calculations'
import { buildAdvice } from './advisor'

const pocket = (v, cours = 1) => ({ items: v > 0 ? [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }] : [], cours })

// 0 % de livrets au-delà du secours, 60 % fonds, 25 % actions, 15 % crypto
const CIBLES = { cibleEpargne: 0, cibleBourse: 0.6, cibleActions: 0.25, cibleCrypto: 0.15, seuilRebalancement: 0.05 }

const monde = ({ courant = 2000, livret = 4500, fonds = 0, actions = 0, crypto = 0, coursCrypto = 1, coutVie = 1500 }) =>
  computeGlobal(
    {
      comptes: [
        { solde: livret, taux: 0.03, type: 'Épargne', produit: 'livretA' },
        { solde: courant, taux: 0, type: 'Courant' },
      ],
      bourse: pocket(fonds),
      investissements: [
        ...(actions ? [{ id: 'a1', type: 'action', nom: 'Action X', ...pocket(actions) }] : []),
        ...(crypto ? [{ id: 'c1', type: 'crypto', nom: 'ETH', symbole: 'ETH', ...pocket(crypto, coursCrypto) }] : []),
      ],
      objectifs: { coutVieMensuel: coutVie, budgetLoisirs: 0, fondsSecuriteMois: 3, jourPaie: 1 },
      parametres: CIBLES,
    },
    { today: new Date(2026, 0, 15) }
  )

// Où en serait chaque poche SI l'on suivait le conseil à la lettre.
const poidsApres = (g, a, key) => {
  const poche = g.allocation.find((x) => x.key === key)
  const verse = a.actions.find((x) => x.key === key)?.montant || 0
  // Sur la base PILOTÉE : l'argent mis. Un versement entre au prix payé.
  return (poche.investi + verse) / g.totalAllocableInvesti
}

describe('les liquidités entrantes se répartissent selon les pourcentages', () => {
  it('en partant de zéro, un seul versement pose chaque poche sur sa cible', () => {
    const g = monde({ courant: 2000, livret: 14500 })
    const a = buildAdvice(g)
    for (const [key, cible] of [['bourse', 0.6], ['actions', 0.25], ['crypto', 0.15]])
      expect(poidsApres(g, a, key)).toBeCloseTo(cible, 4)
    // Rien n'est oublié en route : tout le déployable part (au centime près)
    const verse = a.actions.reduce((s, x) => s + x.montant, 0)
    expect(verse).toBeCloseTo(a.aDeployer, 1)
  })

  it('une prime qui tombe sur le compte courant est répartie de la même façon', () => {
    const avant = monde({ courant: 2000, fonds: 6000, actions: 2500, crypto: 1500 })
    const apres = monde({ courant: 7000, fonds: 6000, actions: 2500, crypto: 1500 })
    // La base grandit exactement de la prime — elle n'a pas disparu en route
    expect(apres.totalAllocable - avant.totalAllocable).toBeCloseTo(5000, 2)
    const a = buildAdvice(apres)
    expect(a.aDeployer).toBeCloseTo(buildAdvice(avant).aDeployer + 5000, 2)
    for (const [key, cible] of [['bourse', 0.6], ['actions', 0.25], ['crypto', 0.15]])
      expect(poidsApres(apres, a, key)).toBeCloseTo(cible, 4)
  })

  it('déjà à la cible, le versement suivant l’y maintient', () => {
    const g = monde({ courant: 2000, fonds: 6000, actions: 2500, crypto: 1500 })
    const a = buildAdvice(g)
    for (const [key, cible] of [['bourse', 0.6], ['actions', 0.25], ['crypto', 0.15]])
      expect(poidsApres(g, a, key)).toBeCloseTo(cible, 4)
  })
})

// 🎯 LES CIBLES PORTENT SUR L'ARGENT MIS. Une poche dont les cours montent ne
// devient pas « en avance », une poche qui baisse ne réclame rien : seuls les
// VERSEMENTS déplacent les poids. C'est la décision de l'utilisateur — « 15 %
// de crypto » veut dire 15 % de ce qu'il y met, le marché n'a pas voix au
// chapitre. (L'écran Allocation garde la lecture « Valeur » pour voir où en
// est l'argent ; elle n'entre plus dans aucun calcul.)
describe('les cours qui bougent ne changent pas le plan', () => {
  // Mêmes versements partout : 6 000 fonds, 2 500 actions, 1 500 crypto.
  // Seule différence : la crypto a doublé (cours ×2), sans aucun versement.
  const calme = monde({ courant: 2000, fonds: 6000, actions: 2500, crypto: 1500 })
  const pompe = monde({ courant: 2000, fonds: 6000, actions: 2500, crypto: 1500, coursCrypto: 2 })

  it('le conseil est identique au centime, crypto doublée ou pas', () => {
    const a1 = buildAdvice(calme)
    const a2 = buildAdvice(pompe)
    expect(a2.actions.map((x) => [x.key, x.montant])).toEqual(a1.actions.map((x) => [x.key, x.montant]))
    expect(a2.aDeployer).toBeCloseTo(a1.aDeployer, 2)
  })

  it('aucun rééquilibrage ne sort d’une hausse de cours', () => {
    expect(pompe.rebalancement).toEqual(calme.rebalancement)
    expect(pompe.rebalancement.find((r) => r.key === 'crypto')).toBeUndefined()
  })

  it('la lecture « valeur » voit bien la hausse — elle informe, sans piloter', () => {
    const crypto = pompe.allocation.find((x) => x.key === 'crypto')
    expect(crypto.montant).toBeCloseTo(3000, 2) // ce que ça vaut
    expect(crypto.investi).toBeCloseTo(1500, 2) // ce qu'on y a mis
    expect(crypto.poids).toBeGreaterThan(crypto.poidsInvesti)
  })

  it('une poche est « en avance » si on y a VERSÉ trop, jamais par le marché', () => {
    // Ici c'est un vrai sur-versement : 4 000 € mis en crypto pour 15 % visés
    const trop = monde({ courant: 2000, fonds: 6000, actions: 2500, crypto: 4000 })
    const r = trop.rebalancement.find((x) => x.key === 'crypto')
    expect(r?.action).toBe('pause')
    expect(buildAdvice(trop).actions.find((x) => x.key === 'crypto')).toBeUndefined()
  })

  it('…et l’argent va alors aux poches en retard de versement, au prorata', () => {
    const trop = monde({ courant: 2000, fonds: 6000, actions: 2500, crypto: 4000 })
    const a = buildAdvice(trop)
    const verse = (k) => a.actions.find((x) => x.key === k)?.montant || 0
    const retard = (k, c) => c * trop.totalAllocableInvesti - trop.allocation.find((x) => x.key === k).investi
    expect(verse('bourse') / verse('actions')).toBeCloseTo(retard('bourse', 0.6) / retard('actions', 0.25), 3)
    expect(verse('bourse') + verse('actions')).toBeCloseTo(a.aDeployer, 1)
  })
})

describe('quand le niveau de vie change, la base des pourcentages suit', () => {
  it('un coût de la vie plus élevé réserve plus, donc laisse moins à répartir', () => {
    const avant = monde({ courant: 2000, livret: 9000, fonds: 6000, coutVie: 1500 })
    const apres = monde({ courant: 2000, livret: 9000, fonds: 6000, coutVie: 2000 })
    // Secours : 4 500 € → 6 000 €. C'est le seul chiffre qui bouge côté besoin.
    expect(avant.matelasReserve).toBe(4500)
    expect(apres.matelasReserve).toBe(6000)
    // …et 1 500 € de moins sont à répartir, plus la réserve du courant qui monte
    expect(apres.totalAllocable).toBeLessThan(avant.totalAllocable - 1400)
    // Le Conseiller a donc moins à déployer : il ne pioche pas dans le secours
    expect(buildAdvice(apres).aDeployer).toBeLessThan(buildAdvice(avant).aDeployer)
  })
})
