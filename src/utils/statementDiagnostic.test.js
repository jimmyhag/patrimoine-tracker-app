import { describe, expect, it } from 'vitest'
import { diagnostiquer, masquerTexte, rapportAnonyme } from './statementDiagnostic'
import { parseStatement } from './statementParser'

describe('masquerTexte — ce qui part, ce qui reste', () => {
  it('efface les identités', () => {
    expect(masquerTexte('M EXEMPLE JIMMY')).toBe('X XXXXXXX XXXXX')
    expect(masquerTexte('12 AVENUE PAUL MARTIN')).toBe('99 XXXXXX XXXX XXXXXX')
  })
  it('efface IBAN, numéros de compte et références', () => {
    expect(masquerTexte('FR76 1234 5678 9012 3456 7890 123')).toBe('XX99 9999 9999 9999 9999 9999 999')
    expect(masquerTexte('012345678901234567890123')).toBe('999999999999999999999999')
  })
  it('efface les commerçants, sans toucher au mot qui donne la structure', () => {
    expect(masquerTexte('CARTE 08/04 TOKYO STAR MAISONS')).toBe('CARTE 08/04 XXXXX XXXX XXXXXXX')
  })
  it('garde les mots qui portent la mise en page', () => {
    for (const mot of ['Débit', 'Crédit', 'SOLDE', 'ANCIEN', 'NOUVEAU', 'TOTAL', 'Date', 'Valeur', 'AVRIL'])
      expect(masquerTexte(mot)).toBe(mot)
  })
  it('garde les montants et les dates : c’est eux qui démontrent le bogue', () => {
    expect(masquerTexte('296,73 €')).toBe('296,73 €')
    expect(masquerTexte('1.500,00')).toBe('1.500,00')
    expect(masquerTexte('295,16 D')).toBe('295,16 D')
    expect(masquerTexte('03/04')).toBe('03/04')
    expect(masquerTexte('21/07/2026')).toBe('21/07/2026')
  })
  it('garde la longueur du texte, donc sa largeur à l’écran', () => {
    const s = 'BOULANGERIE DU COIN'
    expect(masquerTexte(s)).toHaveLength(s.length)
  })
  it('laisse passer une chaîne vide sans planter', () => {
    expect(masquerTexte('')).toBe('')
    expect(masquerTexte(null)).toBe('')
  })
})

describe('rapportAnonyme', () => {
  const items = [
    { page: 1, x: 45.4, y: 658.2, w: 96.1, str: 'M EXEMPLE JIMMY' },
    { page: 1, x: 407, y: 479, w: 20, str: 'Débit' },
    { page: 1, x: 528, y: 438, w: 24, str: '300,00' },
  ]
  const resultat = {
    lecture: 'deux-colonnes',
    erreur: 'écart de 12 €',
    operations: [1, 2],
    candidats: ['deux-colonnes', 'une-colonne'],
    essais: [{ type: 'deux-colonnes', ecart: 12 }, { type: 'une-colonne', ecart: -318 }],
    soldeInitial: { date: '2026-04-01', montant: 100 },
    soldeFinal: { date: '2026-04-30', montant: 200 },
    titulaire: 'M EXEMPLE JIMMY',
  }
  const rapport = rapportAnonyme(items, resultat, {
    source: 'releve',
    app: 'abc1234',
    doc: { pages: 2, producteur: 'Xenos PDF 3.1' },
  })

  it('conserve la géométrie au dixième de point', () => {
    // La tolérance de regroupement des lignes est de 2 points : arrondir à
    // l'entier suffirait à déplacer un fragment de ligne.
    expect(rapport.items[0]).toEqual({ page: 1, x: 45.4, y: 658.2, w: 96.1, str: 'X XXXXXXX XXXXX' })
  })
  it('ne laisse fuiter aucun nom, pas même le titulaire lu par le parseur', () => {
    expect(JSON.stringify(rapport)).not.toMatch(/EXEMPLE|JIMMY/)
  })
  it('emporte le diagnostic, pour éviter un aller-retour', () => {
    expect(rapport.lecture).toBe('deux-colonnes')
    expect(rapport.operationsTrouvees).toBe(2)
  })
  it('emporte l’écart de CHAQUE lecture essayée', () => {
    // « trois lectures à 0,03 € près » et « aucune colonne repérée » ne se
    // corrigent pas au même endroit.
    expect(rapport.essais).toEqual(resultat.essais)
    expect(rapport.candidats).toEqual(['deux-colonnes', 'une-colonne'])
  })
  it('emporte les soldes retenus, le gabarit et la version de l’app', () => {
    expect(rapport.soldes.initial).toEqual({ date: '2026-04-01', montant: 100 })
    expect(rapport.doc.producteur).toBe('Xenos PDF 3.1')
    expect(rapport.app).toBe('abc1234')
    expect(rapport.source).toBe('releve')
  })
  it('coupe les documents démesurés en le disant', () => {
    const enorme = Array.from({ length: 6200 }, () => items[1])
    const r = rapportAnonyme(enorme, {})
    expect(r.items).toHaveLength(6000)
    expect(r.fragments).toBe(6200)
    expect(r.tronque).toBe(true)
  })
  it('un document normal n’est pas marqué tronqué', () => {
    expect(rapport.tronque).toBe(false)
    expect(rapport.fragments).toBe(3)
  })
})

describe('diagnostiquer', () => {
  it('désigne un PDF scanné', () => {
    const d = diagnostiquer({}, 0)
    expect(d[0]).toEqual({ ok: false, libelle: expect.stringMatching(/image ou un scan/) })
  })
  it('montre où ça coince quand le relevé ne boucle pas', () => {
    const d = diagnostiquer(
      {
        candidats: ['deux-colonnes'],
        lecture: 'deux-colonnes',
        periode: { du: '2026-04-01', au: '2026-04-30' },
        soldeInitial: { montant: 100 },
        soldeFinal: { montant: 200 },
        operations: [1, 2, 3],
        controle: { ok: false, ecart: -42 },
      },
      500
    )
    expect(d.filter((p) => !p.ok)).toHaveLength(1)
    expect(d.find((p) => !p.ok).libelle).toMatch(/écart de -42/)
  })
  it('distingue « colonnes introuvables » de « aucune lecture ne boucle »', () => {
    const sansColonnes = diagnostiquer({ candidats: [] }, 500)
    expect(sansColonnes[1].libelle).toMatch(/introuvables/)
    const avecColonnes = diagnostiquer({ candidats: ['deux-colonnes', 'une-colonne'] }, 500)
    expect(avecColonnes[1].ok).toBe(true)
    expect(avecColonnes[1].libelle).toMatch(/2 façons de lire/)
  })

  it('tout au vert quand la lecture aboutit', () => {
    const d = diagnostiquer(
      {
        candidats: ['une-colonne'],
        lecture: 'une-colonne',
        periode: { du: '2026-04-01', au: '2026-04-30' },
        soldeInitial: { montant: 0 },
        soldeFinal: { montant: 0 },
        operations: [1],
        controle: { ok: true, ecart: 0 },
      },
      10
    )
    expect(d.every((p) => p.ok)).toBe(true)
  })
})

// 🔁 LA propriété qui justifie tout le dispositif : un rapport n'est pas un
// indice sur la panne, c'est le CAS DE TEST. Si rejouer le rapport ne
// reproduisait pas la lecture d'origine, l'envoyer ne servirait à rien.
describe('un rapport se rejoue tel quel', () => {
  const T = (page, y, x, w, str) => ({ page, y, x, w, str })
  const debit = (y, m) => T(1, y, 477 - m.length * 5, m.length * 5, m)
  const credit = (y, m) => T(1, y, 559 - m.length * 5, m.length * 5, m)
  const ligne = (y, date, libelle) => [T(1, y, 31, 40, date), T(1, y, 124, 140, libelle)]

  const RELEVE = [
    T(1, 801, 424, 143, 'RELEVÉ DE COMPTE'),
    T(1, 765, 435, 132, 'du 21/06/2026 au 21/07/2026'),
    T(1, 714, 41, 22, 'Date'),
    T(1, 714, 211, 99, "Nature de l'opération"),
    T(1, 714, 431, 25, 'Débit'),
    T(1, 714, 511, 29, 'Crédit'),
    // Bloc adresse : c'est CE qui doit disparaître du rapport
    T(1, 700, 45, 96, 'M EXEMPLE CAMILLE'),
    T(1, 692, 45, 110, '12 AVENUE PAUL MARTIN'),
    T(1, 690, 263, 135, 'SOLDE PRÉCÉDENT AU 20/06/2026'),
    credit(690, '282,26'),
    ...ligne(670, '22/06/2026', 'CARTE X0000 17/06 BOULANGERIE DU COIN'),
    debit(670, '2,00'),
    ...ligne(600, '01/07/2026', 'VIR RECU DE SAS EXEMPLE'),
    credit(600, '3.214,14'),
    T(1, 480, 272, 126, 'NOUVEAU SOLDE AU 21/07/2026'),
    credit(480, '+ 3.494,40'),
  ]

  const direct = parseStatement(RELEVE)
  const rejoue = parseStatement(rapportAnonyme(RELEVE, direct).items)

  it('le relevé de référence se lit bien', () => {
    expect(direct.ok).toBe(true)
  })
  it('le rapport donne la MÊME lecture, les mêmes montants, la même période', () => {
    expect(rejoue.ok).toBe(direct.ok)
    expect(rejoue.lecture).toBe(direct.lecture)
    expect(rejoue.periode).toEqual(direct.periode)
    expect(rejoue.totaux).toEqual(direct.totaux)
    expect(rejoue.operations).toHaveLength(direct.operations.length)
    expect(rejoue.soldeFinal.montant).toBe(direct.soldeFinal.montant)
  })
  it('et pourtant le titulaire et l’adresse ont disparu', () => {
    const json = JSON.stringify(rapportAnonyme(RELEVE, direct))
    expect(json).not.toMatch(/CAMILLE|MARTIN|BOULANGERIE/)
    expect(json).toMatch(/SOLDE PRÉCÉDENT|Débit/) // la structure, elle, reste
  })
})
