// Tests des utilitaires de dates : les bascules de mois/année sont exactement
// le genre de bug qui écrit dans le mauvais mois sans que personne ne le voie.
import { describe, expect, it } from 'vitest'
import {
  formatDate,
  formatEUR,
  formatEURSigned,
  formatMois,
  formatPct,
  formatQty,
  heureDuCours,
  monthKey,
  monthLabel,
  monthLabelIn,
  monthShort,
  previousMonthKey,
  timeAgo,
  toNum,
  uuid, deMois, nextMonthKey } from './format'

describe('previousMonthKey', () => {
  it('renvoie le mois précédent', () => {
    expect(previousMonthKey(new Date(2026, 7, 3))).toBe('2026-07') // 3 août → juillet
    expect(previousMonthKey(new Date(2026, 11, 1))).toBe('2026-11') // 1ᵉʳ déc → novembre
  })

  it('bascule correctement sur janvier (année précédente)', () => {
    expect(previousMonthKey(new Date(2026, 0, 5))).toBe('2025-12')
    expect(previousMonthKey(new Date(2026, 0, 31))).toBe('2025-12')
  })

  it('ne dérape pas depuis un 29/30/31 (mois plus courts)', () => {
    expect(previousMonthKey(new Date(2026, 2, 31))).toBe('2026-02') // 31 mars → février
    expect(previousMonthKey(new Date(2026, 4, 31))).toBe('2026-04') // 31 mai → avril
    expect(previousMonthKey(new Date(2026, 6, 31))).toBe('2026-06') // 31 juillet → juin
  })

  it('produit une clé comparable à celles de l’historique', () => {
    // Le rattrapage retrouve l'entrée du mois passé via monthKey(h.date)
    expect(monthKey('2026-07-31')).toBe(previousMonthKey(new Date(2026, 7, 2)))
  })
})

describe('toNum — chaînes telles qu’un humain les écrit', () => {
  it('accepte la virgule décimale et les séparateurs de milliers', () => {
    expect(toNum('12,50')).toBe(12.5)
    expect(toNum('1 200')).toBe(1200)
    expect(toNum('1 200,50')).toBe(1200.5)
    expect(toNum('1 234,56')).toBe(1234.56) // espace insécable (relevés PDF)
    expect(toNum('-12,5')).toBe(-12.5)
  })

  it('ne casse pas les formats déjà valides', () => {
    expect(toNum('12.50')).toBe(12.5)
    expect(toNum(42)).toBe(42)
    expect(toNum('1e3')).toBe(1000)
  })

  it('rend 0 pour ce qui n’est pas un nombre', () => {
    expect(toNum('abc')).toBe(0)
    expect(toNum('12,5,5')).toBe(0)
    expect(toNum('')).toBe(0)
    expect(toNum(null)).toBe(0)
    expect(toNum(undefined)).toBe(0)
    expect(toNum(NaN)).toBe(0)
  })
})

describe('formatPct — un seul formateur pour toute l’app', () => {
  it('affiche une décimale par défaut', () => {
    expect(formatPct(0.07)).toBe('7,0 %')
    expect(formatPct(0.783)).toBe('78,3 %')
    expect(formatPct(0.4, { dec: 0 })).toBe('40 %')
  })

  it('court : la décimale seulement quand elle apporte quelque chose', () => {
    // Ce que faisait le formateur local du plan de démarrage, à l'identique
    expect(formatPct(0.07, { court: true })).toBe('7 %')
    expect(formatPct(0.075, { court: true })).toBe('7,5 %')
    expect(formatPct(0.5, { court: true })).toBe('50 %')
    expect(formatPct(0, { court: true })).toBe('0 %')
    expect(formatPct(0.005, { court: true })).toBe('0,5 %')
  })

  it('signe le positif quand on le demande', () => {
    expect(formatPct(0.054, { sign: true })).toBe('+5,4 %')
    expect(formatPct(-0.054, { sign: true })).toBe('-5,4 %')
    expect(formatPct(0, { sign: true })).toBe('0,0 %')
  })
})

describe('formatEUR — les centimes n’apparaissent que s’il y en a', () => {
  const nbsp = (s) => s.replace(/ | /g, ' ')

  it('affiche un montant rond sans décimales, et les centimes quand il y en a', () => {
    expect(nbsp(formatEUR(1000))).toBe('1 000 €')
    expect(nbsp(formatEUR(8445.32))).toBe('8 445,32 €')
    expect(nbsp(formatEUR(3.58))).toBe('3,58 €')
    expect(nbsp(formatEUR(0))).toBe('0 €')
  })

  it('force deux décimales quand une colonne doit s’aligner', () => {
    expect(nbsp(formatEUR(1000, 2))).toBe('1 000,00 €')
  })

  it('gère le négatif et les entrées douteuses', () => {
    expect(nbsp(formatEUR(-42.16))).toBe('-42,16 €')
    expect(nbsp(formatEUR('abc'))).toBe('0 €')
    expect(nbsp(formatEUR(null))).toBe('0 €')
    expect(nbsp(formatEUR('1 234,56'))).toBe('1 234,56 €') // chaîne à la française
  })

  it('signe explicitement les variations', () => {
    expect(nbsp(formatEURSigned(180))).toBe('+180 €')
    expect(nbsp(formatEURSigned(-42.16))).toBe('-42,16 €')
  })
})

describe('dates et libellés', () => {
  it('rend une date ISO au format français', () => {
    expect(formatDate('2026-08-15')).toBe('15/08/2026')
    expect(formatDate('')).toBe('')
    expect(formatDate('n’importe quoi')).toBe('n’importe quoi')
  })

  it('nomme un mois, en long et en court', () => {
    expect(monthLabel('2026-08')).toBe('Août 2026')
    expect(monthLabel('2027-01')).toBe('Janvier 2027')
    expect(monthLabel('bidon')).toBe('bidon')
    expect(monthShort('2026-08')).toBe('Août 26')
  })

  it('projette un mois à venir sans se tromper d’année', () => {
    expect(monthLabelIn(5, new Date(2026, 7, 15))).toBe('Janvier 2027')
    expect(monthLabelIn(0, new Date(2026, 7, 15))).toBe('Août 2026')
    expect(monthLabelIn(12, new Date(2026, 11, 31))).toBe('Décembre 2027')
  })

  it('mesure la fraîcheur d’un rafraîchissement', () => {
    const min = 60000
    expect(timeAgo(null)).toBeNull()
    expect(timeAgo(Date.now())).toBe("à l'instant")
    expect(timeAgo(Date.now() - 3 * min)).toBe('il y a 3 min')
    expect(timeAgo(Date.now() - 2 * 60 * min)).toBe('il y a 2 h')
    expect(timeAgo(Date.now() - 3 * 24 * 60 * min)).toBe('il y a 3 j')
  })
})

// L'heure du COURS, pas celle de la vérification : un cours de la veille
// vérifié il y a une minute ne doit pas se lire comme frais.
describe('heureDuCours', () => {
  // Le 27/10/2026 à 16h00 à Paris (heure d'hiver, UTC+1)
  const today = new Date('2026-10-27T15:00:00.000Z')

  it('donne l’heure seule pour un cours du jour, en heure de Paris', () => {
    expect(heureDuCours('2026-10-27T14:42:00.000Z', today)).toBe('cours de 15h42')
    expect(heureDuCours('2026-10-27T08:05:00.000Z', today)).toBe('cours de 09h05')
  })

  it('donne le jour et l’heure pour un cours plus ancien', () => {
    // 24/10 : encore l'heure d'été (UTC+2)
    expect(heureDuCours('2026-10-24T15:35:00.000Z', today)).toBe('cours du 24/10 à 17h35')
  })

  it('juge « aujourd’hui » à Paris, pas en UTC', () => {
    // 23h30 UTC le 26/10 = 00h30 le 27/10 à Paris : c'est un cours du jour
    expect(heureDuCours('2026-10-26T23:30:00.000Z', today)).toBe('cours de 00h30')
    // 23h30 à Paris le 26/10 = 22h30 UTC : c'était hier
    expect(heureDuCours('2026-10-26T22:30:00.000Z', today)).toBe('cours du 26/10 à 23h30')
  })

  it('ne rend rien sans heure connue ou lisible', () => {
    for (const at of [null, undefined, '', 'pas une date']) expect(heureDuCours(at, today)).toBeNull()
  })
})

describe('formatQty et formatMois', () => {
  it('coupe les quantités au bon nombre de décimales', () => {
    expect(formatQty(0.0317465, 6)).toBe('0,031747')
    expect(formatQty(3.5807, 4)).toBe('3,5807')
    expect(formatQty(10, 4)).toBe('10')
  })

  it('écrit les mois couverts à la française', () => {
    expect(formatMois(7.83)).toBe('7,8 mois')
    expect(formatMois(0)).toBe('0,0 mois')
  })
})

describe('uuid', () => {
  it('rend des identifiants distincts', () => {
    const ids = new Set(Array.from({ length: 200 }, () => uuid()))
    expect(ids.size).toBe(200)
  })
})

describe('deMois et nextMonthKey', () => {
  it('élide devant une voyelle', () => {
    expect(['2027-01', '2027-04', '2027-08', '2027-10'].map(deMois)).toEqual([
      'de janvier 2027', "d'avril 2027", "d'août 2027", "d'octobre 2027",
    ])
  })
  it('passe à l’année suivante après décembre', () => {
    expect(nextMonthKey('2026-12')).toBe('2027-01')
    expect(nextMonthKey('2027-08')).toBe('2027-09')
  })
})
