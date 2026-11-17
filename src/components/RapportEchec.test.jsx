// @vitest-environment jsdom
//
// Le seul endroit de l'app qui envoie quelque chose ailleurs que dans les
// données de l'utilisateur. Trois garanties à tenir, et elles se testent :
// rien ne part sans accord, rien ne part deux fois, et le refus se respecte.
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import RapportEchec from './RapportEchec'

const envoyer = vi.fn(() => Promise.resolve(true))
const saveSettings = vi.fn()
let parametres = {}

vi.mock('../services/rapports', () => ({
  envoyerRapportSansBruit: (r) => envoyer(r),
}))
vi.mock('../hooks/useSettings', () => ({
  useSettings: () => ({ parametres, saveSettings }),
}))

const rapport = () => ({ version: 2, items: [], banque: 'LCL' })

beforeEach(() => {
  envoyer.mockClear()
  saveSettings.mockClear()
  parametres = {}
})
afterEach(cleanup)

describe('accord jamais demandé', () => {
  it('ne fait PARTIR aucun rapport tant que la question n’a pas été posée', () => {
    parametres = { rapportsAuto: null }
    render(<RapportEchec rapport={rapport} />)
    expect(envoyer).not.toHaveBeenCalled()
    expect(screen.getByText(/Envoyer, et automatiquement ensuite/)).toBeTruthy()
  })

  it('dit ce qui part avant de le demander', () => {
    parametres = { rapportsAuto: null }
    render(<RapportEchec rapport={rapport} />)
    expect(document.body.textContent).toMatch(/remplacés par des X/)
  })

  it('accepter enregistre le choix pour la suite', () => {
    parametres = { rapportsAuto: null }
    render(<RapportEchec rapport={rapport} />)
    fireEvent.click(screen.getByText(/Envoyer, et automatiquement ensuite/))
    expect(saveSettings).toHaveBeenCalledWith({ rapportsAuto: true })
  })

  it('refuser aussi — pour qu’on ne repose jamais la question', () => {
    parametres = { rapportsAuto: null }
    render(<RapportEchec rapport={rapport} />)
    fireEvent.click(screen.getByText(/Non merci/))
    expect(saveSettings).toHaveBeenCalledWith({ rapportsAuto: false })
  })
})

describe('accord donné', () => {
  it('envoie tout seul, une seule fois', async () => {
    parametres = { rapportsAuto: true }
    const { rerender } = render(<RapportEchec rapport={rapport} />)
    await waitFor(() => expect(envoyer).toHaveBeenCalledTimes(1))
    // Un rendu de plus (l'objet rapport change d'identité) ne doit pas
    // redéposer le même document.
    rerender(<RapportEchec rapport={() => rapport()} />)
    expect(envoyer).toHaveBeenCalledTimes(1)
  })

  it('le dit sans en faire un événement', async () => {
    parametres = { rapportsAuto: true }
    render(<RapportEchec rapport={rapport} />)
    await waitFor(() => expect(document.body.textContent).toMatch(/Rapport anonyme envoyé/))
  })

  it('un envoi qui échoue ne dit pas qu’il a réussi', async () => {
    parametres = { rapportsAuto: true }
    envoyer.mockImplementationOnce(() => Promise.resolve(false))
    render(<RapportEchec rapport={rapport} />)
    await waitFor(() => expect(document.body.textContent).toMatch(/non envoyé/))
  })
})

describe('accord refusé', () => {
  it('n’envoie rien', () => {
    parametres = { rapportsAuto: false }
    render(<RapportEchec rapport={rapport} />)
    expect(envoyer).not.toHaveBeenCalled()
    expect(screen.getByText(/Télécharger un rapport anonyme/)).toBeTruthy()
  })

  it('laisse quand même envoyer CELUI-CI à la main', async () => {
    parametres = { rapportsAuto: false }
    render(<RapportEchec rapport={rapport} />)
    fireEvent.click(screen.getByText(/Envoyer celui-ci/))
    await waitFor(() => expect(envoyer).toHaveBeenCalledTimes(1))
  })
})

it('sans rapport, rien ne s’affiche', () => {
  parametres = { rapportsAuto: true }
  const { container } = render(<RapportEchec rapport={null} />)
  expect(container.textContent).toBe('')
  expect(envoyer).not.toHaveBeenCalled()
})
