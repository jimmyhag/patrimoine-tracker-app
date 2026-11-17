import { describe, expect, it } from 'vitest'
import { onboardingRequis, progressionOnboarding, tachesOnboarding } from './onboarding'
import { FEATURES } from './tourFeatures'

const vide = { comptes: [], objectifs: {}, bourse: { items: [] }, cryptoEth: { items: [] }, cryptoBtc: { items: [] } }
const fonctionnel = {
  comptes: [{ id: 'a', nom: 'Courant', solde: 500 }],
  objectifs: { revenuMensuel: 2500, coutVieMensuel: 900 },
  bourse: { items: [] },
  cryptoEth: { items: [] },
  cryptoBtc: { items: [] },
}

describe('tachesOnboarding', () => {
  it('sur un compte neuf, les 3 indispensables sont à faire', () => {
    const requis = tachesOnboarding(vide).filter((t) => t.requis)
    expect(requis.map((t) => t.id)).toEqual(['compte', 'revenu', 'coutVie'])
    expect(requis.every((t) => !t.fait)).toBe(true)
  })

  it("déduit l'avancement des données, pas d'un drapeau", () => {
    const t = tachesOnboarding(fonctionnel)
    expect(t.find((x) => x.id === 'compte').fait).toBe(true)
    expect(t.find((x) => x.id === 'revenu').fait).toBe(true)
    expect(t.find((x) => x.id === 'coutVie').fait).toBe(true)
    expect(t.find((x) => x.id === 'epargne').fait).toBe(false)
  })

  it('un revenu à 0 ne compte pas comme renseigné', () => {
    const t = tachesOnboarding({ ...vide, objectifs: { revenuMensuel: 0, coutVieMensuel: 0 } })
    expect(t.find((x) => x.id === 'revenu').fait).toBe(false)
  })

  it('le tour n’est fait que quand TOUTES les cartes ont été essayées', () => {
    const toutes = Object.fromEntries(FEATURES.map((f) => [f.id, 1]))
    expect(tachesOnboarding(vide).find((x) => x.id === 'decouverte').fait).toBe(false)
    // une seule carte essayée ⇒ pas fait : en voir une n'apprend pas les autres
    expect(tachesOnboarding({ ...vide, tourEtapes: { releves: 1 } }).find((x) => x.id === 'decouverte').fait).toBe(false)
    // les anciens marquages globaux (ouvrir / « j'ai fait le tour ») ne comptent plus
    expect(tachesOnboarding({ ...vide, tourFaitLe: 1 }).find((x) => x.id === 'decouverte').fait).toBe(false)
    expect(tachesOnboarding({ ...vide, tourEtapes: toutes }).find((x) => x.id === 'decouverte').fait).toBe(true)
  })

  it('la découverte est conseillée, jamais bloquante', () => {
    // fonctionnel n'a pas ouvert le tour : l'app reste « complète » quand même
    expect(onboardingRequis(fonctionnel)).toBe(false)
  })

  it('reconnaît les placements dans n’importe quelle poche', () => {
    const avecBtc = { ...vide, cryptoBtc: { items: [{ id: 'x' }] } }
    expect(tachesOnboarding(avecBtc).find((x) => x.id === 'placements').fait).toBe(true)
  })

  it('survit à un document incomplet', () => {
    expect(() => tachesOnboarding(null)).not.toThrow()
    expect(() => tachesOnboarding({})).not.toThrow()
    expect(onboardingRequis({})).toBe(true)
  })
})

describe('onboardingRequis', () => {
  it('vrai tant qu’un indispensable manque, faux ensuite', () => {
    expect(onboardingRequis(vide)).toBe(true)
    expect(onboardingRequis({ ...fonctionnel, objectifs: { revenuMensuel: 2500 } })).toBe(true) // coût de vie manquant
    expect(onboardingRequis(fonctionnel)).toBe(false)
  })
  it('les tâches conseillées ne bloquent jamais', () => {
    // fonctionnel n'a ni épargne cible, ni placements, ni objectif
    expect(onboardingRequis(fonctionnel)).toBe(false)
  })
})

describe('progressionOnboarding', () => {
  it('compte séparément indispensables et conseillées', () => {
    const p = progressionOnboarding({ ...fonctionnel, objectifs: { ...fonctionnel.objectifs, epargneMensuelle: 400 } })
    expect(p.requisFaits).toBe(3)
    expect(p.requisTotal).toBe(3)
    expect(p.conseilsFaits).toBe(1)
    expect(p.complet).toBe(true)
  })
})
