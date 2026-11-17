// @vitest-environment jsdom
//
// L'aide de « De côté » explique la seule question qui compte — et elle ne
// parle plus de date : c'est ce mot qui envoyait les projets vers la facture.
import { describe, expect, it, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import PageHelp from './PageHelp'

afterEach(cleanup)

describe('Aide « Comprendre cette page » de « De côté »', () => {
  it('L’aide de page ne parle plus de date précise', () => {
    render(<PageHelp page="misesDeCote" />)
    fireEvent.click(screen.getByRole('button', { name: /Comprendre cette page/ }))
    const t = document.body.textContent
    expect(t).toMatch(/sortira de toute façon/)
    expect(t).toMatch(/c'est moi qui décide/)
    expect(t).not.toMatch(/Tu dois payer à une date précise/)
  })

  it('L’aide de page explique le livret des projets', () => {
    render(<PageHelp page="misesDeCote" />)
    fireEvent.click(screen.getByRole('button', { name: /Comprendre cette page/ }))
    expect(document.body.textContent).toMatch(
      "Avec un livret des projets, c'est lui qui fait foi : ce qu'il porte au-delà du secours et des factures remplit tes projets tout seul."
    )
  })

  it("L'aide de page explique la facture couverte", () => {
    render(<PageHelp page="misesDeCote" />)
    fireEvent.click(screen.getByRole('button', { name: /Comprendre cette page/ }))
    expect(document.body.textContent).toMatch(
      "Une facture que l'argent libre de tes comptes couvre déjà ne te demande plus rien chaque mois : l'app la compte comme mise de côté."
    )
  })
})
