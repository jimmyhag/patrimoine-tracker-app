// Chaque crypto a une couleur que son détenteur connaît par cœur. Les afficher
// toutes en fuchsia parce qu'elles ne sont « ni BTC ni ETH » efface cette
// reconnaissance immédiate — on ne lit plus une pastille, on la déchiffre.
import { describe, expect, it } from 'vitest'
import {
  BOURSE,
  COULEURS_MARQUE,
  CRYPTO_AUTRE,
  couleurMarque,
  luminance,
  texteSur,
  visibleSurFondSombre,
} from './couleurSupport'

describe('couleurMarque', () => {
  it('rend à chaque crypto connue sa teinte', () => {
    expect(couleurMarque({ type: 'crypto', symbole: 'BNB' })).toBe(COULEURS_MARQUE.BNB)
    expect(couleurMarque({ type: 'crypto', symbole: 'sol' })).toBe(COULEURS_MARQUE.SOL)
    expect(couleurMarque({ type: 'crypto', symbole: ' BTC ' })).toBe(COULEURS_MARQUE.BTC)
  })

  it('garde le fuchsia pour une crypto inconnue', () => {
    expect(couleurMarque({ type: 'crypto', symbole: 'ZZZ9' })).toBe(CRYPTO_AUTRE)
    expect(couleurMarque({ type: 'crypto' })).toBe(CRYPTO_AUTRE)
  })

  it('met actions et ETF dans le vert de la poche bourse', () => {
    expect(couleurMarque({ type: 'etf' })).toBe(BOURSE)
    expect(couleurMarque({ type: 'action' })).toBe(BOURSE)
    expect(couleurMarque()).toBe(BOURSE)
  })

  // Le XRP officiel est presque noir : tel quel, sa pastille disparaîtrait
  // purement et simplement sur le thème sombre.
  it('éclaircit une teinte invisible sur fond noir, sans la dénaturer', () => {
    const brut = COULEURS_MARQUE.XRP
    const rendu = couleurMarque({ type: 'crypto', symbole: 'XRP' })
    expect(luminance(brut)).toBeLessThan(0.14)
    expect(luminance(rendu)).toBeGreaterThanOrEqual(0.14)
    expect(rendu).not.toBe(brut)
  })
})

describe('texteSur — le texte doit rester lisible sur la teinte', () => {
  it('passe en sombre sur les fonds clairs', () => {
    expect(texteSur(COULEURS_MARQUE.BNB)).toBe('#111827') // doré
    expect(texteSur('#ffffff')).toBe('#111827')
  })

  it('reste blanc sur les fonds foncés', () => {
    expect(texteSur(COULEURS_MARQUE.ADA)).toBe('#ffffff') // bleu nuit
    expect(texteSur('#000000')).toBe('#ffffff')
  })
})

describe('visibleSurFondSombre', () => {
  it('ne touche pas à une couleur déjà visible', () => {
    expect(visibleSurFondSombre(COULEURS_MARQUE.BNB)).toBe(COULEURS_MARQUE.BNB)
  })

  it('rend une teinte hexadécimale valable', () => {
    expect(visibleSurFondSombre('#000000')).toMatch(/^#[0-9a-f]{6}$/)
  })
})
