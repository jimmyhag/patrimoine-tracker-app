import { describe, expect, it } from 'vitest'
import { candidatsColonnes, dateEnLettres, frToISO, groupLines, lireMontant, parseStatement } from './statementParser'

// ---------------------------------------------------------------------------
// Générateur de relevés fictifs : on fabrique des MISES EN PAGE, pas des
// textes. Chaque banque a la sienne, et aucune n'est celle sur laquelle le
// lecteur a été mis au point — c'est tout l'objet de ce fichier.
//
// L'arbitre reste le même partout : solde de départ − débits + crédits =
// solde de fin. Une lecture qui ne boucle pas est refusée.
// ---------------------------------------------------------------------------

const T = (page, y, x, w, str) => ({ page, y, x, w, str })
const eur = (n) =>
  n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/ | /g, ' ')

/**
 * @param {object} cfg
 *  colonnes: 'deux' (débit/crédit) | 'deux-sans-titre' | 'une' (montant signé)
 *  motDebit / motCredit : intitulés de la banque
 *  soldeDebut / soldeFin : libellés des lignes de solde
 *  dateFmt : 'JJ/MM/AAAA' | 'JJ/MM/AA' | 'JJ.MM.AAAA'
 *  colonneValeur : la banque imprime-t-elle une 2ᵉ colonne de date ?
 *  piedDePage : texte de bas de page (ou null)
 */
function fabriquer(cfg, ops) {
  const {
    colonnes = 'deux', motDebit = 'Débit', motCredit = 'Crédit',
    soldeDebut = 'SOLDE PRÉCÉDENT AU', soldeFin = 'NOUVEAU SOLDE AU',
    dateFmt = 'JJ/MM/AAAA', colonneValeur = true, piedDePage = 'RCS Paris 552 120 222',
    xDebit = 430, xCredit = 510, xLabel = 124, entete = true,
  } = cfg
  const fmt = (jour) => {
    const [a, m, j] = jour.split('-')
    if (dateFmt === 'JJ/MM/AA') return `${j}/${m}/${a.slice(2)}`
    if (dateFmt === 'JJ.MM.AAAA') return `${j}.${m}.${a}`
    return `${j}/${m}/${a}`
  }
  const droite = (x) => x + 47 // bord droit commun de la colonne
  const items = []
  let y = 700
  items.push(T(1, 760, 40, 200, 'du 01/06/2026 au 30/06/2026'))
  if (entete) {
    items.push(T(1, 730, 40, 22, 'Date'))
    if (colonneValeur) items.push(T(1, 730, 82, 31, 'Valeur'))
    items.push(T(1, 730, xLabel, 99, "Nature de l'opération"))
    if (colonnes !== 'une') {
      items.push(T(1, 730, xDebit, 25, motDebit))
      items.push(T(1, 730, xCredit, 29, motCredit))
    } else {
      items.push(T(1, 730, xDebit, 40, 'Montant'))
    }
  }

  const poserMontant = (yy, montant) => {
    const txt = eur(Math.abs(montant))
    const w = txt.length * 5
    if (colonnes === 'une') items.push(T(1, yy, droite(xCredit) - w - 8, w + 8, (montant < 0 ? '-' : '+') + txt))
    else if (montant < 0) items.push(T(1, yy, droite(xDebit) - w, w, txt))
    else items.push(T(1, yy, droite(xCredit) - w, w, txt))
  }

  // Solde de départ (toujours porté par la colonne « crédit » quand positif)
  items.push(T(1, y, 260, 140, `${soldeDebut} ${fmt('2026-05-31')}`))
  poserMontant(y, cfg.debut)
  y -= 20

  for (const op of ops) {
    items.push(T(1, y, 31, 40, fmt(op.date)))
    if (colonneValeur) items.push(T(1, y, 82, 40, fmt(op.date)))
    items.push(T(1, y, xLabel, 150, op.libelle))
    poserMontant(y, op.montant)
    for (const detail of op.details || []) {
      y -= 10
      items.push(T(1, y, xLabel, 120, detail))
    }
    y -= 20
  }

  const fin = ops.reduce((s, o) => s + o.montant, cfg.debut)
  items.push(T(1, y, 260, 140, `${soldeFin} ${fmt('2026-06-30')}`))
  poserMontant(y, fin)
  if (piedDePage) items.push(T(1, 40, 28, 160, piedDePage))
  return { items, fin }
}

const OPS = [
  { date: '2026-06-02', libelle: 'VIR RECU SALAIRE JUIN', montant: 2400, details: ['DE: EMPLOYEUR QUELCONQUE'] },
  { date: '2026-06-03', libelle: 'PRELEVEMENT LOYER', montant: -750 },
  { date: '2026-06-05', libelle: 'CARTE 04/06 SUPERMARCHE', montant: -84.32 },
  { date: '2026-06-11', libelle: 'CARTE 10/06 RESTAURANT', montant: -41.5 },
  { date: '2026-06-18', libelle: 'VIR EMIS EPARGNE', montant: -500 },
  { date: '2026-06-25', libelle: 'REMBOURSEMENT MUTUELLE', montant: 23.4 },
]

const BANQUES = [
  { nom: 'colonnes Débit / Crédit (le cas courant)', cfg: {} },
  { nom: 'colonnes Retrait / Dépôt', cfg: { motDebit: 'Retrait', motCredit: 'Dépôt' } },
  { nom: 'colonnes Débit € / Crédit €', cfg: { motDebit: 'Débit €', motCredit: 'Crédit €' } },
  { nom: 'libellés « ANCIEN SOLDE » / « NOUVEAU SOLDE »', cfg: { soldeDebut: 'ANCIEN SOLDE AU', soldeFin: 'NOUVEAU SOLDE AU' } },
  { nom: 'libellé « SOLDE CRÉDITEUR AU »', cfg: { soldeDebut: 'SOLDE CRÉDITEUR AU', soldeFin: 'SOLDE CRÉDITEUR AU' } },
  { nom: 'dates à deux chiffres (JJ/MM/AA)', cfg: { dateFmt: 'JJ/MM/AA' } },
  { nom: 'dates séparées par des points', cfg: { dateFmt: 'JJ.MM.AAAA' } },
  { nom: 'une seule colonne de date', cfg: { colonneValeur: false } },
  { nom: 'sans intitulés de colonnes (position seule)', cfg: { entete: false } },
  { nom: 'colonne unique, montant signé', cfg: { colonnes: 'une' } },
  { nom: 'sans pied de page', cfg: { piedDePage: null } },
  { nom: 'colonnes décalées vers la gauche', cfg: { xDebit: 360, xCredit: 440, xLabel: 100 } },
]

describe('lireMontant — écritures rencontrées selon les banques', () => {
  it('accepte les séparateurs de milliers point, espace ou rien', () => {
    expect(lireMontant('1.500,00').valeur).toBe(1500)
    expect(lireMontant('1 500,00').valeur).toBe(1500)
    expect(lireMontant('1500,00').valeur).toBe(1500)
  })
  it('lit le signe où qu’il soit, y compris les marqueurs D et C', () => {
    expect(lireMontant('-295,16')).toEqual({ valeur: 295.16, signe: -1 })
    expect(lireMontant('295,16-')).toEqual({ valeur: 295.16, signe: -1 })
    expect(lireMontant('295,16 D')).toEqual({ valeur: 295.16, signe: -1 })
    expect(lireMontant('+ 295,16')).toEqual({ valeur: 295.16, signe: 1 })
    expect(lireMontant('295,16 C')).toEqual({ valeur: 295.16, signe: 1 })
  })
  it('ne prête aucun signe à un montant qui n’en porte pas', () => {
    expect(lireMontant('295,16').signe).toBeNull()
  })
  it('refuse ce qui n’est pas un montant', () => {
    expect(lireMontant('SOLDE')).toBeNull()
    expect(lireMontant('30/06/2026')).toBeNull()
  })
})

describe('frToISO — formats de date', () => {
  it('accepte les quatre écritures courantes', () => {
    expect(frToISO('21/07/2026')).toBe('2026-07-21')
    expect(frToISO('21/07/26')).toBe('2026-07-21')
    expect(frToISO('21.07.2026')).toBe('2026-07-21')
    expect(frToISO('21-07-2026')).toBe('2026-07-21')
  })
})

describe('parseStatement — mises en page inconnues', () => {
  for (const { nom, cfg } of BANQUES) {
    it(`lit un relevé « ${nom} »`, () => {
      const { items, fin } = fabriquer({ debut: 1200, ...cfg }, OPS)
      const r = parseStatement(items)

      expect(r.erreur).toBeNull()
      expect(r.ok).toBe(true)
      expect(r.controle).toEqual({ ok: true, ecart: 0 })
      expect(r.operations).toHaveLength(OPS.length)
      expect(r.soldeInitial.montant).toBe(1200)
      expect(r.soldeFinal.montant).toBeCloseTo(fin, 2)
      // Le sens de chaque opération, c'est tout l'enjeu
      expect(r.operations.map((o) => Math.round(o.montant * 100) / 100)).toEqual(OPS.map((o) => o.montant))
      expect(r.totaux.debit).toBeCloseTo(1375.82, 2)
      expect(r.totaux.credit).toBeCloseTo(2423.4, 2)
    })
  }

  it('rattache les lignes de détail au libellé, quelle que soit la banque', () => {
    const { items } = fabriquer({ debut: 1200, motDebit: 'Retrait', motCredit: 'Dépôt' }, OPS)
    const r = parseStatement(items)
    expect(r.operations[0].libelle).toContain('EMPLOYEUR QUELCONQUE')
  })

  it('gère un compte à découvert (solde de départ négatif)', () => {
    const { items, fin } = fabriquer({ debut: -300 }, OPS)
    const r = parseStatement(items)
    expect(r.ok).toBe(true)
    expect(r.soldeInitial.montant).toBe(-300)
    expect(r.soldeFinal.montant).toBeCloseTo(fin, 2)
  })

  it('dit quelle lecture a été retenue', () => {
    expect(parseStatement(fabriquer({ debut: 1200 }, OPS).items).lecture).toBe('deux-colonnes')
    expect(parseStatement(fabriquer({ debut: 1200, entete: false }, OPS).items).lecture).toMatch(/devinees|une-colonne/)
  })
})

describe('parseStatement — ce qui doit être REFUSÉ', () => {
  it('refuse un relevé amputé plutôt que de livrer un total faux', () => {
    const { items } = fabriquer({ debut: 1200 }, OPS)
    // On efface le loyer : plus rien ne boucle
    const ampute = items.filter((i) => i.str !== '750,00')
    const r = parseStatement(ampute)
    expect(r.ok).toBe(false)
    expect(r.erreur).toMatch(/écart/i)
    // …mais l'app dit quand même ce qu'elle a compris, pour qu'on puisse juger
    expect(r.operations.length).toBeGreaterThan(0)
    // Un débit en moins ⇒ le calcul dépasse le solde imprimé d'autant
    expect(r.controle.ecart).toBeCloseTo(750, 2)
  })

  it('refuse un montant déplacé dans la mauvaise colonne', () => {
    const { items } = fabriquer({ debut: 1200 }, OPS)
    const fausse = items.map((i) => (i.str === '84,32' ? { ...i, x: 510 } : i))
    expect(parseStatement(fausse).ok).toBe(false)
  })

  it('refuse un PDF sans texte (scan)', () => {
    expect(parseStatement([]).erreur).toMatch(/scan/i)
  })

  it("refuse un document qui n'est pas un relevé", () => {
    const r = parseStatement([T(1, 100, 10, 50, 'Facture EDF'), T(1, 80, 10, 50, 'Total 42,00')])
    expect(r.ok).toBe(false)
  })
})

describe('candidatsColonnes', () => {
  it('propose plusieurs lectures, la plus sûre en premier', () => {
    const { items } = fabriquer({ debut: 1200 }, OPS)
    const c = candidatsColonnes(groupLines(items))
    expect(c[0].type).toBe('deux-colonnes')
    expect(c.length).toBeGreaterThan(1) // il reste des solutions de repli
  })
  it('devine deux colonnes sans le moindre intitulé', () => {
    const { items } = fabriquer({ debut: 1200, entete: false }, OPS)
    const c = candidatsColonnes(groupLines(items))
    expect(c.some((x) => x.type === 'deux-colonnes-devinees')).toBe(true)
  })
})

// ---------------------------------------------------------------------------
// Mise en page relevée sur un VRAI relevé Fortuneo (géométrie réelle, libellés
// et identité remplacés). Elle réunit à elle seule quatre différences que la
// mise au point sur un autre relevé n'avait pas fait apparaître :
//   • aucune mention « du … au … » : la période n'existe qu'en toutes lettres ;
//   • dates de solde écrites « 31 MARS 2026 » ;
//   • montants suivis du symbole € dans le même morceau de texte ;
//   • un SECOND tableau plus bas dans la page, avec ses propres colonnes
//     Débit / Crédit — de quoi couper toutes les opérations situées au-dessus.
// ---------------------------------------------------------------------------
const FORTUNEO = [
  T(1, 802, 264, 95, 'Relevé de Compte'),
  T(1, 788, 264, 76, 'COMPTE COURANT'),
  T(1, 765, 264, 117, 'Arrêté au 30 avril 2026'),
  T(1, 718, 45, 45, 'FORTUNEO'),
  T(1, 658, 323, 96, 'M EXEMPLE CAMILLE'),
  T(1, 568, 58, 82, 'Titulaire(s) du compte :'),
  T(1, 568, 147, 77, 'M EXEMPLE CAMILLE'),
  // En-tête du vrai tableau
  T(1, 479, 57, 17, 'Date'),
  T(1, 479, 84, 56, 'Date de Valeur'),
  T(1, 479, 236, 38, 'Opération'),
  T(1, 479, 407, 20, 'Débit'),
  T(1, 479, 495, 23, 'Crédit'),
  T(1, 460, 54, 204, 'ANCIEN SOLDE CRÉDITEUR AU 31 MARS 2026'),
  T(1, 460, 529, 18, '6,88'),
  T(1, 460, 549, 5, '€'),
  // Opération créditée, date courte à gauche + date complète en « valeur »
  T(1, 438, 54, 20, '03/04'),
  T(1, 438, 89, 40, '03/04/2026'),
  T(1, 438, 136, 115, 'VIR INST M. CAMILLE EXEMPLE'),
  T(1, 438, 528, 24, '300,00'),
  T(1, 427, 136, 107, '012345678901234567890123'),
  // Opération débitée
  T(1, 405, 54, 20, '09/04'),
  T(1, 405, 89, 40, '09/04/2026'),
  T(1, 405, 136, 166, 'CARTE 08/04 RESTAURANT DU COIN'),
  T(1, 405, 443, 20, '10,15'),
  T(1, 384, 54, 147, 'TOTAL DES OPÉRATIONS DU RELEVÉ'),
  T(1, 383, 443, 20, '10,15'),
  T(1, 383, 528, 24, '300,00'),
  T(1, 360, 54, 214, 'NOUVEAU SOLDE CRÉDITEUR AU 30 AVRIL 2026'),
  T(1, 360, 519, 35, '296,73 €'),
  // Second tableau : ses colonnes ne doivent PAS servir de repère
  T(1, 284, 50, 225, 'Total de vos services et frais bancaires du 1er au 31 mars 2026'),
  T(1, 284, 399, 19, 'Débit'),
  T(1, 284, 489, 21, 'Crédit'),
  T(1, 272, 49, 88, 'Services et frais facturés'),
  T(1, 272, 440, 22, '0,00 €'),
  T(1, 261, 320, 53, 'TOTAL facturé'),
  T(1, 261, 440, 22, '0,00 €'),
  T(1, 237, 53, 209, 'Plafond de votre autorisation de découvert au 30 avril 2026'),
  T(1, 237, 475, 31, '200,00 €'),
]

describe('dateEnLettres', () => {
  it('lit un mois écrit en toutes lettres, accentué ou non', () => {
    expect(dateEnLettres('ANCIEN SOLDE CRÉDITEUR AU 31 MARS 2026')).toBe('2026-03-31')
    expect(dateEnLettres('Arrêté au 30 avril 2026')).toBe('2026-04-30')
    expect(dateEnLettres('NOUVEAU SOLDE AU 1 DÉCEMBRE 2025')).toBe('2025-12-01')
  })
  it('ne renvoie rien quand il n’y a pas de date', () => {
    expect(dateEnLettres('COMPTE COURANT')).toBeNull()
  })
})

describe('parseStatement — mise en page Fortuneo (cas réel)', () => {
  const r = parseStatement(FORTUNEO)

  it('lit le relevé et boucle au centime', () => {
    expect(r.erreur).toBeNull()
    expect(r.ok).toBe(true)
    expect(r.controle).toEqual({ ok: true, ecart: 0 })
    expect(r.soldeInitial.montant).toBe(6.88) // « 6,88 » suivi d'un « € » séparé
    expect(r.soldeFinal.montant).toBe(296.73) // « 296,73 € » d'un seul tenant
  })

  it('ne se laisse pas couper par le second tableau de la page', () => {
    expect(r.operations).toHaveLength(2)
    expect(r.operations.map((o) => o.montant)).toEqual([300, -10.15])
  })

  it('reconstruit la période à partir des dates en toutes lettres', () => {
    expect(r.periode).toEqual({ du: '2026-03-31', au: '2026-04-30' })
  })

  it('déduit le solde de fin de mois d’un relevé calendaire', () => {
    // Ce relevé s'arrête le dernier jour d'avril : son solde final EST le solde
    // de fin avril, même sans la ligne que Société Générale imprime au fil de l'eau.
    expect(r.soldesFinMois).toEqual([{ mois: '2026-04', montant: 296.73 }])
  })

  it('reconnaît le titulaire et la banque', () => {
    expect(r.titulaire).toBe('EXEMPLE CAMILLE')
    expect(r.banque).toBe('Fortuneo')
  })

  it('ne laisse pas les colonnes de date polluer le libellé', () => {
    expect(r.operations[0].libelle).toMatch(/^VIR INST/)
    expect(r.operations[1].libelle).toMatch(/^CARTE/)
  })

  it('rattache la ligne de référence au bon virement', () => {
    expect(r.operations[0].libelle).toContain('012345678901234567890123')
  })
})
