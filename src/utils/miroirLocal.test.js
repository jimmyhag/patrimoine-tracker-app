import { describe, expect, it, vi } from 'vitest'
import {
  dernierUid,
  ecrireFile,
  ecrireMiroir,
  effacerMiroir,
  lireFile,
  lireMiroir,
  oublierDernierUid,
  retenirDernierUid,
  viderFile,
} from './miroirLocal'

// Un localStorage de poche : le vrai n'existe pas dans un test Node, et
// l'injecter permet aussi de simuler un quota plein.
const faux = (initial = {}) => {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
    taille: () => m.size,
    brut: m,
  }
}

const DOC = { comptes: [{ id: 'c1', solde: 1240 }], objectifs: { revenuMensuel: 2500 } }

describe('le miroir rend ses données', () => {
  it('relit ce qu’il a écrit', () => {
    const s = faux()
    ecrireMiroir('moi', DOC, s)
    expect(lireMiroir('moi', s)).toEqual(DOC)
  })

  it('ne rend rien quand il n’a jamais rien vu', () => {
    expect(lireMiroir('moi', faux())).toBeNull()
  })
})

describe('deux comptes sur le même téléphone ne se croisent pas', () => {
  it('range par utilisateur', () => {
    const s = faux()
    ecrireMiroir('moi', DOC, s)
    expect(lireMiroir('voisin', s)).toBeNull()
  })

  it('la déconnexion efface le miroir du compte, et lui seul', () => {
    const s = faux()
    ecrireMiroir('moi', DOC, s)
    ecrireMiroir('voisin', { comptes: [] }, s)
    effacerMiroir('moi', s)
    expect(lireMiroir('moi', s)).toBeNull()
    expect(lireMiroir('voisin', s)).toEqual({ comptes: [] })
  })
})

describe('il ne travaille pas pour rien', () => {
  it('n’écrit pas deux fois le même document', () => {
    // Les cours se rafraîchissent en boucle : sans ça, on réécrirait tout le
    // document toutes les minutes.
    const s = faux()
    expect(ecrireMiroir('moi', DOC, s)).toBe(true)
    expect(ecrireMiroir('moi', { ...DOC }, s)).toBe(false)
    expect(ecrireMiroir('moi', { ...DOC, theme: 'light' }, s)).toBe(true)
  })
})

describe('il ne casse jamais l’app', () => {
  it('survit à un JSON corrompu', () => {
    expect(lireMiroir('moi', faux({ 'pt:miroir:moi': '{oops' }))).toBeNull()
  })

  it('refuse un contenu qui n’est pas un document', () => {
    expect(lireMiroir('moi', faux({ 'pt:miroir:moi': '[1,2,3]' }))).toBeNull()
    expect(lireMiroir('moi', faux({ 'pt:miroir:moi': 'null' }))).toBeNull()
  })

  it('encaisse un stockage qui refuse d’écrire (quota, navigation privée)', () => {
    const plein = { getItem: () => null, setItem: vi.fn(() => { throw new Error('QuotaExceeded') }), removeItem: () => {} }
    expect(ecrireMiroir('moi', DOC, plein)).toBe(false)
    expect(() => effacerMiroir('moi', plein)).not.toThrow()
  })

  it('sans utilisateur ni stockage, ne fait rien plutôt que de planter', () => {
    expect(lireMiroir(null, faux())).toBeNull()
    expect(lireMiroir('moi', null)).toBeNull()
    expect(ecrireMiroir(null, DOC, faux())).toBe(false)
    expect(ecrireMiroir('moi', null, faux())).toBe(false)
  })
})

describe('le dernier compte vu', () => {
  it('se retient et se relit', () => {
    const s = faux()
    retenirDernierUid('moi', s)
    expect(dernierUid(s)).toBe('moi')
  })
  it('n’existe pas au premier lancement', () => {
    expect(dernierUid(faux())).toBeNull()
  })
  it('s’oublie à la déconnexion', () => {
    const s = faux()
    retenirDernierUid('moi', s)
    oublierDernierUid(s)
    expect(dernierUid(s)).toBeNull()
  })
  it('encaisse un stockage indisponible', () => {
    expect(dernierUid(null)).toBeNull()
    expect(() => retenirDernierUid('moi', null)).not.toThrow()
    expect(() => oublierDernierUid(null)).not.toThrow()
  })
})

// M13 (docs/specs/synchro-multi-appareils.md) : deux onglets du même compte
// écrivent la même file ; aucun n'efface ce que l'autre y a mis.
describe('la file des opérations en attente', () => {
  const op = (id) => ({ id, nom: 'ajouterDepense', args: { id } })

  it("Deux onglets ne s'effacent pas leur file", () => {
    const s = faux()
    ecrireFile('moi', [op('a')], {}, s) // onglet 1
    ecrireFile('moi', [op('b')], {}, s) // onglet 2, qui n'a jamais vu « a »
    expect(lireFile('moi', s).map((o) => o.id)).toEqual(['a', 'b'])
    // L'onglet 1 voit « a » confirmée : il la retire, et elle seule
    ecrireFile('moi', [], { retirees: ['a'] }, s)
    expect(lireFile('moi', s).map((o) => o.id)).toEqual(['b'])
  })

  it('se vide, et ne rend rien de corrompu', () => {
    const s = faux({ 'pt:file:moi': 'pas du json' })
    expect(lireFile('moi', s)).toEqual([])
    ecrireFile('moi', [op('a')], {}, s)
    viderFile('moi', s)
    expect(lireFile('moi', s)).toEqual([])
  })
})
