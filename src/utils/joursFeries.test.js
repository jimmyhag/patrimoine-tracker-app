// Jours fériés français et jour ouvré d'avant : la paie réglée un samedi, un
// dimanche ou un jour férié arrive plus tôt (spec paie-en-avance, Q1).
import { describe, expect, it } from 'vitest'
import { reculerAuJourOuvre } from './joursFeries'
import { todayISO } from './format'

const ouvre = (an, mois, jour) => todayISO(reculerAuJourOuvre(new Date(an, mois - 1, jour)))

describe('reculerAuJourOuvre — la paie arrive le jour ouvré d’avant', () => {
  it('garde un jour de semaine non férié', () => {
    expect(ouvre(2026, 12, 30)).toBe('2026-12-30') // mercredi
    expect(ouvre(2027, 2, 1)).toBe('2027-02-01') // lundi
  })

  it('avance un samedi ou un dimanche au vendredi', () => {
    expect(ouvre(2026, 8, 1)).toBe('2026-07-31') // samedi
    expect(ouvre(2027, 8, 1)).toBe('2027-07-30') // dimanche
  })

  it('avance les jours fériés à date fixe', () => {
    expect(ouvre(2027, 1, 1)).toBe('2026-12-31') // 1er janvier, vendredi
    expect(ouvre(2026, 5, 1)).toBe('2026-04-30') // 1er mai, vendredi
    expect(ouvre(2026, 5, 8)).toBe('2026-05-07') // 8 mai, vendredi
    expect(ouvre(2026, 7, 14)).toBe('2026-07-13') // 14 juillet, mardi
    expect(ouvre(2026, 8, 15)).toBe('2026-08-14') // 15 août, samedi
    expect(ouvre(2026, 11, 1)).toBe('2026-10-30') // 1er novembre, dimanche
    expect(ouvre(2026, 11, 11)).toBe('2026-11-10') // 11 novembre, mercredi
    expect(ouvre(2026, 12, 25)).toBe('2026-12-24') // 25 décembre, vendredi
  })

  it('avance les jours fériés qui suivent Pâques', () => {
    // Pâques 2026 : dimanche 5 avril
    expect(ouvre(2026, 4, 6)).toBe('2026-04-03') // lundi de Pâques
    expect(ouvre(2026, 5, 14)).toBe('2026-05-13') // Ascension
    expect(ouvre(2026, 5, 25)).toBe('2026-05-22') // lundi de Pentecôte
    // Pâques 2027 : dimanche 28 mars
    expect(ouvre(2027, 3, 29)).toBe('2027-03-26') // lundi de Pâques
    expect(ouvre(2027, 5, 6)).toBe('2027-05-05') // Ascension
    expect(ouvre(2027, 5, 17)).toBe('2027-05-14') // lundi de Pentecôte
  })

  it('enchaîne férié et week-end', () => {
    // Lundi 1er novembre 2027 : le dimanche et le samedi d'avant ne sont pas
    // ouvrés non plus
    expect(ouvre(2027, 11, 1)).toBe('2027-10-29')
    // Lundi de Pâques 2028 (17 avril) : vendredi 14
    expect(ouvre(2028, 4, 17)).toBe('2028-04-14')
  })

  it('ne prend pas un jour ordinaire pour un férié mobile', () => {
    // Le lendemain de l'Ascension 2026 (vendredi 15 mai) est travaillé
    expect(ouvre(2026, 5, 15)).toBe('2026-05-15')
  })
})
