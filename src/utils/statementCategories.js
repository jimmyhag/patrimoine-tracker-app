// Classement des opérations d'un relevé — fonctions PURES, testées.
//
// Cinq familles, et une seule question à se poser pour chacune :
//   • interne     → l'argent reste à toi (virement vers ton PEA, ton livret,
//                   ton Revolut, achat de crypto…). Ce n'est PAS une dépense.
//   • revenu      → de l'argent qui entre (salaire, remboursement, aide).
//   • obligatoire → tu dois le payer (loyer, énergie, téléphone, assurance…).
//   • loisirs     → tu choisis de le payer (resto, sorties, shopping, voyages…).
//   • aVerifier   → l'app ne sait pas, et refuse de deviner.
//
// ⚠️ Pourquoi « à vérifier » existe. Un VIREMENT est indevinable : ça peut être
// un loyer, un remboursement entre amis, ou de l'argent qu'on déplace d'une de
// ses banques à une autre. Et ce sont les plus GROSSES lignes du relevé. Les
// ranger « au mieux » revient à se tromper de plusieurs milliers d'euros sans
// que rien ne le signale. Ces lignes sont donc mises de côté, comptées à part,
// et signalées — les totaux n'avancent pas un chiffre injustifiable.
//
// Les petites lignes récurrentes, elles, gardent un défaut raisonnable : un
// prélèvement est presque toujours une charge, un paiement par carte un achat
// de confort. Se tromper y coûte quelques euros, pas quelques milliers.
//
// ⚠️ RIEN ICI NE DOIT ÊTRE TAILLÉ POUR UN UTILISATEUR. Trois principes :
//   1. on compare des MOTS ENTIERS, jamais des morceaux — sans ça « EUROPEAN »
//      contient « PEA » et un billet d'avion devient un versement sur un PEA ;
//   2. ce qui est propre à quelqu'un (son nom, ses banques, ses courtiers) est
//      LU dans ses données, jamais écrit en dur : le titulaire vient du relevé,
//      les plateformes viennent de ses comptes déclarés dans l'app ;
//   3. les listes de mots-clés ne contiennent que des enseignes et des termes
//      du vocabulaire bancaire commun — jamais le nom d'un employeur ou d'un
//      proche, qui changent d'une personne à l'autre.
//
// Le classement automatique est un point de départ, pas une vérité : l'écran
// de relecture permet de corriger chaque ligne, et chaque correction devient
// une règle mémorisée (data.reglesDepenses) appliquée aux relevés suivants.

export const CATEGORIES = {
  interne: { label: 'Vers mes comptes', desc: "L'argent reste à toi", emoji: '🔁' },
  revenu: { label: 'Argent reçu', desc: 'Salaire, remboursement, aide', emoji: '💰' },
  obligatoire: { label: 'Obligatoire', desc: 'Tu dois le payer', emoji: '🏠' },
  loisirs: { label: 'Plaisir', desc: 'Tu choisis de le payer', emoji: '🎉' },
  aVerifier: { label: 'À vérifier', desc: "L'app ne sait pas — dis-lui", emoji: '❓' },
}

// Normalise pour comparer : majuscules, sans accents, sans ponctuation
function normalizeLabel(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Compare des MOTS ENTIERS. « PEA » ne doit pas se déclencher sur « EUROPEAN »,
// ni « EAU » sur « NOUVEAU », ni « BAR » sur « BARBARA ».
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function motsRegex(mots) {
  const alt = mots.map((m) => escapeRe(normalizeLabel(m)).replace(/\s+/g, '\\s+')).join('|')
  return new RegExp(`\\b(?:${alt})\\b`)
}

// Extrait le « qui » de l'opération : le nom du commerçant ou du créancier.
// C'est cette clé qui sert de règle mémorisée — pas le libellé complet, qui
// contient des références uniques changeant à chaque fois.
export function merchantKey(libelle) {
  const raw = String(libelle || '')
  const pick = (re) => {
    const m = re.exec(raw)
    return m ? m[1] : null
  }
  const candidat =
    pick(/\bDE:\s*(.+?)(?=\s+(?:ID|MOTIF|REF|MANDAT|DATE|IBAN|CHEZ|POUR):|$)/i) ||
    pick(/\bPOUR:\s*(.+?)(?=\s+(?:ID|MOTIF|REF|MANDAT|DATE|IBAN|CHEZ|DE):|$)/i) ||
    pick(/\bCARTE\s+X?\w+\s+\d{2}\/\d{2}\s+(.+?)$/i) ||
    raw

  const nettoie = (s) =>
    normalizeLabel(s)
      .replace(/\b\d{6,}\b/g, ' ') // références longues
      .replace(/\bCOMMERCE ELECTRONIQUE\b/g, ' ')
      .replace(/\b\d+ \d+ (?:EUR|USD|GBP|CHF|CAD|JPY)\b.*$/g, ' ') // « 21 60 EUR ETATS UNIS »
      .replace(/\s+/g, ' ')
      .trim()

  // Si le nettoyage n'a rien laissé (frais bancaires, libellés ne contenant
  // qu'un montant en devise…), on retombe sur le début du libellé complet.
  const cle = nettoie(candidat) || nettoie(raw.split(/\bCARTE\b/i)[0]) || normalizeLabel(raw)
  return cle.slice(0, 40).trim()
}

// L'autre partie de l'opération, telle qu'imprimée après « DE: » ou « POUR: ».
const contrepartie = (libelle) => {
  const m = /\b(?:DE|POUR):\s*(.+)$/i.exec(String(libelle || ''))
  return normalizeLabel(m ? m[1] : libelle)
}

// Civilités et liaisons : présentes dans « M. ET MME DUPONT », elles ne
// caractérisent personne et feraient échouer la comparaison.
const CIVILITES = new Set(['MR', 'MME', 'MLLE', 'MONSIEUR', 'MADAME', 'MADEMOISELLE', 'ET', 'OU'])

/**
 * L'autre partie de l'opération est-elle le titulaire du compte lui-même ?
 * Un virement qu'on se fait d'une de ses banques à une autre n'est ni un
 * revenu ni une dépense — sans ce test, un transfert depuis son épargne
 * apparaît comme un salaire.
 *
 * Le nom vient du relevé, jamais d'une liste : il est donc juste pour tout le
 * monde. En cas de doute (nom absent, un seul mot exploitable), on répond non
 * et l'opération part en « à vérifier » : l'app demande au lieu de supposer.
 */
export function estSoiMeme(libelle, titulaire) {
  const tokens = normalizeLabel(titulaire)
    .split(' ')
    .filter((t) => t.length >= 3 && !CIVILITES.has(t))
  if (tokens.length < 2) return false // un seul mot : trop de risques d'homonymie
  const cible = contrepartie(libelle)
  return tokens.every((t) => new RegExp(`\\b${escapeRe(t)}\\b`).test(cible))
}

/**
 * L'opération vise-t-elle un compte que l'utilisateur a lui-même déclaré ?
 * C'est la version générale de la liste de courtiers : au lieu de deviner que
 * « Trade Republic » est une plateforme, on lit les comptes de la personne.
 * @param {string[]} mesComptes  libellés issus de data.comptes (nom, banque)
 */
function versMesComptes(libelle, mesComptes = []) {
  const utiles = (mesComptes || []).map(normalizeLabel).filter((n) => n.length >= 4)
  if (!utiles.length) return false
  const txt = normalizeLabel(libelle)
  return utiles.some((n) => motsRegex([n]).test(txt))
}

// Plateformes où l'argent reste à toi : courtiers, crypto, néobanques, et les
// produits d'épargne réglementés. Uniquement des noms de PRODUITS ou de
// PLATEFORMES — jamais une banque généraliste, dont un prélèvement peut tout
// aussi bien être une mensualité de crédit qu'un virement d'épargne.
const INTERNE = motsRegex([
  'BITSTACK', 'TRADE REPUBLIC', 'TRBK', 'COINBASE', 'KRAKEN', 'BINANCE', 'BITPANDA',
  'DEBLOCK', 'BOURSORAMA', 'DEGIRO', 'BOURSE DIRECT', 'SAXO', 'FORTUNEO', 'YOMONI',
  'REVOLUT', 'N26', 'WISE', 'LYDIA', 'LINXEA', 'RAMIFY', 'TRADING 212', 'ETORO',
  'LIVRET A', 'LIVRET JEUNE', 'LDDS', 'LEP', 'PEL', 'CEL', 'EPARGNE',
  'ASSURANCE VIE', 'PEA', 'PER', 'COMPTE TITRES',
])
const REVENU = motsRegex([
  'SALAIRE', 'PAYE', 'PAIE', 'REMUNERATION', 'TRAITEMENT', 'SOLDE DE TOUT COMPTE',
  'CAF', 'POLE EMPLOI', 'FRANCE TRAVAIL', 'CPAM', 'AMELI', 'ALLOCATION', 'APL',
  'REMBOURSEMENT', 'AVANTAGE COMMERCIAL', 'INTERETS', 'DIVIDENDE', 'PRIME',
  'RETRAITE', 'PENSION', 'BOURSE ETUDIANT', 'INDEMNITE', 'HONORAIRES', 'FACTURE',
])
const OBLIGATOIRE = motsRegex([
  'LOYER', 'SYNDIC', 'CHARGES', 'FONCIER', 'HABITATION', 'ACTION LOGEMENT',
  'EDF', 'ENGIE', 'TOTALENERGIES', 'ELECTRICITE', 'GAZ', 'VEOLIA', 'SUEZ', 'EAU',
  'SFR', 'ORANGE', 'BOUYGUES', 'SOSH', 'FREE', 'FREE MOBILE', 'RED BY SFR', 'BOX',
  'ASSURANCE', 'AXA', 'MAIF', 'MACIF', 'MATMUT', 'ALLIANZ', 'GENERALI', 'MUTUELLE', 'HARMONIE',
  'COTISATION', 'FRAIS', 'COMMISSION', 'AGIOS',
  'IMPOT', 'DGFIP', 'TRESOR PUBLIC', 'URSSAF', 'TAXE',
  'NAVIGO', 'IMAGINE R', 'ABONNEMENT TRANSPORT',
  'PRET', 'CREDIT IMMOBILIER', 'CREDIT CONSO', 'ECHEANCE', 'PENSION ALIMENTAIRE',
  'CRECHE', 'CANTINE', 'NOURRICE', 'SCOLARITE',
  'PHARMACIE', 'MEDECIN', 'DENTISTE', 'LABORATOIRE', 'OPTICIEN',
])
const LOISIRS = motsRegex([
  'UBER', 'UBR', 'DELIVEROO', 'JUST EAT', 'FRICHTI', 'MC DONALD', 'BURGER', 'KFC', 'SUBWAY',
  'RESTAURANT', 'BRASSERIE', 'BISTRO', 'BISTROT', 'PIZZA', 'PIZZERIA', 'SUSHI', 'KEBAB',
  'POKAWA', 'STARBUCKS', 'BAR', 'PUB', 'TABAC', 'BOULANGERIE', 'GLACIER', 'TRAITEUR',
  'PATHE', 'UGC', 'CINEMA', 'GAUMONT', 'THEATRE', 'CONCERT', 'FESTIVAL', 'TICKETMASTER',
  'NETFLIX', 'SPOTIFY', 'DEEZER', 'DISNEY', 'PRIME VIDEO', 'CANAL', 'CRUNCHYROLL',
  'STEAM', 'PLAYSTATION', 'XBOX', 'NINTENDO', 'EPIC GAMES',
  'AMAZON', 'FNAC', 'DARTY', 'ZARA', 'UNIQLO', 'NIKE', 'ADIDAS', 'DECATHLON',
  'SEPHORA', 'NOCIBE', 'IKEA', 'PRIMARK', 'VINTED', 'SHEIN', 'ASOS',
  'BOOKING', 'AIRBNB', 'RYANAIR', 'EASYJET', 'AIR FRANCE', 'TRANSAVIA', 'HOTEL', 'VOYAGE',
  'SALLE DE SPORT', 'BASIC FIT', 'FITNESS PARK', 'NEONESS', 'COIFF', 'BARBER',
])

// Un virement, quel que soit son habillage selon la banque
const EST_VIREMENT = /\b(?:VIR|VIRT|VIREMENT|VIRMT)\b/

/**
 * Devine la famille d'une opération.
 * @param {{libelle: string, montant: number}} op
 * @param {Record<string,string>} regles  clé marchand → catégorie (corrections mémorisées)
 * @param {{titulaire?: string, mesComptes?: string[]}} ctx  ce qui est propre à
 *        l'utilisateur : son nom (lu dans le relevé) et ses comptes déclarés.
 * @returns {{categorie: string, cle: string, auto: boolean}}
 *          auto=false ⇒ la catégorie vient d'une règle qu'il a lui-même posée
 */
export function categorize(op, regles = {}, ctx = {}) {
  const cle = merchantKey(op?.libelle)
  if (regles && regles[cle]) return { categorie: regles[cle], cle, auto: false }

  const txt = normalizeLabel(op?.libelle)
  const entrant = (op?.montant ?? 0) > 0

  let categorie
  // D'abord ce qui est propre à la personne : son nom, ses comptes.
  if (estSoiMeme(op?.libelle, ctx.titulaire)) categorie = 'interne'
  else if (versMesComptes(op?.libelle, ctx.mesComptes)) categorie = 'interne'
  else if (INTERNE.test(txt)) categorie = 'interne'
  else if (entrant && REVENU.test(txt)) categorie = 'revenu'
  else if (!entrant && OBLIGATOIRE.test(txt)) categorie = 'obligatoire'
  else if (!entrant && LOISIRS.test(txt)) categorie = 'loisirs'
  // Virement non reconnu, ou argent qui entre sans motif identifiable : trop
  // gros et trop ambigu pour être deviné (voir l'en-tête du fichier).
  else if (entrant || EST_VIREMENT.test(txt)) categorie = 'aVerifier'
  // Petites lignes récurrentes : un défaut raisonnable suffit.
  else if (/\bPRELEVEMENT|PRLV\b/.test(txt)) categorie = 'obligatoire'
  else categorie = 'loisirs'

  return { categorie, cle, auto: true }
}

/**
 * Bilan d'un relevé une fois chaque ligne classée.
 * Les lignes « interne » sont volontairement exclues des dépenses ET des
 * revenus : sinon un virement de 1 500 € vers ton courtier apparaîtrait comme
 * une dépense de 1 500 €, et l'app croirait que tu vis au-dessus de tes moyens.
 */
export function summarize(operations, regles = {}, ctx = {}) {
  const brut = (operations || []).map((op) => ({ ...op, ...categorize(op, regles, ctx) }))

  // Sur combien de mois différents ce même interlocuteur revient-il ? Un
  // versement mensuel régulier est presque toujours un salaire ou une charge ;
  // une somme qui n'apparaît qu'une fois est exceptionnelle. L'app ne s'en sert
  // pas pour décider — elle l'affiche, pour que l'utilisateur décide vite.
  const moisParCle = new Map()
  for (const l of brut) {
    if (!moisParCle.has(l.cle)) moisParCle.set(l.cle, new Set())
    moisParCle.get(l.cle).add(String(l.date).slice(0, 7))
  }
  const lignes = brut.map((l) => ({ ...l, recurrence: moisParCle.get(l.cle).size }))

  const somme = (cat, signe) =>
    lignes.reduce((s, l) => (l.categorie === cat && Math.sign(l.montant) === signe ? s + Math.abs(l.montant) : s), 0)

  const revenus = somme('revenu', 1)
  const obligatoire = somme('obligatoire', -1)
  const loisirs = somme('loisirs', -1)
  const versInvest = somme('interne', -1)
  const depuisInvest = somme('interne', 1)
  // Compté à part et jamais fondu dans les totaux : tant que ces lignes ne sont
  // pas rangées, l'app ne prétend pas savoir de quoi elles sont faites.
  const aVerifier = somme('aVerifier', -1) + somme('aVerifier', 1)
  const nbAVerifier = lignes.filter((l) => l.categorie === 'aVerifier').length

  return {
    lignes,
    revenus,
    obligatoire,
    loisirs,
    depenses: obligatoire + loisirs,
    versInvest,
    depuisInvest,
    aVerifier,
    nbAVerifier,
    reste: revenus - obligatoire - loisirs,
  }
}

// Ramène les montants d'une période à un mois « standard » (30,44 jours).
// Un relevé va souvent du 21 au 21 : sans ça, comparer à un budget mensuel
// serait légèrement faux.
export function toMonthly(montant, jours) {
  if (!jours || jours <= 0) return montant
  return (montant * 30.44) / jours
}

// Nombre de jours entre deux dates ISO
export function daysBetween(du, au) {
  const a = Date.parse(du)
  const b = Date.parse(au)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0
  return Math.max(0, Math.round((b - a) / 86400000))
}
