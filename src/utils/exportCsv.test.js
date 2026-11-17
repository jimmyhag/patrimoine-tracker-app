// Tests de l'export CSV du journal : format FR (« ; », virgule), types, échappement.
import { describe, expect, it } from 'vitest'
import { aggregatePurchases } from './calculations'
import { buildJournalCsv } from './exportCsv'

const config = { key: 'bourse', unit: 'parts', qtyDecimals: 4 }

describe('buildJournalCsv', () => {
  const rows = aggregatePurchases(
    [
      { date: '2026-01-10', montantBrut: 100, prixAchat: 10, fraisPct: 0.01, plateforme: 'Trade Republic' },
      { date: '2026-03-01', type: 'vente', qte: 5, prixVente: 14, fraisPct: 0, plateforme: 'Trade Republic' },
      { date: '2026-02-01', type: 'don', qte: 1, plateforme: 'Autre' },
    ],
    12
  ).rows

  it('produit BOM, en-tête FR et une ligne par opération en ordre chronologique', () => {
    const csv = buildJournalCsv(rows, config)
    expect(csv.startsWith('\ufeff')).toBe(true)
    const lines = csv.slice(1).split('\r\n')
    expect(lines).toHaveLength(4)
    expect(lines[0]).toBe(
      'Date;Type;Plateforme;Quantité (parts);Prix (€);Montant brut (€);Frais (€);Montant net (€);Valeur actuelle (€);PnL (€);PnL (%)'
    )
    expect(lines[1].startsWith('2026-01-10;Achat;Trade Republic;9,9000;10,00;100,00;1,00;99,00;')).toBe(true)
    expect(lines[2].startsWith('2026-02-01;Cadeau;Autre;1,0000;')).toBe(true)
    expect(lines[3].startsWith('2026-03-01;Vente;Trade Republic;-5,0000;14,00;70,00;0,00;70,00;;')).toBe(true)
  })

  it('reprend le PnL réalisé des ventes (mêmes formules que le journal)', () => {
    const csv = buildJournalCsv(rows, config)
    const vente = csv.split('\r\n').find((l) => l.includes(';Vente;'))
    // 5 u sorties au PRU dilué par le cadeau (99 ÷ 10,9) ⇒ 70 − 45,41 ≈ +24,59
    expect(vente.split(';')[9]).toBe('24,59')
  })

  it('échappe séparateurs et guillemets dans la plateforme', () => {
    const csv = buildJournalCsv(
      [{ date: '2026-01-01', montantBrut: 10, prixAchat: 1, fraisPct: 0, qte: 10, plateforme: 'Ma "banque" ; perso' }],
      config
    )
    expect(csv).toContain('"Ma ""banque"" ; perso"')
  })
})
