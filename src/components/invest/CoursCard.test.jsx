// @vitest-environment jsdom
//
// La carte cours porte le garde-fou de B-06 : sans cours connu, on n'affiche
// PAS « 0 € · −100 % » — deux chiffres faux présentés comme sûrs.
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import CoursCard from './CoursCard'
import { SECTIONS } from '../../utils/constants'
import { aggregatePurchases } from '../../utils/calculations'

afterEach(cleanup)

const config = SECTIONS.cryptoEth
const achats = [{ date: '2026-01-01', montantBrut: 300, prixAchat: 30, fraisPct: 0 }]
const monter = (cours, { coursAt, lastRefresh = null } = {}) =>
  render(
    <CoursCard
      config={config}
      cours={cours}
      coursAt={coursAt}
      agg={aggregatePurchases(achats, cours)}
      onCoursChange={vi.fn()}
      onRefresh={vi.fn()}
      refreshing={false}
      lastRefresh={lastRefresh}
    />
  )

describe('CoursCard', () => {
  it('affiche la valeur et la performance quand le cours est connu', () => {
    monter(40)
    expect(screen.getByText(/400/)).toBeTruthy() // 10 unités × 40 €
    expect(screen.queryByText(/Cours inconnu/i)).toBeNull()
  })

  it('ne valorise pas à 0 € quand le cours est inconnu (B-06)', () => {
    monter(0)
    expect(screen.getByText('—')).toBeTruthy()
    expect(screen.getByText(/Cours inconnu : non valorisé/i)).toBeTruthy()
    // Et il dit ce qu'on sait de sûr : la quantité et ce qui a été investi
    expect(screen.getByText(/Tu détiens/i).textContent).toMatch(/10 ETH/)
    expect(screen.getByText(/Tu détiens/i).textContent).toMatch(/300/)
  })

  it('donne un nom accessible au champ de cours', () => {
    monter(40)
    expect(screen.getByLabelText(/Cours ETH/i)).toBeTruthy()
  })
})

// L'heure du cours à côté de l'heure de la vérification : un cours de la
// veille vérifié il y a une minute ne doit plus se lire comme frais.
describe('Les cours de bourse en direct', () => {
  // Nous sommes le 27/10/2026, 16h00 à Paris (UTC+1)
  const MAINTENANT = new Date('2026-10-27T15:00:00.000Z')
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(MAINTENANT)
  })
  afterEach(() => vi.useRealTimers())
  const ligneAide = () => screen.getByText(/Via Coinbase/).textContent

  it("La carte affiche l'heure d'un cours du jour", () => {
    monter(40, { coursAt: '2026-10-27T14:42:00.000Z', lastRefresh: MAINTENANT.getTime() - 60000 })
    expect(ligneAide()).toContain('cours de 15h42 · màj il y a 1 min')
  })

  it("La carte affiche le jour d'un cours plus ancien", () => {
    monter(40, { coursAt: '2026-10-24T15:35:00.000Z', lastRefresh: MAINTENANT.getTime() - 60000 })
    expect(ligneAide()).toContain('cours du 24/10 à 17h35 · màj il y a 1 min')
  })

  it("Sans heure connue, la carte n'invente rien", () => {
    monter(40, { coursAt: null, lastRefresh: MAINTENANT.getTime() - 60000 })
    expect(ligneAide()).not.toMatch(/cours de|cours du/)
    expect(ligneAide()).toContain('màj il y a 1 min')
  })
})
