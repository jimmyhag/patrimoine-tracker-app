// @vitest-environment jsdom
//
// Plusieurs appareils sur le même compte (docs/specs/synchro-multi-appareils.md),
// vu depuis le formulaire d'un compte : la vraie page, le vrai DataProvider,
// et le faux service Firestore qui garde la version du serveur à part de ce
// que l'appareil a reçu.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Accounts from './Accounts'
import { DataProvider, useData } from '../contexts/DataContext'
import { creerFirestoreFaux } from '../services/firestoreFaux'

// Des références stables : un nouvel utilisateur à chaque rendu rouvrirait
// l'écouteur sans fin.
const { utilisateur, toast } = vi.hoisted(() => ({ utilisateur: { uid: 'moi' }, toast: vi.fn() }))
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: utilisateur }) }))
vi.mock('../contexts/ToastContext', () => ({ useToast: () => toast }))
// Le vrai service est le défaut du DataProvider : pas de connexion Firebase ici
vi.mock('../firebase', () => ({ db: null, auth: null }))

const DOCUMENT = {
  comptes: [
    { id: 'courant', nom: 'Compte courant', banque: 'Ma banque', type: 'Courant', solde: 1240, taux: 0 },
    { id: 'livretA', nom: 'Livret A', banque: 'Ma banque', type: 'Épargne', produit: 'livretA', solde: 8500, taux: 0 },
  ],
}

beforeEach(() => {
  localStorage.clear()
  toast.mockClear()
})
afterEach(cleanup)

describe('Plusieurs appareils sur le même compte', () => {
  it("Une correction de solde égale à l'ancienne valeur est enregistrée", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    // Comme dans l'app : l'écran ne s'affiche qu'une fois le document chargé
    const QuandCharge = ({ children }) => (useData().data ? children : null)
    render(
      <DataProvider service={faux.service}>
        <QuandCharge>
          <Accounts />
        </QuandCharge>
      </DataProvider>
    )
    fireEvent.click(await screen.findByText('Compte courant'))
    fireEvent.click(await screen.findByRole('button', { name: 'Modifier le compte' }))
    const champSolde = await screen.findByLabelText(/Solde/)
    expect(champSolde.value).toBe('1240') // formulaire ouvert à 1 240 €

    // Un autre appareil passe le solde à 1 300 € ; celui-ci ne l'a pas vu
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      comptes: d.comptes.map((c) => (c.id === 'courant' ? { ...c, solde: 1300 } : c)),
    }))

    // L'utilisateur retape 1 240 € (« ma banque dit 1 240 ») et enregistre
    fireEvent.change(champSolde, { target: { value: '' } })
    fireEvent.change(champSolde, { target: { value: '1240' } })
    fireEvent.submit(document.querySelector('#account-form'))

    await waitFor(() => expect(faux.document().comptes.find((c) => c.id === 'courant').solde).toBe(1240))
  })
})
