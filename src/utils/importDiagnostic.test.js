import { describe, expect, it } from 'vitest'
import { diagnostiquerImport, masquerCellule, rapportAnonymeCsv } from './importDiagnostic'
import { parsePurchasesText } from './importPurchases'

describe('masquerCellule', () => {
  it('garde le vocabulaire : sans lui, impossible de corriger les ventes', () => {
    for (const mot of ['BUY', 'SELL', 'Rewards', 'Market buy', 'Trade Republic', 'Achat', 'Deblock'])
      expect(masquerCellule(mot)).toBe(mot)
  })
  it('garde les nombres et les dates : ce sont eux qui portent le format', () => {
    expect(masquerCellule('1 234,56')).toBe('1 234,56')
    expect(masquerCellule('08/08/2026')).toBe('08/08/2026')
  })
  it('efface une adresse de portefeuille', () => {
    const adr = '0x71C7656EC7ab88b098defB751B7401B5f6d8976F'
    expect(masquerCellule(adr)).not.toContain('71C7656')
  })
  it('efface un hash de transaction et un e-mail', () => {
    expect(masquerCellule('a3f9c2b1d4e5f60718293a4b5c6d7e8f')).toMatch(/^[X9]+$/)
    expect(masquerCellule('jean.dupont@exemple.fr')).not.toMatch(/dupont/)
  })
  it('efface une note libre trop longue pour être du vocabulaire', () => {
    expect(masquerCellule('Virement recu de Camille Exemple')).not.toMatch(/Camille/)
  })
})

describe('diagnostiquerImport', () => {
  const texte = 'Timestamp;Quantity Transacted;Spot Price\n2026-08-01;0,01;60000'
  it('désigne la colonne manquante plutôt que « fichier illisible »', () => {
    const d = diagnostiquerImport(texte, parsePurchasesText(texte))
    expect(d.find((p) => p.libelle.includes('montant')).ok).toBe(false)
    expect(d[0].ok).toBe(true) // une ligne de données a bien été vue
  })
  it('tout au vert quand le fichier passe', () => {
    const bon = 'date;montant;prix\n2026-08-01;50;3200'
    expect(diagnostiquerImport(bon, parsePurchasesText(bon)).every((p) => p.ok)).toBe(true)
  })
})

describe('rapportAnonymeCsv', () => {
  const texte =
    'Date;Wallet;Type;Montant de l\'ordre;Cours\n' +
    "08/08/2026;0x71C7656EC7ab88b098defB751B7401B5f6d8976F;Market buy;50,00;3 200,50\n" +
    "09/08/2026;0x71C7656EC7ab88b098defB751B7401B5f6d8976F;Rewards;0;3 210,00\n"
  const parsed = parsePurchasesText(texte)
  const rapport = rapportAnonymeCsv(texte, parsed, { app: 'abc1234' })

  it('emporte la ligne d’en-têtes telle quelle — c’est elle qui répare', () => {
    expect(rapport.entetes).toBe("Date;Wallet;Type;Montant de l'ordre;Cours")
    expect(rapport.separateur).toBe(';')
  })
  it('emporte le vocabulaire des lignes, pas les adresses', () => {
    const json = JSON.stringify(rapport)
    expect(json).not.toMatch(/71C7656/)
    expect(rapport.echantillon[0]).toMatch(/Market buy/)
    expect(rapport.echantillon[0]).toMatch(/50,00/)
  })
  it('emporte ce que le parseur a compris', () => {
    expect(rapport.lignes).toBe(2)
    expect(rapport.achatsReconnus).toBe(0)
    expect(rapport.app).toBe('abc1234')
    expect(rapport.erreurs[0]).toMatch(/En-têtes non reconnus/)
  })
  it('est rejouable : le rapport seul reproduit le refus', () => {
    const rejoue = parsePurchasesText([rapport.entetes, ...rapport.echantillon].join('\n'))
    expect(rejoue.purchases).toHaveLength(0)
    expect(rejoue.errors[0]).toMatch(/En-têtes non reconnus/)
  })
  it('ne plante pas sur un texte vide', () => {
    expect(rapportAnonymeCsv('', null).entetes).toBe('')
  })
})
