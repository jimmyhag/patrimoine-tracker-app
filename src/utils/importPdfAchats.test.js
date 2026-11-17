import { describe, expect, it } from 'vitest'
import { achatsVersCsv, jetonsNumeriques, parsePdfAchats, parseTexteAchats } from './importPdfAchats'
import { parsePurchasesText } from './importPurchases'

// Fabrique des items positionnés (sortie extractPdfItems) : une ligne = des
// fragments à la même hauteur y, x croissant.
let Y = 800
function ligne(fragments, page = 1) {
  Y -= 20
  return fragments.map((str, i) => ({ page, x: 40 + i * 90, y: Y, w: 60, str }))
}
const doc = (...lignes) => lignes.flat()

describe('jetonsNumeriques', () => {
  it('lit les formats français et anglais', () => {
    expect(jetonsNumeriques('512,40').map((j) => j.valeur)).toEqual([512.4])
    expect(jetonsNumeriques('1 234,56')[0].valeur).toBe(1234.56)
    expect(jetonsNumeriques('1.234,56')[0].valeur).toBe(1234.56)
    expect(jetonsNumeriques('66.500')[0].valeur).toBe(66500)
    expect(jetonsNumeriques('0,004512')[0]).toMatchObject({ valeur: 0.004512, dec: 6 })
    expect(jetonsNumeriques('512.40')[0].valeur).toBe(512.4)
  })

  it('ne fusionne pas deux nombres voisins', () => {
    expect(jetonsNumeriques('2,5 512,40').map((j) => j.valeur)).toEqual([2.5, 512.4])
  })

  it('marque les montants suivis de € ou EUR', () => {
    const jets = jetonsNumeriques('2,5 512,40 € 1 281,00 EUR')
    expect(jets.map((j) => j.euro)).toEqual([false, true, true])
  })

  it('ignore dates, ISIN, références et pourcentages', () => {
    expect(jetonsNumeriques('03/01/2026')).toEqual([])
    expect(jetonsNumeriques('2026-01-03')).toEqual([])
    expect(jetonsNumeriques('FR0011550185')).toEqual([])
    expect(jetonsNumeriques('REF20260103A')).toEqual([])
    expect(jetonsNumeriques('frais 0,49 %')).toEqual([])
  })
})

describe('parsePdfAchats', () => {
  it('lit un historique type courtier (qte × prix = montant)', () => {
    const res = parsePdfAchats(
      doc(
        ligne(['Historique des opérations']),
        ligne(['Date', 'Opération', 'Qté', 'Cours', 'Montant']),
        ligne(['03/01/2026', 'ACHAT ETF S&P500', '2,5', '512,40 €', '1 281,00 €']),
        ligne(['15/02/2026', 'ACHAT ETH', '0,082345', '2 430,00 €', '200,10 €'])
      )
    )
    expect(res.ok).toBe(true)
    expect(res.achats).toHaveLength(2)
    expect(res.achats[0]).toMatchObject({ date: '2026-01-03', qte: 2.5, prix: 512.4, montant: 1281 })
    expect(res.achats[1]).toMatchObject({ date: '2026-02-15', qte: 0.082345, prix: 2430 })
  })

  it("distingue quantité et prix : décimales, €, entier", () => {
    const res = parsePdfAchats(
      doc(
        // qte entière + prix décimal — l'entier est la quantité
        ligne(['10/03/2026', 'ACHAT ACTION', '10', '25,00', '250,00 €']),
        // crypto : > 2 décimales = quantité, même si le prix est plus petit
        ligne(['12/03/2026', 'ACHAT BTC', '0,004512', '66 500,00', '300,05 €'])
      )
    )
    expect(res.ok).toBe(true)
    expect(res.achats[0]).toMatchObject({ qte: 10, prix: 25 })
    expect(res.achats[1]).toMatchObject({ qte: 0.004512, prix: 66500 })
  })

  it('détecte les frais : total débité légèrement supérieur à qte × prix', () => {
    const res = parsePdfAchats(
      doc(ligne(['05/04/2026', 'ACHAT ETF', '2', '100,00 €', '200,00 €', '201,95 €']))
    )
    expect(res.ok).toBe(true)
    expect(res.achats[0]).toMatchObject({ qte: 2, prix: 100, montant: 201.95, fraisEur: 1.95 })
  })

  it("écarte les ventes en les comptant, sans les inventer en achats", () => {
    const res = parsePdfAchats(
      doc(
        ligne(['05/04/2026', 'ACHAT ETF', '2', '100,00 €', '200,00 €']),
        ligne(['06/04/2026', 'VENTE ETF', '1', '105,00 €', '105,00 €'])
      )
    )
    expect(res.ok).toBe(true)
    expect(res.achats).toHaveLength(1)
    expect(res.ventesIgnorees).toBe(1)
  })

  it('ignore une ligne datée dont aucun triplet ne boucle', () => {
    const res = parsePdfAchats(
      doc(
        ligne(['05/04/2026', 'ACHAT ETF', '2', '100,00 €', '200,00 €']),
        ligne(['07/04/2026', 'REGLEMENT', '12,34', '56,78', '999,99'])
      )
    )
    expect(res.achats).toHaveLength(1)
    expect(res.lignesIgnorees).toBe(1)
  })

  it('écarte dépôts, dividendes, retraits… par mot-clé, sans les compter en achats', () => {
    const res = parsePdfAchats(
      doc(
        ligne(['05/04/2026', 'ACHAT ETF', '2', '100,00 €', '200,00 €']),
        ligne(['06/04/2026', 'DIVIDENDE', '2', '1,50 €', '3,00 €']),
        ligne(['07/04/2026', 'DEPOT ESPECES', '1', '500,00 €', '500,00 €'])
      )
    )
    expect(res.achats).toHaveLength(1)
    expect(res.autresIgnorees).toBe(2)
  })

  it("« Achat par virement » reste un achat malgré le mot virement", () => {
    const res = parsePdfAchats(
      doc(ligne(['05/04/2026', 'ACHAT PAR VIREMENT', '2', '100,00 €', '200,00 €']))
    )
    expect(res.achats).toHaveLength(1)
  })

  it('refuse un PDF sans aucune opération lisible, avec une erreur actionnable', () => {
    const res = parsePdfAchats(
      doc(ligne(['Relevé annuel']), ligne(['07/04/2026', 'REGLEMENT', '12,34', '56,78', '999,99']))
    )
    expect(res.ok).toBe(false)
    expect(res.erreur).toMatch(/CSV/)
    expect(res.lignesIgnorees).toBe(1)
  })

  it('gère les dates en toutes lettres sans confondre jour/année et quantités', () => {
    const res = parsePdfAchats(
      doc(ligne(['3 janvier 2026', 'ACHAT ETF', '2,5', '512,40 €', '1 281,00 €']))
    )
    expect(res.ok).toBe(true)
    expect(res.achats[0]).toMatchObject({ date: '2026-01-03', qte: 2.5, prix: 512.4 })
  })

  it("un ISIN sur la ligne ne fabrique pas de faux nombre", () => {
    const res = parsePdfAchats(
      doc(ligne(['03/01/2026', 'ACHAT ETF FR0011550185', '2,5', '512,40 €', '1 281,00 €']))
    )
    expect(res.ok).toBe(true)
    expect(res.achats[0]).toMatchObject({ qte: 2.5, prix: 512.4 })
  })
})

describe('relevé de néo-courtier : opérations éclatées en blocs multi-lignes', () => {
  // Format Trade Republic-like : jour/mois/année sur 3 lignes différentes,
  // quantité en toutes lettres dans le descriptif, solde en dernière colonne.
  const frag = (page, y, xs) => xs.map(([x, str]) => ({ page, x, y, w: 40, str }))
  const items = [
    // Plan d'épargne : 5 lignes très serrées (interligne 3-4 pt)
    ...frag(1, 623, [[40, '02']]),
    ...frag(1, 619, [[70, 'Exécution'], [160, 'Savings plan execution FR0011550185 BNP']]),
    ...frag(1, 615, [[40, 'déc.'], [430, '2,00 €'], [520, '158,74 €']]),
    ...frag(1, 611, [[70, "d'ordre"], [160, 'ETF S&P 500 UCITS, quantity: 0.067444']]),
    ...frag(1, 608, [[40, '2025']]),
    // Virement entrant : écarté (pas un achat)
    ...frag(1, 580, [[40, '09 oct.']]),
    ...frag(1, 574, [[70, 'Virement'], [160, 'Incoming transfer from M. EXEMPLE'], [430, '500,00 €'], [520, '658,74 €']]),
    ...frag(1, 566, [[40, '2025']]),
    // Achat PEA : bloc de 3 lignes, montant puis solde à droite
    ...frag(2, 441, [[40, '31 oct.'], [70, 'Exécution'], [160, 'Buy trade BNP PARIBAS EASY S&P 500']]),
    ...frag(2, 437, [[430, '150,36 €'], [520, '0,00 €']]),
    ...frag(2, 433, [[40, '2025'], [70, "d'ordre"], [160, 'UCITS ETF EUR C CAPITALISATION, quantity: 5']]),
    // Fonds monétaire (balayage du cash à VL 1,00 €) : écarté
    ...frag(3, 370, [[40, '24 mars 2026'], [150, 'Achat'], [260, '2007,70'], [340, '1,00 €'], [430, '2007,70 €']]),
    ...frag(3, 340, [[40, '25 mars 2026'], [150, 'Vente'], [260, '2007,70'], [340, '1,00 €'], [430, '2007,70 €']]),
  ]

  it('assemble les dates, lit la quantité explicite et écarte le reste', () => {
    const res = parsePdfAchats(items)
    expect(res.ok).toBe(true)
    expect(res.achats).toHaveLength(2)
    expect(res.achats[0].date).toBe('2025-12-02')
    expect(res.achats[0].montant).toBe(2)
    expect(res.achats[0].qte).toBeCloseTo(0.067444, 6)
    expect(res.achats[0].prix).toBeCloseTo(29.654, 2)
    expect(res.achats[1]).toMatchObject({ date: '2025-10-31', montant: 150.36, qte: 5 })
    expect(res.achats[1].prix).toBeCloseTo(30.072, 3)
    expect(res.ventesIgnorees).toBe(1) // la vente du fonds monétaire
    expect(res.autresIgnorees).toBe(2) // virement + achat du fonds monétaire
  })
})

describe('parseTexteAchats — CSV/tableau collé sans en-têtes reconnus', () => {
  it('détecte les achats dans un export inconnu séparé par des points-virgules', () => {
    const res = parseTexteAchats(
      'Date;Libellé;Qté;Cours;Net\n' +
        '03/01/2026;Achat titres ETF WORLD;2,5;512,40;1 281,00\n' +
        '04/01/2026;Vente titres ETF WORLD;1;520,00;520,00\n' +
        '05/01/2026;Dividende;2;1,50;3,00'
    )
    expect(res.achats).toHaveLength(1)
    expect(res.achats[0]).toMatchObject({ date: '2026-01-03', qte: 2.5, prix: 512.4, montant: 1281 })
    expect(res.ventesIgnorees).toBe(1)
    expect(res.autresIgnorees).toBe(1)
  })

  it('marche aussi sur un tableau collé séparé par des espaces (sans cellules)', () => {
    const res = parseTexteAchats('03/01/2026 BUY BTC 0,004512 66 500,00 300,05')
    expect(res.achats).toHaveLength(1)
    expect(res.achats[0]).toMatchObject({ qte: 0.004512, prix: 66500 })
  })

  it('ne rend rien sur du texte sans opérations', () => {
    const res = parseTexteAchats('bonjour\nvoici mon fichier\nmerci')
    expect(res.achats).toHaveLength(0)
  })
})

describe('achatsVersCsv → pipeline CSV existant', () => {
  it('produit un CSV que parsePurchasesText relit à l’identique', () => {
    const res = parsePdfAchats(
      doc(
        ligne(['03/01/2026', 'ACHAT ETF', '2,5', '512,40 €', '1 281,00 €']),
        ligne(['05/04/2026', 'ACHAT ETF', '2', '100,00 €', '200,00 €', '201,95 €'])
      )
    )
    const csv = achatsVersCsv(res.achats)
    const { purchases, errors } = parsePurchasesText(csv)
    expect(errors).toEqual([])
    expect(purchases).toHaveLength(2)
    expect(purchases[0]).toMatchObject({ date: '2026-01-03', montantBrut: 1281, prixAchat: 512.4, qte: 2.5 })
    // frais en € → ratio du brut : net = 201,95 − 1,95 = 200 = qte × prix
    expect(purchases[1].montantBrut).toBe(201.95)
    expect(purchases[1].qte).toBe(2)
    expect(purchases[1].montantBrut * (1 - purchases[1].fraisPct)).toBeCloseTo(200, 2)
  })

  it('sans frais, le CSV reste minimal (pas de colonne frais_eur)', () => {
    const csv = achatsVersCsv([{ date: '2026-01-03', montant: 1281, prix: 512.4, qte: 2.5, fraisEur: 0 }])
    expect(csv.split('\n')[0]).toBe('date;montant;prix;qte')
    expect(csv).toContain('2026-01-03;1281;512,4;2,5')
  })
})
