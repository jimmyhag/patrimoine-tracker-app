// @vitest-environment jsdom
//
// Le formulaire d'opération : c'est LUI qui décide ce qui part en base et
// combien un compte est débité. Les calculs sont testés ailleurs ; ici on
// vérifie le contrat du composant — ce qu'il pré-remplit, ce qu'il refuse,
// et ce qu'il transmet exactement.
import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import PurchaseForm from './PurchaseForm'
import { SECTIONS } from '../../utils/constants'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const config = SECTIONS.cryptoEth
const comptes = [
  { id: 'c1', nom: 'Compte courant', type: 'Courant', solde: 1240 },
  { id: 'c2', nom: 'Livret A', type: 'Épargne', solde: 8500 },
]
const monter = (props = {}) => {
  const onSave = vi.fn()
  const onClose = vi.fn()
  render(<PurchaseForm config={config} comptes={comptes} onSave={onSave} onClose={onClose} {...props} />)
  return { onSave, onClose }
}
const champ = (label) => screen.getByLabelText(new RegExp(label, 'i'))
const enregistrer = () => fireEvent.submit(document.getElementById('purchase-form'))

describe('PurchaseForm — achat', () => {
  it('pré-remplit le prix avec le cours du jour (U-01)', () => {
    monter({ cours: 3150 })
    expect(champ("Prix d'achat").value).toBe('3150')
    expect(screen.getByText(/Cours du jour/i)).toBeTruthy()
  })

  it('laisse le prix vide quand aucun cours n’est connu', () => {
    monter({ cours: 0 })
    expect(champ("Prix d'achat").value).toBe('')
  })

  it('ne pré-remplit pas à l’édition : le prix payé ce jour-là fait foi', () => {
    monter({
      cours: 3150,
      initial: { id: 'x', type: 'achat', date: '2026-01-10', plateforme: 'Deblock', montantBrut: '100', prixAchat: '2000', fraisPct: '' },
    })
    expect(champ("Prix d'achat").value).toBe('2000')
  })

  it('transmet l’achat et le compte à débiter', () => {
    const { onSave, onClose } = monter({ cours: 3150 })
    fireEvent.change(champ('Montant brut'), { target: { value: '100' } })
    enregistrer()
    expect(onSave).toHaveBeenCalledTimes(1)
    const [item, action] = onSave.mock.calls[0]
    expect(item).toMatchObject({ montantBrut: 100, prixAchat: 3150, plateforme: 'Deblock' })
    expect(item.type).toBeUndefined() // un achat n'a pas de type dans le schéma v1
    expect(action).toEqual({ compteId: 'c1' }) // le compte courant par défaut
    expect(onClose).toHaveBeenCalled()
  })

  it('refuse un montant nul ou un prix nul plutôt que d’écrire une ligne morte', () => {
    const { onSave } = monter({ cours: 3150 })
    enregistrer() // rien saisi
    fireEvent.change(champ('Montant brut'), { target: { value: '100' } })
    fireEvent.change(champ("Prix d'achat"), { target: { value: '0' } })
    enregistrer()
    expect(onSave).not.toHaveBeenCalled()
  })

  // Ce test a révélé que le champ « Frais » n'avait aucun nom accessible :
  // corrigé côté composant (aria-label), pas contourné côté test.
  it('convertit des frais saisis en euros en part du brut', () => {
    const { onSave } = monter({ cours: 100 })
    fireEvent.change(champ('Montant brut'), { target: { value: '200' } })
    fireEvent.click(screen.getByRole('button', { name: '€' }))
    fireEvent.change(champ('Frais en euros'), { target: { value: '2' } })
    enregistrer()
    expect(onSave.mock.calls[0][0].fraisPct).toBeCloseTo(0.01) // 2 € sur 200 €
  })
})

describe('PurchaseForm — vente et cadeau', () => {
  it('enregistre une vente avec sa quantité et son prix', () => {
    const { onSave } = monter({ cours: 3150, qteDetenue: 2, pru: 2000 })
    fireEvent.click(screen.getByRole('button', { name: /Vente/i }))
    fireEvent.change(champ('Qté'), { target: { value: '1' } })
    fireEvent.change(champ('Prix de vente'), { target: { value: '3200' } })
    enregistrer()
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: 'vente', qte: 1, prixVente: 3200 })
  })

  it('un cadeau n’a ni montant ni prix, et ne touche aucun compte', () => {
    const { onSave } = monter({ cours: 3150 })
    fireEvent.click(screen.getByRole('button', { name: /Cadeau/i }))
    fireEvent.change(champ('Qté'), { target: { value: '0.5' } })
    enregistrer()
    const [item, action] = onSave.mock.calls[0]
    expect(item).toMatchObject({ type: 'don', qte: 0.5, montantBrut: 0, prixAchat: 0 })
    expect(action).toBeNull() // rien à débiter : on n'a rien payé
  })
})
