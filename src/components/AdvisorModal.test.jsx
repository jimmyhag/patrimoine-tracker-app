// @vitest-environment jsdom
//
// Spec « La somme à placer donne leur part aux projets » : ce que « Voici où
// mettre » affiche — la ligne Projets, les pourcentages « après », les textes
// sans cibles.
import { describe, expect, it, afterEach } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import AdvisorModal from './AdvisorModal'
import { computeGlobal } from '../utils/calculations'
import { formatEUR } from '../utils/format'

afterEach(cleanup)

const pocket = (v) => ({ items: v > 0 ? [{ date: '2026-01-01', montantBrut: v, prixAchat: 1, fraisPct: 0 }] : [], cours: 1 })
const japon = { id: 'p1', nom: 'Japon', montantCible: 3000, montantActuel: 0, dateCible: '' }

// Livret A 3 000 € = tout l'argent de secours (3 × 1 000) ; le courant garde
// 1 000 € jusqu'à la paie, le reste est à placer.
// Le 1er mars 2027, un lundi : jour de paie, sans avance au jour ouvré.
const situation = ({ courant = 3000, bourse = 2000, crypto = 0, parametres = {} } = {}) =>
  computeGlobal(
    {
      comptes: [
        { id: 'la', nom: 'Livret A', type: 'Épargne', solde: 3000, taux: 0 },
        { id: 'cc', nom: 'Compte courant', type: 'Courant', solde: courant, taux: 0 },
      ],
      bourse: pocket(bourse),
      cryptoEth: pocket(crypto),
      cryptoBtc: pocket(0),
      historique: [],
      projets: [japon],
      objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
      parametres: { cibleEpargne: 0, cibleBourse: 1, cibleCrypto: 0, profilProjets: 'equilibre', ...parametres },
    },
    { today: new Date(2027, 2, 1) }
  )

// Texte exact, espaces insécables compris : le matcher par défaut les
// normalise côté page mais pas côté attendu (« 800 € » sort de formatEUR).
const exact = (texte) => (_, el) => el?.textContent === texte
const monter = (g) => render(<AdvisorModal g={g} onClose={() => {}} />)
// Le bloc « Voici où mettre » : son titre et les lignes qui le suivent
const blocVoici = () => screen.getByText(/Voici où mettre/).parentElement
// Une ligne du plan, retrouvée par son libellé : le libellé, son sous-titre
// et son montant sont dans la même rangée.
const ligne = (label) => {
  const rangee = within(blocVoici())
    .getAllByText(label)
    .map((el) => el.parentElement.parentElement)
  expect(rangee).toHaveLength(1)
  return rangee[0]
}

describe('AdvisorModal — la somme à placer et les projets', () => {
  it('La ligne Projets dit où verser, avec le livret des projets', () => {
    // 2 000 € à placer, dont 800 € pour le Japon
    monter(situation({ parametres: { livretProjetsId: 'la' } }))
    const projets = within(ligne('Projets'))
    expect(projets.getByText(exact(formatEUR(800)))).toBeTruthy()
    // Sous-titre remplacé par « La part des projets ne tourne plus en boucle » (Q6)
    expect(projets.getByText(/pour que tes projets/).textContent).toBe(
      'sur ton Livret A · pour que tes projets aient 40 % de ton argent libre'
    )
  })

  it('La ligne Projets sans livret des projets', () => {
    monter(situation())
    const projets = within(ligne('Projets'))
    expect(projets.getByText(exact(formatEUR(800)))).toBeTruthy()
    expect(projets.getByText(/pour que tes projets/).textContent).toBe(
      'à garder en cash ou sur un livret · pour que tes projets aient 40 % de ton argent libre — note-le ensuite dans De côté'
    )
  })

  it('Une poche qui atteint sa cible affiche exactement sa cible', () => {
    // 1 000 € à placer : 400 € aux projets, 600 € qui amènent la bourse et
    // la crypto (1 500 € chacune) à 50 % des 3 600 € de la base.
    monter(
      situation({ courant: 2000, bourse: 1500, crypto: 1500, parametres: { cibleBourse: 0.5, cibleCrypto: 0.5 } })
    )
    for (const label of ['ETF & fonds', 'Crypto']) {
      const poche = within(ligne(label))
      expect(poche.getByText(exact(formatEUR(300)))).toBeTruthy()
      expect(poche.getByText(/passerait/).textContent).toMatch(/passerait de .+ à 50,0 % de ton patrimoine \(tu vises 50 %\)/)
    }
  })

  it('Sans cibles fixées, le reste renvoie vers Réglages', () => {
    // 1 000 € à placer, aucune cible : 400 € aux projets, 600 € restent
    monter(situation({ courant: 2000, parametres: { cibleBourse: 0 } }))
    expect(within(ligne('Projets')).getByText(exact(formatEUR(400)))).toBeTruthy()
    expect(within(blocVoici()).getByText(/Il resterait/).textContent).toBe(
      `Il resterait ${formatEUR(600)} : fixe ta répartition dans Réglages pour savoir où le placer.`
    )
    expect(screen.getByText(/je me contente de remplir ton argent de secours et tes projets/)).toBeTruthy()
  })
})

// Spec « La part des projets ne tourne plus en boucle » (Q6) : le sous-titre
// dit ce que vise le montant, et ce que les projets ont déjà.
describe('AdvisorModal — la part des projets ne tourne plus en boucle', () => {
  it('Le sous-titre dit ce que vise le montant', () => {
    // Le Livret A, livret des projets, porte 300 € au-delà du secours : il les
    // attribue au Japon. 2 000 € à placer sur le courant.
    const g = computeGlobal(
      {
        comptes: [
          { id: 'la', nom: 'Livret A', type: 'Épargne', solde: 3300, taux: 0 },
          { id: 'cc', nom: 'Compte courant', type: 'Courant', solde: 3000, taux: 0 },
        ],
        bourse: pocket(2000),
        cryptoEth: pocket(0),
        cryptoBtc: pocket(0),
        historique: [],
        projets: [japon],
        objectifs: { coutVieMensuel: 1000, fondsSecuriteMois: 3, jourPaie: 1 },
        parametres: { cibleEpargne: 0, cibleBourse: 1, cibleCrypto: 0, profilProjets: 'equilibre', livretProjetsId: 'la' },
      },
      { today: new Date(2027, 2, 1) }
    )
    monter(g)
    const projets = within(ligne('Projets'))
    expect(projets.getByText(exact(formatEUR(620)))).toBeTruthy()
    expect(projets.getByText(/pour que tes projets/).textContent).toBe(
      `sur ton Livret A · pour que tes projets aient 40 % de ton argent libre · ils ont déjà ${formatEUR(300)}`
    )
  })

  it('Le sous-titre sans rien de mis de côté ni livret des projets', () => {
    monter(situation())
    const projets = within(ligne('Projets'))
    expect(projets.getByText(/pour que tes projets/).textContent).toBe(
      'à garder en cash ou sur un livret · pour que tes projets aient 40 % de ton argent libre — note-le ensuite dans De côté'
    )
  })
})
