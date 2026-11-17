// @vitest-environment jsdom
//
// La règle la plus délicate de l'app : hors ligne, « Firebase dit personne »
// ne veut pas dire « déconnecté ». Se tromper dans un sens rouvre une app vide
// à quelqu'un qui a ses données ; dans l'autre, ça montrerait les données de
// quelqu'un qui s'est vraiment déconnecté.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { AuthProvider, useAuth } from './AuthContext'
import { ecrireMiroir, retenirDernierUid } from '../utils/miroirLocal'

let emis = null // ce que Firebase annonce
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth, cb) => {
    cb(emis)
    return () => {}
  },
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('../firebase', () => ({ auth: { currentUser: null }, googleProvider: {} }))

function Sonde() {
  const { user, loading } = useAuth()
  if (loading) return <span>chargement</span>
  if (!user) return <span>écran de connexion</span>
  return <span>{user.uid} {user.enCache ? '(cache)' : '(vérifié)'}</span>
}

const monter = () => render(<AuthProvider><Sonde /></AuthProvider>)
const reseau = (ok) => Object.defineProperty(navigator, 'onLine', { value: ok, configurable: true })

beforeEach(() => {
  localStorage.clear()
  emis = null
  reseau(true)
})
afterEach(cleanup)

describe('quand Firebase reconnaît quelqu’un', () => {
  it('c’est lui, et il est vérifié', async () => {
    emis = { uid: 'moi' }
    monter()
    await waitFor(() => expect(screen.getByText(/moi \(vérifié\)/)).toBeTruthy())
  })
})

describe('quand Firebase dit « personne »', () => {
  it('EN LIGNE : c’est une vraie déconnexion, on demande de se connecter', async () => {
    retenirDernierUid('moi')
    ecrireMiroir('moi', { comptes: [] })
    reseau(true)
    monter()
    await waitFor(() => expect(screen.getByText('écran de connexion')).toBeTruthy())
  })

  it('HORS LIGNE avec des données sur l’appareil : on rouvre dessus, en cache', async () => {
    retenirDernierUid('moi')
    ecrireMiroir('moi', { comptes: [{ id: 'c1', solde: 10 }] })
    reseau(false)
    monter()
    await waitFor(() => expect(screen.getByText(/moi \(cache\)/)).toBeTruthy())
  })

  it('HORS LIGNE sans rien sur l’appareil : rien à montrer, donc écran de connexion', async () => {
    reseau(false)
    monter()
    await waitFor(() => expect(screen.getByText('écran de connexion')).toBeTruthy())
  })

  it('HORS LIGNE après une déconnexion : le compte a été oublié, on ne rouvre pas dessus', async () => {
    // Le cas qui compte pour la vie privée : quelqu'un se déconnecte, passe le
    // téléphone, l'autre coupe le réseau. Il ne doit rien retrouver.
    retenirDernierUid('moi')
    ecrireMiroir('moi', { comptes: [] })
    localStorage.removeItem('pt:dernierCompte')
    localStorage.removeItem('pt:miroir:moi')
    reseau(false)
    monter()
    await waitFor(() => expect(screen.getByText('écran de connexion')).toBeTruthy())
  })
})
