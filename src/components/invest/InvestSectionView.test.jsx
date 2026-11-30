// @vitest-environment jsdom
//
// Le bouton « Cours » d'une section d'investissement, avec la vraie vue, le
// vrai DataProvider, le faux service Firestore et le vrai service de cours sur
// un réseau simulé : ce qui compte, c'est ce qui arrive dans le document.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import InvestSectionView from './InvestSectionView'
import { DataProvider, useData } from '../../contexts/DataContext'
import { creerFirestoreFaux } from '../../services/firestoreFaux'

const { utilisateur, toast } = vi.hoisted(() => ({ utilisateur: { uid: 'moi' }, toast: vi.fn() }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: utilisateur }) }))
vi.mock('../../contexts/ToastContext', () => ({ useToast: () => toast }))
vi.mock('../../firebase', () => ({ db: null, auth: null }))

// 09h10 à Paris le lundi 30/11 = 08h10 UTC
const COURS_CONNU = { cours: 34.17, coursAt: '2026-11-30T08:10:00.000Z' }
// Publié le 28/11 à 01h16 (00h16 UTC), coté le 27/11 à 17h35 (16h35 UTC)
const FICHIER = {
  at: '2026-11-28T00:16:00.000Z',
  usdEur: 0.86,
  cours: {
    'ESE.PA': { price: 33.7725, currency: 'EUR', at: '2026-11-27T16:35:00.000Z' },
    'AI.PA': { price: 170, currency: 'EUR', at: '2026-11-27T16:35:00.000Z' },
  },
}

// Seul le fichier publié répond : aucune source directe
const seulLeFichier = () =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      if (!String(url).startsWith('/cours.json')) throw new Error('réseau')
      return { ok: true, status: 200, json: async () => FICHIER }
    })
  )

const toucherLeBoutonCours = async (document, sectionKey) => {
  const faux = creerFirestoreFaux(document)
  const QuandCharge = ({ children }) => (useData().data ? children : null)
  render(
    <DataProvider service={faux.service}>
      <QuandCharge>
        <InvestSectionView sectionKey={sectionKey} />
      </QuandCharge>
    </DataProvider>
  )
  fireEvent.click(await screen.findByRole('button', { name: /^Cours$/ }))
  // Le cours est reçu (et la vérification annoncée) avant qu'on regarde le document
  await waitFor(() => expect(toast).toHaveBeenCalledWith('Cours mis à jour', 'success'))
  return faux
}

beforeEach(() => {
  localStorage.clear()
  toast.mockClear()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Un cours publié est daté de sa cotation', () => {
  it('Le bouton Cours ne remplace pas un cours plus récent par un plus ancien', async () => {
    seulLeFichier()
    const faux = await toucherLeBoutonCours({ bourse: { ticker: 'ESE.PA', items: [], ...COURS_CONNU } }, 'bourse')
    expect(faux.document().bourse).toMatchObject(COURS_CONNU)
    expect(faux.ecritures).toHaveLength(0)
  })
})

// Décision Q6 : même règle pour le bouton d'un support personnalisé.
describe('le bouton Cours d’un support personnalisé', () => {
  it('ne remplace pas un cours plus récent par un plus ancien', async () => {
    seulLeFichier()
    const support = { id: 'a', nom: 'Air Liquide', type: 'action', ticker: 'AI.PA', items: [], ...COURS_CONNU }
    const faux = await toucherLeBoutonCours({ investissements: [support] }, 'inv:a')
    expect(faux.document().investissements[0]).toMatchObject(COURS_CONNU)
  })

  it('écrit un cours plus récent avec l’heure de sa cotation', async () => {
    seulLeFichier()
    const support = {
      id: 'a', nom: 'Air Liquide', type: 'action', ticker: 'AI.PA', items: [],
      cours: 168, coursAt: '2026-11-26T16:35:00.000Z',
    }
    const faux = await toucherLeBoutonCours({ investissements: [support] }, 'inv:a')
    await waitFor(() =>
      expect(faux.document().investissements[0]).toMatchObject({ cours: 170, coursAt: '2026-11-27T16:35:00.000Z' })
    )
  })
})
