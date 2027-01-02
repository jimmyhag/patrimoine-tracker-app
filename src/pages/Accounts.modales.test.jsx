// @vitest-environment jsdom
//
// Les deux gestes qui déplacent de l'argent entre comptes. Un virement mal
// appliqué invente ou détruit du patrimoine sans que rien ne le signale.
import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QuickUpdateModal, TransferModal } from './Accounts'
import { virement } from '../utils/depensesMois'

afterEach(cleanup)

const rows = [
  { id: 'c1', nom: 'Compte courant', type: 'Courant', solde: 1240, taux: 0 },
  { id: 'c2', nom: 'Livret A', type: 'Épargne', solde: 8500, taux: 0.017 },
]
const texte = () => document.body.textContent.replace(/[  ]/g, ' ')

describe('Màj rapide', () => {
  const monter = (props = {}) => {
    const onSave = vi.fn()
    render(<QuickUpdateModal rows={rows} moisPrecedent={null} onSave={onSave} onClose={vi.fn()} {...props} />)
    return { onSave }
  }

  it('pré-remplit chaque compte avec son solde actuel', () => {
    monter()
    expect(screen.getByLabelText(/Solde de Compte courant/i).value).toBe('1240')
    expect(screen.getByLabelText(/Solde de Livret A/i).value).toBe('8500')
  })

  it('donne un nom accessible à chaque champ — un par compte', () => {
    monter()
    // Sans ça, un lecteur d'écran annonçait « champ de saisie » trois fois
    expect(screen.getAllByLabelText(/Solde de /i)).toHaveLength(2)
  })

  it('transmet les soldes saisis, sans rattrapage par défaut', () => {
    const { onSave } = monter()
    fireEvent.change(screen.getByLabelText(/Solde de Compte courant/i), { target: { value: '1000' } })
    fireEvent.submit(document.querySelector('form'))
    const [soldes, finMois] = onSave.mock.calls[0]
    expect(soldes.c1).toBe('1000')
    expect(soldes.c2).toBe('8500') // inchangé, mais transmis
    expect(finMois).toBeNull()
  })

  it('montre l’écart de patrimoine avant de valider', () => {
    monter()
    fireEvent.change(screen.getByLabelText(/Solde de Compte courant/i), { target: { value: '1000' } })
    expect(texte()).toMatch(/-240/) // 1240 → 1000
  })

  it('le rattrapage dit de ne pas compter la paie mise à part', () => {
    const decembre = { label: 'Décembre 2026', revenu: 2000, paieMiseAPart: 2000 }
    monter({ moisPrecedent: decembre })
    fireEvent.click(screen.getByRole('checkbox'))
    expect(texte()).toMatch(/N'y compte pas ta paie .* reçue en avance \(2.000/)

    cleanup()
    monter({ moisPrecedent: { ...decembre, paieMiseAPart: 0 } })
    fireEvent.click(screen.getByRole('checkbox'))
    expect(texte()).not.toMatch(/N'y compte pas ta paie/)
  })

  it('signale un livret qui monte sans que son compte lié baisse', () => {
    const lies = [rows[0], { ...rows[1], lieId: 'c1' }]
    render(<QuickUpdateModal rows={lies} moisPrecedent={null} onSave={vi.fn()} onClose={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/Solde de Livret A/i), { target: { value: '9000' } })
    // +500 sur le livret sans baisse du courant : de l'argent créé de rien
    expect(texte()).toMatch(/500/)
  })
})

describe('Virement', () => {
  const monter = () => {
    const onSave = vi.fn()
    render(<TransferModal rows={rows} onSave={onSave} onClose={vi.fn()} />)
    return { onSave }
  }

  it('transmet le virement demandé', () => {
    const { onSave } = monter()
    fireEvent.change(screen.getByLabelText(/Montant/i), { target: { value: '500' } })
    fireEvent.submit(document.querySelector('form'))
    expect(onSave).toHaveBeenCalledWith({ deId: 'c1', versId: 'c2', montant: 500 })
  })

  it('refuse un montant nul', () => {
    const { onSave } = monter()
    fireEvent.submit(document.querySelector('form'))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('ne bloque pas un découvert, mais le montre', () => {
    monter()
    fireEvent.change(screen.getByLabelText(/Montant/i), { target: { value: '5000' } })
    // 5 000 € depuis un compte à 1 240 € : c'est une faute de frappe, pas une
    // fraude — on la signale sans l'interdire.
    expect(texte()).toMatch(/découvert|-3 ?760/i)
  })

  it('l’invariant du virement : la somme des comptes ne bouge pas', () => {
    // Le composant délègue à `virement` ; on vérifie ici le contrat des deux.
    const avant = rows.reduce((s, c) => s + c.solde, 0)
    const apres = virement(rows, { deId: 'c1', versId: 'c2', montant: 500 })
    expect(apres.reduce((s, c) => s + c.solde, 0)).toBe(avant)
    expect(apres.find((c) => c.id === 'c1').solde).toBe(740)
    expect(apres.find((c) => c.id === 'c2').solde).toBe(9000)
  })
})

// Ce comportement a déjà été perdu une fois dans une fusion : sans test, rien
// ne le signale — le formulaire s'ouvre, il est simplement pré-rempli de
// travers, et on ne s'en aperçoit qu'en le lisant.
describe('Virement — le compte de départ', () => {
  const monter = (props = {}) =>
    render(<TransferModal rows={rows} onSave={vi.fn()} onClose={vi.fn()} {...props} />)

  it('part du compte ouvert quand on vient de sa fiche', () => {
    monter({ depuisId: 'c2' })
    expect(screen.getByLabelText(/Depuis/i).value).toBe('c2')
    // …et la destination n'est jamais le même compte des deux côtés
    expect(screen.getByLabelText(/Vers/i).value).toBe('c1')
  })

  it('retombe sur le premier compte courant depuis la grille', () => {
    monter()
    expect(screen.getByLabelText(/Depuis/i).value).toBe('c1')
    expect(screen.getByLabelText(/Vers/i).value).toBe('c2')
  })

  it('ignore un compte ouvert qui n’existe plus', () => {
    monter({ depuisId: 'supprime' })
    expect(screen.getByLabelText(/Depuis/i).value).toBe('c1')
  })
})
