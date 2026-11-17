// @vitest-environment jsdom
import { describe, expect, it, afterEach } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import DepensesCard from './DepensesCard'
import { bilanDuMois } from '../../utils/depensesMois'

afterEach(cleanup)

const bilan = (o = {}) =>
  bilanDuMois({
    depenses: [{ id: 'd1', date: '2026-08-10', montant: 40, libelle: 'Resto' }],
    recurrentes: [{ id: 'r1', libelle: 'Loyer', montant: 900, jour: 5, actif: true }],
    budgetObligatoire: 1500,
    budgetPlaisir: 250,
    joursAvantPaie: 17,
    today: new Date(2026, 7, 15),
    ...o,
  })

describe('DepensesCard', () => {
  it('résume le mois : ce qui est dépensé et ce qu’il reste', () => {
    render(<DepensesCard bilan={bilan()} />)
    const t = document.body.textContent
    expect(t).toMatch(/Obligatoire/)
    expect(t).toMatch(/900/) // le loyer déjà prélevé
    expect(t).toMatch(/40/) // la dépense plaisir
  })

  it('reste une invitation lisible quand rien n’est encore renseigné', () => {
    // La carte ne disparaît pas : elle mène à la page, c'est son rôle. Elle ne
    // doit simplement afficher aucun chiffre trompeur.
    const vide = bilanDuMois({ today: new Date(2026, 7, 15) })
    const { container } = render(<DepensesCard bilan={vide} />)
    const t = container.textContent
    expect(t).toMatch(/Dépenses du mois/)
    expect(t).not.toMatch(/NaN|undefined/)
  })
})
