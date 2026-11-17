// Lecture d'un relevé de compte bancaire (PDF) — fonctions PURES, testées.
//
// ⚠️ Pourquoi partir des POSITIONS du texte et pas du texte brut ?
// Sur un relevé, « débit » et « crédit » sont deux colonnes. Un copier-coller
// (ou une extraction de texte classique) les aplatit : un retrait de 2,00 € et
// un virement reçu de 2,00 € donnent la même ligne. La seule chose qui les
// distingue, c'est l'abscisse (x) du montant sur la page. On lit donc chaque
// morceau de texte avec sa position, et on décide de la colonne d'après le x.
//
// ⚠️ COMMENT ON GÈRE N'IMPORTE QUELLE BANQUE SANS L'AVOIR VUE
// Chaque banque a sa mise en page et son vocabulaire : « SOLDE PRÉCÉDENT »,
// « ANCIEN SOLDE », « SOLDE CRÉDITEUR AU », deux colonnes ou une seule colonne
// signée, dates en 2 ou 4 chiffres… Les énumérer serait sans fin, et chaque
// oubli produirait un chiffre faux.
//
// On procède donc à l'envers : on ESSAIE plusieurs lectures possibles du même
// document, et on ne garde que celle qui vérifie l'égalité comptable
//
//     solde de départ − total des débits + total des crédits = solde de fin
//
// au centime près. Une lecture erronée ne retombe presque jamais juste : cet
// invariant sert d'arbitre, à la place d'une bibliothèque de mises en page.
// Et si AUCUNE lecture ne boucle, l'import est refusé avec ce qui a été
// compris — jamais un à-peu-près injecté dans le patrimoine.
//
// Entrée : [{ page, x, y, w, str }] — voir services/pdfStatement.js
// Sortie : voir parseStatement() plus bas.

// Sans accents et en majuscules : « Crédit » et « CREDIT » doivent se valoir
const sansAccent = (s) =>
  String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

// Un montant, quelle que soit la convention du pays :
//   France      « 2,00 » « 1.500,00 » « 1 500,00 » « 295,16 D » « 296,73 € »
//   Anglo-saxon « 2.00 » « 1,500.00 » « 1 500.00 » « £50.00 » « 50.00 CR »
//
// Exiger DEUX décimales est le garde-fou : c'est ce qui distingue un montant
// d'un numéro de référence ou d'un taux. Sans lui, « 12.34 » et « 2026 » se
// vaudraient.
const DEVISES = '€|£|\\$|EUROS?|EUR|USD|GBP|CHF'
const AMOUNT_RE = new RegExp(
  `^[+-]?\\s*(?:${DEVISES})?\\s*\\d[\\d\\s.,  ]*[.,]\\d{2}\\s*(?:${DEVISES})?\\s*(?:[+-]|CR|DR|[DC])?$`,
  'i'
)

/**
 * Lit un montant et son éventuel signe explicite.
 *
 * Le séparateur décimal se DÉDUIT au lieu d'être supposé : le dernier « , » ou
 * « . » du nombre est le décimal, les autres séparent les milliers. C'est ce
 * qui permet de lire « 1.500,00 » (France) et « 1,500.00 » (Revolut, N26 et
 * toute banque configurée en anglais) avec le même code — et c'est cette seule
 * hypothèse française qui rendait leurs relevés totalement illisibles : aucun
 * montant n'était même reconnu comme tel.
 *
 * @returns {{valeur: number, signe: -1|1|null}|null}
 *          signe null = la ligne ne dit rien, c'est la colonne qui tranchera
 */
export function lireMontant(raw) {
  const t = String(raw ?? '').trim()
  if (!AMOUNT_RE.test(t)) return null
  const negatif = /^-/.test(t) || /(?:-|\bDR?)\s*$/i.test(t)
  const positif = /^\+/.test(t) || /(?:\+|\bCR?)\s*$/i.test(t)
  // Ne garder que les chiffres et les séparateurs
  const nu = t.replace(new RegExp(DEVISES, 'gi'), '').replace(/[^\d.,]/g, '')
  const dernierSep = Math.max(nu.lastIndexOf(','), nu.lastIndexOf('.'))
  const entier = nu.slice(0, dernierSep).replace(/[.,]/g, '')
  const decimales = nu.slice(dernierSep + 1)
  const n = Number(`${entier || '0'}.${decimales}`)
  if (!Number.isFinite(n)) return null
  return { valeur: n, signe: negatif ? -1 : positif ? 1 : null }
}

// Compatibilité : ne renvoie que la valeur absolue
export const parseAmount = (raw) => lireMontant(raw)?.valeur ?? null

// Dates telles qu'imprimées : 21/07/2026, 21/07/26, 21.07.2026, 21-07-2026,
// et les formes à un chiffre (3/7/2026) que produisent les exports anglo-saxons.
const DATE_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/
// Format ISO, de plus en plus fréquent sur les relevés générés par API
const DATE_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/
// Mois écrit en toutes lettres ou abrégé, français ET anglais : « 3 Mar 2026 »,
// « 03 March 2026 », « Mar 3, 2026 ». Les néobanques n'écrivent quasiment
// jamais leurs dates en chiffres seuls.
const MOIS_COURTS = {
  JAN: 1, JANV: 1, JANUARY: 1, JANVIER: 1,
  FEB: 2, FEV: 2, FEBRUARY: 2, FEVRIER: 2, FEVR: 2,
  MAR: 3, MARCH: 3, MARS: 3,
  APR: 4, AVR: 4, APRIL: 4, AVRIL: 4,
  MAY: 5, MAI: 5,
  JUN: 6, JUNE: 6, JUIN: 6,
  JUL: 7, JULY: 7, JUIL: 7, JUILLET: 7,
  AUG: 8, AOU: 8, AUGUST: 8, AOUT: 8,
  SEP: 9, SEPT: 9, SEPTEMBER: 9, SEPTEMBRE: 9,
  OCT: 10, OCTOBER: 10, OCTOBRE: 10,
  NOV: 11, NOVEMBER: 11, NOVEMBRE: 11,
  DEC: 12, DECEMBER: 12, DECEMBRE: 12,
}
const RE_JOUR_MOIS = /^(\d{1,2})\s*[-.\s]\s*([A-Z]{3,9})\.?\s*[-.,\s]?\s*((?:19|20)\d{2})?$/
const RE_MOIS_JOUR = /^([A-Z]{3,9})\.?\s+(\d{1,2})\s*,?\s*((?:19|20)\d{2})?$/
// …et sans année : « 03/04 ». La colonne « date de valeur » porte souvent
// l'année à côté ; sinon elle est déduite de la période du relevé.
const DATE_COURTE_RE = /^(\d{2})[/.](\d{2})$/

// Certaines banques écrivent le mois en toutes lettres : « 30 avril 2026 ».
const MOIS = ['JANVIER','FEVRIER','MARS','AVRIL','MAI','JUIN','JUILLET','AOUT','SEPTEMBRE','OCTOBRE','NOVEMBRE','DECEMBRE']
const RE_DATE_LETTRES = new RegExp(`\\b(\\d{1,2})\\s+(${MOIS.join('|')})\\s+(\\d{4})\\b`)

export function dateEnLettres(texte) {
  const m = RE_DATE_LETTRES.exec(sansAccent(texte))
  if (!m) return null
  const mois = String(MOIS.indexOf(m[2]) + 1).padStart(2, '0')
  return `${m[3]}-${mois}-${m[1].padStart(2, '0')}`
}

// « 21/07/2026 » → « 2026-07-21 ». Les années à deux chiffres sont rapportées
// au siècle courant (un relevé bancaire n'est jamais centenaire).
export function frToISO(fr, annee = null) {
  const t = String(fr || '').trim()

  // ISO : sans ambiguïté possible, donc examiné en premier
  const i = DATE_ISO_RE.exec(t)
  if (i) return t

  const m = DATE_RE.exec(t)
  if (m) {
    const an = m[3].length === 2 ? String(2000 + Number(m[3])) : m[3]
    let jour = Number(m[1])
    let mois = Number(m[2])
    // 03/04 est le 3 avril en Europe et le 4 mars aux États-Unis. Quand un des
    // deux nombres dépasse 12, il ne peut être QUE le jour : on lève
    // l'ambiguïté sans rien supposer. Sinon on garde la convention
    // européenne — c'est celle des relevés que lit cette app.
    if (mois > 12 && jour <= 12) [jour, mois] = [mois, jour]
    if (mois < 1 || mois > 12 || jour < 1 || jour > 31) return null
    return `${an}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`
  }

  // Mois en lettres, dans les deux ordres et les deux langues
  const brut = sansAccent(t)
  for (const [re, ordreJourMois] of [[RE_JOUR_MOIS, true], [RE_MOIS_JOUR, false]]) {
    const x = re.exec(brut)
    if (!x) continue
    const mois = MOIS_COURTS[ordreJourMois ? x[2] : x[1]]
    const jour = Number(ordreJourMois ? x[1] : x[2])
    const an = x[3] || annee
    if (mois && an && jour >= 1 && jour <= 31)
      return `${an}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`
  }
  // Date sans année : inexploitable tant qu'on ne connaît pas celle du relevé.
  const c = annee && DATE_COURTE_RE.exec(t)
  return c ? `${annee}-${c[2]}-${c[1]}` : null
}

// Regroupe les morceaux de texte en lignes visuelles (même page, même hauteur).
// Tolérance de 2 points : deux fragments d'une même ligne peuvent être décalés
// d'un cheveu selon la police.
export function groupLines(items) {
  const clean = (items || [])
    .filter((it) => String(it?.str ?? '').trim())
    .map((it) => ({ page: it.page, x: it.x, y: it.y, w: it.w || 0, str: String(it.str) }))
    .sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)

  const lines = []
  for (const it of clean) {
    const last = lines[lines.length - 1]
    if (last && last.page === it.page && Math.abs(last.y - it.y) <= 2) last.items.push(it)
    else lines.push({ page: it.page, y: it.y, items: [it] })
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x)
    l.text = l.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim()
  }
  return lines
}

// ---------------------------------------------------------------------------
// Mise en page : où sont les colonnes ?
// ---------------------------------------------------------------------------

// Intitulés de colonnes rencontrés selon les banques (sortie / entrée d'argent)
const MOT_DEBIT =
  /^(?:DEBIT|DEBITS?|RETRAIT|RETRAITS|SORTIE|SORTIES?|SORTANT|DEPENSE|DEPENSES|MONEY\s*OUT|PAID\s*OUT|OUT|WITHDRAWAL|WITHDRAWALS|-)\s*(?:€|EUR|EUROS)?$/
const MOT_CREDIT =
  /^(?:CREDIT|CREDITS?|DEPOT|DEPOTS|VERSEMENT|VERSEMENTS|ENTREE|ENTREES?|ENTRANT|MONEY\s*IN|PAID\s*IN|IN|DEPOSIT|DEPOSITS|\+)\s*(?:€|EUR|EUROS)?$/
// Colonne « solde après opération » : sa présence ouvre une lecture bien plus
// robuste que les colonnes (voir lectureSoldeCourant).

// Étendue occupée par le texte : sert à raisonner en proportions plutôt qu'en
// points, seule façon de ne pas dépendre du gabarit d'une banque.
function etendue(lines) {
  let minX = Infinity
  let maxX = -Infinity
  for (const l of lines)
    for (const i of l.items) {
      minX = Math.min(minX, i.x)
      maxX = Math.max(maxX, i.x + i.w)
    }
  return { minX, maxX, largeur: maxX - minX }
}

/**
 * Lectures possibles de la zone des montants, de la plus sûre à la plus
 * hasardeuse. Chacune sera confrontée à l'égalité comptable.
 */
export function candidatsColonnes(lines) {
  const { minX, largeur } = etendue(lines)
  if (!Number.isFinite(largeur) || largeur <= 0) return []
  const out = []

  // 1. La banque a écrit les intitulés : le plus fiable.
  for (const l of lines) {
    const debit = l.items.find((i) => MOT_DEBIT.test(sansAccent(i.str).trim()))
    const credit = l.items.find((i) => MOT_CREDIT.test(sansAccent(i.str).trim()))
    if (debit && credit && credit.x > debit.x) {
      out.push({
        type: 'deux-colonnes',
        xMontantMin: debit.x - largeur * 0.06,
        seuilCredit: (debit.x + debit.w + credit.x + credit.w) / 2,
      })
      break
    }
  }

  // 2. Pas d'intitulé lisible : on regarde où les montants sont alignés. Les
  //    colonnes sont calées à droite, donc leurs bords droits se regroupent.
  const zoneMontants = minX + largeur * 0.55
  const bords = []
  for (const l of lines)
    for (const i of l.items)
      if (AMOUNT_RE.test(i.str.trim()) && i.x >= zoneMontants) bords.push(i.x + i.w)

  if (bords.length >= 3) {
    bords.sort((a, b) => a - b)
    let coupure = -1
    let ecart = 0
    for (let k = 1; k < bords.length; k++) {
      const d = bords[k] - bords[k - 1]
      if (d > ecart) {
        ecart = d
        coupure = k
      }
    }
    // Deux paquets nettement séparés ⇒ deux colonnes ; sinon une seule.
    if (coupure > 0 && ecart > largeur * 0.04) {
      out.push({
        type: 'deux-colonnes-devinees',
        xMontantMin: zoneMontants,
        seuilCredit: (bords[coupure - 1] + bords[coupure]) / 2,
      })
    }
    // 3. Colonne unique : c'est le signe écrit sur le montant qui tranche.
    out.push({ type: 'une-colonne', xMontantMin: zoneMontants, seuilCredit: Infinity })
  }
  return out
}

// ---------------------------------------------------------------------------
// Zones utiles : entre l'en-tête du tableau et le pied de page
// ---------------------------------------------------------------------------

// Repères de bas de page selon les banques, plus les mentions légales
const BAS_DE_PAGE = /^SUITE\s*>|\bA\s+REPORTER\b|\bREPORT\b|RCS\s|CAPITAL\s+(?:DE|SOCIAL)|SIEGE\s+SOCIAL/

// En-tête du tableau : la ligne qui annonce les DEUX colonnes de montants.
// ⚠️ Ne jamais se contenter du mot « Date » : les lignes de détail d'un
// virement commencent par « DATE: 28/06/2026 12:32 », et les prendre pour des
// en-têtes amputait silencieusement le haut de chaque page.
const estEnTete = (l) =>
  l.items.some((i) => MOT_DEBIT.test(sansAccent(i.str).trim())) &&
  l.items.some((i) => MOT_CREDIT.test(sansAccent(i.str).trim()))

function zonesUtiles(lines) {
  const parPage = new Map()
  for (const l of lines) {
    const e = parPage.get(l.page) || { min: Infinity, max: -Infinity }
    e.min = Math.min(e.min, l.y)
    e.max = Math.max(e.max, l.y)
    parPage.set(l.page, e)
  }
  const zones = new Map()
  for (const l of lines) {
    const z = zones.get(l.page) || { haut: null, bas: -Infinity }
    const t = sansAccent(l.text)
    const e = parPage.get(l.page)
    // ⚠️ On garde l'en-tête le PLUS HAUT. Une page peut porter un second
    // tableau plus bas (« Total de vos services et frais bancaires », avec ses
    // propres colonnes Débit / Crédit) : retenir celui-là couperait toutes les
    // opérations situées au-dessus.
    if (estEnTete(l)) z.haut = Math.max(z.haut ?? -Infinity, l.y)
    // Un repère de pied de page n'est retenu que dans le TIERS inférieur :
    // sans cette borne, une mention isolée au milieu du tableau amputerait
    // toutes les opérations situées en dessous.
    if (l.y <= e.min + (e.max - e.min) * 0.33 && BAS_DE_PAGE.test(t)) z.bas = Math.max(z.bas, l.y)
    zones.set(l.page, z)
  }
  return zones
}

// ---------------------------------------------------------------------------
// Extraction des opérations pour une lecture donnée
// ---------------------------------------------------------------------------

// « Balance » vaut « solde » : sans lui, la ligne « Opening balance » d'un
// relevé anglais n'est pas reconnue comme un point de départ, et la première
// opération perd son signe.
const MOT_SOLDE = /\b(?:SOLDE|BALANCE)\b/
// Date imprimée dans le texte d'une ligne de solde (« SOLDE AU 20/06/2026 »)
const dateDansTexte = (texte) => {
  const m = /(\d{2}[/.-]\d{2}[/.-]\d{2,4})/.exec(String(texte || ''))
  return m ? frToISO(m[1]) : null
}
const MOT_TOTAL = /\bTOTAL(?:AUX|UX|)\b|\bTOTAUX\b/
const RE_SOLDE_MENSUEL = /\*+\s*SOLDE\s+AU\s+(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\s*([+-])?\s*([\d\s.,  ]*[.,]\d{2})\s*\*+/

/**
 * Applique une lecture (colonnes + bornes de soldes) et renvoie les opérations
 * ainsi que le contrôle comptable. Fonction pure, sans effet de bord : c'est
 * elle qu'on appelle plusieurs fois avec des hypothèses différentes.
 */
function appliquer(lines, zones, cols, largeur, minX) {
  const montantsDe = (line) =>
    line.items
      .filter((i) => AMOUNT_RE.test(i.str.trim()) && i.x >= cols.xMontantMin)
      .map((i) => {
        const m = lireMontant(i.str)
        if (!m) return null
        // Deux colonnes : la position tranche. Une colonne : le signe écrit.
        const credit = cols.seuilCredit === Infinity ? m.signe !== -1 : i.x + i.w > cols.seuilCredit
        return { valeur: m.valeur, signe: m.signe, credit }
      })
      .filter(Boolean)

  const dansLeTableau = (l) => {
    const z = zones.get(l.page)
    // Pas d'en-tête repéré sur cette page ⇒ on ne coupe rien par le haut.
    return !!z && l.y < (z.haut ?? Infinity) && l.y > z.bas
  }
  // Colonne de gauche : là où sont les dates d'opération
  const zoneDate = minX + largeur * 0.25

  const soldes = [] // lignes de solde rencontrées, dans l'ordre du document
  const brut = [] // opérations, avant application des bornes
  const soldesFinMois = []
  let courante = null

  const noterSolde = (line, t, montants, dateItem) => {
    if (montants.length !== 1) return
    const m = montants[0]
    soldes.push({
      index: brut.length,
      montant: m.signe === -1 || !m.credit ? -m.valeur : m.valeur,
      date: (dateItem && frToISO(dateItem.str.trim())) || dateDansTexte(line.text) || dateEnLettres(line.text),
    })
  }

  for (const line of lines) {
    const t = sansAccent(line.text)

    // ⚠️ Les lignes de solde ne sont pas toujours DANS le tableau : certaines
    // banques les mettent dans un encadré de synthèse, au-dessus. On les
    // recueille donc partout — ce ne sont que des CANDIDATS, et c'est
    // l'égalité comptable qui dira lesquels sont les bons. Les opérations,
    // elles, restent cantonnées au tableau.
    if (!dansLeTableau(line)) {
      if (MOT_SOLDE.test(t)) noterSolde(line, t, montantsDe(line), null)
      continue
    }

    // Solde intermédiaire de fin de mois, imprimé au fil du relevé
    const mm = RE_SOLDE_MENSUEL.exec(t)
    if (mm) {
      const iso = frToISO(mm[1])
      const v = parseAmount(mm[3])
      if (iso && v != null) soldesFinMois.push({ mois: iso.slice(0, 7), montant: mm[2] === '-' ? -v : v })
      courante = null
      continue
    }

    const dateItem = line.items.find((i) => i.x < zoneDate && frToISO(i.str.trim()))
    const montants = montantsDe(line)

    // Ligne de solde ou de total : jamais une opération. Certaines banques
    // datent la ligne de solde — elle reste une ligne de solde pour autant.
    if (MOT_SOLDE.test(t) || (!dateItem && MOT_TOTAL.test(t))) {
      if (MOT_SOLDE.test(t)) noterSolde(line, t, montants, dateItem)
      courante = null
      continue
    }

    const libelle = line.items
      .filter((i) => i !== dateItem && !(AMOUNT_RE.test(i.str.trim()) && i.x >= cols.xMontantMin))
      // Colonnes de date (« date d'opération » et « date de valeur »), y compris
      // la forme courte sans année : elles n'ont rien à faire dans le libellé.
      .filter((i) => !(i.x < zoneDate && (frToISO(i.str.trim()) || DATE_COURTE_RE.test(i.str.trim()))))
      .map((i) => i.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()

    if (dateItem) {
      courante = { date: frToISO(dateItem.str.trim()), libelle, montant: 0 }
      brut.push(courante)
    } else if (courante && libelle) {
      // Ligne de détail (DE:, MOTIF:, REF:…) : elle appartient à l'opération
      // précédente et contient souvent le vrai nom du bénéficiaire.
      courante.libelle = `${courante.libelle} ${libelle}`.trim()
    }
    if (courante) for (const m of montants) courante.montant += m.credit ? m.valeur : -m.valeur
  }

  return { brut, soldes, soldesFinMois }
}

/**
 * 🧾 Lecture par SOLDE COURANT — le recours quand les colonnes ne parlent pas.
 *
 * Beaucoup de banques (surtout les néobanques) impriment le solde APRÈS chaque
 * opération. Cette colonne vaut mieux que tous les intitulés du monde, parce
 * qu'elle porte son propre invariant, ligne par ligne :
 *
 *     solde(n) − solde(n−1)  =  montant signé de l'opération n
 *
 * Elle règle du même coup les deux problèmes qui font échouer une lecture par
 * colonnes : plus besoin de savoir LAQUELLE est le débit (l'écart de solde
 * donne le signe), ni de trouver des intitulés (« Money out », « Sortant »,
 * ou rien du tout selon la banque).
 *
 * C'est la même idée que l'import d'achats : un invariant PAR LIGNE se moque
 * de la mise en page, là où un total global exige de tout avoir bien lu.
 *
 * La validation ne peut PAS être l'égalité comptable globale : elle serait
 * vraie par construction (les montants sont dérivés des soldes). C'est donc la
 * concordance entre l'écart de solde et le montant IMPRIMÉ sur la ligne qui
 * fait foi — et on n'accepte la lecture que si presque toutes les lignes
 * concordent, faute de quoi la colonne prise pour un solde n'en est pas un.
 */
function lectureSoldeCourant(lines, zones, largeur, minX) {
  const zoneDate = minX + largeur * 0.25
  const zoneMontants = minX + largeur * 0.5
  const dansLeTableau = (l) => {
    const z = zones.get(l.page)
    return !!z && l.y < (z.haut ?? Infinity) && l.y > z.bas
  }

  // Lignes datées du tableau, avec leurs montants positionnés.
  // ⚠️ Les lignes de SOLDE sont gardées, contrairement aux autres lectures :
  // c'est le « solde initial reporté » qui sert de point de départ à la
  // première vraie opération. L'écarter lui ferait perdre son prédécesseur —
  // et donc son signe.
  const rows = []
  for (const line of lines) {
    if (!dansLeTableau(line)) continue
    const t = sansAccent(line.text)
    const estSolde = MOT_SOLDE.test(t) || MOT_TOTAL.test(t)
    const dateItem = line.items.find((i) => i.x < zoneDate && frToISO(i.str.trim()))
    if (!dateItem) continue
    const montants = line.items
      .filter((i) => AMOUNT_RE.test(i.str.trim()) && i.x >= zoneMontants)
      .map((i) => ({ ...lireMontant(i.str), x: i.x + i.w }))
      .filter((m) => m.valeur != null)
      .sort((a, b) => a.x - b.x)
    // Une opération a besoin d'un montant ET d'un solde : une seule valeur ne
    // peut pas porter les deux. Une ligne de solde, elle, n'a que son solde.
    if (montants.length < (estSolde ? 1 : 2)) continue
    const libelle = line.items
      .filter((i) => i !== dateItem && !AMOUNT_RE.test(i.str.trim()))
      .map((i) => i.str)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    rows.push({ date: frToISO(dateItem.str.trim()), libelle, montants, estSolde })
  }
  if (rows.length < 3) return null

  // Le solde est la colonne la plus à DROITE : c'est la convention de tous les
  // relevés qui en impriment un, et la seule qui se vérifie ensuite.
  const soldeDe = (r) => {
    const m = r.montants[r.montants.length - 1]
    return m.signe === -1 ? -m.valeur : m.valeur
  }
  const autres = (r) => r.montants.slice(0, -1).map((m) => m.valeur)

  let concordantes = 0
  const ops = []
  for (let i = 1; i < rows.length; i++) {
    // Une ligne de solde n'est pas une opération : elle sert juste de repère
    // pour celle qui suit.
    if (rows[i].estSolde) continue
    const delta = round2(soldeDe(rows[i]) - soldeDe(rows[i - 1]))
    // Le montant imprimé confirme-t-il l'écart de solde ?
    const colle = autres(rows[i]).some((v) => Math.abs(Math.abs(delta) - v) < 0.005)
    if (colle) concordantes++
    ops.push({ date: rows[i].date, libelle: rows[i].libelle, montant: delta })
  }
  const fiabilite = ops.length ? concordantes / ops.length : 0
  // En dessous de 90 %, la colonne prise pour un solde n'en est pas un — ou le
  // relevé mélange des devises. Mieux vaut renoncer que livrer des signes faux.
  if (fiabilite < 0.9) return null

  // La première ligne n'a pas de prédécesseur : son solde SERT de point de
  // départ, elle n'est donc pas une opération de la période retenue. Quand le
  // relevé n'imprime pas de solde initial, cela coûte une opération — on
  // préfère en perdre une que d'inventer son signe.
  const depart = { index: 0, montant: soldeDe(rows[0]), date: rows[0].date }
  const fin = { index: ops.length, montant: soldeDe(rows[rows.length - 1]), date: rows[rows.length - 1].date }
  return { brut: ops, soldes: [depart, fin], soldesFinMois: [], fiabilite }
}

const round2 = (n) => (Math.round(n * 100) || 0) / 100

// « 2026-04-30 » → vrai. Sert à savoir si un relevé se termine sur un mois plein.
const estDernierJourDuMois = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number)
  if (!y || !m || !d) return false
  return d === new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/**
 * Analyse un relevé et renvoie ce qu'on peut en tirer, ou une erreur explicite.
 *
 * @returns {{
 *   ok: boolean, erreur: string|null,
 *   banque: string|null, compte: string|null, titulaire: string|null,
 *   periode: {du: string, au: string}|null,
 *   soldeInitial: {date: string, montant: number}|null,
 *   soldeFinal: {date: string, montant: number}|null,
 *   soldesFinMois: Array<{mois: string, montant: number}>,
 *   operations: Array<{date: string, libelle: string, montant: number}>,
 *   totaux: {debit: number, credit: number}|null,
 *   controle: {ok: boolean, ecart: number}|null,
 *   lecture: string|null,   // quelle interprétation a été retenue
 * }}
 */
export function parseStatement(items) {
  const vide = {
    ok: false, erreur: null, banque: null, compte: null, titulaire: null, periode: null,
    soldeInitial: null, soldeFinal: null, soldesFinMois: [], operations: [],
    totaux: null, controle: null, lecture: null, candidats: [], essais: [],
  }
  // Écart le moins mauvais obtenu par chaque façon de lire. En cas d'échec,
  // c'est LA donnée qui oriente la correction : « trois lectures essayées,
  // toutes à 0,03 € près » et « aucune colonne repérée » ne se corrigent pas
  // du tout de la même manière.
  const essais = new Map()
  const noter = (type, ecart) => {
    const vu = essais.get(type)
    if (vu == null || Math.abs(ecart) < Math.abs(vu)) essais.set(type, round2(ecart))
    vide.essais = [...essais].map(([t, e]) => ({ type: t, ecart: e }))
  }
  const lines = groupLines(items)
  if (!lines.length) {
    return { ...vide, erreur: "Ce PDF ne contient aucun texte — c'est sans doute un scan (une photo), impossible à lire." }
  }

  const meta = lireMetadonnees(lines)
  const { minX, largeur } = etendue(lines)
  const zones = zonesUtiles(lines)
  const candidats = candidatsColonnes(lines)
  vide.candidats = candidats.map((c) => c.type)

  // On essaie chaque lecture, et chaque couple (solde de départ, solde de fin)
  // plausible. La première qui boucle au centime gagne.
  let meilleur = null
  for (const cols of candidats) {
    const { brut, soldes, soldesFinMois } = appliquer(lines, zones, cols, largeur, minX)
    if (!brut.length || soldes.length < 2) continue

    const debuts = soldes.slice(0, 4)
    const fins = soldes.slice(-4)
    for (const depart of debuts) {
      for (const fin of fins) {
        if (fin.index <= depart.index) continue
        const ops = brut.slice(depart.index, fin.index)
        const debits = ops.reduce((s, o) => s + (o.montant < 0 ? -o.montant : 0), 0)
        const credits = ops.reduce((s, o) => s + (o.montant > 0 ? o.montant : 0), 0)
        const ecart = round2(depart.montant - debits + credits - fin.montant)
        const essai = { cols, ops, depart, fin, debits, credits, ecart, soldesFinMois }
        noter(cols.type, ecart)
        if (Math.abs(ecart) < 0.005) {
          const r = finaliser(vide, meta, essai)
          // Sans période, impossible de rattacher les opérations à un mois :
          // on continue de chercher plutôt que de livrer un résultat inutilisable.
          if (r.periode?.du && r.periode?.au) return r
          continue
        }
        // On mémorise la lecture la MOINS fausse, pour pouvoir expliquer l'échec
        if (!meilleur || Math.abs(ecart) < Math.abs(meilleur.ecart)) meilleur = essai
      }
    }
  }

  // Aucune lecture par colonnes ne boucle : reste le SOLDE COURANT, qui ne
  // dépend ni des intitulés ni de l'alignement. C'est ce qui permet de lire
  // les relevés des banques dont on n'a jamais vu le gabarit.
  const parSolde = lectureSoldeCourant(lines, zones, largeur, minX)
  if (parSolde) {
    vide.candidats = [...vide.candidats, 'solde-courant']
    noter('solde-courant', 0)
    const debits = parSolde.brut.reduce((s, o) => s + (o.montant < 0 ? -o.montant : 0), 0)
    const credits = parSolde.brut.reduce((s, o) => s + (o.montant > 0 ? o.montant : 0), 0)
    const r = finaliser(vide, meta, {
      cols: { type: 'solde-courant' },
      ops: parSolde.brut,
      depart: parSolde.soldes[0],
      fin: parSolde.soldes[1],
      debits,
      credits,
      ecart: 0,
      soldesFinMois: parSolde.soldesFinMois,
    })
    if (r.periode?.du && r.periode?.au) return r
  }

  if (!meilleur) {
    return {
      ...vide,
      ...meta,
      erreur:
        "Relevé illisible : ni colonnes de montants exploitables, ni solde après chaque opération. Envoie-le en exemple — chaque relevé refusé devient une façon de lire de plus, valable pour toutes les banques du même genre.",
    }
  }
  const partiel = finaliser(vide, meta, meilleur)
  if (!partiel.periode?.du || !partiel.periode?.au) {
    return { ...partiel, ok: false, erreur: "Relevé illisible : la période couverte est introuvable. Sans elle, impossible de rattacher les opérations à un mois." }
  }
  return {
    ...partiel,
    ok: false,
    erreur: `Lecture incomplète : les opérations ne retombent pas sur le solde final (écart de ${meilleur.ecart.toFixed(2)} €). L'import est annulé pour ne pas fausser tes chiffres.`,
  }
}

function finaliser(vide, meta, e) {
  // Beaucoup de banques n'écrivent pas « du … au … » : elles titrent « Arrêté
  // au 30 avril 2026 » et datent leurs lignes de solde. Ces deux dates
  // délimitent exactement la même période — on la reconstruit avec.
  const periode = meta.periode || (e.depart.date && e.fin.date ? { du: e.depart.date, au: e.fin.date } : null)

  // Un relevé qui se termine le dernier jour d'un mois DONNE le solde de fin de
  // ce mois : c'est précisément ce qu'attend la reconstitution d'historique.
  // Société Générale l'imprime au fil du relevé, les autres non — mais un
  // relevé calendaire le dit implicitement par sa date de fin.
  const soldesFinMois = [...e.soldesFinMois]
  const fin = e.fin.date || periode?.au
  if (fin && estDernierJourDuMois(fin) && !soldesFinMois.some((s) => s.mois === fin.slice(0, 7))) {
    soldesFinMois.push({ mois: fin.slice(0, 7), montant: e.fin.montant })
  }

  return {
    ...vide,
    ...meta,
    periode,
    ok: true,
    operations: e.ops,
    soldesFinMois,
    soldeInitial: { date: e.depart.date || periode?.du || null, montant: e.depart.montant },
    soldeFinal: { date: e.fin.date || periode?.au || null, montant: e.fin.montant },
    totaux: { debit: round2(e.debits), credit: round2(e.credits) },
    controle: { ok: Math.abs(e.ecart) < 0.005, ecart: e.ecart },
    lecture: e.cols.type,
  }
}

// ---------------------------------------------------------------------------
// Métadonnées : période, titulaire, banque
// ---------------------------------------------------------------------------

const D = '\\d{2}[/.-]\\d{2}[/.-]\\d{2,4}'
const RE_PERIODE = new RegExp(`\\bDU\\s+(${D})\\s+AU\\s+(${D})`)
// Variante fréquente : « Relevé de compte au 21/07/2026 » précédé d'un « depuis »
const RE_PERIODE_2 = new RegExp(`\\bPERIODE\\s*:?\\s*(${D})\\s*(?:AU|A|-|>)\\s*(${D})`)

// Titulaire du compte, tel qu'imprimé dans le bloc adresse. Les banques
// écrivent « M. PRÉNOM NOM », « MME NOM PRÉNOM », « MONSIEUR … », parfois
// « M. ET MME NOM ». Il ne sert QU'À reconnaître les virements qu'on se fait à
// soi-même : sans lui, ils passent pour des revenus. Il n'est jamais
// enregistré. S'il reste introuvable, ces virements partent en « à vérifier ».
const RE_TITULAIRE =
  /^(?:M|MR|MME|MLLE|MONSIEUR|MADAME|MADEMOISELLE)\.?\s+((?:ET\s+(?:M|MR|MME)\.?\s+)?[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ' -]{3,60})$/

// Banques les plus courantes, pour l'affichage uniquement : ne rien en tirer
// n'empêche pas la lecture.
const BANQUES = [
  [/SOCIETE\s+GENERALE/, 'Société Générale'],
  [/BNP\s*PARIBAS/, 'BNP Paribas'],
  [/CREDIT\s+AGRICOLE/, 'Crédit Agricole'],
  [/CAISSE\s+D.?EPARGNE/, "Caisse d'Épargne"],
  [/BANQUE\s+POPULAIRE/, 'Banque Populaire'],
  [/CREDIT\s+MUTUEL/, 'Crédit Mutuel'],
  [/\bCIC\b/, 'CIC'],
  [/\bLCL\b|CREDIT\s+LYONNAIS/, 'LCL'],
  [/BANQUE\s+POSTALE/, 'La Banque Postale'],
  [/HELLO\s*BANK/, 'Hello bank!'],
  [/BOURSORAMA|BOURSOBANK/, 'BoursoBank'],
  [/FORTUNEO/, 'Fortuneo'],
  [/MONABANQ/, 'Monabanq'],
  [/\bN26\b/, 'N26'],
  [/REVOLUT/, 'Revolut'],
]

// Identifiant du compte : IBAN ou numéro de compte, quelle que soit la banque.
// Il sert UNIQUEMENT à savoir si deux relevés parlent du même compte — deux
// relevés du même compte sur la même période feraient double compte, deux
// relevés de comptes DIFFÉRENTS sur la même période sont au contraire ce qu'on
// veut. Seuls les 8 derniers caractères sont conservés : assez pour comparer,
// trop peu pour identifier, et rien n'est enregistré.
const RE_IBAN = /\b([A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}\s?[A-Z0-9]{1,4})\b/
const RE_NUM_COMPTE = /\b(\d{5}\s+\d{5}\s+\d{11}\s+\d{2})\b/

function identifiantCompte(texte) {
  const m = RE_IBAN.exec(texte) || RE_NUM_COMPTE.exec(texte)
  if (!m) return null
  const brut = m[1].replace(/\s/g, '')
  return brut.length >= 8 ? brut.slice(-8) : null
}

function lireMetadonnees(lines) {
  const out = { banque: null, compte: null, titulaire: null, periode: null }
  for (const line of lines) {
    const t = sansAccent(line.text)
    if (!out.banque) {
      const b = BANQUES.find(([re]) => re.test(t))
      if (b) out.banque = b[1]
    }
    if (!out.periode) {
      const m = RE_PERIODE.exec(t) || RE_PERIODE_2.exec(t)
      if (m) out.periode = { du: frToISO(m[1]), au: frToISO(m[2]) }
    }
    if (!out.titulaire) {
      const m = RE_TITULAIRE.exec(line.text.trim())
      if (m) out.titulaire = m[1].trim()
    }
    if (!out.compte) out.compte = identifiantCompte(line.text)
    if (out.banque && out.periode && out.titulaire && out.compte) break
  }
  // Faute d'identifiant, on retombe sur le nom de la banque : deux relevés de
  // la même banque seront alors tenus pour le même compte. C'est le choix
  // prudent — il évite un double comptage, au prix d'un relevé écarté.
  if (!out.compte) out.compte = out.banque
  return out
}
