// @vitest-environment jsdom
//
// Spec « Projets à date cible » : le formulaire ne pousse plus vers la facture
// pour obtenir une date, et la ligne d'un projet daté rend un verdict lisible
// (retard, rythme à adopter) au lieu de passer devant les placements.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { computeMisesDeCote } from '../utils/misesDeCote'

const ajouter = vi.fn()
const modifier = vi.fn()
const saveSettings = vi.fn()
const toast = vi.fn()
const deposer = vi.fn()
let plan = computeMisesDeCote({ data: {} })
let comptes = []

vi.mock('../contexts/DataContext', () => ({ useData: () => ({ data: { comptes } }) }))
vi.mock('../contexts/ToastContext', () => ({ useToast: () => toast }))
vi.mock('../hooks/useSettings', () => ({ useSettings: () => ({ parametres: {}, saveSettings }) }))
vi.mock('../hooks/useMisesDeCote', () => ({
  useMisesDeCote: () => ({
    ajouter,
    modifier,
    supprimer: vi.fn(),
    deposer,
    deplacer: vi.fn(),
    marquerPaye: vi.fn(),
    annulerPaiement: vi.fn(),
  }),
}))
// Le plan vient du domaine (computeMisesDeCote), la page ne calcule rien :
// on lui fournit directement le plan du scénario.
vi.mock('../utils/calculations', () => ({ computeGlobal: () => ({ misesDeCote: plan }) }))

const { default: Savings } = await import('./Savings')

beforeEach(() => {
  ajouter.mockClear()
  modifier.mockClear()
  deposer.mockClear()
  saveSettings.mockClear()
  toast.mockClear()
  plan =computeMisesDeCote({ data: {} })
  comptes = []
})
afterEach(cleanup)

const texte = () => document.body.textContent.replace(/[  ]/g, ' ')
const ouvrirFormulaire = () => {
  render(<Savings onNavigate={vi.fn()} />)
  fireEvent.click(screen.getAllByRole('button', { name: /Ajouter/ })[0])
}

// 600 € de capacité, matelas plein, rythme ⚖️ : 240 €/mois pour les projets
const base = { capacite: 600, liquidites: 12000, matelasCible: 9000, today: '2026-08-12', profil: 'equilibre' }
const projet = (nom, montantCible, dateCible) => ({ id: nom, nom, emoji: '✈️', montantCible, montantActuel: 0, dateCible })

describe('Formulaire « Mettre de côté pour… »', () => {
  it('Le formulaire distingue une facture d’un projet sans parler de date', () => {
    ouvrirFormulaire()
    expect(screen.getByRole('button', { name: 'Cet argent sortira de toute façon' })).toBeTruthy()
    expect(screen.getByRole('button', { name: "C'est un projet, c'est moi qui décide" })).toBeTruthy()
    expect(texte()).not.toMatch(/Tu dois payer à une date précise/)
  })

  it('Un projet peut recevoir une date cible', () => {
    ouvrirFormulaire()
    fireEvent.click(screen.getByRole('button', { name: "C'est un projet, c'est moi qui décide" }))
    const date = screen.getByLabelText(/Je le veux pour… \(optionnel\)/)
    expect(date).toBeTruthy()
    expect(texte()).toMatch(/Une cible, pas une contrainte : l'app te dira si ton rythme suffit\./)
    fireEvent.change(screen.getByLabelText(/C'est pour quoi/), { target: { value: 'Japon' } })
    fireEvent.change(screen.getByLabelText(/Combien ça coûte/), { target: { value: '3000' } })
    fireEvent.change(date, { target: { value: '2027-05-01' } })
    fireEvent.submit(document.getElementById('mdc-form'))
    expect(ajouter).toHaveBeenCalledWith(expect.objectContaining({ nom: 'Japon', imposee: false, dateCible: '2027-05-01' }))
  })
})

describe('Ligne d’un projet daté', () => {
  it('La ligne d’un projet en retard affiche le retard et le rythme à adopter', () => {
    // 3 000 € voulus dans 10 mois à 240 €/mois : 12,5 mois, soit 3 mois de retard ; 🔥 (360 €) suffirait
    plan = computeMisesDeCote({ ...base, data: { projets: [projet('Japon', 3000, '2027-05-01')] } })
    expect(plan.souples[0]).toMatchObject({ retardMois: 3, rythmePourEtreALHeure: 'agressif' })
    render(<Savings onNavigate={vi.fn()} />)
    expect(texte()).toMatch(/En retard de 3 mois sur ta date/)
    expect(texte()).toMatch(/Passe au rythme 🔥 Agressif pour être à l'heure/)
  })

  it('Les flèches de réordonnancement disparaissent sur un projet daté', () => {
    // Q13 : la date commande la place d'un projet daté ; une flèche qui ne
    // changerait rien à l'écran serait un mensonge.
    plan = computeMisesDeCote({
      ...base,
      data: { projets: [{ ...projet('Vélo', 1000, ''), emoji: '🚲' }, projet('Japon', 3000, '2027-05-01')] },
    })
    render(<Savings onNavigate={vi.fn()} />)
    const ligne = (nom) => within(screen.getByText(nom).closest('li'))
    expect(ligne('Japon').queryByLabelText('Financer plus tôt')).toBeNull()
    expect(ligne('Japon').queryByLabelText('Financer plus tard')).toBeNull()
    expect(ligne('Vélo').getByLabelText('Financer plus tôt')).toBeTruthy()
    expect(ligne('Vélo').getByLabelText('Financer plus tard')).toBeTruthy()
  })

  it('La ligne d’un projet qu’aucun rythme ne rattrape le dit', () => {
    plan = computeMisesDeCote({ ...base, data: { projets: [projet('Japon', 5000, '2027-05-01')] } })
    expect(plan.souples[0].rythmePourEtreALHeure).toBeNull()
    render(<Savings onNavigate={vi.fn()} />)
    expect(texte()).toMatch(/Aucun rythme ne suffit : repousse la date ou note un versement/)
    expect(texte()).not.toMatch(/Passe au rythme/)
  })
})

// Spec « Livret des projets » : le surplus du livret désigné remplit les
// projets ; la page dit d'où vient le chiffre et retire ce qui n'a plus d'effet.
describe('Livret des projets', () => {
  const courant = { id: 'cc', nom: 'Compte courant', type: 'Courant', solde: 5000 }
  const livretA = { id: 'la', nom: 'Livret A', type: 'Épargne', solde: 12000 }
  const ldds = { id: 'ldds', nom: 'LDDS', type: 'Épargne', solde: 3000 }
  // Livret A à 12 000 € pour un secours de 9 000 € : 3 000 € pour les projets
  const planSuivi = (projets) =>
    computeMisesDeCote({
      ...base,
      data: { projets },
      epargneSecurisee: 12000,
      livretProjets: { id: 'la', nom: 'Livret A', solde: 12000 },
    })
  const ligne = (nom) => within(screen.getByText(nom).closest('li'))

  it('On choisit le livret des projets sur la page De côté', () => {
    comptes = [courant, livretA, ldds]
    render(<Savings onNavigate={vi.fn()} />)
    const choix = screen.getByLabelText(/Livret des projets/)
    const options = within(choix).getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['Aucun — je note à la main', 'Livret A', 'LDDS'])
    expect(texte()).toMatch(/L'argent posé dessus au-delà du secours remplit tes projets tout seul/)
    fireEvent.change(choix, { target: { value: 'la' } })
    expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ livretProjetsId: 'la' }))
    // Q18 : le choix est confirmé, comme celui du rythme
    expect(toast).toHaveBeenLastCalledWith('Livret des projets : Livret A', 'success')
    fireEvent.change(choix, { target: { value: '' } })
    expect(toast).toHaveBeenLastCalledWith('Tes projets se notent à la main', 'success')
  })

  it('La ligne d’un projet suivi dit d’où vient l’argent', () => {
    comptes = [courant, livretA]
    plan = planSuivi([
      { id: 'imp', nom: 'Impôts', emoji: '🗓️', montantCible: 900, montantActuel: 0, imposee: true, dateCible: '2026-12' },
      projet('Japon', 3500, ''),
    ])
    // Le livret porte 3 000 € au-delà du secours : 900 € pour la facture
    // d'abord, le reste pour le projet suivi
    const japon = plan.souples.find((m) => m.id === 'Japon')
    expect(japon.montantActuel).toBeCloseTo(2100)
    render(<Savings onNavigate={vi.fn()} />)
    expect(ligne('Japon').getByText(/2\s100\s€ \/ 3\s500\s€/)).toBeTruthy()
    // Q19 : contraste suffisant dans les deux thèmes
    expect(ligne('Japon').getByText('pris sur ton Livret A').className).toMatch(/text-blue-600 dark:text-blue-400/)
    expect(ligne('Japon').queryByLabelText("J'ai mis de côté")).toBeNull()
    expect(ligne('Impôts').queryByText(/pris sur ton/)).toBeNull()
    cleanup()

    // Q10 : une facture que le livret ne couvre pas en entier garde son bouton
    // de versement. Elle passe avant les projets : le livret n'a plus rien
    // pour Japon, qui reste suivi sans bouton.
    plan = planSuivi([
      { id: 'imp', nom: 'Impôts', emoji: '🗓️', montantCible: 900, montantActuel: 0, imposee: true, dateCible: '2026-12' },
      { id: 'tf', nom: 'Taxe foncière', emoji: '🏠', montantCible: 4000, montantActuel: 0, imposee: true, dateCible: '2027-01' },
      projet('Japon', 3500, ''),
    ])
    expect(plan.imposees.find((m) => m.id === 'tf')).toMatchObject({ couvertParComptes: 2100, finance: false })
    render(<Savings onNavigate={vi.fn()} />)
    expect(ligne('Taxe foncière').getByLabelText("J'ai mis de côté")).toBeTruthy()
    expect(ligne('Taxe foncière').queryByText(/pris sur ton/)).toBeNull()
    expect(ligne('Japon').queryByLabelText("J'ai mis de côté")).toBeNull()
  })

  it('Un projet peut être marqué financé ailleurs', () => {
    comptes = [courant, livretA]
    plan = planSuivi([])
    ouvrirFormulaire()
    expect(screen.queryByLabelText(/Déjà mis de côté/)).toBeNull()
    fireEvent.change(screen.getByLabelText(/C'est pour quoi/), { target: { value: 'Moto' } })
    fireEvent.change(screen.getByLabelText(/Combien ça coûte/), { target: { value: '2000' } })
    const caseAilleurs = screen.getByLabelText('Je le finance ailleurs (je note à la main)')
    // Q17 : la case vient après la question « C'est quel genre d'argent ? »
    const question = screen.getByText(/C'est quel genre d'argent/)
    expect(question.compareDocumentPosition(caseAilleurs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(caseAilleurs)
    const saisie = screen.getByLabelText(/Déjà mis de côté \(€\)/)
    fireEvent.change(saisie, { target: { value: '400' } })
    fireEvent.submit(document.getElementById('mdc-form'))
    expect(ajouter).toHaveBeenCalledWith(expect.objectContaining({ nom: 'Moto', financeAilleurs: true, montantActuel: 400 }))
  })

  it('Modifier un projet suivi ne remplace pas sa saisie à la main', () => {
    // Q9 : la saisie doit pouvoir réapparaître si le livret disparaît
    comptes = [courant, livretA]
    plan = planSuivi([{ ...projet('Japon', 3500, ''), montantActuel: 1200 }])
    render(<Savings onNavigate={vi.fn()} />)
    fireEvent.click(ligne('Japon').getByLabelText('Modifier'))
    fireEvent.submit(document.getElementById('mdc-form'))
    expect(modifier).toHaveBeenCalledTimes(1)
    expect(modifier.mock.calls[0][1]).not.toHaveProperty('montantActuel')
    expect(modifier.mock.calls[0][1]).toMatchObject({ financeAilleurs: false })
  })

  it('Le verdict d’un projet suivi dit de verser sur le livret', () => {
    // 5 000 € voulus dans 10 mois à 240 €/mois, et 3 000 € seulement sur le
    // livret : même 🔥 ne rattrape pas la date.
    comptes = [courant, livretA]
    plan = planSuivi([projet('Japon', 9000, '2027-05-01')])
    expect(plan.souples[0]).toMatchObject({ enRetard: true, rythmePourEtreALHeure: null })
    render(<Savings onNavigate={vi.fn()} />)
    expect(texte()).toMatch(/Aucun rythme ne suffit : repousse la date ou verse sur ton Livret A/)
    expect(texte()).not.toMatch(/note un versement/)
  })

  it('Payer un projet suivi propose le livret des projets', () => {
    // Le compte courant pourrait absorber la somme : c'est pourtant du livret
    // que l'argent sort vraiment.
    comptes = [courant, livretA]
    plan = planSuivi([projet('Japon', 3500, '')])
    render(<Savings onNavigate={vi.fn()} />)
    fireEvent.click(ligne('Japon').getByLabelText("C'est acheté"))
    expect(screen.getByLabelText(/Depuis quel compte/).value).toBe('la')
  })
})

// Spec « Une facture déjà couverte par les comptes » : le montant change sans
// que l'utilisateur l'ait saisi, la ligne dit pourquoi (Q7).
describe('Une facture déjà couverte par les comptes', () => {
  // Livret au secours (9 000 €) : seul l'excédent du compte courant couvre
  const planCouvert = (excedentCourant, montantCible, dateCible) =>
    computeMisesDeCote({
      ...base,
      epargneSecurisee: 9000,
      excedentCourant,
      data: {
        projets: [{ id: 'f', nom: 'Voyage Maroc', emoji: '✈️', montantCible, montantActuel: 0, imposee: true, dateCible }],
      },
    })

  it("La ligne d'une facture couverte le dit", () => {
    plan = planCouvert(2000, 700, '2026-09')
    expect(plan.imposees[0].couvertParComptes).toBe(700)
    render(<Savings onNavigate={vi.fn()} />)
    const ligne = within(screen.getByText('Voyage Maroc').closest('li'))
    expect(ligne.getByText('couvert par tes comptes')).toBeTruthy()
    const phrase = ligne.getByText("Déjà couvert par l'argent de tes comptes — rien à mettre de côté chaque mois.")
    // Q13 : contraste 4,5:1 en thème clair
    expect(phrase.className).toMatch(/text-emerald-700 dark:text-emerald-400/)
    expect(texte()).not.toMatch(/à mettre de côté chaque mois pendant/)
  })

  it("La ligne d'une facture en partie couverte garde sa mensualité", () => {
    // Août 2026 → octobre 2026 : 3 mois, mois cible inclus
    plan = planCouvert(200, 900, '2026-10')
    expect(plan.imposees[0].couvertParComptes).toBe(200)
    render(<Savings onNavigate={vi.fn()} />)
    const ligne = within(screen.getByText('Voyage Maroc').closest('li'))
    expect(ligne.getByText('couvert par tes comptes')).toBeTruthy()
    // formatEUR sépare les chiffres et « € » par une espace insécable : `\s` la couvre
    expect(texte()).toMatch(/233,33\s€ à mettre de côté chaque mois pendant 3 mois/)
    expect(texte()).not.toMatch(/Déjà couvert par l'argent de tes comptes/)
    // livret-des-projets Q10 : une facture qui n'est pas au complet garde son bouton de versement
    expect(ligne.getByLabelText("J'ai mis de côté")).toBeTruthy()
  })

  it('Une facture échue couverte reste à régler', () => {
    plan = planCouvert(2000, 700, '2026-06')
    expect(plan.imposees[0]).toMatchObject({ couvertParComptes: 700, echue: true })
    render(<Savings onNavigate={vi.fn()} />)
    const ligne = within(screen.getByText('Voyage Maroc').closest('li'))
    expect(ligne.getByText('À régler')).toBeTruthy()
    expect(ligne.getByText(/Échéance passée — à régler, ou change la date\./)).toBeTruthy()
    // L'état échu passe avant « au complet » (Q10)
    expect(ligne.queryByText(/Au complet/)).toBeNull()
    expect(ligne.queryByText(/Déjà couvert par l'argent de tes comptes/)).toBeNull()
  })

  it("Une facture échue couverte garde l'affichage d'une facture échue", () => {
    plan = planCouvert(2000, 700, '2026-06')
    expect(plan.imposees[0]).toMatchObject({ couvertParComptes: 700, echue: true })
    render(<Savings onNavigate={vi.fn()} />)
    const ligne = within(screen.getByText('Voyage Maroc').closest('li'))
    expect(ligne.queryByText('couvert par tes comptes')).toBeNull()
    expect(ligne.getByLabelText("J'ai mis de côté")).toBeTruthy()
  })

  it("L'alerte de dépassement affiche le total noté", () => {
    // Secours incomplet : 4 000 € sur le livret pour 9 000 € visés ; 2 000 €
    // au-delà de la réserve du courant couvrent la facture
    plan = computeMisesDeCote({
      ...base,
      liquidites: 3000 + 4000,
      epargneSecurisee: 4000,
      excedentCourant: 2000,
      data: {
        projets: [
          { id: 'f', nom: 'Voyage Maroc', emoji: '✈️', montantCible: 700, montantActuel: 0, imposee: true, dateCible: '2026-09' },
          { ...projet('Vélo', 1000, ''), montantActuel: 300 },
        ],
      },
    })
    expect(plan.imposees[0].couvertParComptes).toBe(700)
    expect(plan).toMatchObject({ depasseLiquidites: true, totalNote: 300, totalActuel: 1000 })
    render(<Savings onNavigate={vi.fn()} />)
    expect(texte()).toMatch(/Tu as mis de côté 300\s€, soit plus que tes liquidités disponibles/)
    expect(texte()).not.toMatch(/Tu as mis de côté 1\s000\s€/)
  })

  it("Un versement sur une facture couverte en partie s'ajoute à la saisie", () => {
    plan = planCouvert(200, 900, '2026-10')
    render(<Savings onNavigate={vi.fn()} />)
    fireEvent.click(within(screen.getByText('Voyage Maroc').closest('li')).getByLabelText("J'ai mis de côté"))
    fireEvent.change(screen.getByLabelText(/Combien viens-tu de mettre de côté/), { target: { value: '233' } })
    // L'aperçu montre ce que le plan calculera : les 233 € notés sont de
    // l'argent des comptes, ils ne couvrent pas une seconde fois (Q9, Q12)
    expect(texte()).toMatch(/200\s€ → 233\s€ sur 900\s€/)
    fireEvent.submit(document.getElementById('depot-form'))
    expect(deposer).toHaveBeenCalledTimes(1)
    expect(deposer.mock.calls[0][1]).toBe(233)
  })

  it('Modifier une facture couverte propose la saisie à la main, pas le montant calculé', () => {
    plan = computeMisesDeCote({
      ...base,
      epargneSecurisee: 9000,
      excedentCourant: 2000,
      data: {
        projets: [{ id: 'f', nom: 'Voyage Maroc', emoji: '✈️', montantCible: 900, montantActuel: 300, imposee: true, dateCible: '2026-09' }],
      },
    })
    expect(plan.imposees[0]).toMatchObject({ couvertEntier: true, montantActuel: 900 })
    render(<Savings onNavigate={vi.fn()} />)
    fireEvent.click(within(screen.getByText('Voyage Maroc').closest('li')).getByLabelText('Modifier'))
    expect(screen.getByLabelText(/Déjà mis de côté \(€\)/).value).toBe('300')
  })
})
