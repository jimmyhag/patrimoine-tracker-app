// @vitest-environment jsdom
//
// Le cours d'une section, tel qu'il s'écrit dans les données.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useInvestSection } from './useInvestSection'

const patch = vi.fn()
let data = null
vi.mock('../contexts/DataContext', () => ({ useData: () => ({ data, patch }) }))

beforeEach(() => patch.mockClear())
afterEach(cleanup)

describe('Les cours de bourse en direct', () => {
  it("Une saisie à la main efface l'heure de cotation", () => {
    data = { bourse: { ticker: 'ESE.PA', items: [], cours: 30.2, coursAt: '2026-10-27T14:42:00.000Z' } }
    const { result } = renderHook(() => useInvestSection('bourse'))
    act(() => result.current.setCours(31))
    // Sans ce null, l'heure de l'ancien cours récupéré daterait le chiffre saisi
    expect(patch).toHaveBeenCalledWith({ bourse: { cours: 31, coursAt: null } })
  })
})
