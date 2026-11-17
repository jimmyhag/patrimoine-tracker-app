// @vitest-environment jsdom
//
// Plusieurs appareils sur le même compte (docs/specs/synchro-multi-appareils.md),
// vu depuis l'écran des projets : la vraie page, le vrai DataProvider, et le
// faux service Firestore qui garde la version du serveur à part de ce que
// l'appareil a reçu.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import Savings from './Savings'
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
    { id: 'courant', nom: 'Compte courant', type: 'Courant', solde: 1240 },
    { id: 'livretA', nom: 'Livret A', type: 'Épargne', produit: 'livretA', solde: 8500 },
    { id: 'ldds', nom: 'LDDS', type: 'Épargne', produit: 'ldds', solde: 3200 },
  ],
  projets: [{ id: 'velo', libelle: 'Vélo', montantCible: 600, montantActuel: 100 }],
  parametres: { livretProjetsId: 'livretA', profilProjets: 'equilibre' },
}

beforeEach(() => {
  localStorage.clear()
  toast.mockClear()
})
afterEach(cleanup)

describe('Plusieurs appareils sur le même compte', () => {
  it('Changer un réglage ne remet pas les autres à leur ancienne valeur', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    // Comme dans l'app : l'écran ne s'affiche qu'une fois le document chargé
    const QuandCharge = ({ children }) => (useData().data ? children : null)
    render(
      <DataProvider service={faux.service}>
        <QuandCharge>
          <Savings onNavigate={() => {}} />
        </QuandCharge>
      </DataProvider>
    )
    const tranquille = await screen.findByRole('button', { name: /Tranquille/ })
    // Un autre appareil choisit le LDDS ; celui-ci ne l'a pas vu
    faux.ecrireDepuisUnAutreAppareil({ parametres: { livretProjetsId: 'ldds' } })

    fireEvent.click(tranquille)

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(faux.document().parametres).toMatchObject({ livretProjetsId: 'ldds', profilProjets: 'tranquille' })
  })
})
