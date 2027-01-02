// @vitest-environment jsdom
//
// La paie déclarée reçue (specs paie-en-avance et paie-du-mois-suivant) se règle dans le Conseiller :
// enregistrer la page Objectifs ne doit ni l'effacer ni la changer en nombre.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Goals from './Goals'
import { DataProvider, useData } from '../contexts/DataContext'
import { creerFirestoreFaux } from '../services/firestoreFaux'

// Des références stables : un nouvel utilisateur à chaque rendu rouvrirait
// l'écouteur sans fin.
const { utilisateur, toast } = vi.hoisted(() => ({ utilisateur: { uid: 'moi' }, toast: vi.fn() }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: utilisateur }) }))
vi.mock('../contexts/ToastContext', () => ({ useToast: () => toast }))
// Le vrai service est le défaut du DataProvider : pas de connexion Firebase ici
vi.mock('../firebase', () => ({ db: null, auth: null }))

afterEach(cleanup)

describe('Objectifs et paie déclarée', () => {
  it('Enregistrer les objectifs garde la paie déclarée', async () => {
    const faux = creerFirestoreFaux({
      objectifs: { coutVieMensuel: 1000, budgetLoisirs: 500, jourPaie: 1, paieRecueLe: '2026-12-30', paieRecueMontant: 2000 },
    })
    const QuandCharge = ({ children }) => (useData().data ? children : null)
    render(
      <DataProvider service={faux.service}>
        <QuandCharge>
          <Goals onNavigate={() => {}} />
        </QuandCharge>
      </DataProvider>
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(faux.document().objectifs).toMatchObject({ coutVieMensuel: 1000, paieRecueLe: '2026-12-30', paieRecueMontant: 2000 })
    // Pas renvoyée du tout : une page restée ouverte écraserait sinon une déclaration plus récente
    expect(JSON.stringify(faux.ecritures[0])).not.toMatch(/paieRecue/)
  })
})
