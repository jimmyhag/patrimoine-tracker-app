// @vitest-environment jsdom
import { describe, expect, it, afterEach } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { useEnLigne } from './useEnLigne'

afterEach(cleanup)

function Sonde() {
  return <span>{useEnLigne() ? 'en ligne' : 'coupé'}</span>
}

const simuler = (enLigne) =>
  act(() => {
    Object.defineProperty(navigator, 'onLine', { value: enLigne, configurable: true })
    window.dispatchEvent(new Event(enLigne ? 'online' : 'offline'))
  })

describe('useEnLigne', () => {
  it('suit la coupure et le retour du réseau', () => {
    render(<Sonde />)
    expect(screen.getByText('en ligne')).toBeTruthy()
    simuler(false)
    expect(screen.getByText('coupé')).toBeTruthy()
    simuler(true)
    expect(screen.getByText('en ligne')).toBeTruthy()
  })

  it('voit une coupure survenue AVANT le premier rendu', () => {
    // Le cas réel : l'app est ouverte alors que le téléphone est déjà en avion.
    // Sans la relecture dans l'effet, aucun événement n'arrive jamais et l'app
    // se croit connectée pour toujours.
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    render(<Sonde />)
    expect(screen.getByText('coupé')).toBeTruthy()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })
})
