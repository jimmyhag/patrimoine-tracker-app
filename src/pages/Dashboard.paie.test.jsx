// @vitest-environment jsdom
//
// Spec « Une paie arrivée en avance n'est pas de l'argent à placer »
// (docs/specs/paie-en-avance.md), vue depuis le Conseiller de l'accueil : la
// vraie page, le vrai DataProvider et le faux service Firestore, pour lire ce
// que le bouton enregistre vraiment dans le document.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Dashboard from './Dashboard'
import { DataProvider, useData } from '../contexts/DataContext'
import { creerFirestoreFaux } from '../services/firestoreFaux'

// Des références stables : un nouvel utilisateur à chaque rendu rouvrirait
// l'écouteur sans fin.
const { utilisateur, toast } = vi.hoisted(() => ({ utilisateur: { uid: 'moi' }, toast: vi.fn() }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: utilisateur }) }))
vi.mock('../contexts/ToastContext', () => ({ useToast: () => toast }))
vi.mock('../hooks/useHistory', () => ({
  useHistory: () => ({ hasCurrentMonthSnapshot: true, takeSnapshot: vi.fn() }),
}))
// Le vrai service est le défaut du DataProvider : pas de connexion Firebase ici
vi.mock('../firebase', () => ({ db: null, auth: null }))
// jsdom n'a pas de ResizeObserver, qu'attendent les graphiques de l'accueil
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Budget du mois : 1 000 € d'obligatoire et 500 € de loisirs ; paie le 1er.
const document = (objectifs = {}) => ({
  comptes: [
    { id: 'livretA', nom: 'Livret A', type: 'Épargne', produit: 'livretA', solde: 3000 },
    { id: 'courant', nom: 'Compte courant', type: 'Courant', solde: 3000 },
  ],
  objectifs: { coutVieMensuel: 1000, budgetLoisirs: 500, fondsSecuriteMois: 3, jourPaie: 1, ...objectifs },
})

// L'horloge seule est figée : les promesses du faux service tournent normalement.
const le = (an, mois, jour) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(an, mois - 1, jour, 12))
}

// Comme dans l'app : l'écran ne s'affiche qu'une fois le document chargé
const QuandCharge = ({ children }) => (useData().data ? children : null)
const ouvrirLeConseiller = async (faux) => {
  render(
    <DataProvider service={faux.service}>
      <QuandCharge>
        <Dashboard onNavigate={() => {}} />
      </QuandCharge>
    </DataProvider>
  )
  fireEvent.click(await screen.findByRole('button', { name: /Tu peux placer|Conseiller —/ }))
  await screen.findByText(/pour vivre jusqu'à la prochaine paie/)
}
const boutonPaie = () => screen.queryByRole('button', { name: 'Ma paie est arrivée' })

beforeEach(() => {
  localStorage.clear()
  toast.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("Une paie arrivée en avance n'est pas de l'argent à placer", () => {
  it('le Conseiller propose de déclarer la paie dans les derniers jours', async () => {
    le(2026, 12, 30)
    await ouvrirLeConseiller(creerFirestoreFaux(document()))
    expect(boutonPaie()).not.toBeNull()

    cleanup()
    le(2026, 12, 20)
    await ouvrirLeConseiller(creerFirestoreFaux(document()))
    expect(boutonPaie()).toBeNull()
  })

  it('toucher « Ma paie est arrivée » enregistre la date du jour', async () => {
    le(2026, 12, 30)
    const faux = creerFirestoreFaux(document())
    await ouvrirLeConseiller(faux)

    fireEvent.click(boutonPaie())
    // Le 1er est le mois suivant : le montant est demandé (spec paie-du-mois-suivant)
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))

    await waitFor(() => expect(faux.document().objectifs.paieRecueLe).toBe('2026-12-30'))
    expect(await screen.findByText(/paie reçue le 30\/12/)).toBeTruthy()
    expect(boutonPaie()).toBeNull()
    // Le reste des objectifs n'a pas bougé
    expect(faux.document().objectifs).toMatchObject({ coutVieMensuel: 1000, budgetLoisirs: 500, jourPaie: 1 })
  })

  it('annuler la paie déclarée', async () => {
    le(2026, 12, 30)
    const faux = creerFirestoreFaux(document({ paieRecueLe: '2026-12-30' }))
    await ouvrirLeConseiller(faux)
    expect(screen.getByText(/paie reçue le 30\/12/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Annuler la paie reçue' }))

    await waitFor(() => expect(faux.document().objectifs.paieRecueLe ?? null).toBeNull())
    expect(await screen.findByRole('button', { name: 'Ma paie est arrivée' })).toBeTruthy()
    expect(screen.queryByText(/paie reçue le/)).toBeNull()
  })
})

describe('Une paie reçue avant le 1er compte dans le mois suivant', () => {
  it('« Ma paie est arrivée » demande le montant avant le 1er', async () => {
    le(2026, 12, 30)
    const faux = creerFirestoreFaux(document({ revenuMensuel: 2000 }))
    await ouvrirLeConseiller(faux)

    fireEvent.click(boutonPaie())
    expect(screen.getByLabelText('Montant de ta paie (€)').value).toBe('2000')
    expect(faux.document().objectifs.paieRecueLe ?? null).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))

    await waitFor(() =>
      expect(faux.document().objectifs).toMatchObject({ paieRecueLe: '2026-12-30', paieRecueMontant: 2000 })
    )
    expect(await screen.findByText(/comptée en janvier 2027/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Annuler la paie reçue' }))
    await waitFor(() =>
      expect(faux.document().objectifs).toMatchObject({ paieRecueLe: null, paieRecueMontant: null })
    )
  })

  it("l'accueil dit que l'écart du mois ne compte pas la paie de janvier", async () => {
    le(2026, 12, 30)
    const faux = creerFirestoreFaux({
      ...document({ paieRecueLe: '2026-12-30', paieRecueMontant: 2000 }),
      historique: [{ id: 'nov', date: '2026-11-30', liquidites: 3900, bourse: 0, crypto: 0 }],
    })
    await ouvrirLeConseiller(faux)
    expect(screen.getByText(/hors paie de janvier 2027/).textContent.replace(/\s/g, ' ')).toMatch(/^\+100 € ce mois-ci/)
  })

  it('une paie du mois en cours se déclare sans montant', async () => {
    le(2026, 12, 22)
    const faux = creerFirestoreFaux(document({ jourPaie: 25 }))
    await ouvrirLeConseiller(faux)
    fireEvent.click(boutonPaie())
    await waitFor(() => expect(faux.document().objectifs.paieRecueLe).toBe('2026-12-22'))
    expect(screen.queryByRole('button', { name: 'Valider' })).toBeNull()
  })
})
