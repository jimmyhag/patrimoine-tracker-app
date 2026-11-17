import { describe, expect, it } from 'vitest'
import { categorize, daysBetween, estSoiMeme, merchantKey, summarize, toMonthly } from './statementCategories'

describe('merchantKey', () => {
  it('extrait le commerçant des paiements par carte', () => {
    expect(merchantKey('CARTE X0000 24/06 BOULANGERIE DU COIN')).toBe('BOULANGERIE DU COIN')
  })
  it('extrait le créancier des prélèvements', () => {
    expect(merchantKey('PRELEVEMENT EUROPEEN 1234567890 DE: SFR ID: FR00ZZZ000000 MANDAT EX2026')).toBe('SFR')
  })
  it('extrait le bénéficiaire des virements émis', () => {
    expect(merchantKey('000001 VIR INSTANTANE EMIS POUR: LEA E IBAN: XXXX0000 REF: 12345')).toBe('LEA E')
  })
  it('ignore les références qui changent à chaque opération', () => {
    const a = merchantKey('CARTE X0000 24/06 SUPERMARCHE COMMERCE ELECTRONIQUE')
    const b = merchantKey('CARTE X0000 30/06 SUPERMARCHE COMMERCE ELECTRONIQUE')
    expect(a).toBe(b)
    expect(a).toBe('SUPERMARCHE')
  })
  it('nettoie les montants en devise collés au libellé', () => {
    expect(merchantKey("CARTE X0000 26/06 EXEMPLE SHOP 21,60 EUR ETATS-UNIS D'AME")).toBe('EXEMPLE SHOP')
  })
  it('ne renvoie jamais une clé vide', () => {
    expect(merchantKey('FRAIS PAIEMENT HORS ZONE EURO CARTE X0000 26/06 21,60 EUR ETATS-UNIS')).toBe(
      'FRAIS PAIEMENT HORS ZONE EURO'
    )
  })
})

describe('categorize', () => {
  const cat = (libelle, montant) => categorize({ libelle, montant }).categorie

  it('reconnaît un virement vers mes propres placements', () => {
    expect(cat('CARTE X0000 24/06 BITSTACK SAS', -19.08)).toBe('interne')
    expect(cat('VIR INSTANTANE EMIS POUR: MOI BQ TRADE REPUBLIC', -1500)).toBe('interne')
    expect(cat('VIREMENT LIVRET A', -500)).toBe('interne')
  })
  it('reconnaît un salaire', () => {
    expect(cat('VIR RECU DE: SAS EXEMPLE MOTIF: PAYE 2026 06', 3214.14)).toBe('revenu')
  })
  it('reconnaît les charges obligatoires', () => {
    expect(cat('PRELEVEMENT EUROPEEN DE: SFR', -8.49)).toBe('obligatoire')
    expect(cat('CARTE X0000 01/07 SERVICE NAVIGO', -90.8)).toBe('obligatoire')
    expect(cat('VIR LOYER APPARTEMENT', -750)).toBe('obligatoire')
  })
  it('reconnaît les dépenses plaisir', () => {
    expect(cat('CARTE X0000 27/06 UBER * EATS', -51.88)).toBe('loisirs')
    expect(cat('CARTE X0000 18/07 PATHE', -17)).toBe('loisirs')
  })
  it('à défaut : prélèvement = obligatoire, carte = plaisir', () => {
    expect(cat('PRELEVEMENT EUROPEEN DE: MACHIN SAS', -30)).toBe('obligatoire')
    expect(cat('CARTE X0000 12/07 MACHIN', -12)).toBe('loisirs')
  })
  it('REFUSE de deviner un virement : ni coût de vie, ni plaisir', () => {
    // Le piège historique : tout virement sortant non reconnu tombait dans
    // « obligatoire » et gonflait le coût de la vie de plusieurs milliers d'euros.
    expect(cat('000001 VIR INSTANTANE EMIS POUR: MON AUTRE BANQUE', -2000)).toBe('aVerifier')
    expect(cat('VIREMENT SEPA POUR: LUCAS E', -350)).toBe('aVerifier')
    expect(cat('VIR INST RE DE: INCONNU', 72)).toBe('aVerifier')
  })
  it('mais reconnaît toujours ce qui est identifiable', () => {
    expect(cat('VIR RECU DE: SAS EXEMPLE MOTIF: PAYE 2026 06', 3000)).toBe('revenu')
    expect(cat('VIR LOYER APPARTEMENT', -750)).toBe('obligatoire')
    expect(cat('VIR EMIS POUR: MON PEA', -1200)).toBe('interne')
  })
  it('une règle mémorisée gagne toujours sur la détection automatique', () => {
    const op = { libelle: 'CARTE X0000 27/06 UBER * EATS', montant: -51.88 }
    expect(categorize(op).categorie).toBe('loisirs')
    const force = categorize(op, { 'UBER EATS': 'obligatoire' })
    expect(force).toEqual({ categorie: 'obligatoire', cle: 'UBER EATS', auto: false })
  })
})

describe('généralité — rien ne doit être taillé pour un utilisateur', () => {
  const cat = (libelle, montant, ctx) => categorize({ libelle, montant }, {}, ctx).categorie

  it('compare des MOTS ENTIERS, pas des morceaux', () => {
    // « EUROPEAN » contient « PEA », « NOUVEAU » contient « EAU »,
    // « BARBARA » contient « BAR », « SPEAKER » contient « PEA ».
    expect(cat('CARTE X0000 12/07 EUROPEAN AIRLINES', -320)).not.toBe('interne')
    expect(cat('CARTE X0000 12/07 SPEAKER SHOP', -60)).not.toBe('interne')
    expect(cat('CARTE X0000 12/07 NOUVEAU MONDE', -80)).not.toBe('obligatoire')
  })

  it('préfère la charge la plus précise quand deux mots-clés se disputent', () => {
    // « ACTION » est une enseigne de bazar, « ACTION LOGEMENT » une charge
    expect(cat('PRELEVEMENT ACTION LOGEMENT', -600)).toBe('obligatoire')
  })

  it('reconnaît les comptes de la personne, sans les connaître d’avance', () => {
    const ctx = { mesComptes: ['Compte Nickel', 'PEA Crédit Mutuel'] }
    expect(cat('VIR EMIS POUR: COMPTE NICKEL', -500, ctx)).toBe('interne')
    expect(cat('PRELEVEMENT PEA CREDIT MUTUEL', -500, ctx)).toBe('interne')
    // Sans ces comptes déclarés, l'app ne devine pas : elle demande.
    expect(cat('VIR EMIS POUR: COMPTE NICKEL', -500)).toBe('aVerifier')
  })

  it('ignore un nom de compte trop court pour être discriminant', () => {
    expect(cat('VIR EMIS POUR: SG PARIS', -500, { mesComptes: ['SG'] })).toBe('aVerifier')
  })

  it('marche pour n’importe quel nom, dans n’importe quel ordre', () => {
    expect(estSoiMeme('VIR RECU DE: Sophie Martin-Dubois', 'SOPHIE MARTIN-DUBOIS')).toBe(true)
    expect(estSoiMeme('VIR RECU DE: Picard Jean Luc', 'JEAN LUC PICARD')).toBe(true)
    expect(estSoiMeme('VIR EMIS POUR: Koffi Adjoua', 'ET MME KOFFI ADJOUA')).toBe(true)
  })

  it('ne dépend d’aucun nom d’employeur : c’est le motif qui parle', () => {
    // Trois employeurs différents, aucun connu de l'app
    expect(cat('VIR RECU DE: SARL PLOMBERIE DUPONT MOTIF: SALAIRE 06', 2100)).toBe('revenu')
    expect(cat('VIR SEPA RECU DE: CHU DE NANTES MOTIF: PAIE JUIN', 2400)).toBe('revenu')
    expect(cat('VIR RECU DE: ASSOC LES PETITS PAS MOTIF: REMUNERATION', 1800)).toBe('revenu')
    // Un employeur qui n'écrit aucun motif reconnaissable : on demande.
    expect(cat('VIR SEPA RECU DE: XYZ CONSULTING', 2600)).toBe('aVerifier')
  })
})

describe('estSoiMeme — virements qu’on se fait à soi-même', () => {
  const moi = 'JIMMY EXEMPLE'

  it('reconnaît un virement reçu de soi-même depuis une autre banque', () => {
    expect(estSoiMeme('VIR INST RE 123456789012 DE: Jimmy Exemple DATE: 21/07', moi)).toBe(true)
  })
  it('reconnaît un virement émis vers soi-même, prénoms composés compris', () => {
    expect(estSoiMeme('VIR INSTANTANE EMIS POUR: Jimmy Gerard Yehouda Exemple', moi)).toBe(true)
  })
  it('marche quel que soit l’ordre nom / prénom', () => {
    expect(estSoiMeme('VIR RECU DE: EXEMPLE JIMMY MOTIF: transfert', moi)).toBe(true)
  })
  it('ne confond pas un homonyme partiel avec soi-même', () => {
    expect(estSoiMeme('VIR RECU DE: JIMMY DUPONT', moi)).toBe(false)
    expect(estSoiMeme('VIR RECU DE: SARAH EXEMPLE', moi)).toBe(false)
  })
  it('ne se déclenche pas sur un commerçant qui porte le même nom', () => {
    expect(estSoiMeme('CARTE X0000 26/06 EXEMPLE PRIMEURS', moi)).toBe(false)
  })
  it('refuse de conclure sans nom, ou sur un seul mot (homonymie)', () => {
    expect(estSoiMeme('VIR RECU DE: Jimmy Exemple', null)).toBe(false)
    expect(estSoiMeme('VIR RECU DE: Jimmy', 'JIMMY')).toBe(false)
  })

  it("EMPÊCHE un virement de soi à soi d'être compté comme un revenu", () => {
    const op = { libelle: 'VIR INST RE DE: Jimmy Exemple MOTIF: transfert', montant: 15000 }
    // Sans le nom du titulaire, l'app ne conclut pas : elle met de côté.
    expect(categorize(op).categorie).toBe('aVerifier')
    expect(categorize(op, {}, { titulaire: moi }).categorie).toBe('interne')
  })
  it('ne requalifie pas le salaire, lui', () => {
    const paye = { libelle: 'VIR RECU DE: SAS EXEMPLE MOTIF: PAYE 2026 06', montant: 3214 }
    expect(categorize(paye, {}, { titulaire: moi }).categorie).toBe('revenu')
  })
  it("sort les 15 000 € des revenus du bilan", () => {
    const ops = [
      { date: '2026-05-02', libelle: 'VIR RECU DE: SAS EXEMPLE MOTIF: PAYE', montant: 3000 },
      { date: '2026-05-10', libelle: 'VIR INST RE DE: Jimmy Exemple', montant: 15000 },
    ]
    // Ni avec le nom (interne), ni sans (à vérifier), les 15 000 € ne passent
    // pour un salaire : c'était le bug d'origine.
    expect(summarize(ops).revenus).toBe(3000)
    expect(summarize(ops).aVerifier).toBe(15000)
    expect(summarize(ops, {}, { titulaire: moi }).revenus).toBe(3000)
    expect(summarize(ops, {}, { titulaire: moi }).depuisInvest).toBe(15000)
    expect(summarize(ops, {}, { titulaire: moi }).aVerifier).toBe(0)
  })
})

describe('summarize — récurrence', () => {
  it('compte sur combien de mois différents un interlocuteur revient', () => {
    const ops = [
      { date: '2026-05-01', libelle: 'VIR RECU DE: BOITE MOTIF: SALAIRE', montant: 2000 },
      { date: '2026-06-01', libelle: 'VIR RECU DE: BOITE MOTIF: SALAIRE', montant: 2000 },
      { date: '2026-06-02', libelle: 'CARTE X0000 01/06 UBER * EATS', montant: -20 },
    ]
    const l = summarize(ops).lignes
    expect(l[0].recurrence).toBe(2) // deux mois
    expect(l[2].recurrence).toBe(1) // une seule fois
  })
})

describe('summarize', () => {
  const ops = [
    { date: '2026-07-01', libelle: 'VIR RECU DE: SAS EXEMPLE MOTIF: PAYE', montant: 3000 },
    { date: '2026-07-01', libelle: 'VIR INSTANTANE EMIS POUR: MOI BQ TRADE REPUBLIC', montant: -1500 },
    { date: '2026-07-02', libelle: 'PRELEVEMENT EUROPEEN DE: SFR', montant: -30 },
    { date: '2026-07-03', libelle: 'CARTE X0000 02/07 UBER * EATS', montant: -50 },
    { date: '2026-07-04', libelle: 'VIR INST RE DE: MOI Envoye depuis REVOLUT', montant: 200 },
  ]
  const s = summarize(ops)

  it("ne compte JAMAIS un virement vers mes placements comme une dépense", () => {
    expect(s.depenses).toBe(80)
    expect(s.versInvest).toBe(1500)
    expect(s.depuisInvest).toBe(200)
  })
  it('sépare obligatoire et plaisir', () => {
    expect(s.obligatoire).toBe(30)
    expect(s.loisirs).toBe(50)
  })
  it("ne compte pas l'argent qui revient de mes comptes comme un revenu", () => {
    expect(s.revenus).toBe(3000)
  })
  it('donne ce qui reste réellement disponible', () => {
    expect(s.reste).toBe(2920)
  })
})

describe('summarize — les lignes « à vérifier » restent hors des totaux', () => {
  const ops = [
    { date: '2026-05-01', libelle: 'VIR RECU DE: SAS EXEMPLE MOTIF: PAYE', montant: 3000 },
    { date: '2026-05-02', libelle: 'PRELEVEMENT EUROPEEN DE: SFR', montant: -30 },
    { date: '2026-05-03', libelle: '000001 VIR INSTANTANE EMIS POUR: AUTRE BANQUE', montant: -2000 },
    { date: '2026-05-04', libelle: 'VIR INST RE DE: QUELQUUN', montant: 500 },
  ]
  const s = summarize(ops)

  it("ne gonfle NI le coût de la vie NI le budget plaisir", () => {
    expect(s.obligatoire).toBe(30)
    expect(s.loisirs).toBe(0)
  })
  it('ne gonfle pas non plus les revenus', () => {
    expect(s.revenus).toBe(3000)
  })
  it('les compte à part, pour pouvoir les annoncer', () => {
    expect(s.aVerifier).toBe(2500)
    expect(s.nbAVerifier).toBe(2)
  })
  it('une fois rangées à la main, elles rejoignent leur poste', () => {
    const regles = { 'AUTRE BANQUE': 'interne', QUELQUUN: 'revenu' }
    const apres = summarize(ops, regles)
    expect(apres.aVerifier).toBe(0)
    expect(apres.versInvest).toBe(2000)
    expect(apres.revenus).toBe(3500)
    expect(apres.obligatoire).toBe(30) // toujours pas de coût de vie fantôme
  })
})

describe('toMonthly / daysBetween', () => {
  it('ramène une période 21→21 à un mois standard', () => {
    expect(daysBetween('2026-06-21', '2026-07-21')).toBe(30)
    expect(toMonthly(300, 30)).toBeCloseTo(304.4, 1)
    expect(toMonthly(300, 0)).toBe(300)
  })
})
