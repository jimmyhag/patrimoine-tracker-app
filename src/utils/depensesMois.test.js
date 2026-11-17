import { describe, expect, it } from 'vitest'
import {
  ajouterDepense,
  appliquerLienLivret,
  bilanDuMois,
  compteParDefaut,
  debiterCompte,
  depensesDuMois,
  echeancesAAppliquer,
  journaliserApplication,
  purgerAnciennesDepenses,
  recurrentesParMois,
  recurrentesDuMois,
  regularisation,
  supprimerDepense,
  versementsInexpliques,
  virement,
  sansRattrapage,
} from './depensesMois'

// Le 17 mars 2026, payé le 1er : 15 jours déjà vécus, 15 à tenir.
const LE_17 = new Date(2026, 2, 17)

// Les dépenses saisies sont TOUJOURS des loisirs : ce qui revient tous les
// mois se déclare en dépense fixe, jamais à la main.
const depenses = [
  { id: 'a', date: '2026-03-02', montant: 40, libelle: 'Resto' },
  { id: 'b', date: '2026-03-10', montant: 25, libelle: 'Ciné' },
  { id: 'c', date: '2026-02-28', montant: 90, libelle: 'Mois précédent' },
]

const recurrentes = [
  { id: 'r1', libelle: 'Loyer', montant: 600, jour: 5 },
  { id: 'r2', libelle: 'Forfait', montant: 20, jour: 25 },
  { id: 'r3', libelle: 'Assurance', montant: 14, jour: 12 },
  { id: 'r4', libelle: 'Salle (résiliée)', montant: 30, jour: 3, actif: false },
]

describe('depensesDuMois', () => {
  it('ne garde que le mois demandé, du plus récent au plus ancien', () => {
    expect(depensesDuMois(depenses, '2026-03').map((x) => x.id)).toEqual(['b', 'a'])
  })

  it('assainit les montants négatifs', () => {
    expect(depensesDuMois([{ id: 'x', date: '2026-03-01', montant: -5 }], '2026-03')[0].montant).toBe(0)
  })
})

describe('recurrentesDuMois', () => {
  it('sépare ce qui est déjà prélevé de ce qui reste à payer', () => {
    const r = recurrentesDuMois(recurrentes, LE_17)
    expect(r.passees.map((x) => x.id)).toEqual(['r1', 'r3']) // le 5 et le 12
    expect(r.aVenir.map((x) => x.id)).toEqual(['r2']) // le 25
    expect(r.totalPassees).toBe(614)
    expect(r.totalAVenir).toBe(20)
    expect(r.total).toBe(634)
  })

  it('ignore une dépense fixe désactivée', () => {
    const r = recurrentesDuMois(recurrentes, LE_17)
    expect([...r.passees, ...r.aVenir].map((x) => x.id)).not.toContain('r4')
  })

  it('ramène une échéance au 31 au dernier jour d’un mois court', () => {
    const r = recurrentesDuMois([{ id: 'z', montant: 50, jour: 31 }], new Date(2026, 1, 28))
    expect(r.passees[0].jour).toBe(28) // février 2026 : 28 jours ⇒ déjà passée
    expect(r.totalAVenir).toBe(0)
  })
})

describe('echeancesAAppliquer — prélèvement automatique idempotent', () => {
  it('ne rend que les échéances passées et pas encore appliquées ce mois-ci', () => {
    const l = echeancesAAppliquer(
      [
        { id: 'r1', montant: 600, jour: 5 }, // à appliquer
        { id: 'r2', montant: 20, jour: 25 }, // pas encore échue
        { id: 'r3', montant: 14, jour: 12, dernierApplique: '2026-03' }, // déjà faite
        { id: 'r4', montant: 99, jour: 2, dernierApplique: '2026-02' }, // mois précédent
      ],
      LE_17
    )
    expect(l.map((r) => r.id)).toEqual(['r4', 'r1'])
  })

  it('ne redemande rien une fois tout appliqué — l’app peut s’ouvrir dix fois', () => {
    const marquees = recurrentes.map((r) => ({ ...r, dernierApplique: '2026-03' }))
    expect(echeancesAAppliquer(marquees, LE_17)).toEqual([])
  })
})

describe('bilanDuMois', () => {
  const opts = { depenses, recurrentes, budgetObligatoire: 900, budgetPlaisir: 300, joursAvantPaie: 15, today: LE_17 }

  it('l’obligatoire vient des dépenses fixes, le loisir des saisies', () => {
    const b = bilanDuMois(opts)
    const oblig = b.postes.find((p) => p.cle === 'obligatoire')
    const plaisir = b.postes.find((p) => p.cle === 'plaisir')
    expect(oblig.depense).toBe(614) // uniquement des récurrentes
    expect(oblig.aVenir).toBe(20)
    expect(plaisir.depense).toBe(65) // uniquement des saisies (40 + 25)
    expect(plaisir.aVenir).toBe(0)
  })

  it('déduit du reste ce qui est engagé mais pas encore prélevé', () => {
    const oblig = bilanDuMois(opts).postes.find((p) => p.cle === 'obligatoire')
    expect(oblig.reste).toBe(266) // 900 − 614 − 20
  })

  it('donne le budget loisir par jour restant — le seul chiffre qui fait agir', () => {
    expect(bilanDuMois(opts).parJour).toBeCloseTo((300 - 65) / 15)
  })

  it('signale un dépassement en comptant aussi ce qui va tomber', () => {
    const b = bilanDuMois({ ...opts, budgetObligatoire: 620 })
    expect(b.postes.find((p) => p.cle === 'obligatoire').depasse).toBe(true) // 614 + 20 > 620
  })

  it('se déclare vide plutôt que d’afficher des zéros', () => {
    expect(bilanDuMois({ today: LE_17 }).vide).toBe(true)
    expect(bilanDuMois(opts).vide).toBe(false)
  })

  it('ne divise pas par zéro le jour de la paie', () => {
    expect(bilanDuMois({ ...opts, joursAvantPaie: 0 }).parJour).toBeNull()
  })
})

describe('débit du compte — le solde suit les dépenses', () => {
  const comptes = [
    { id: 'c1', nom: 'Courant', type: 'Courant', solde: 1000 },
    { id: 'c2', nom: 'Livret', type: 'Épargne', solde: 5000 },
  ]

  it('retire le montant du compte choisi, et de lui seul', () => {
    const apres = debiterCompte(comptes, 'c1', 42.5)
    expect(apres.find((c) => c.id === 'c1').solde).toBe(957.5)
    expect(apres.find((c) => c.id === 'c2').solde).toBe(5000)
  })

  it('ne touche à rien si le compte n’existe plus ou n’est pas choisi', () => {
    expect(debiterCompte(comptes, 'inconnu', 50)).toBeNull()
    expect(debiterCompte(comptes, null, 50)).toBeNull()
  })

  it('laisse passer un solde négatif : un découvert existe', () => {
    expect(debiterCompte(comptes, 'c1', 1500).find((c) => c.id === 'c1').solde).toBe(-500)
  })

  it('propose le compte courant par défaut, jamais un livret', () => {
    expect(compteParDefaut(comptes)).toBe('c1')
    expect(compteParDefaut([{ id: 'x', type: 'Épargne', solde: 10 }])).toBe('x')
    expect(compteParDefaut([])).toBeNull()
  })
})

describe('écritures', () => {
  it('ajoute une dépense datée du jour, rattachée à un compte', () => {
    const l = ajouterDepense([], { montant: 12.5, libelle: '  Café  ', compteId: 'c1' })
    expect(l[0]).toMatchObject({ montant: 12.5, libelle: 'Café', compteId: 'c1' })
    expect(l[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('refuse un montant nul ou absurde', () => {
    expect(ajouterDepense([], { montant: 0 })).toBeNull()
    expect(ajouterDepense([], { montant: 'abc' })).toBeNull()
  })

  it('supprime par identifiant', () => {
    expect(supprimerDepense(depenses, 'a').map((d) => d.id)).toEqual(['b', 'c'])
  })

  it('purge les mois trop anciens, et ne touche à rien sinon', () => {
    const vieilles = [{ id: 'v', date: '2024-01-05', montant: 10 }, ...depenses]
    const purgees = purgerAnciennesDepenses(vieilles, { today: LE_17 })
    expect(purgees.map((d) => d.id)).not.toContain('v')
    expect(purgerAnciennesDepenses(depenses, { today: LE_17 })).toBeNull()
  })
})

// `dernierApplique` (sur la récurrente) ne garde que le dernier mois : cette
// trace-là garde CHAQUE mois où le prélèvement a vraiment eu lieu — la preuve
// que la page Dépenses affiche, pas la promesse.
describe('journaliserApplication — la preuve qu’un prélèvement fixe a eu lieu', () => {
  it('ajoute une ligne datée, rattachée à la récurrente et au compte', () => {
    const j = journaliserApplication([], { recurrenteId: 'r1', libelle: 'Loyer', montant: 750, compteId: 'c1', date: '2026-03-05' })
    expect(j).toEqual([{ id: expect.any(String), recurrenteId: 'r1', libelle: 'Loyer', montant: 750, compteId: 'c1', date: '2026-03-05' }])
  })

  it('sans date fournie, date du jour', () => {
    const j = journaliserApplication([], { recurrenteId: 'r1', montant: 10 })
    expect(j[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('refuse un montant nul, et laisse le journal tel quel', () => {
    expect(journaliserApplication([{ id: 'x' }], { recurrenteId: 'r1', montant: 0 })).toEqual([{ id: 'x' }])
  })

  it('empile sans écraser les lignes précédentes', () => {
    const j1 = journaliserApplication([], { recurrenteId: 'r1', libelle: 'Loyer', montant: 750, date: '2026-03-05' })
    const j2 = journaliserApplication(j1, { recurrenteId: 'r2', libelle: 'Internet', montant: 30, date: '2026-03-05' })
    expect(j2.map((l) => l.libelle)).toEqual(['Loyer', 'Internet'])
  })

  it('se purge comme les dépenses ponctuelles', () => {
    const vieilles = [{ id: 'v', date: '2024-01-05', recurrenteId: 'r1', montant: 750 }]
    expect(purgerAnciennesDepenses(vieilles, { today: LE_17 })).toEqual([])
  })
})

describe('recurrentesParMois — le journal groupé, mois le plus récent d’abord', () => {
  const journal = [
    { id: '1', recurrenteId: 'r1', libelle: 'Loyer', montant: 750, date: '2026-02-05' },
    { id: '2', recurrenteId: 'r2', libelle: 'Internet', montant: 30, date: '2026-02-25' },
    { id: '3', recurrenteId: 'r1', libelle: 'Loyer', montant: 750, date: '2026-03-05' },
  ]

  it('groupe par mois, le plus récent en premier', () => {
    const g = recurrentesParMois(journal)
    expect(g.map((m) => m.mois)).toEqual(['2026-03', '2026-02'])
  })

  it('dans un mois, la ligne la plus récente en tête, et le total est correct', () => {
    const fevrier = recurrentesParMois(journal).find((m) => m.mois === '2026-02')
    expect(fevrier.lignes.map((l) => l.libelle)).toEqual(['Internet', 'Loyer'])
    expect(fevrier.total).toBe(780)
  })

  it('un journal vide donne une liste vide', () => {
    expect(recurrentesParMois([])).toEqual([])
    expect(recurrentesParMois()).toEqual([])
  })
})


// ---------------------------------------------------------------------------
// Régularisation : les deux façons de se servir de l'app doivent converger
// ---------------------------------------------------------------------------
describe('regularisation — un solde corrigé à la main devient une dépense', () => {
  const avant = [
    { id: 'c1', type: 'Courant', solde: 1000 },
    { id: 'c2', type: 'Épargne', solde: 5000 },
  ]
  const maj = (id, solde) => avant.map((c) => (c.id === id ? { ...c, solde } : c))

  it('transforme la baisse constatée en dépense', () => {
    expect(regularisation(avant, maj('c1', 880))).toEqual({ montant: 120, compteId: 'c1' })
  })

  it('ne compte PAS une paie comme une dépense', () => {
    expect(regularisation(avant, maj('c1', 3000))).toBeNull()
  })

  it('ne prend pas un virement interne pour une dépense', () => {
    // 500 € du courant vers le livret : l'argent est toujours là
    const apres = [
      { id: 'c1', type: 'Courant', solde: 500 },
      { id: 'c2', type: 'Épargne', solde: 5500 },
    ]
    expect(regularisation(avant, apres)).toBeNull()
  })

  it('ne voit pas une dépense dans un compte ajouté ou supprimé', () => {
    const ajoute = [...avant, { id: 'c3', type: 'Courant', solde: 200 }]
    expect(regularisation(avant, ajoute)).toBeNull()
    // Fermer un livret de 5 000 € n'est pas dépenser 5 000 €
    expect(regularisation(avant, [avant[0]])).toBeNull()
  })

  // Le bug : 1 000 € posés sur un livret puis retirés remplissaient le budget
  // loisirs de 1 000 € jamais dépensés. Un livret ne se dépense pas.
  it('ne prend PAS une baisse de livret pour une dépense', () => {
    expect(regularisation(avant, maj('c2', 0))).toBeNull()
    expect(regularisation(avant, maj('c2', 4000))).toBeNull()
  })

  it('ne retient que la part sortie des comptes courants', () => {
    // 300 € partis du courant ET 500 € du livret : on n'affirme que les 300 €
    // dont on est sûr qu'ils ont été consommés.
    const apres = [
      { id: 'c1', type: 'Courant', solde: 700 },
      { id: 'c2', type: 'Épargne', solde: 4500 },
    ]
    expect(regularisation(avant, apres)).toEqual({ montant: 300, compteId: 'c1' })
  })

  it('un livret qui monte pendant que le courant baisse reste un virement', () => {
    const apres = [
      { id: 'c1', type: 'Courant', solde: 600 },
      { id: 'c2', type: 'Épargne', solde: 5300 },
    ]
    // 400 sortis du courant, 300 arrivés sur le livret : 100 € réellement partis
    expect(regularisation(avant, apres)).toEqual({ montant: 100, compteId: 'c1' })
  })

  it('ignore les écarts de centimes — pas de ligne pour un arrondi', () => {
    expect(regularisation(avant, maj('c1', 999.6))).toBeNull()
    expect(regularisation(avant, maj('c1', 998.5))).toEqual({ montant: 1.5, compteId: 'c1' })
  })

  // LE point du dispositif : quel que soit le chemin choisi, le total dépensé
  // du mois est le même. Celui qui fait les deux ne compte rien en double.
  it('converge : noter la dépense OU corriger le solde donne le même total', () => {
    const CHEMIN_A = () => {
      // On note 120 € : le solde baisse tout seul (debiterCompte)
      const comptes = debiterCompte(avant, 'c1', 120)
      const depenses = ajouterDepense([], { montant: 120, compteId: 'c1' })
      // …puis on recopie le solde de la banque, qui vaut déjà 880
      const reg = regularisation(comptes, comptes)
      return { solde: comptes[0].solde, total: depenses[0].montant + (reg?.montant || 0) }
    }
    const CHEMIN_B = () => {
      // On ne note rien, on corrige juste le solde
      const comptes = maj('c1', 880)
      const reg = regularisation(avant, comptes)
      return { solde: comptes[0].solde, total: reg.montant }
    }
    expect(CHEMIN_A()).toEqual(CHEMIN_B())
    expect(CHEMIN_A()).toEqual({ solde: 880, total: 120 })
  })
})


// ---------------------------------------------------------------------------
// Supprimer une dépense veut TOUJOURS dire annuler
// ---------------------------------------------------------------------------
describe('annulation — supprimer rend l’argent, quelle que soit l’origine', () => {
  const comptes = [
    { id: 'c1', type: 'Courant', solde: 1000 },
    { id: 'c2', type: 'Épargne', solde: 5000 },
  ]

  it('une régularisation désigne le compte qui a baissé', () => {
    const apres = comptes.map((c) => (c.id === 'c1' ? { ...c, solde: 880 } : c))
    expect(regularisation(comptes, apres)).toEqual({ montant: 120, compteId: 'c1' })
  })

  it('désigne le COURANT qui a le plus baissé, jamais un livret', () => {
    const apres = [
      { id: 'c1', type: 'Courant', solde: 970 }, // −30
      { id: 'c2', type: 'Épargne', solde: 4800 }, // −200 : mouvement, pas dépense
    ]
    const reg = regularisation(comptes, apres)
    // Seuls les 30 € du courant sont retenus, et c'est lui qu'on recréditera :
    // recréditer un livret que l'utilisateur venait de corriger à la main
    // écraserait le chiffre qu'il a tapé.
    expect(reg).toEqual({ montant: 30, compteId: 'c1' })
  })

  // LE cas signalé : je corrige mon solde, l'app note une dépense, je me rends
  // compte que je m'étais trompé — la supprimer doit tout remettre en place.
  it('supprimer une régularisation ramène le solde à sa valeur d’avant', () => {
    const apresSaisie = comptes.map((c) => (c.id === 'c1' ? { ...c, solde: 880 } : c))
    const reg = regularisation(comptes, apresSaisie)
    // La dépense porte le compte : l'annulation sait à qui rendre l'argent
    const depenses = ajouterDepense([], { montant: reg.montant, compteId: reg.compteId, auto: true })
    expect(depenses[0].auto).toBe(true)
    // Supprimer = recréditer (débit d'un montant négatif)
    const rendu = debiterCompte(apresSaisie, depenses[0].compteId, -depenses[0].montant)
    expect(rendu.find((c) => c.id === 'c1').solde).toBe(1000)
    expect(supprimerDepense(depenses, depenses[0].id)).toEqual([])
  })

  it('une dépense saisie à la main n’est pas marquée « auto »', () => {
    expect(ajouterDepense([], { montant: 10, compteId: 'c1' })[0].auto).toBeUndefined()
  })
})

describe('virement — l’argent change de poche, rien de plus', () => {
  const comptes = [
    { id: 'c1', type: 'Courant', solde: 1200 },
    { id: 'c2', type: 'Épargne', solde: 3000 },
  ]
  const total = (l) => l.reduce((s, c) => s + c.solde, 0)

  it('déplace la somme et laisse le total rigoureusement identique', () => {
    const apres = virement(comptes, { deId: 'c1', versId: 'c2', montant: 500 })
    expect(apres.map((c) => c.solde)).toEqual([700, 3500])
    expect(total(apres)).toBe(total(comptes)) // l'invariant du virement
  })

  it('marche dans les deux sens', () => {
    const apres = virement(comptes, { deId: 'c2', versId: 'c1', montant: 250.5 })
    expect(apres.map((c) => c.solde)).toEqual([1450.5, 2749.5])
    expect(total(apres)).toBe(total(comptes))
  })

  // LE point : c'est ce qui distingue un virement d'une dépense.
  it('ne déclenche aucune régularisation — un virement n’est pas une dépense', () => {
    const apres = virement(comptes, { deId: 'c1', versId: 'c2', montant: 1000 })
    expect(regularisation(comptes, apres)).toBeNull()
  })

  it('refuse ce qui n’a pas de sens plutôt que d’inventer un mouvement', () => {
    expect(virement(comptes, { deId: 'c1', versId: 'c1', montant: 100 })).toBeNull()
    expect(virement(comptes, { deId: 'c1', versId: 'c2', montant: 0 })).toBeNull()
    expect(virement(comptes, { deId: 'c1', versId: 'c2', montant: -50 })).toBeNull()
    expect(virement(comptes, { deId: 'c1', versId: 'inconnu', montant: 100 })).toBeNull()
    expect(virement(comptes, {})).toBeNull()
  })

  it('autorise le découvert : une faute de frappe se voit, elle ne se refuse pas', () => {
    const apres = virement(comptes, { deId: 'c1', versId: 'c2', montant: 2000 })
    expect(apres[0].solde).toBe(-800)
    expect(total(apres)).toBe(total(comptes))
  })

  it('n’écrase pas les autres champs des comptes', () => {
    const avecNotes = [{ ...comptes[0], banque: 'BNP', taux: 0 }, comptes[1]]
    expect(virement(avecNotes, { deId: 'c1', versId: 'c2', montant: 10 })[0].banque).toBe('BNP')
  })
})

describe('appliquerLienLivret — l’argent d’un livret vient du compte lié', () => {
  const comptes = [
    { id: 'c1', type: 'Courant', nom: 'Courant', solde: 2000 },
    { id: 'liv', type: 'Épargne', nom: 'Livret A', solde: 1000, lieId: 'c1' },
  ]
  const total = (l) => l.reduce((s, c) => s + c.solde, 0)
  const majLivret = (solde) => appliquerLienLivret(comptes, { ...comptes[1], solde })

  it('prend la hausse du livret sur le compte lié', () => {
    const apres = majLivret(1500)
    expect(apres.map((c) => c.solde)).toEqual([1500, 1500])
    expect(total(apres)).toBe(total(comptes)) // rien n'est apparu
  })

  it('rend l’argent au compte lié quand le livret baisse', () => {
    const apres = majLivret(400)
    expect(apres.map((c) => c.solde)).toEqual([2600, 400])
    expect(total(apres)).toBe(total(comptes))
  })

  // Ensemble : remplir puis vider un livret ne laisse aucune trace, et surtout
  // aucune fausse dépense — c'est le bug qui a motivé tout ça.
  it('remplir puis vider un livret ramène exactement à l’état de départ', () => {
    const rempli = majLivret(2000)
    const vide = appliquerLienLivret(rempli, { ...rempli[1], solde: 1000 })
    expect(vide).toEqual(comptes)
    expect(regularisation(comptes, vide)).toBeNull()
  })

  it('ne bouge rien de plus qu’un remplacement sans lien', () => {
    const sansLien = [comptes[0], { ...comptes[1], lieId: null }]
    const apres = appliquerLienLivret(sansLien, { ...sansLien[1], solde: 1500 })
    expect(apres.map((c) => c.solde)).toEqual([2000, 1500])
  })

  it('ignore un lien cassé plutôt que de perdre la saisie', () => {
    const apres = appliquerLienLivret(comptes, { ...comptes[1], solde: 1500, lieId: 'supprime' })
    expect(apres.map((c) => c.solde)).toEqual([2000, 1500])
  })

  it('refuse de s’alimenter soi-même', () => {
    const apres = appliquerLienLivret(comptes, { ...comptes[1], solde: 1500, lieId: 'liv' })
    expect(apres.map((c) => c.solde)).toEqual([2000, 1500])
  })

  it('un solde inchangé ne déclenche aucun mouvement', () => {
    expect(appliquerLienLivret(comptes, { ...comptes[1], nom: 'Livret A (BNP)' })).toEqual([
      comptes[0],
      { ...comptes[1], nom: 'Livret A (BNP)' },
    ])
  })
})

describe('versementsInexpliques — 500 € qui apparaissent sur un livret', () => {
  const comptes = [
    { id: 'c1', type: 'Courant', nom: 'Courant', solde: 2000 },
    { id: 'liv', type: 'Épargne', nom: 'Livret A', solde: 1000, lieId: 'c1' },
  ]

  it('signale une hausse que le compte lié n’explique pas', () => {
    const [a] = versementsInexpliques(comptes, { c1: '2000', liv: '1500' })
    expect(a.montant).toBe(500)
    expect(a.lieNom).toBe('Courant')
    expect(a.soldeLiePropose).toBe(1500) // ce que deviendrait le courant
  })

  // LE cas normal : celui qui recopie ses deux vrais soldes après un virement
  // ne doit RIEN voir. Une alerte qui s'affiche quand tout va bien s'ignore.
  it('se tait quand le compte lié a bien baissé d’autant', () => {
    expect(versementsInexpliques(comptes, { c1: '1500', liv: '1500' })).toEqual([])
  })

  it('ne signale que la part non expliquée', () => {
    // 300 € virés du courant, mais le livret monte de 500 : 200 € en trop
    const [a] = versementsInexpliques(comptes, { c1: '1700', liv: '1500' })
    expect(a.montant).toBe(200)
    expect(a.soldeLiePropose).toBe(1500)
  })

  it('ignore les intérêts au centime et les baisses', () => {
    expect(versementsInexpliques(comptes, { c1: '2000', liv: '1000.4' })).toEqual([])
    expect(versementsInexpliques(comptes, { c1: '2000', liv: '600' })).toEqual([])
  })

  it('ne dit rien sans lien, sur un courant, ou si le lien est cassé', () => {
    const sansLien = [comptes[0], { ...comptes[1], lieId: null }]
    expect(versementsInexpliques(sansLien, { liv: '1500' })).toEqual([])
    const casse = [comptes[0], { ...comptes[1], lieId: 'disparu' }]
    expect(versementsInexpliques(casse, { liv: '1500' })).toEqual([])
    // Une paie sur le compte courant n'est évidemment pas suspecte
    expect(versementsInexpliques(comptes, { c1: '4000' })).toEqual([])
  })

  it('appliquer la correction proposée fait taire l’alerte', () => {
    const saisie = { c1: '2000', liv: '1500' }
    const [a] = versementsInexpliques(comptes, saisie)
    const corrige = { ...saisie, [a.lieId]: String(a.soldeLiePropose) }
    expect(versementsInexpliques(comptes, corrige)).toEqual([])
  })
})

describe('sansRattrapage — une échéance déjà passée ne se rattrape pas', () => {
  const today = new Date(2026, 7, 15) // 15 août 2026

  it('marque le mois en cours quand le jour est déjà passé', () => {
    // Déclarer le 15 un loyer prélevé le 5 : l'argent est DÉJÀ parti, le solde
    // recopié de la banque en tient compte. Le débiter à nouveau retirait 900 €
    // qui n'existaient plus (compte courant 1 240 € → 340 €).
    const r = sansRattrapage({ libelle: 'Loyer', montant: 900, jour: 5 }, today)
    expect(r.dernierApplique).toBe('2026-08')
    expect(echeancesAAppliquer([{ ...r, id: 'x' }], today)).toEqual([])
  })

  it('laisse une échéance à venir se prélever normalement', () => {
    const r = sansRattrapage({ libelle: 'Assurance', montant: 40, jour: 25 }, today)
    expect(r.dernierApplique).toBeUndefined()
    // Le 25, elle sera bien due
    expect(echeancesAAppliquer([{ ...r, id: 'y' }], new Date(2026, 7, 25))).toHaveLength(1)
  })

  it('traite le jour même comme déjà passé', () => {
    expect(sansRattrapage({ montant: 10, jour: 15 }, today).dernierApplique).toBe('2026-08')
  })

  it('ramène un jour impossible au dernier jour du mois', () => {
    // Le 31 dans un mois de 30 jours : prélevé le 30, donc pas encore passé le 15
    expect(sansRattrapage({ montant: 10, jour: 31 }, new Date(2026, 8, 15)).dernierApplique).toBeUndefined()
    expect(sansRattrapage({ montant: 10, jour: 31 }, new Date(2026, 8, 30)).dernierApplique).toBe('2026-09')
  })

  it('reprend le prélèvement au mois suivant', () => {
    const r = { ...sansRattrapage({ montant: 900, jour: 5 }, today), id: 'z' }
    expect(echeancesAAppliquer([r], new Date(2026, 8, 6))).toHaveLength(1) // 6 septembre
  })
})
