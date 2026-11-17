// @vitest-environment jsdom
//
// La saisie d'une dépense : le geste le plus fréquent de la page, et celui où
// l'on tape un montant à la virgule sans y penser.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const addDepense = vi.fn(() => true)
const removeDepense = vi.fn()
const addRecurrente = vi.fn()
const updateRecurrente = vi.fn()
const removeRecurrente = vi.fn()
let recurrentes = []
let recurrentesAppliquees = []
const comptes = [
  { id: 'c1', nom: 'Compte courant', type: 'Courant', solde: 1240 },
  { id: 'c2', nom: 'Livret A', type: 'Épargne', solde: 8500 },
]

vi.mock('../hooks/useDepenses', () => ({
  useDepenses: () => ({
    addDepense,
    removeDepense,
    compteDefaut: 'c1',
    recurrentes,
    recurrentesAppliquees,
    addRecurrente,
    updateRecurrente,
    removeRecurrente,
  }),
}))
vi.mock('../contexts/DataContext', () => ({ useData: () => ({ data: { comptes } }) }))
vi.mock('../contexts/ToastContext', () => ({ useToast: () => vi.fn() }))

const { SectionLoisir, SectionObligatoire } = await import('./Depenses')
const { bilanDuMois } = await import('../utils/depensesMois')

const bilan = bilanDuMois({
  depenses: [],
  recurrentes: [],
  budgetObligatoire: 1500,
  budgetPlaisir: 250,
  joursAvantPaie: 17,
  today: new Date(2026, 7, 15),
})

beforeEach(() => {
  addDepense.mockClear()
  removeDepense.mockClear()
  addRecurrente.mockClear()
  recurrentes = []
  recurrentesAppliquees = []
})
afterEach(cleanup)

const monter = () => render(<SectionLoisir bilan={bilan} />)
const montant = () => screen.getByLabelText(/Montant en euros/i)
const valider = () => fireEvent.submit(document.querySelector('form'))

describe('Noter une dépense', () => {
  it('accepte un montant tapé à la virgule', () => {
    monter()
    fireEvent.change(montant(), { target: { value: '12,50' } })
    valider()
    expect(addDepense).toHaveBeenCalledWith(expect.objectContaining({ montant: 12.5 }))
  })

  it('accepte aussi le point', () => {
    monter()
    fireEvent.change(montant(), { target: { value: '12.50' } })
    valider()
    expect(addDepense.mock.calls[0][0].montant).toBe(12.5)
  })

  it('ignore les caractères qui ne sont pas un montant', () => {
    monter()
    fireEvent.change(montant(), { target: { value: '1a2b,5€' } })
    expect(montant().value).toBe('12,5')
  })

  it('refuse un montant vide ou nul', () => {
    monter()
    valider()
    fireEvent.change(montant(), { target: { value: '0' } })
    valider()
    expect(addDepense).not.toHaveBeenCalled()
  })

  it('transmet le libellé et le compte choisi', () => {
    monter()
    fireEvent.change(montant(), { target: { value: '40' } })
    fireEvent.change(screen.getByPlaceholderText(/Quoi/i), { target: { value: 'Resto' } })
    fireEvent.change(screen.getByLabelText(/Compte à débiter/i), { target: { value: 'c2' } })
    valider()
    expect(addDepense).toHaveBeenCalledWith({ montant: 40, libelle: 'Resto', compteId: 'c2' })
  })

  it('vide le formulaire après enregistrement, prêt pour la suivante', () => {
    monter()
    fireEvent.change(montant(), { target: { value: '40' } })
    valider()
    expect(montant().value).toBe('')
  })
})

// Une régularisation (🔄) peut venir d'une vraie dépense OU d'une erreur de
// saisie déjà réparée à la main (ex. le bouton ± cliqué par erreur sur un
// solde). La supprimer sans poser la question recréditerait un compte déjà
// juste, doublant l'argent — c'est le bug qu'on a constaté en prod.
describe('Supprimer une régularisation', () => {
  const bilanAvecAuto = bilanDuMois({
    depenses: [{ id: 'r1', date: '2026-08-10', montant: 900, libelle: 'Dépenses non détaillées', compteId: 'c1', auto: true }],
    recurrentes: [],
    budgetObligatoire: 1500,
    budgetPlaisir: 250,
    joursAvantPaie: 17,
    today: new Date(2026, 7, 15),
  })
  const monterAvecAuto = () => render(<SectionLoisir bilan={bilanAvecAuto} />)
  const ouvrirSuppression = () => {
    monterAvecAuto()
    fireEvent.click(screen.getByLabelText(/Supprimer Dépenses non détaillées/i))
  }

  it('ne supprime pas directement : elle ouvre un choix', () => {
    ouvrirSuppression()
    expect(removeDepense).not.toHaveBeenCalled()
    expect(screen.getByText(/Supprimer cette régularisation/i)).toBeTruthy()
  })

  it('« Mon solde est déjà bon » supprime SANS recréditer', () => {
    ouvrirSuppression()
    fireEvent.click(screen.getByText(/Mon solde est déjà bon/i))
    expect(removeDepense).toHaveBeenCalledWith('r1', { recrediter: false })
  })

  it('« Recréditer » supprime en recréditant (comportement normal)', () => {
    ouvrirSuppression()
    fireEvent.click(screen.getByText(/Recréditer/i))
    expect(removeDepense).toHaveBeenCalledWith('r1')
  })

  it('une dépense ordinaire (🍿) se supprime toujours directement, sans poser la question', () => {
    const bilanOrdinaire = bilanDuMois({
      depenses: [{ id: 'd1', date: '2026-08-10', montant: 12, libelle: 'Café', compteId: 'c1' }],
      recurrentes: [],
      budgetObligatoire: 1500,
      budgetPlaisir: 250,
      joursAvantPaie: 17,
      today: new Date(2026, 7, 15),
    })
    render(<SectionLoisir bilan={bilanOrdinaire} />)
    fireEvent.click(screen.getByLabelText(/Supprimer Café/i))
    expect(removeDepense).toHaveBeenCalledWith('d1')
    expect(screen.queryByText(/Supprimer cette régularisation/i)).toBeNull()
  })
})

// « Prélevée le jour dit » (au-dessus) est une règle, pas un reçu — le
// journal est la preuve que chaque échéance est bien partie. Date fixée pour
// que « ce mois-ci » ne dépende pas du jour où le test tourne.
const AUJOURDHUI = new Date(2026, 7, 20) // 20 août 2026

describe('Ce mois-ci — même carte que côté Loisir, jamais repliée', () => {
  it("dit qu'aucun prélèvement n'a encore eu lieu, tant qu'aucune dépense fixe n'existe même", () => {
    render(<SectionObligatoire today={AUJOURDHUI} />)
    expect(screen.queryByText(/Ce mois-ci/i)).toBeNull() // rien à raconter : aucune dépense fixe déclarée
  })

  it("montre une dépense fixe déclarée, même si rien n'est encore débité ce mois-ci", () => {
    recurrentes = [{ id: 'r1', libelle: 'Loyer', montant: 750, jour: 5, actif: true }]
    render(<SectionObligatoire today={AUJOURDHUI} />)
    expect(screen.getByText(/Ce mois-ci/i)).toBeTruthy()
    expect(screen.getByText(/Rien d.appliqué pour l.instant/i)).toBeTruthy()
  })

  const carteCeMois = () => screen.getByText(/^Ce mois-ci/i).closest('.p-4')

  it('liste, sans repli, ce qui a été débité ce mois-ci', () => {
    recurrentes = [{ id: 'r1', libelle: 'Facture eau', montant: 42, jour: 5, actif: true }]
    recurrentesAppliquees = [
      { id: 'j1', recurrenteId: 'r1', libelle: 'Facture eau', montant: 42, compteId: 'c1', date: '2026-08-05' },
    ]
    render(<SectionObligatoire today={AUJOURDHUI} />)
    // Toujours visible : pas de bouton à cliquer pour la voir.
    expect(within(carteCeMois()).getByText(/Facture eau/i)).toBeTruthy()
    expect(within(carteCeMois()).getByText(/42,00 €|42 €/)).toBeTruthy()
  })

  it("ignore un débit d'un AUTRE mois : il va dans « Mois précédents », pas ici", () => {
    recurrentes = [{ id: 'r1', libelle: 'Facture eau', montant: 42, jour: 5, actif: true }]
    recurrentesAppliquees = [
      { id: 'j1', recurrenteId: 'r1', libelle: 'Facture eau', montant: 42, compteId: 'c1', date: '2026-07-05' },
    ]
    render(<SectionObligatoire today={AUJOURDHUI} />)
    expect(screen.getByText(/Rien d.appliqué pour l.instant/i)).toBeTruthy()
  })
})

describe('Mois précédents — repliés, pour ne pas encombrer une page faite pour ajouter', () => {
  it("n'apparaît pas tant qu'aucun mois révolu n'a de débit", () => {
    render(<SectionObligatoire today={AUJOURDHUI} />)
    expect(screen.queryByText(/Mois précédents/i)).toBeNull()
  })

  const carteMoisPrecedents = () => screen.getByText(/Mois précédents/i).closest('.p-4')

  it('replié par défaut, se déplie au clic', () => {
    recurrentesAppliquees = [
      { id: 'j1', recurrenteId: 'r1', libelle: 'Facture eau', montant: 750, compteId: 'c1', date: '2026-07-05' },
    ]
    render(<SectionObligatoire today={AUJOURDHUI} />)
    expect(within(carteMoisPrecedents()).queryByText(/Facture eau/i)).toBeNull()
    fireEvent.click(screen.getByText(/Mois précédents/i))
    expect(within(carteMoisPrecedents()).getByText(/Facture eau/i)).toBeTruthy()
  })

  it('groupe par mois, le plus récent en tête — sans le mois en cours', () => {
    recurrentesAppliquees = [
      { id: 'j1', recurrenteId: 'r1', libelle: 'Facture eau', montant: 750, compteId: 'c1', date: '2026-06-05' },
      { id: 'j2', recurrenteId: 'r1', libelle: 'Facture eau', montant: 750, compteId: 'c1', date: '2026-07-05' },
      { id: 'j3', recurrenteId: 'r1', libelle: 'Facture eau', montant: 750, compteId: 'c1', date: '2026-08-05' },
    ]
    render(<SectionObligatoire today={AUJOURDHUI} />)
    fireEvent.click(screen.getByText(/Mois précédents/i))
    const mois = within(carteMoisPrecedents()).getAllByText(/2026/i).map((el) => el.textContent)
    expect(mois).toEqual(['Juillet 2026', 'Juin 2026']) // pas « Août 2026 » : c'est le mois en cours
  })
})
