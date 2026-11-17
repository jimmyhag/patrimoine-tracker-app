// @vitest-environment jsdom
//
// La carte « Mises de côté » de l'accueil : ce qui presse, en une ligne. Une
// facture échue (rouge) passe avant tout ; un projet daté en retard est signalé
// en orange — rien n'est dû, c'est une cible manquée, pas une dette.
import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { computeMisesDeCote } from '../utils/misesDeCote'

vi.mock('../contexts/DataContext', () => ({ useData: () => ({ data: {} }) }))
vi.mock('../contexts/ToastContext', () => ({ useToast: () => vi.fn() }))
vi.mock('../hooks/useHistory', () => ({ useHistory: () => ({ hasCurrentMonthSnapshot: true, takeSnapshot: vi.fn() }) }))

const { MisesDeCoteCard } = await import('./Dashboard')

afterEach(cleanup)

const texte = () => document.body.textContent.replace(/[  ]/g, ' ')
// 600 € de capacité, matelas plein, rythme ⚖️ : 240 €/mois pour les projets
const base = { capacite: 600, liquidites: 12000, matelasCible: 9000, today: '2026-08-12', profil: 'equilibre' }
// 2 400 € voulus dans 8 mois à 240 €/mois : 10 mois, soit 2 mois de retard
const japon = { id: 'japon', nom: 'Japon', emoji: '✈️', montantCible: 2400, montantActuel: 0, dateCible: '2027-03-01' }
const factureEchue = { id: 'impots', nom: 'Impôts', emoji: '🗓️', montantCible: 500, montantActuel: 0, dateCible: '2026-06', imposee: true }

describe('Carte « Mises de côté » de l’accueil', () => {
  it('L’accueil signale un projet daté en retard, en orange', () => {
    const plan = computeMisesDeCote({ ...base, data: { projets: [japon] } })
    expect(plan.souples[0].retardMois).toBe(2)
    render(<MisesDeCoteCard plan={plan} onNavigate={vi.fn()} />)
    const alerte = screen.getByText(/Japon — en retard de 2 mois sur ta date/)
    expect(alerte.textContent.replace(/[  ]/g, ' ')).toMatch(/✈️ Japon — en retard de 2 mois sur ta date/)
    expect(alerte.className).toMatch(/text-amber-500/)
  })

  it('Une facture échue passe avant un projet en retard sur l’accueil', () => {
    const plan = computeMisesDeCote({ ...base, data: { projets: [factureEchue, japon] } })
    expect(plan.souples[0].enRetard).toBe(true)
    render(<MisesDeCoteCard plan={plan} onNavigate={vi.fn()} />)
    const alerte = screen.getByText(/Impôts — échéance passée, à régler/)
    expect(alerte.className).toMatch(/text-red-500/)
    expect(texte()).not.toMatch(/en retard de/)
  })
})

// Spec « Une facture déjà couverte par les comptes », Q10 : la couverture ne
// fait jamais disparaître l'alerte rouge d'une facture échue.
describe('Une facture déjà couverte par les comptes', () => {
  it('Une facture échue couverte reste à régler', () => {
    const plan = computeMisesDeCote({ ...base, epargneSecurisee: 9000, excedentCourant: 2000, data: { projets: [factureEchue] } })
    expect(plan.imposees[0].couvertParComptes).toBe(500)
    render(<MisesDeCoteCard plan={plan} onNavigate={vi.fn()} />)
    expect(screen.getByText(/Impôts — échéance passée, à régler/).className).toMatch(/text-red-500/)
  })

  it("L'accueil annonce une facture couverte qui arrive", () => {
    // Août 2026 : la facture tombe en septembre, le mois prochain
    const voyage = { id: 'voyage', nom: 'Voyage Maroc', emoji: '✈️', montantCible: 700, montantActuel: 0, dateCible: '2026-09', imposee: true }
    const plan = computeMisesDeCote({ ...base, epargneSecurisee: 9000, excedentCourant: 2000, data: { projets: [voyage] } })
    expect(plan.imposees[0]).toMatchObject({ couvertEntier: true, echue: false })
    render(<MisesDeCoteCard plan={plan} onNavigate={vi.fn()} />)
    expect(texte()).toMatch(/Prochaine échéance : ✈️ Voyage Maroc — déjà couverte par tes comptes/)
    expect(texte()).not.toMatch(/\/mois pendant/)
  })
})
