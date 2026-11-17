// Tests du parseur d'import CSV : formats français, dates, frais % vs €, cadeaux.
import { describe, expect, it } from 'vitest'
import { parseDate, parseNumber, parsePurchasesText } from './importPurchases'

describe('parseNumber', () => {
  it('lit les formats français et anglais', () => {
    expect(parseNumber('1 234,56')).toBeCloseTo(1234.56)
    expect(parseNumber('1.234,56')).toBeCloseTo(1234.56)
    expect(parseNumber('1234.56')).toBeCloseTo(1234.56)
    expect(parseNumber('0,49 %')).toBeCloseTo(0.49)
    expect(parseNumber('12 €')).toBe(12)
    expect(parseNumber('abc')).toBeNull()
  })
})

describe('parseDate', () => {
  it('lit ISO et formats français, année sur 2 ou 4 chiffres', () => {
    expect(parseDate('2026-08-08')).toBe('2026-08-08')
    expect(parseDate('08/08/2026')).toBe('2026-08-08')
    expect(parseDate('8-8-2026')).toBe('2026-08-08')
    expect(parseDate('08/08/26')).toBe('2026-08-08')
    expect(parseDate('32/01/2026')).toBeNull()
    expect(parseDate('01/13/2026')).toBeNull()
  })
})

describe('parsePurchasesText', () => {
  it('parse un export Excel français (séparateur ;, en-têtes avec €)', () => {
    const csv = ["Date;Montant (€);Prix d'achat (€);Frais", '01/08/2025;100,00;512,30;0,49'].join('\n')
    const { purchases, errors } = parsePurchasesText(csv)
    expect(errors).toEqual([])
    expect(purchases).toHaveLength(1)
    expect(purchases[0]).toMatchObject({ date: '2025-08-01', montantBrut: 100, prixAchat: 512.3 })
    expect(purchases[0].fraisPct).toBeCloseTo(0.0049)
  })

  it('lit une colonne « Frais (€) » en euros malgré la normalisation', () => {
    const csv = 'date;montant;prix;Frais (€)\n01/08/2025;50;100;0,50'
    const { purchases } = parsePurchasesText(csv)
    expect(purchases[0].fraisPct).toBeCloseTo(0.01) // 0,50 € sur 50 €
  })

  it('bascule la colonne frais en euros avec fraisUnit=eur', () => {
    const csv = 'date;montant;prix;frais\n01/08/2025;50;100;0,50'
    expect(parsePurchasesText(csv).purchases[0].fraisPct).toBeCloseTo(0.005) // %
    expect(parsePurchasesText(csv, { fraisUnit: 'eur' }).purchases[0].fraisPct).toBeCloseTo(0.01)
  })

  it('rejette les dates futures ou aberrantes avec un message clair', () => {
    const csv = 'date;montant;prix\n21/08/2099;100;500\n15/07/1998;10;500\n01/08/2025;100;500'
    const { purchases, errors } = parsePurchasesText(csv)
    expect(purchases).toHaveLength(1)
    expect(errors).toHaveLength(2)
    expect(errors[0]).toMatch(/futur/)
    expect(errors[1]).toMatch(/aberrante/)
  })

  it('transforme une qte sans montant en cadeau', () => {
    const csv = 'date;montant;prix;qte\n01/08/2025;100;50000;\n15/07/2025;;;0,0005\n20/07/2025;0;;0,0003'
    const { purchases, errors } = parsePurchasesText(csv)
    expect(errors).toEqual([])
    expect(purchases).toHaveLength(3)
    const dons = purchases.filter((p) => p.type === 'don')
    expect(dons).toHaveLength(2)
    expect(dons[0]).toMatchObject({ montantBrut: 0, prixAchat: 0, fraisPct: 0 })
    expect(dons[0].qte).toBeCloseTo(0.0005)
  })

  it('déduit la quantité du montant net quand elle manque', () => {
    const csv = 'date;montant;prix;frais\n01/08/2025;100;10;1'
    const { purchases } = parsePurchasesText(csv)
    expect(purchases[0].qte).toBeUndefined() // qte non stockée : dérivée au calcul
    expect(purchases[0].prixAchat).toBe(10)
  })

  it('signale des en-têtes manquants', () => {
    const { errors, purchases } = parsePurchasesText('foo;bar\n1;2')
    expect(purchases).toEqual([])
    expect(errors[0]).toMatch(/En-têtes/)
  })
})

describe('colonne type/side : ne garder que les vrais achats', () => {
  it('écarte ventes et opérations hors achat en les comptant', () => {
    const csv =
      'date;type;montant;prix\n' +
      '01/06/2026;Achat;100;10\n' +
      '02/06/2026;Vente;50;11\n' +
      '03/06/2026;Dépôt;200;1\n' +
      '04/06/2026;Buy;80;10'
    const { purchases, ventes, autres, errors } = parsePurchasesText(csv)
    expect(errors).toEqual([])
    expect(purchases).toHaveLength(2)
    expect(purchases.map((p) => p.montantBrut)).toEqual([100, 80])
    expect(ventes).toBe(1)
    expect(autres).toBe(1)
  })

  it('laisse passer une valeur de type inconnue (l’aperçu tranche)', () => {
    const csv = 'date;type;montant;prix\n01/06/2026;Market;100;10'
    const { purchases } = parsePurchasesText(csv)
    expect(purchases).toHaveLength(1)
  })

  it('reconnaît les en-têtes d’exports réels (Side, Date(UTC), Total)', () => {
    const csv =
      'Date(UTC),Side,Price,Total\n' +
      '2026-06-01 10:22:33,BUY,10.5,105\n' +
      '2026-06-02 11:00:00,SELL,11,55'
    const { purchases, ventes } = parsePurchasesText(csv)
    expect(purchases).toHaveLength(1)
    expect(purchases[0]).toMatchObject({ date: '2026-06-01', montantBrut: 105, prixAchat: 10.5 })
    expect(ventes).toBe(1)
  })
})
