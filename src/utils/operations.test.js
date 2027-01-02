// Les opérations nommées (M1) : pures, et rejouables sans effet double (Q10).
// Une transaction rejouée, ou une opération restée dans la file après un
// commit dont la réponse s'est perdue, s'applique une seconde fois sur une
// version qui la contient déjà : le document ne doit pas bouger.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appliquerOperation, appliquerOperationUnique, estOperation } from './operations'
import { fusionnerPartiel, withDefaults } from './documentUtilisateur'

const DOC = withDefaults({
  comptes: [
    { id: 'courant', nom: 'Courant', type: 'Courant', solde: 1240 },
    { id: 'livretA', nom: 'Livret A', type: 'Épargne', solde: 8500 },
  ],
  depenses: [{ id: 'd1', date: '2026-10-02', montant: 10, libelle: 'X', compteId: 'courant' }],
  projets: [
    { id: 'vacances', libelle: 'V', montantCible: 1200, montantActuel: 300 },
    { id: 'velo', libelle: 'Vélo', montantCible: 600, montantActuel: 100 },
  ],
  provisions: [{ id: 'assur', libelle: 'Assurance', montant: 480, montantActuel: 120 }],
  bourse: { ticker: 'ESE.PA', cours: 30, items: [{ id: 'b1', date: '2026-09-01', type: 'achat', montantBrut: 300, prixAchat: 30, fraisPct: 0, qte: 10 }] },
  investissements: [{ id: 'inv1', nom: 'Apple', type: 'action', cours: 10, items: [] }],
  recurrentes: [{ id: 'box', libelle: 'Box', montant: 31.96, jour: 5, actif: true, compteId: 'courant', dernierApplique: '2026-09' }],
  recurrentesAppliquees: [],
  historique: [{ id: 'h1', date: '2026-09-30', liquidites: 9000 }],
  trading: { mouvements: [{ id: 'm1', date: '2026-10-01', montant: 100, type: 'depot', compteId: 'courant' }], resultats: [] },
})
const AUJOURDHUI = '2026-10-05T09:00:00.000Z'
const depense = { depense: { id: 'reg1', date: '2026-10-05' }, today: AUJOURDHUI }

// Une opération de chaque nom, avec des arguments sérialisables
const CAS = [
  ['ajouterCompte', { compte: { id: 'c3', nom: 'LDDS', type: 'Épargne', solde: 5 } }],
  ['supprimerCompte', { id: 'livretA' }],
  ['modifierCompte', { champs: { id: 'courant', solde: 1000 }, ...depense }],
  ['modifierSoldes', { soldesById: { courant: 1100 }, ...depense }],
  ['virement', { id: 'v1', deId: 'courant', versId: 'livretA', montant: 100 }],
  ['ajouterDepense', { id: 'd2', date: '2026-10-05', montant: 12.5, libelle: 'P', compteId: 'courant', today: AUJOURDHUI }],
  ['supprimerDepense', { id: 'd1', recrediter: true }],
  ['ajouterRecurrente', { recurrente: { id: 'r2', libelle: 'L', montant: 5, jour: 2 }, today: AUJOURDHUI }],
  ['modifierRecurrente', { id: 'box', partial: { jour: 3 }, today: AUJOURDHUI }],
  ['supprimerRecurrente', { id: 'box' }],
  ['prelevement', { today: AUJOURDHUI }],
  ['ajouterEntree', { entree: { id: 'h2', date: '2026-08-31', liquidites: 1 } }],
  ['modifierEntree', { entree: { id: 'h1', date: '2026-09-30', liquidites: 2 } }],
  ['supprimerEntree', { id: 'h1' }],
  ['photoDuMois', { mois: '2026-10', entree: { id: 'p1', date: '2026-10-05' } }],
  ['declarerPaie', { recueLe: '2026-10-05', montant: 2000, mois: '2026-10', entree: { id: 'p2', date: '2026-10-05' } }],
  ['reconstituerHistorique', { entrees: [{ id: 'h1', date: '2026-09-30', liquidites: 8000 }] }],
  ['ajouterAchat', { sectionKey: 'bourse', item: { id: 'b2', date: '2026-10-05', type: 'achat', montantBrut: 302, prixAchat: 30.2, fraisPct: 0, qte: 10 }, compteId: 'courant' }],
  ['ajouterAchats', { sectionKey: 'inv:inv1', items: [{ id: 'i1', date: '2026-10-05', type: 'achat', montantBrut: 1, prixAchat: 1, qte: 1 }] }],
  ['modifierAchat', { sectionKey: 'bourse', item: { id: 'b1', date: '2026-09-01', type: 'achat', montantBrut: 310, prixAchat: 31, qte: 10 } }],
  ['supprimerAchat', { sectionKey: 'bourse', id: 'b1' }],
  ['viderAchats', { sectionKey: 'bourse' }],
  ['coursSupport', { id: 'inv1', cours: 11, coursAt: null }],
  ['coursSupports', { recus: { inv1: { price: 12, at: '2026-10-05T08:00:00.000Z' } } }],
  ['ajouterSupport', { support: { id: 'inv2', nom: 'Z', type: 'crypto', cours: 0, items: [] } }],
  ['modifierSupport', { id: 'inv1', partial: { nom: 'AAPL' } }],
  ['supprimerSupport', { id: 'inv1' }],
  ['modifierParametres', { changes: { profilProjets: 'tranquille' } }],
  ['appliquerPlan', { reglages: { cibleBourse: 0.5 }, epargneMensuelle: 300, plan: { profil: 'equilibre' } }],
  ['ajouterProjet', { projet: { id: 'p9', libelle: 'n', montantCible: 5, montantActuel: 0 } }],
  ['modifierMiseDeCote', { id: 'assur', valeurs: { montantCible: 500 } }],
  ['supprimerMiseDeCote', { id: 'velo' }],
  ['deposerMiseDeCote', { id: 'velo', montant: 200 }],
  ['marquerPaye', { id: 'velo', montant: null, compteId: 'courant', payeLe: '2026-10-05' }],
  ['annulerPaiement', { id: 'velo' }],
  ['deplacerProjet', { id: 'velo', voisinId: 'vacances', direction: -1 }],
  ['ajouterResultat', { resultat: { id: 'res1', date: '2026-10-05', montant: 25 } }],
  ['ajouterMouvement', { mouvement: { id: 'm2', date: '2026-10-05', montant: 50, type: 'depot', compteId: 'courant' } }],
  ['supprimerLigneTrading', { cle: 'mouvements', id: 'm1' }],
]

const appliquer = (doc, nom, args) => {
  const partiel = appliquerOperation(doc, { nom, args: JSON.parse(JSON.stringify(args)) })
  return partiel ? fusionnerPartiel(doc, partiel) : doc
}

describe('Les opérations nommées', () => {
  it.each(CAS)('%s est rejouable sans effet double', (nom, args) => {
    expect(estOperation(nom)).toBe(true)
    const une = appliquer(DOC, nom, args)
    expect(une).not.toEqual(DOC) // elle fait quelque chose…
    expect(appliquer(une, nom, args)).toEqual(une) // … une seule fois
  })

  it('refuse un nom inconnu', () => {
    expect(estOperation('inventer')).toBe(false)
    expect(() => appliquerOperation(DOC, { nom: 'inventer', args: {} })).toThrow(/inconnue/)
  })
})

describe('Déclarer la paie du mois suivant', () => {
  afterEach(() => vi.useRealTimers())
  const args = (recueLe, montant) => ({ recueLe, montant, mois: '2026-12', entree: { id: 'dec', date: '2026-12-31' } })

  it('déclarer la paie reprend la photo du mois aussitôt', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59))
    const doc = { ...DOC, objectifs: { jourPaie: 1 } }
    const avant = appliquer(doc, 'photoDuMois', { mois: '2026-12', entree: { id: 'p', date: '2026-12-31' } })
    const photo = (d) => d.historique.find((h) => h.date.startsWith('2026-12'))

    const apres = appliquer(avant, 'declarerPaie', args('2026-12-31', 2000))
    expect(apres.objectifs).toMatchObject({ jourPaie: 1, paieRecueLe: '2026-12-31', paieRecueMontant: 2000 })
    expect(photo(apres).liquidites).toBe(photo(avant).liquidites - 2000)
    expect(photo(apres).paieMiseAPart).toBe(2000)
    // Un autre appareil la reprend : rien à écrire, pas de va-et-vient
    expect(appliquerOperation(apres, { nom: 'photoDuMois', args: { mois: '2026-12', entree: { id: 'z', date: '2026-12-31' } } })).toBeNull()

    const annulee = appliquer(apres, 'declarerPaie', args(null, null))
    expect(photo(annulee).liquidites).toBe(photo(avant).liquidites)
    expect(photo(annulee)).not.toHaveProperty('paieMiseAPart')
  })
})

// Le formulaire de l'Historique n'envoie que les totaux du mois : le détail de
// la photo ne doit pas disparaître parce qu'on corrige un solde.
describe('Modifier un mois de l’historique', () => {
  const details = [
    { id: 'bourse', nom: 'S&P 500', poche: 'bourse', symbole: 'ESE.PA', montant: 500 },
    { id: 'inv1', nom: 'AAPL', poche: 'actions', symbole: 'AAPL', montant: 400 },
  ]
  const decembre = { id: 'dec', date: '2026-12-31', liquidites: 5000, bourse: 900, crypto: 100, trading: 0, actions: 400, details }
  const doc = { ...DOC, historique: [decembre] }
  const totaux = { id: 'dec', date: '2026-12-31', liquidites: 5000, bourse: 900, crypto: 100, trading: 0 }
  const modifie = (valeurs) => appliquer(doc, 'modifierEntree', { entree: { ...totaux, ...valeurs } }).historique[0]

  it("corriger les liquidités d'un mois garde le détail des placements", () => {
    expect(modifie({ liquidites: 3000 })).toEqual({ ...decembre, liquidites: 3000 })
  })

  it("corriger les liquidités d'une photo retire la mention de la paie", () => {
    const photo = { ...decembre, liquidites: 3000, paieMiseAPart: 2000 }
    const corrige = (valeurs, entree = totaux) =>
      appliquer({ ...DOC, historique: [photo] }, 'modifierEntree', { entree: { ...entree, liquidites: 3000, ...valeurs } }).historique[0]
    expect(corrige({ liquidites: 3200 })).not.toHaveProperty('paieMiseAPart')
    // Le rattrapage de Comptes renvoie l'entrée entière, mention comprise
    expect(corrige({ liquidites: 3200 }, photo)).not.toHaveProperty('paieMiseAPart')
    expect(corrige({ date: '2026-12-30' }).paieMiseAPart).toBe(2000)
  })

  it('un vieux mois sans détail reste sans ces champs (Firestore refuse undefined)', () => {
    const vieux = appliquer({ ...DOC, historique: [totaux] }, 'modifierEntree', { entree: { ...totaux, liquidites: 3000 } })
    expect(Object.keys(vieux.historique[0]).sort()).toEqual(Object.keys(totaux).sort())
  })

  it("corriger la bourse d'un mois ne garde pas un détail devenu faux", () => {
    expect(modifie({ bourse: 700 })).toEqual({ ...totaux, bourse: 700 })
    expect(modifie({ crypto: 50 })).toEqual({ ...totaux, crypto: 50 })
  })
})

// M8 : rejouée APRÈS une autre modification (son inverse, faite ici ou
// ailleurs), une opération déjà appliquée n'écrit rien — le registre
// `operationsAppliquees` le sait, quelle que soit l'opération.
describe('Le registre des opérations appliquées', () => {
  const unique = (doc, id, nom, args) => {
    const partiel = appliquerOperationUnique(doc, { id, nom, args: JSON.parse(JSON.stringify(args)) })
    return partiel ? fusionnerPartiel(doc, partiel) : doc
  }
  const INVERSES = {
    ajouterDepense: ['supprimerDepense', { id: 'd2', recrediter: true }],
    ajouterAchat: ['supprimerAchat', { sectionKey: 'bourse', id: 'b2' }],
    ajouterMouvement: ['supprimerLigneTrading', { cle: 'mouvements', id: 'm2' }],
    marquerPaye: ['annulerPaiement', { id: 'velo' }],
    ajouterCompte: ['supprimerCompte', { id: 'c3' }],
    ajouterProjet: ['supprimerMiseDeCote', { id: 'p9' }],
    ajouterSupport: ['supprimerSupport', { id: 'inv2' }],
    ajouterRecurrente: ['supprimerRecurrente', { id: 'r2' }],
    ajouterEntree: ['supprimerEntree', { id: 'h2' }],
    ajouterResultat: ['supprimerLigneTrading', { cle: 'resultats', id: 'res1' }],
    modifierSoldes: ['modifierSoldes', { soldesById: { courant: 1300 }, depense: { id: 'reg9', date: '2026-10-05' }, today: AUJOURDHUI }],
  }
  it.each(CAS)('%s rejouée après une autre modification n’écrit rien', (nom, args) => {
    const [inverse, argsInverse] = INVERSES[nom] || ['modifierParametres', { changes: { devise: 'USD' } }]
    const f = unique(DOC, 'op-f', nom, args)
    const g = unique(f, 'op-g', inverse, argsInverse)
    expect(unique(g, 'op-f', nom, args)).toEqual(g)
  })
})
