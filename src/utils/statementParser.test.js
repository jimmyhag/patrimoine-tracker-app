import { describe, expect, it } from 'vitest'
import { frToISO, groupLines, lireMontant, parseAmount, parseStatement } from './statementParser'

// Fixture : géométrie RÉELLE d'un relevé Société Générale (positions relevées
// sur un vrai PDF), libellés remplacés par des noms fictifs.
// Les x sont ce qui compte : colonne Débit ≈ 431-477, colonne Crédit ≈ 511-559.
const T = (page, y, x, w, str) => ({ page, y, x, w, str })

const enTetePage = (page, y0) => [
  T(page, y0 + 87, 424, 143, 'RELEVÉ DE COMPTE'),
  T(page, y0 + 51, 435, 132, 'du 21/06/2026 au 21/07/2026'),
  T(page, y0, 41, 22, 'Date'),
  T(page, y0, 82, 31, 'Valeur'),
  T(page, y0, 211, 99, "Nature de l'opération"),
  T(page, y0, 431, 25, 'Débit'),
  T(page, y0, 511, 29, 'Crédit'),
]
const debit = (y, montant) => T(1, y, 477 - String(montant).length * 5, String(montant).length * 5, montant)
const credit = (y, montant) => T(1, y, 559 - String(montant).length * 5, String(montant).length * 5, montant)
const ligne = (y, date, libelle) => [
  T(1, y, 31, 40, date),
  T(1, y, 77, 40, date),
  T(1, y, 124, 140, libelle),
]

const RELEVE = [
  ...enTetePage(1, 714),
  T(1, 690, 263, 135, 'SOLDE PRÉCÉDENT AU 20/06/2026'),
  credit(690, '282,26'),
  ...ligne(670, '22/06/2026', 'CARTE X0000 17/06 BOULANGERIE DU COIN'),
  debit(670, '2,00'),
  ...ligne(650, '25/06/2026', 'CARTE X0000 24/06 BITSTACK SAS'),
  T(1, 641, 124, 113, 'COMMERCE ELECTRONIQUE'),
  debit(650, '19,08'),
  T(1, 620, 265, 136, '*** SOLDE AU 30/06/2026 + 261,18 ***'),
  ...ligne(600, '01/07/2026', 'VIR RECU 9181854196S'),
  T(1, 591, 124, 80, 'DE: SAS EXEMPLE'),
  T(1, 582, 124, 120, 'MOTIF: EXEMPLE - PAYE 2026 06'),
  credit(600, '3.214,14'),
  ...ligne(560, '02/07/2026', 'CARTE X0000 01/07 SERVICE NAVIGO'),
  debit(560, '90,80'),
  ...ligne(540, '05/07/2026', 'PRELEVEMENT EUROPEEN 1234567890'),
  T(1, 531, 124, 40, 'DE: SFR'),
  T(1, 522, 124, 100, 'MANDAT GP202105080073756007'),
  debit(540, '8,49'),
  T(1, 500, 289, 111, 'TOTAUX DES MOUVEMENTS'),
  debit(500, '120,37'),
  credit(500, '3.214,14'),
  T(1, 480, 272, 126, 'NOUVEAU SOLDE AU 21/07/2026'),
  credit(480, '+ 3.376,03'),
  // Pied de page : ne doit JAMAIS être lu comme une opération ni comme un montant
  T(1, 100, 529, 30, 'suite >>>'),
  T(1, 40, 28, 101, 'S.A. au capital de 930 492 767,50 Eur'),
  T(1, 29, 176, 84, '29, bd Haussmann 75009 Paris'),
]

describe('parseAmount / frToISO', () => {
  it('lit les montants au format français', () => {
    expect(parseAmount('2,00')).toBe(2)
    expect(parseAmount('1.500,00')).toBe(1500)
    expect(parseAmount('+ 295,16')).toBe(295.16)
    expect(parseAmount('3 214,14')).toBe(3214.14)
    expect(parseAmount('bonjour')).toBeNull()
  })
  it('convertit les dates', () => {
    expect(frToISO('21/07/2026')).toBe('2026-07-21')
    expect(frToISO('nope')).toBeNull()
  })
})

describe('groupLines', () => {
  it('regroupe les fragments par hauteur avec 2 points de tolérance', () => {
    const lines = groupLines([T(1, 100, 50, 10, 'b'), T(1, 101, 10, 10, 'a'), T(1, 80, 10, 10, 'c')])
    expect(lines).toHaveLength(2)
    expect(lines[0].text).toBe('a b') // trié par x
    expect(lines[1].text).toBe('c')
  })
  it('ignore les fragments vides', () => {
    expect(groupLines([T(1, 100, 10, 10, '   ')])).toHaveLength(0)
  })
})

describe('parseStatement', () => {
  const r = parseStatement(RELEVE)

  it('reconnaît la banque, la période et les soldes', () => {
    expect(r.ok).toBe(true)
    expect(r.erreur).toBeNull()
    expect(r.periode).toEqual({ du: '2026-06-21', au: '2026-07-21' })
    expect(r.soldeInitial).toEqual({ date: '2026-06-20', montant: 282.26 })
    expect(r.soldeFinal).toEqual({ date: '2026-07-21', montant: 3376.03 })
  })

  it('récupère le solde de fin de mois calendaire imprimé dans le relevé', () => {
    expect(r.soldesFinMois).toEqual([{ mois: '2026-06', montant: 261.18 }])
  })

  it("distingue débit et crédit par la position, pas par le texte", () => {
    const parDate = Object.fromEntries(r.operations.map((o) => [o.date, o.montant]))
    expect(parDate['2026-07-01']).toBe(3214.14) // colonne crédit → positif
    expect(parDate['2026-06-22']).toBe(-2) // colonne débit → négatif
    expect(parDate['2026-07-02']).toBe(-90.8)
  })

  it('rattache les lignes de détail au libellé de leur opération', () => {
    const salaire = r.operations.find((o) => o.date === '2026-07-01')
    expect(salaire.libelle).toContain('SAS EXEMPLE')
    expect(salaire.libelle).toContain('PAYE 2026 06')
    const sfr = r.operations.find((o) => o.date === '2026-07-05')
    expect(sfr.libelle).toContain('SFR')
  })

  it('ignore le pied de page (adresse, capital social)', () => {
    expect(r.operations).toHaveLength(5)
    expect(r.operations.some((o) => /Haussmann|capital/.test(o.libelle))).toBe(false)
  })

  it('vérifie que le relevé boucle et lit les totaux', () => {
    expect(r.totaux).toEqual({ debit: 120.37, credit: 3214.14 })
    expect(r.controle).toEqual({ ok: true, ecart: 0 })
  })

  it('REFUSE un relevé dont les opérations ne retombent pas sur le solde final', () => {
    // On ampute une opération : le contrôle doit sauter
    const casse = RELEVE.filter((i) => i.str !== '90,80')
    const bad = parseStatement(casse)
    expect(bad.ok).toBe(false)
    expect(bad.controle.ok).toBe(false)
    expect(bad.erreur).toMatch(/écart/i)
  })

  it('refuse un PDF sans texte (scan)', () => {
    expect(parseStatement([]).erreur).toMatch(/scan/i)
  })

  it('refuse un PDF qui n\'est pas un relevé', () => {
    const autre = parseStatement([T(1, 100, 10, 50, 'Facture EDF'), T(1, 80, 10, 50, 'Total 42,00')])
    expect(autre.ok).toBe(false)
    expect(autre.erreur).toMatch(/illisible|colonnes de montants/i)
  })
})


// ---------------------------------------------------------------------------
// Lecture par SOLDE COURANT — les banques sans colonnes débit/crédit
// ---------------------------------------------------------------------------
//
// Gabarit type néobanque (Revolut, N26…) : une seule colonne de montant, un
// solde après chaque opération, et des intitulés en anglais. Aucune des
// lectures par colonnes ne peut trancher le signe ici — c'est l'écart de solde
// qui le donne.
describe('parseStatement — relevé à solde courant (sans colonnes débit/crédit)', () => {
  let Y = 700
  const ligne = (frags, page = 1) => {
    Y -= 20
    return frags.map(([x, str]) => ({ page, x, y: Y, w: 45, str }))
  }
  const doc = (...l) => l.flat()

  const releve = (lignes) =>
    doc(
      ligne([[40, 'Compte courant EUR'], [300, 'du 01/03/2026 au 31/03/2026']]),
      ligne([[40, 'Date'], [110, 'Description'], [400, 'Amount'], [480, 'Balance']]),
      ...lignes
    )

  it('déduit le signe de chaque opération de l’écart de solde', () => {
    const r = parseStatement(
      releve([
        ligne([[40, '01/03/2026'], [110, 'Solde initial reporte'], [400, '0,00'], [480, '1 000,00']]),
        ligne([[40, '03/03/2026'], [110, 'CARREFOUR'], [400, '50,00'], [480, '950,00']]),
        ligne([[40, '05/03/2026'], [110, 'SALAIRE'], [400, '2 000,00'], [480, '2 950,00']]),
        ligne([[40, '10/03/2026'], [110, 'LOYER'], [400, '700,00'], [480, '2 250,00']]),
      ])
    )
    expect(r.ok).toBe(true)
    expect(r.lecture).toBe('solde-courant')
    expect(r.operations.map((o) => o.montant)).toEqual([-50, 2000, -700])
    expect(r.soldeInitial.montant).toBe(1000)
    expect(r.soldeFinal.montant).toBe(2250)
    expect(r.totaux).toMatchObject({ debit: 750, credit: 2000 })
  })

  it('lit un solde qui passe en négatif (découvert)', () => {
    const r = parseStatement(
      releve([
        ligne([[40, '01/03/2026'], [110, 'Report'], [400, '0,00'], [480, '100,00']]),
        ligne([[40, '04/03/2026'], [110, 'PRELEVEMENT'], [400, '250,00'], [480, '-150,00']]),
        ligne([[40, '09/03/2026'], [110, 'VIREMENT RECU'], [400, '400,00'], [480, '250,00']]),
      ])
    )
    expect(r.ok).toBe(true)
    expect(r.operations.map((o) => o.montant)).toEqual([-250, 400])
  })

  it('refuse quand la colonne prise pour un solde n’en est pas un', () => {
    // Une colonne de références : les écarts ne collent à aucun montant imprimé
    const r = parseStatement(
      releve([
        ligne([[40, '01/03/2026'], [110, 'A'], [400, '50,00'], [480, '11,00']]),
        ligne([[40, '03/03/2026'], [110, 'B'], [400, '60,00'], [480, '77,00']]),
        ligne([[40, '05/03/2026'], [110, 'C'], [400, '70,00'], [480, '12,00']]),
        ligne([[40, '07/03/2026'], [110, 'D'], [400, '80,00'], [480, '95,00']]),
      ])
    )
    expect(r.ok).toBe(false)
  })

  it('ne s’en sert PAS quand les colonnes suffisent — la lecture par colonnes prime', () => {
    const r = parseStatement(
      doc(
        ligne([[40, 'Releve'], [300, 'du 01/03/2026 au 31/03/2026']]),
        ligne([[40, 'Date'], [110, 'Libelle'], [380, 'Debit'], [470, 'Credit']]),
        ligne([[40, '01/03/2026'], [110, 'SOLDE PRECEDENT'], [470, '1 000,00']]),
        ligne([[40, '03/03/2026'], [110, 'CARREFOUR'], [380, '50,00']]),
        ligne([[40, '05/03/2026'], [110, 'SALAIRE'], [470, '2 000,00']]),
        ligne([[40, '31/03/2026'], [110, 'SOLDE FINAL'], [470, '2 950,00']])
      )
    )
    expect(r.ok).toBe(true)
    expect(r.lecture).not.toBe('solde-courant')
  })
})


// ---------------------------------------------------------------------------
// Conventions étrangères — le but : lire une banque jamais vue, sans exemple
// ---------------------------------------------------------------------------
describe('montants et dates, quelle que soit la convention du pays', () => {
  it('lit le séparateur décimal des deux conventions', () => {
    expect(lireMontant('295,16').valeur).toBe(295.16) // France
    expect(lireMontant('295.16').valeur).toBe(295.16) // anglo-saxon
    expect(lireMontant('1.500,00').valeur).toBe(1500) // milliers au point
    expect(lireMontant('1,500.00').valeur).toBe(1500) // milliers à la virgule
    expect(lireMontant('1 500,00').valeur).toBe(1500)
    expect(lireMontant('12 345,67').valeur).toBe(12345.67)
  })

  it('accepte les devises et les marques de sens usuelles', () => {
    expect(lireMontant('£50.00').valeur).toBe(50)
    expect(lireMontant('50.00 EUR').valeur).toBe(50)
    expect(lireMontant('296,73 €').valeur).toBe(296.73)
    expect(lireMontant('50.00 CR').signe).toBe(1)
    expect(lireMontant('50.00 DR').signe).toBe(-1)
    expect(lireMontant('295,16-').signe).toBe(-1)
  })

  it('refuse ce qui n’est pas un montant — deux décimales exigées', () => {
    expect(lireMontant('2026')).toBeNull() // une année
    expect(lireMontant('REF123456')).toBeNull()
    expect(lireMontant('12.3456')).toBeNull() // un taux, pas un montant
  })

  it('lit les dates dans les formats des banques étrangères', () => {
    expect(frToISO('21/07/2026')).toBe('2026-07-21')
    expect(frToISO('3/7/2026')).toBe('2026-07-03') // un seul chiffre
    expect(frToISO('2026-07-21')).toBe('2026-07-21') // ISO
    expect(frToISO('3 Mar 2026')).toBe('2026-03-03') // anglais abrégé
    expect(frToISO('03 March 2026')).toBe('2026-03-03')
    expect(frToISO('Mar 3, 2026')).toBe('2026-03-03') // ordre américain
    expect(frToISO('3 juil. 2026')).toBe('2026-07-03')
  })

  it('lève l’ambiguïté jour/mois quand un nombre dépasse 12', () => {
    // 13 ne peut être qu'un jour : la date est donc au format américain
    expect(frToISO('03/13/2026')).toBe('2026-03-13')
    // Sinon, convention européenne — celle des relevés que lit l’app
    expect(frToISO('03/04/2026')).toBe('2026-04-03')
  })

  it('refuse une date impossible plutôt que de la tordre', () => {
    expect(frToISO('45/45/2026')).toBeNull()
  })

  it('lit un relevé entier écrit en anglais, sans en avoir jamais vu', () => {
    let Y = 700
    const ligne = (frags) => {
      Y -= 20
      return frags.map(([x, str]) => ({ page: 1, x, y: Y, w: 45, str }))
    }
    const r = parseStatement([
      ...ligne([[40, 'Account statement'], [300, 'du 01/03/2026 au 31/03/2026']]),
      ...ligne([[40, 'Date'], [110, 'Description'], [400, 'Amount'], [480, 'Balance']]),
      ...ligne([[40, '1 Mar 2026'], [110, 'Opening balance'], [480, '1,000.00']]),
      ...ligne([[40, '3 Mar 2026'], [110, 'TESCO'], [400, '50.00'], [480, '950.00']]),
      ...ligne([[40, '5 Mar 2026'], [110, 'SALARY'], [400, '2,000.00'], [480, '2,950.00']]),
    ])
    expect(r.ok).toBe(true)
    expect(r.operations.map((o) => o.montant)).toEqual([-50, 2000])
    expect(r.operations[0].date).toBe('2026-03-03')
    expect(r.soldeFinal.montant).toBe(2950)
  })
})
