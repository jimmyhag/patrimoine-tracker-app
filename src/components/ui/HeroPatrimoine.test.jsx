// @vitest-environment jsdom
//
// La carte héro porte les garde-fous de B-01/B-02 : un compte à découvert doit
// rester VISIBLE, et les lignes d'un bloc doivent sommer à son total.
import { describe, expect, it, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import HeroPatrimoine from './HeroPatrimoine'
import { computeGlobal } from '../../utils/calculations'

afterEach(cleanup)

const monter = (comptes) =>
  render(
    <HeroPatrimoine
      g={computeGlobal(
        {
          comptes,
          bourse: { items: [{ date: '2026-01-01', montantBrut: 1000, prixAchat: 100, fraisPct: 0 }], cours: 120 },
          cryptoEth: { items: [], cours: 0 },
          cryptoBtc: { items: [], cours: 0 },
          historique: [],
          objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
          parametres: {},
        },
        { today: new Date(2026, 7, 15) }
      )}
    />
  )

// Les montants sont formatés en français : espaces insécables (U+202F, U+00A0)
// entre les milliers. On les normalise pour écrire des attentes lisibles.
const texte = () => document.body.textContent.replace(/[\u202f\u00a0]/g, ' ')

describe('HeroPatrimoine', () => {
  it('affiche le patrimoine et sa structure', () => {
    monter([{ id: 'a', nom: 'Courant', type: 'Courant', solde: 1000 }])
    expect(screen.getByText(/Patrimoine net total/i)).toBeTruthy()
    expect(texte()).toMatch(/Disponible/)
    expect(texte()).toMatch(/Investi/)
  })

  it('garde un compte à découvert visible, avec son signe (B-01)', () => {
    monter([
      { id: 'a', nom: 'Courant', type: 'Courant', solde: -400 },
      { id: 'b', nom: 'Livret', type: 'Épargne', produit: 'livretA', solde: 11700 },
    ])
    expect(texte()).toMatch(/Compte courant/)
    expect(texte()).toMatch(/-400/) // la ligne négative est bien là
    expect(texte()).toMatch(/11 ?300/) // et le bloc vaut la somme des deux
  })

  it('ne perd pas le bloc quand tout le cash est négatif (B-02)', () => {
    monter([{ id: 'a', nom: 'Courant', type: 'Courant', solde: -300 }])
    expect(texte()).toMatch(/Disponible/)
    expect(texte()).toMatch(/-300/)
  })
})
