// Mises de côté unifiées : une facture (date imposée) et un projet (à son
// rythme) vivent dans la même liste mais ne se financent pas pareil.
import { describe, expect, it } from 'vitest'
import { apercuVersement, computeMisesDeCote, listerMisesDeCote, moisRestants } from './misesDeCote'

const facture = (id, montant, mois, actuel = 0) => ({
  id,
  nom: id,
  montantCible: montant,
  montantActuel: actuel,
  dateCible: mois,
  imposee: true,
})
const projet = (id, cible, actuel = 0, dateCible = '') => ({ id, nom: id, montantCible: cible, montantActuel: actuel, dateCible })

// Matelas couvert (12 000 € pour 9 000 € de cible) sauf mention contraire
const base = { capacite: 800, liquidites: 12000, matelasCible: 9000, today: '2026-08-12', profil: 'equilibre' }

describe('moisRestants', () => {
  it('compte le mois cible inclus', () => {
    expect(moisRestants('2026-08', '2026-08-12')).toBe(1)
    expect(moisRestants('2026-12', '2026-08-12')).toBe(5)
    expect(moisRestants('2027-01-15', '2026-08-12')).toBe(6)
    expect(moisRestants('2026-06', '2026-08-12')).toBe(-1) // échéance passée
    expect(moisRestants('', '2026-08-12')).toBeNull()
  })
})

describe('listerMisesDeCote — une seule liste, deux origines', () => {
  it('réunit les projets et les dépenses prévues héritées', () => {
    const l = listerMisesDeCote({
      projets: [projet('voyage', 3000, 500)],
      provisions: [{ id: 'impots', libelle: 'Impôts', montant: 800, mois: '2026-10' }],
    })
    expect(l).toHaveLength(2)
    expect(l[0]).toMatchObject({ source: 'projets', nom: 'voyage', imposee: false })
    // Une dépense prévue héritée est, par nature, à date imposée
    expect(l[1]).toMatchObject({ source: 'provisions', nom: 'Impôts', imposee: true, echeance: '2026-10' })
  })

  it('ne perd rien quand une des deux sections est absente', () => {
    expect(listerMisesDeCote({})).toEqual([])
    expect(listerMisesDeCote({ projets: [projet('x', 100)] })).toHaveLength(1)
  })
})

describe('computeMisesDeCote — la date commande', () => {
  it('impose la mensualité d’une facture et sert les projets avec le reste', () => {
    const r = computeMisesDeCote({
      ...base,
      data: { projets: [facture('impots', 800, '2026-12'), projet('voyage', 3000, 0)] },
    })
    // 800 € sur 5 mois (août → décembre inclus) = 160 €/mois, non négociables
    expect(r.mensualiteImposee).toBeCloseTo(160)
    // Le projet reçoit 40 % de ce qui reste : (800 − 160) × 0,4 = 256 €
    expect(r.budgetMensuel).toBeCloseTo(256)
    expect(r.souples[0].partMensuelle).toBeCloseTo(256)
  })

  it('déduit ce qui est déjà mis de côté de la mensualité', () => {
    const r = computeMisesDeCote({ ...base, data: { projets: [facture('impots', 800, '2026-12', 400)] } })
    expect(r.mensualiteImposee).toBeCloseTo(80) // reste 400 € sur 5 mois
  })

  it('cesse de provisionner une facture échue mais garde son argent réservé', () => {
    const r = computeMisesDeCote({ ...base, data: { projets: [facture('oubli', 500, '2026-06')] } })
    expect(r.imposees[0].echue).toBe(true)
    expect(r.mensualiteImposee).toBe(0) // plus rien à étaler : la date est passée
    // …mais la facture n'est pas payée pour autant : ces 500 € vont sortir.
    expect(r.reserveImposees).toBeCloseTo(500)
  })
})

describe('computeMisesDeCote — « c’est payé ? » et lignes réglées', () => {
  it('pose la question dès qu’on est dans le mois de l’échéance', () => {
    const r = computeMisesDeCote({
      ...base,
      data: {
        projets: [
          facture('impots', 800, '2026-08'), // ce mois-ci
          facture('assurance', 300, '2026-11'), // plus tard
          facture('oubli', 200, '2026-06'), // passée
        ],
      },
    })
    expect(r.aRegler.map((m) => m.id).sort()).toEqual(['impots', 'oubli'])
    expect(r.imposees.find((m) => m.id === 'assurance').aRegler).toBe(false)
  })

  it('pour un projet, la question vient quand la somme est réunie', () => {
    // Un projet n'a pas d'échéance : c'est le moment où il est finançable qui
    // compte. Tant qu'il n'est pas complet, on ne demande rien.
    const r = computeMisesDeCote({
      ...base,
      data: { projets: [projet('velo', 500, 500), projet('japon', 3000, 1200, '2027-04-01')] },
    })
    expect(r.aRegler.map((m) => m.id)).toEqual(['velo'])
  })

  it('ignore un projet vide (aucune somme à réunir)', () => {
    const r = computeMisesDeCote({ ...base, data: { projets: [projet('brouillon', 0, 0)] } })
    expect(r.aRegler).toEqual([])
  })

  it('sort une ligne réglée du plan : plus réservée, plus comptée', () => {
    const paye = { ...facture('impots', 800, '2026-08', 800), payeLe: '2026-08-14', montantPaye: 780 }
    const r = computeMisesDeCote({ ...base, data: { projets: [paye, projet('voyage', 3000, 1200)] } })
    expect(r.lignes.map((m) => m.id)).toEqual(['voyage'])
    expect(r.reserve).toBeCloseTo(1200) // seul le projet reste engagé
    expect(r.totalCible).toBe(3000)
    expect(r.mensualiteImposee).toBe(0)
    // Gardée à part, avec le montant réellement payé
    expect(r.payees).toHaveLength(1)
    expect(r.payees[0]).toMatchObject({ id: 'impots', montantPaye: 780 })
    expect(r.totalPaye).toBe(780)
  })

  it('retombe sur le montant prévu si le montant payé n’a pas été noté', () => {
    const paye = { ...facture('impots', 800, '2026-08', 800), payeLe: '2026-08-14' }
    const r = computeMisesDeCote({ ...base, data: { projets: [paye] } })
    expect(r.totalPaye).toBe(800)
  })
})

describe('computeMisesDeCote — ce que le Conseiller doit réserver', () => {
  it('réserve TOUTE la facture mais seulement le fléché des projets', () => {
    const r = computeMisesDeCote({
      ...base,
      data: { projets: [facture('impots', 800, '2026-12', 300), projet('voyage', 3000, 1200)] },
    })
    // Facture : les 800 € sortiront du compte, y compris les 300 € « déjà mis
    // de côté » — l'étiquette ne les a pas fait quitter les liquidités.
    expect(r.reserveImposees).toBeCloseTo(800)
    // Projet : seuls les 1 200 € déjà mis de côté sont engagés
    expect(r.reserveSouples).toBeCloseTo(1200)
    expect(r.reserve).toBeCloseTo(2000)
  })

  it('ne libère la facture qu’au règlement, pas à la date', () => {
    const data = { projets: [facture('impots', 800, '2026-06', 800)] } // échue
    expect(computeMisesDeCote({ ...base, data }).reserve).toBeCloseTo(800)
    const regle = { projets: [{ ...facture('impots', 800, '2026-06', 800), payeLe: '2026-08-14' }] }
    expect(computeMisesDeCote({ ...base, data: regle }).reserve).toBe(0)
  })
})

describe('computeMisesDeCote — rythme des projets souples', () => {
  const projets = [projet('japon', 3000, 1000), projet('velo', 1200)]

  it('applique la part du profil choisi', () => {
    const r = (profil) => computeMisesDeCote({ ...base, profil, data: { projets } }).budgetMensuel
    expect(r('tranquille')).toBeCloseTo(160) // 800 × 20 %
    expect(r('equilibre')).toBeCloseTo(320)
    expect(r('agressif')).toBeCloseTo(480)
  })

  it('met les projets en pause si le matelas manque, selon le profil', () => {
    const manque = { ...base, liquidites: 4000, data: { projets } }
    expect(computeMisesDeCote({ ...manque, profil: 'tranquille' }).budgetMensuel).toBe(0)
    expect(computeMisesDeCote({ ...manque, profil: 'tranquille' }).enPause).toBe(true)
    expect(computeMisesDeCote({ ...manque, profil: 'equilibre' }).budgetMensuel).toBeCloseTo(160)
    expect(computeMisesDeCote({ ...manque, profil: 'agressif' }).budgetMensuel).toBeCloseTo(480)
  })

  it('finance en cascade : le second attend que le premier soit bouclé', () => {
    const r = computeMisesDeCote({ ...base, data: { projets } }) // 320 €/mois
    const [japon, velo] = r.souples
    expect(japon.partMensuelle).toBeCloseTo(320)
    expect(velo.partMensuelle).toBe(0)
    expect(japon.moisRestants).toBeCloseTo(2000 / 320)
    expect(velo.moisRestants).toBeCloseTo(3200 / 320) // file d'attente comprise
  })

  it('signale un projet en retard sur sa date souhaitée', () => {
    const r = computeMisesDeCote({
      ...base,
      data: { projets: [projet('japon', 3000, 1000, '2026-12-01')] },
    })
    expect(r.souples[0].enRetard).toBe(true)
  })

  it('rend le budget aux placements quand tout est financé', () => {
    const r = computeMisesDeCote({ ...base, data: { projets: [projet('velo', 1000, 1000)] } })
    expect(r.budgetAlloue).toBe(0)
    expect(r.moisTousProjets).toBe(0)
  })
})

describe('computeMisesDeCote — cas limites', () => {
  it('reste inerte sans rien', () => {
    const r = computeMisesDeCote({ data: {}, capacite: 0 })
    expect(r.lignes).toEqual([])
    expect(r.reserve).toBe(0)
    expect(r.budgetMensuel).toBe(0)
    expect(r.progression).toBe(0)
  })

  it('alerte quand le fléché dépasse les liquidités hors matelas', () => {
    const data = { projets: [projet('japon', 5000, 4000)] }
    expect(computeMisesDeCote({ ...base, data }).depasseLiquidites).toBe(true) // 4000 > 12000 − 9000
    expect(computeMisesDeCote({ ...base, liquidites: 20000, data }).depasseLiquidites).toBe(false)
  })
})

// Spec « Projets à date cible » (docs/specs/projets-date-cible.md) : la date
// d'un projet est une cible, jamais une priorité. La part fixe du rythme
// tranche ; l'app mesure le retard et nomme le rythme qui l'annulerait.
describe('Projets à date cible', () => {
  // 600 € de capacité, matelas plein (12 000 € pour 9 000 € de cible)
  const cible = { capacite: 600, liquidites: 12000, matelasCible: 9000, today: '2026-08-12', profil: 'equilibre' }
  // « voulu dans 10 mois » depuis août 2026 : mai 2027 (mois cible inclus)
  const dans10Mois = '2027-05-01'

  it('Un projet daté ne prend jamais la priorité sur l’investissement', () => {
    const r = computeMisesDeCote({ ...cible, data: { projets: [projet('voyage', 3000, 0, dans10Mois)] } })
    expect(r.mensualiteImposee).toBe(0)
    expect(r.budgetMensuel).toBeCloseTo(240) // 600 × 40 %
    expect(r.souples[0].partMensuelle).toBeCloseTo(240) // pas 300 (= 3 000 ÷ 10)
  })

  it('Un projet daté dit de combien de mois il est en retard', () => {
    const r = computeMisesDeCote({ ...cible, data: { projets: [projet('voyage', 3000, 0, dans10Mois)] } })
    expect(r.souples[0].enRetard).toBe(true)
    expect(r.souples[0].retardMois).toBe(3) // ceil(12,5 − 10)
  })

  it('Un projet daté à l’heure n’affiche aucun retard', () => {
    const r = computeMisesDeCote({ ...cible, profil: 'agressif', data: { projets: [projet('voyage', 3000, 0, dans10Mois)] } })
    expect(r.souples[0].enRetard).toBe(false)
    expect(r.souples[0].retardMois).toBe(0)
    expect(r.souples[0].rythmePourEtreALHeure).toBeUndefined()
  })

  it('Le verdict nomme le plus petit rythme qui mettrait à l’heure', () => {
    const r = computeMisesDeCote({ ...cible, data: { projets: [projet('voyage', 3000, 0, dans10Mois)] } })
    expect(r.souples[0].rythmePourEtreALHeure).toBe('agressif')
  })

  it('Quand aucun rythme ne suffit, le verdict le dit', () => {
    const r = computeMisesDeCote({ ...cible, data: { projets: [projet('voyage', 5000, 0, dans10Mois)] } })
    expect(r.souples[0].enRetard).toBe(true)
    expect(r.souples[0].rythmePourEtreALHeure).toBeNull()
  })

  it('Le rythme qui mettrait à l’heure tient compte du matelas qui se remplit', () => {
    const r = computeMisesDeCote({
      ...cible,
      liquidites: 4000, // il manque 5 000 € de matelas
      profil: 'tranquille',
      data: { projets: [projet('velo', 1000, 0, dans10Mois)] },
    })
    // 🐢 fait attendre les projets tant que le matelas manque : aucun budget
    expect(r.budgetMensuel).toBe(0)
    expect(r.souples[0].enRetard).toBe(true)
    // ⚖️ réduit sa part de moitié (20 %) : 120 €/mois, 1 000 € en 8,3 mois
    expect(r.souples[0].rythmePourEtreALHeure).toBe('equilibre')
  })

  it('Les projets datés passent avant les projets sans date, par échéance', () => {
    const r = computeMisesDeCote({
      ...cible,
      capacite: 500, // × 40 % = 200 € de budget projets
      data: {
        projets: [
          projet('velo', 1000, 0),
          projet('japon', 1000, 0, '2027-01-01'), // dans 6 mois
          projet('ski', 1000, 0, '2026-10-01'), // dans 3 mois
        ],
      },
    })
    expect(r.budgetMensuel).toBeCloseTo(200)
    expect(r.souples.map((m) => m.id)).toEqual(['ski', 'japon', 'velo'])
    expect(r.souples.map((m) => m.partMensuelle)).toEqual([200, 0, 0])
  })

  it('Une facture garde la priorité sur tout', () => {
    const r = computeMisesDeCote({
      ...cible,
      data: { projets: [facture('impots', 1200, '2026-11'), projet('voyage', 3000, 0, dans10Mois)] },
    })
    expect(r.mensualiteImposee).toBeCloseTo(300) // 1 200 € sur 4 mois
    expect(r.budgetMensuel).toBeCloseTo(300 * 0.4) // la part se calcule sur les 300 € restants
  })
})

// Spec « Une facture déjà couverte par les comptes » (docs/specs/facture-couverte-par-les-comptes.md) :
// l'argent libre des comptes (excédent du courant, livrets au-delà du secours)
// couvre une facture ; il n'est plus réclamé une seconde fois à l'épargne du mois.
describe('Une facture déjà couverte par les comptes', () => {
  // Secours visé : 9 000 € ; « dans N mois » depuis août 2026, mois cible inclus
  const comptes = { capacite: 800, matelasCible: 9000, today: '2026-08-12', profil: 'equilibre' }
  const livretAuSecours = { epargneSecurisee: 9000, liquidites: 9000 }

  it('Une facture couverte par les comptes ne demande plus rien chaque mois', () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 2000,
      data: { projets: [facture('voyage', 700, '2026-09')] },
    })
    expect(r.imposees[0]).toMatchObject({ montantActuel: 700, couvertParComptes: 700, montantSaisi: 0, couvertEntier: true })
    expect(r.imposees[0].mensualite).toBe(0)
  })

  it('Une facture en partie couverte ne demande que le reste', () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 200,
      data: { projets: [facture('impots', 900, '2026-10')] },
    })
    expect(r.imposees[0]).toMatchObject({ montantActuel: 200, couvertParComptes: 200 })
    expect(r.imposees[0].mensualite).toBeCloseTo(233.33, 2)
  })

  it("La trésorerie jusqu'à la paie et le secours ne couvrent jamais une facture", () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 0,
      data: { projets: [facture('impots', 900, '2026-10')] },
    })
    expect(r.imposees[0]).toMatchObject({ montantActuel: 0, couvertParComptes: 0 })
    expect(r.imposees[0].mensualite).toBeCloseTo(300)
  })

  it("La facture la plus proche est couverte d'abord", () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 1000,
      data: { projets: [facture('assurance', 600, '2026-11'), facture('impots', 800, '2026-09')] },
    })
    const ligne = (id) => r.imposees.find((m) => m.id === id)
    expect(ligne('impots')).toMatchObject({ couvertParComptes: 800, montantActuel: 800, mensualite: 0 })
    expect(ligne('assurance')).toMatchObject({ couvertParComptes: 200, montantActuel: 200 })
    expect(ligne('assurance').mensualite).toBeCloseTo(100)
  })

  it("La saisie à la main n'est jamais additionnée à la couverture", () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 2000,
      data: { projets: [facture('voyage', 700, '2026-09', 300)] },
    })
    expect(r.imposees[0].montantActuel).toBe(700)
    // Les comptes ne couvrent que ce qui manque au-delà de la saisie (Q9)
    expect(r.imposees[0].couvertParComptes).toBe(400)
    // La saisie d'origine reste intacte : c'est elle que le formulaire propose
    expect(r.imposees[0].montantSaisi).toBe(300)
    expect(r.totalActuel).toBe(700)
  })

  it('Une facture couverte reste réservée en entier', () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 2000,
      data: { projets: [facture('voyage', 700, '2026-09')] },
    })
    expect(r.imposees[0].couvertParComptes).toBe(700)
    expect(r.reserveImposees).toBe(700)
    expect(r.reserve).toBe(700)
  })

  it("Une facture couverte n'ampute plus le budget des projets", () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      capacite: 1248,
      profil: 'tranquille',
      excedentCourant: 2000,
      data: { projets: [facture('voyage', 700, '2026-09')] },
    })
    expect(r.matelasOk).toBe(true)
    expect(r.mensualiteImposee).toBe(0)
    expect(r.budgetMensuel).toBeCloseTo(249.6, 2)
  })

  it('Les livrets couvrent une facture avant le livret des projets', () => {
    const r = computeMisesDeCote({
      ...comptes,
      matelasCible: 1356,
      epargneSecurisee: 2056,
      liquidites: 2056,
      excedentCourant: 0,
      livretProjets: { id: 'la', nom: 'Livret A', solde: 2056 },
      data: { projets: [facture('voyage', 700, '2026-11'), projet('appartement', 4500)] },
    })
    expect(r.imposees[0]).toMatchObject({ couvertParComptes: 700, montantActuel: 700, finance: true, mensualite: 0 })
    expect(r.souples[0]).toMatchObject({ id: 'appartement', montantActuel: 0 })
    expect(r.souples[0].suiviPar).toMatchObject({ id: 'la' })
  })

  it('Deux factures ne se partagent pas le même argent', () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 700,
      data: { projets: [facture('voyage', 700, '2026-09'), facture('impots', 700, '2026-10', 700)] },
    })
    const ligne = (id) => r.imposees.find((m) => m.id === id)
    expect(ligne('impots').montantActuel).toBe(700)
    expect(ligne('voyage')).toMatchObject({ couvertParComptes: 0, montantActuel: 0, couvertEntier: false })
    expect(ligne('voyage').mensualite).toBeCloseTo(350)
  })

  it("L'argent noté pour un projet ne couvre pas une facture", () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 2000,
      data: { projets: [projet('velo', 3000, 2000), facture('voyage', 700, '2026-09')] },
    })
    expect(r.livretProjets).toBeNull()
    expect(r.imposees[0]).toMatchObject({ couvertParComptes: 0, montantActuel: 0 })
    expect(r.imposees[0].mensualite).toBeCloseTo(350)
  })

  it('Une facture échue couverte reste à régler', () => {
    const r = computeMisesDeCote({
      ...comptes,
      ...livretAuSecours,
      excedentCourant: 2000,
      data: { projets: [facture('voyage', 700, '2026-06')] },
    })
    expect(r.imposees[0].couvertParComptes).toBe(700)
    expect(r.imposees[0]).toMatchObject({ echue: true, aRegler: true })
    expect(r.aRegler.map((m) => m.id)).toEqual(['voyage'])
    expect(r.reserveImposees).toBe(700)
  })

  it("L'alerte de dépassement ne compte que les saisies", () => {
    // Secours incomplet : 4 000 € sur le livret pour 9 000 € visés
    const r = computeMisesDeCote({
      ...comptes,
      epargneSecurisee: 4000,
      liquidites: 4000 + 3000,
      excedentCourant: 2000,
      data: { projets: [facture('voyage', 700, '2026-09')] },
    })
    expect(r.matelasOk).toBe(false)
    expect(r.imposees[0].couvertParComptes).toBe(700)
    expect(r.depasseLiquidites).toBe(false)
  })
})

describe('apercuVersement — le versement s’ajoute à la saisie', () => {
  const comptes = { capacite: 800, matelasCible: 9000, epargneSecurisee: 9000, liquidites: 9000, today: '2026-08-12' }

  it('rejoint ce que le plan calculera après le versement', () => {
    const avant = computeMisesDeCote({ ...comptes, excedentCourant: 200, data: { projets: [facture('impots', 900, '2026-10')] } })
    const apercu = apercuVersement(avant.imposees[0], 233)
    expect(apercu.saisie).toBe(233)
    // Le plan recalculé avec la saisie enregistrée : l'aperçu ne ment pas
    const apres = computeMisesDeCote({ ...comptes, excedentCourant: 200, data: { projets: [facture('impots', 900, '2026-10', 233)] } })
    expect(apercu.montantActuel).toBeCloseTo(apres.imposees[0].montantActuel)
  })

  it('s’arrête au montant de la ligne', () => {
    const plan = computeMisesDeCote({ ...comptes, data: { projets: [projet('velo', 1000, 900)] } })
    expect(apercuVersement(plan.souples[0], 500)).toEqual({ saisie: 1000, montantActuel: 1000 })
  })
})
