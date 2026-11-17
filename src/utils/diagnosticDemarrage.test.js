import { describe, expect, it, vi } from 'vitest'
import { diagnosticDemarrage, diagnosticTexte, testerStockage } from './diagnosticDemarrage'

const faux = (initial = {}) => {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  }
}
const ligne = (points, motif) => points.find((p) => motif.test(p.libelle))

describe('testerStockage', () => {
  it('reconnaît un stockage sain', () => {
    expect(testerStockage(faux())).toEqual({ lisible: true, ecrivable: true })
  })
  it('reconnaît un stockage en lecture seule (navigation privée, quota plein)', () => {
    const s = { ...faux(), setItem: vi.fn(() => { throw new Error('QuotaExceeded') }) }
    expect(testerStockage(s)).toEqual({ lisible: true, ecrivable: false })
  })
  it('reconnaît un stockage totalement inaccessible', () => {
    const s = { getItem: () => { throw new Error('SecurityError') } }
    expect(testerStockage(s)).toEqual({ lisible: false, ecrivable: false })
  })
  it('ne plante pas sans stockage du tout', () => {
    expect(testerStockage(null)).toEqual({ lisible: false, ecrivable: false })
  })
})

describe('diagnosticDemarrage — chaque point élimine une cause', () => {
  it('appareil neuf : aucun compte retenu', () => {
    const p = diagnosticDemarrage({ stockage: faux(), enLigne: false, version: 'abc1234' })
    expect(ligne(p, /Version/).libelle).toContain('abc1234')
    expect(ligne(p, /Aucun compte retenu/).ok).toBe(false)
    // Sans compte, la question des données ne se pose pas
    expect(ligne(p, /donnée/)).toBeUndefined()
  })

  it('compte retenu mais aucune donnée copiée : c’est le miroir qui manque', () => {
    const p = diagnosticDemarrage({ stockage: faux({ 'pt:dernierCompte': 'moi' }), enLigne: false })
    expect(ligne(p, /Un compte a déjà été connecté/).ok).toBe(true)
    expect(ligne(p, /Aucune donnée conservée/).ok).toBe(false)
  })

  it('tout en place : la panne est ailleurs, et c’est déjà une information', () => {
    const s = faux({ 'pt:dernierCompte': 'moi', 'pt:miroir:moi': JSON.stringify({ comptes: [{ solde: 1 }] }) })
    const p = diagnosticDemarrage({ stockage: s, enLigne: false, swActif: true })
    expect(p.filter((x) => !x.ok)).toHaveLength(0)
    expect(ligne(p, /Données conservées/).libelle).toMatch(/ko/)
  })

  it('stockage muet : inutile de chercher du côté de l’authentification', () => {
    const p = diagnosticDemarrage({ stockage: null, enLigne: false })
    expect(ligne(p, /INACCESSIBLE/).ok).toBe(false)
  })

  it('service worker absent : l’app n’est pas vraiment servie hors ligne', () => {
    const p = diagnosticDemarrage({ stockage: faux(), enLigne: false, swActif: false })
    expect(ligne(p, /Service worker absent/).ok).toBe(false)
  })
})

describe('diagnosticTexte', () => {
  it('se colle dans un message', () => {
    const t = diagnosticTexte([{ ok: true, libelle: 'A' }, { ok: false, libelle: 'B' }])
    expect(t).toBe('[ok] A\n[!!] B')
  })
})
