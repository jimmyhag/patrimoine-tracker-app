// @vitest-environment jsdom
//
// Spec « Une paie reçue avant le 1er compte dans le mois suivant »
// (docs/specs/paie-du-mois-suivant.md), vue depuis l'Historique.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import History from './History'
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

describe('Une paie reçue avant le 1er compte dans le mois suivant', () => {
  it("l'Historique dit quelle paie n'est pas comptée", async () => {
    const faux = creerFirestoreFaux({
      historique: [
        { id: 'nov', date: '2026-11-30', liquidites: 2900, bourse: 0, crypto: 0, trading: 0 },
        { id: 'dec', date: '2026-12-31', liquidites: 3000, bourse: 0, crypto: 0, trading: 0, paieMiseAPart: 2000 },
      ],
    })
    const QuandCharge = ({ children }) => (useData().data ? children : null)
    render(
      <DataProvider service={faux.service}>
        <QuandCharge>
          <History />
        </QuandCharge>
      </DataProvider>
    )

    // Le tableau (grand écran) et la liste (téléphone) coexistent dans jsdom :
    // on ouvre la ligne du téléphone, qui porte le total.
    const ligne = (await screen.findAllByRole('button', { name: /Décembre 2026/ })).find((b) => /3 000|3\s000/.test(b.textContent))
    fireEvent.click(ligne)
    const detail = within(ligne.parentElement)
    expect(detail.getByText('hors paie de janvier 2027').parentElement.textContent).toMatch(/2\s000/)
  })
})
