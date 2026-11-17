// Lecture par SOLDE COURANT : la voie de secours pour les banques qui
// n'impriment ni colonne « Débit » ni colonne « Crédit », mais un solde après
// chaque opération. Le signe vient alors de l'écart de solde, pas d'un intitulé.
//
// Ces tests manquaient : la fonction n'était couverte qu'indirectement, alors
// qu'elle décide à elle seule si une ligne est une dépense ou une recette.
import { describe, expect, it } from 'vitest'
import { parseStatement } from './statementParser'

const T = (page, y, x, w, str) => ({ page, y, x, w, str })

// Relevé SANS colonnes débit/crédit : montant puis solde, tous deux à droite.
const releve = (ops, { soldeDepart = 1000, entete = true } = {}) => {
  const items = []
  if (entete) {
    items.push(T(1, 800, 424, 143, 'RELEVÉ DE COMPTE'))
    items.push(T(1, 780, 435, 132, 'du 01/06/2026 au 30/06/2026'))
    items.push(T(1, 750, 41, 22, 'Date'))
    items.push(T(1, 750, 211, 99, "Libellé"))
  }
  let y = 720
  let solde = soldeDepart
  items.push(T(1, y, 31, 40, '01/06/2026'))
  items.push(T(1, y, 124, 140, 'SOLDE PRECEDENT'))
  items.push(T(1, y, 520, 40, solde.toFixed(2).replace('.', ',')))
  for (const [date, libelle, delta] of ops) {
    y -= 20
    solde = Math.round((solde + delta) * 100) / 100
    items.push(T(1, y, 31, 40, date))
    items.push(T(1, y, 124, 140, libelle))
    // montant imprimé (valeur absolue) puis solde courant, plus à droite
    items.push(T(1, y, 430, 40, Math.abs(delta).toFixed(2).replace('.', ',')))
    items.push(T(1, y, 520, 40, solde.toFixed(2).replace('.', ',')))
  }
  return items
}

describe('lecture par solde courant (banques sans colonnes)', () => {
  it('déduit le signe de l’écart de solde, sans intitulé de colonne', () => {
    const r = parseStatement(
      releve([
        ['02/06/2026', 'CARTE BOULANGERIE', -12.5],
        ['05/06/2026', 'VIREMENT SALAIRE', 2100],
        ['09/06/2026', 'PRELEVEMENT SFR', -19.99],
      ])
    )
    expect(r.ok).toBe(true)
    const par = Object.fromEntries(r.operations.map((o) => [o.libelle.replace(/\s+/g, ' ').trim(), o.montant]))
    expect(par['CARTE BOULANGERIE']).toBeCloseTo(-12.5)
    expect(par['VIREMENT SALAIRE']).toBeCloseTo(2100)
    expect(par['PRELEVEMENT SFR']).toBeCloseTo(-19.99)
  })

  it('tient sur un solde qui passe en négatif (découvert)', () => {
    const r = parseStatement(
      releve(
        [
          ['02/06/2026', 'LOYER', -900],
          ['03/06/2026', 'COURSES', -160],
          ['20/06/2026', 'SALAIRE', 1800],
        ],
        { soldeDepart: 1000 }
      )
    )
    expect(r.ok).toBe(true)
    expect(r.operations.map((o) => Math.round(o.montant))).toEqual([-900, -160, 1800])
  })

  it('refuse de livrer des signes faux si les montants ne concordent pas', () => {
    // Colonne de droite qui n'est PAS un solde : des montants quelconques.
    const items = []
    items.push(T(1, 800, 424, 143, 'RELEVÉ DE COMPTE'))
    items.push(T(1, 780, 435, 132, 'du 01/06/2026 au 30/06/2026'))
    let y = 720
    for (const [d, l, a, b] of [
      ['02/06/2026', 'OP A', '10,00', '999,00'],
      ['03/06/2026', 'OP B', '20,00', '111,00'],
      ['04/06/2026', 'OP C', '30,00', '742,00'],
      ['05/06/2026', 'OP D', '40,00', '333,00'],
    ]) {
      items.push(T(1, y, 31, 40, d), T(1, y, 124, 140, l), T(1, y, 430, 40, a), T(1, y, 520, 40, b))
      y -= 20
    }
    const r = parseStatement(items)
    // Soit la lecture échoue, soit elle n'a PAS été faite par solde courant :
    // dans les deux cas, aucun signe inventé n'est livré.
    expect(r.ok === false || r.lecture !== 'solde').toBe(true)
  })

  it('ne rend rien d’exploitable sur un relevé trop court', () => {
    const r = parseStatement(releve([['02/06/2026', 'UNE SEULE', -10]]))
    expect(r.operations.length).toBeLessThanOrEqual(1)
  })
})
