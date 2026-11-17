// Import d'achats d'investissement depuis un PDF de courtier — fonctions PURES.
//
// Certaines banques (Boursorama, banques traditionnelles…) ne proposent pas
// d'export CSV des ordres : seulement des avis d'opéré ou des historiques en
// PDF. Contrairement à un relevé de compte, un PDF d'ordres n'a pas de solde
// pour vérifier la lecture. Mais chaque ligne porte son propre invariant :
//
//        quantité × prix unitaire ≈ montant        (au centime, frais à part)
//
// C'est lui qui arbitre : sur chaque ligne datée, on cherche le triplet de
// nombres qui vérifie l'équation. Une ligne dont aucun triplet ne boucle est
// IGNORÉE et comptée — jamais devinée. Le résultat est converti en CSV et
// injecté dans le pipeline d'import existant (aperçu, doublons, validation) :
// l'utilisateur voit et peut corriger ce qui a été lu avant d'enregistrer.
import { groupLines, frToISO, dateEnLettres } from './statementParser'

const sansAccent = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
const round2 = (n) => (Math.round(n * 100) || 0) / 100

// ---------------------------------------------------------------------------
// Nature de l'opération — par mots-clés, avant de regarder les nombres
// ---------------------------------------------------------------------------
//
// Un fichier réel mélange les vrais achats avec des ventes, dépôts, retraits,
// dividendes… Importer une de ces lignes comme un achat fausserait le PRU :
// on les écarte en le disant, plutôt que de les deviner.
// (« RACHAT » = sortie d'un fonds, pas un achat.)
const RE_VENTE = /\b(VENTE|VENTES|CESSION|CESSIONS|RACHAT|RACHATS|SELL|SOLD)\b/
const RE_ACHAT = /\b(ACHATS?|BUY|BOUGHT|PURCHASE|SOUSCRIPTIONS?|SUBSCRIPTION|ACQUISITION)\b/
const RE_HORS_ACHAT =
  /\b(DEPOTS?|DEPOSIT|RETRAITS?|WITHDRAWALS?|WITHDRAW|DIVIDENDES?|DIVIDEND|INTERETS?|INTEREST|STAKING|REWARDS?|RECOMPENSES?|PARRAINAGE|VIREMENTS?|VERSEMENTS?|TRANSFERTS?|TRANSFER|TAXES?|TAX|COUPONS?|SOLDE)\b/

export const estVente = (texte) => RE_VENTE.test(sansAccent(texte).toUpperCase())
const estAchatExplicite = (texte) => RE_ACHAT.test(sansAccent(texte).toUpperCase())
// Hors achat SAUF si la ligne dit aussi « achat » (ex. « Achat par virement »)
export const estHorsAchat = (texte) => {
  const t = sansAccent(texte).toUpperCase()
  return RE_HORS_ACHAT.test(t) && !RE_ACHAT.test(t)
}

// ---------------------------------------------------------------------------
// Date de la ligne
// ---------------------------------------------------------------------------

const RE_DATE_ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/
const RE_DATE_FR = /\b\d{2}[/.-]\d{2}[/.-](?:\d{4}|\d{2})\b/

/** @returns {{date: string, lettres: boolean}|null} lettres = « 3 janvier 2026 » */
function dateDeLigne(texte) {
  const iso = RE_DATE_ISO.exec(texte)
  if (iso) return { date: `${iso[1]}-${iso[2]}-${iso[3]}`, lettres: false }
  const fr = RE_DATE_FR.exec(texte)
  if (fr) {
    const d = frToISO(fr[0])
    if (d) return { date: d, lettres: false }
  }
  const l = dateEnLettres(texte)
  return l ? { date: l, lettres: true } : null
}

// Mois abrégés (« 02 déc. 2025 ») : certains relevés impriment même le jour,
// le mois et l'année sur TROIS lignes différentes du même bloc d'opération.
const MOIS_ABREV = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec']
const RE_MOIS = new RegExp(`^(?:(\\d{1,2})\\s+)?(${MOIS_ABREV.join('|')})[a-z]*\\.?$`)
const RE_DATE_ABREV = new RegExp(`\\b(\\d{1,2})\\s+(${MOIS_ABREV.join('|')})[a-z]*\\.?\\s+((?:19|20)\\d{2})\\b`)

/**
 * Date d'un bloc d'opération. D'abord les formats d'une seule pièce, puis
 * l'assemblage : un fragment-jour (« 02 »), un fragment-mois (« déc. » ou
 * « 09 oct. »), un fragment-année (« 2025 ») — chacun sur sa propre ligne.
 */
function dateDeBloc(texte, fragments) {
  const t = sansAccent(texte).toLowerCase()
  const direct = dateDeLigne(texte)
  if (direct) return direct
  const adj = RE_DATE_ABREV.exec(t)
  if (adj) {
    const mois = String(MOIS_ABREV.indexOf(adj[2]) + 1).padStart(2, '0')
    return { date: `${adj[3]}-${mois}-${adj[1].padStart(2, '0')}`, lettres: true }
  }
  let jour = null
  let mois = null
  let annee = null
  for (const f of fragments) {
    const s = sansAccent(f.str).toLowerCase().trim()
    const m = RE_MOIS.exec(s)
    if (m && mois == null) {
      mois = MOIS_ABREV.indexOf(m[2]) + 1
      if (m[1]) jour = Number(m[1])
    } else if (/^\d{1,2}$/.test(s) && jour == null) jour = Number(s)
    else if (/^(?:19|20)\d{2}$/.test(s) && annee == null) annee = Number(s)
  }
  if (jour >= 1 && jour <= 31 && mois && annee)
    return {
      date: `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`,
      lettres: true,
    }
  return null
}

// ---------------------------------------------------------------------------
// Jetons numériques d'un fragment de texte
// ---------------------------------------------------------------------------

/**
 * Extrait les nombres d'un fragment, avec leur précision et leur éventuelle
 * marque € — deux indices précieux pour distinguer quantité et prix ensuite.
 * Les dates sont effacées d'abord (elles produiraient de faux nombres), et un
 * chiffre collé à une lettre (ISIN « FR0011550185 », n° d'ordre) est écarté.
 * @returns {Array<{valeur: number, dec: number, euro: boolean}>}
 */
export function jetonsNumeriques(str) {
  const nettoye = String(str)
    .replace(/\b\d{2}[/.-]\d{2}[/.-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{2}\/\d{2}\b/g, ' ') // date courte « 03/04 »
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ') // heures (« 15:08:42 » d'un pied de page)
  const out = []
  // Deux formes : nombre à milliers groupés (« 1 234 », « 66.500 », « 1.234,56 »)
  // ou nombre simple avec au plus un séparateur décimal (« 512,40 », « 0.004512 »).
  // Exiger des groupes de 3 chiffres évite de fusionner deux nombres voisins ;
  // le (?!\d) final empêche « 0.067444 » d'être amputé en « 0.067 » + « 444 » :
  // si des chiffres suivent le dernier groupe de 3, ce n'était pas des milliers.
  const re = /\d{1,3}(?:[   .]\d{3})+(?:,\d+)?(?!\d)|\d+(?:[.,]\d+)?/g
  let m
  while ((m = re.exec(nettoye))) {
    const avant = nettoye[m.index - 1]
    if (avant && /[A-Za-z]/.test(avant)) continue
    const suite = nettoye.slice(m.index + m[0].length, m.index + m[0].length + 6)
    if (/^\s{0,2}%/.test(suite)) continue // « 0,49 % » : un taux de frais, pas un montant
    if (/^[A-Za-z]/.test(suite) && !/^EUR/i.test(suite)) continue

    // Séparateur décimal : le DERNIER de « , » ou « . » quand les deux sont là ;
    // sinon la virgule est décimale (règle française), et le point est décimal
    // sauf s'il découpe des milliers (« 66.500 », « 1.234.567 »).
    const brut = m[0].replace(/[\s  ]/g, '')
    const lc = brut.lastIndexOf(',')
    const ld = brut.lastIndexOf('.')
    let s = brut
    if (lc > -1 && ld > -1) {
      s = lc > ld ? brut.replace(/\./g, '').replace(',', '.') : brut.replace(/,/g, '')
    } else if (lc > -1) {
      s = brut.indexOf(',') !== lc ? brut.replace(/,/g, '') : brut.replace(',', '.')
    } else if (ld > -1) {
      const apresPoint = brut.length - ld - 1
      // « 0.xxx » est forcément décimal : aucun nombre à milliers ne commence par 0
      if ((brut.indexOf('.') !== ld || apresPoint === 3) && !brut.startsWith('0.'))
        s = brut.replace(/\./g, '')
    }
    const valeur = Number(s)
    if (!Number.isFinite(valeur) || valeur <= 0 || valeur >= 1e8) continue
    const dec = s.includes('.') ? s.length - s.indexOf('.') - 1 : 0
    out.push({ valeur, dec, euro: /^\s{0,2}(€|EUR)/i.test(suite) })
  }
  return out
}

// ---------------------------------------------------------------------------
// Le triplet qui boucle
// ---------------------------------------------------------------------------

// Tolérance : q×p peut différer du montant imprimé par l'arrondi (chaque nombre
// est arrondi au centime) et, dans certains gabarits, par des frais inclus.
const TOLERANCE = 0.03 // 3 % — au-delà, la ligne ne « boucle » pas
const EXACT = 0.003 // en-deçà, q×p = montant : les frais sont ailleurs sur la ligne

/** Cherche (montant, a, b) parmi les jetons tel que a×b ≈ montant. */
function meilleurTriplet(jets) {
  let best = null
  for (let i = 0; i < jets.length; i++) {
    const m = jets[i]
    if (m.valeur < 0.01) continue
    // Un montant réel s'imprime au centime (ou avec sa marque €). Sans ce
    // garde, des nombres de pied de page (« Page 1 de 6 »…) fabriquent des
    // triplets purement arithmétiques (6 = 3 × 2).
    if (!m.euro && m.dec !== 2) continue
    for (let a = 0; a < jets.length; a++) {
      if (a === i) continue
      for (let b = a + 1; b < jets.length; b++) {
        if (b === i) continue
        const prod = jets[a].valeur * jets[b].valeur
        const e = Math.abs(prod - m.valeur) / m.valeur
        if (e > TOLERANCE) continue
        // À erreur égale, préférer un montant marqué € : c'est lui qu'on paie.
        const score = e - (m.euro ? 1e-6 : 0)
        if (!best || score < best.score) best = { m, x: jets[a], y: jets[b], e, score, ia: a, ib: b, im: i }
      }
    }
  }
  return best
}

/**
 * Qui est la quantité, qui est le prix ?
 *   1. Plus de 2 décimales ⇒ quantité (un prix en € s'imprime au centime).
 *   2. Marqué € ⇒ prix.
 *   3. Entier contre décimal ⇒ l'entier est la quantité (« 3 parts à 512,40 »).
 *   4. Sinon, le plus grand est le prix (dernier recours, cas rare).
 */
function repartirQtePrix(x, y) {
  const r = (qteTok, prixTok) => ({ qte: qteTok.valeur, prix: prixTok.valeur, qteTok })
  if (x.dec > 2 && y.dec <= 2) return r(x, y)
  if (y.dec > 2 && x.dec <= 2) return r(y, x)
  if (x.euro !== y.euro) return x.euro ? r(y, x) : r(x, y)
  if ((x.dec === 0) !== (y.dec === 0)) return x.dec === 0 ? r(x, y) : r(y, x)
  return x.valeur > y.valeur ? r(y, x) : r(x, y)
}

// ---------------------------------------------------------------------------
// Cœur commun : détection des achats dans des lignes de fragments
// ---------------------------------------------------------------------------

/**
 * Détecte les vrais achats dans une liste de lignes, quelle que soit leur
 * provenance (lignes visuelles d'un PDF, lignes d'un CSV inconnu, tableau
 * collé). Chaque ligne : { texte, fragments } — les fragments découpent la
 * ligne (cellules ou morceaux positionnés) pour limiter les fusions de nombres.
 * @returns {{achats: Array<{date, montant, prix, qte, fraisEur}>,
 *            lignesIgnorees: number, ventesIgnorees: number, autresIgnorees: number}}
 */
// « quantité: 0.067444 » / « quantity: 0.5 » — certains relevés de courtiers
// donnent la quantité en toutes lettres dans le descriptif, sans colonne prix.
const RE_QUANTITE = /(?:quantites?|quantity|qte|qty)\s*[:=]\s*([\d][\d\s.,]*)/i

// Fonds monétaire de trésorerie (valeur liquidative constante 1,00 €) : les
// néo-courtiers y balaient le cash automatiquement — achat de N parts à 1 €,
// revente le lendemain. Signature : prix = 1,00 € ET quantité = montant.
// Ce n'est pas un investissement de l'utilisateur, on l'écarte en le comptant.
const estFondsMonetaire = (qte, prix, montant) =>
  Math.abs(prix - 1) < 0.005 && Math.abs(qte - montant) <= Math.max(0.02, montant * 0.001)

function detecterAchats(lignes) {
  const achats = []
  let lignesIgnorees = 0
  let ventesIgnorees = 0
  let autresIgnorees = 0

  for (const l of lignes) {
    const frags = l.fragments.map((f, i) => (typeof f === 'string' ? { str: f, x: i } : f))
    const d = dateDeBloc(l.texte, frags)
    if (!d) continue
    if (estVente(l.texte)) {
      ventesIgnorees++
      continue
    }
    if (estHorsAchat(l.texte)) {
      autresIgnorees++
      continue
    }

    let jets = []
    for (const f of frags) for (const j of jetonsNumeriques(f.str)) jets.push({ ...j, x: f.x })

    // Date en morceaux (« 02 » / « déc. » / « 2025 ») : le jour et l'année
    // restent en jetons entiers — on retire UNE occurrence de chacun.
    if (d.lettres) {
      for (const v of [Number(d.date.slice(0, 4)), Number(d.date.slice(8, 10))]) {
        const idx = jets.findIndex((j) => j.dec === 0 && !j.euro && j.valeur === v)
        if (idx > -1) jets.splice(idx, 1)
      }
    }

    // Chemin 1 : quantité explicite dans le texte. Le montant est alors le
    // montant en € le plus À GAUCHE (le plus à droite est le solde courant
    // sur les relevés) et le prix s'en déduit : montant ÷ quantité.
    const qm = RE_QUANTITE.exec(sansAccent(l.texte))
    if (qm) {
      const qte = jetonsNumeriques(qm[1])[0]?.valeur
      const montants = jets.filter((j) => j.euro || j.dec === 2).sort((a, b) => a.x - b.x)
      const montant = montants[0]?.valeur
      if (qte > 0 && montant > 0) {
        const prix = montant / qte
        if (estFondsMonetaire(qte, prix, montant)) {
          autresIgnorees++
          continue
        }
        if (prix >= 0.001 && prix <= 1e6) {
          achats.push({ date: d.date, montant: round2(montant), prix, qte, fraisEur: 0 })
          continue
        }
      }
      lignesIgnorees++
      continue
    }

    // Chemin 2 : le triplet quantité × prix ≈ montant
    if (jets.length < 3) {
      // Un montant sans triplet possible : opération sans achat lisible.
      if (jets.some((j) => j.euro || j.dec === 2)) lignesIgnorees++
      continue
    }
    if (jets.length > 14) {
      lignesIgnorees++ // trop dense pour être lue sans risque de faux triplet
      continue
    }

    const t = meilleurTriplet(jets)
    if (!t) {
      lignesIgnorees++
      continue
    }

    const { qte, prix, qteTok } = repartirQtePrix(t.x, t.y)
    // Une « quantité 1 » sortie d'un entier isolé (numéro de page, note…) à
    // côté d'un montant est presque toujours un mirage : montant = montant × 1.
    // On ne l'accepte que si la ligne dit explicitement « achat ».
    if (qteTok.valeur === 1 && qteTok.dec === 0 && !estAchatExplicite(l.texte)) {
      lignesIgnorees++
      continue
    }
    if (estFondsMonetaire(qte, prix, t.m.valeur)) {
      autresIgnorees++
      continue
    }
    let montant = round2(t.m.valeur)
    let fraisEur = 0
    if (t.e <= EXACT) {
      // q×p = montant au centime : si un autre nombre à peine plus grand traîne
      // sur la ligne, c'est le total débité frais inclus.
      const total = jets.find(
        (j, idx) =>
          idx !== t.im && idx !== t.ia && idx !== t.ib &&
          j.valeur > montant && j.valeur <= montant * 1.05 + 0.02
      )
      if (total) {
        fraisEur = round2(total.valeur - montant)
        montant = round2(total.valeur)
      }
    } else if (t.m.valeur > t.x.valeur * t.y.valeur) {
      // Le montant imprimé dépasse q×p : l'écart, ce sont les frais.
      fraisEur = round2(t.m.valeur - t.x.valeur * t.y.valeur)
    }

    achats.push({ date: d.date, montant, prix, qte, fraisEur })
  }

  return { achats, lignesIgnorees, ventesIgnorees, autresIgnorees }
}

// ---------------------------------------------------------------------------
// Les deux entrées : PDF et texte libre
// ---------------------------------------------------------------------------

/**
 * Regroupe les lignes visuelles en BLOCS d'opération : certains relevés
 * éclatent une seule opération sur 4-5 lignes très serrées (interligne ≤ 8 pt),
 * avec ~25 pt entre deux opérations. Le seuil de 8,6 pt ne fusionne jamais les
 * lignes d'un tableau classique (interligne ≥ 10 pt).
 */
function enBlocs(lines) {
  const blocs = []
  for (const l of lines) {
    const prev = blocs[blocs.length - 1]
    if (prev && prev.page === l.page && prev.dernierY - l.y <= 8.6) {
      prev.lignes.push(l)
      prev.dernierY = l.y
    } else blocs.push({ page: l.page, dernierY: l.y, lignes: [l] })
  }
  return blocs.map((b) => ({
    texte: b.lignes.map((l) => l.text).join(' '),
    fragments: b.lignes.flatMap((l) => l.items.map((i) => ({ str: i.str, x: i.x }))),
  }))
}

/**
 * @param {Array<{page,x,y,w,str}>} items sortie de extractPdfItems
 * @returns {{ok: boolean, erreur?: string, achats: Array, lignesIgnorees: number,
 *            ventesIgnorees: number, autresIgnorees: number}}
 */
export function parsePdfAchats(items) {
  const r = detecterAchats(enBlocs(groupLines(items)))

  if (!r.achats.length) {
    const detail =
      r.lignesIgnorees > 0
        ? `${r.lignesIgnorees} ligne${r.lignesIgnorees > 1 ? 's' : ''} datée${r.lignesIgnorees > 1 ? 's' : ''} trouvée${r.lignesIgnorees > 1 ? 's' : ''}, mais aucune où quantité × prix = montant.`
        : r.ventesIgnorees + r.autresIgnorees > 0
          ? 'Seules des opérations hors achat ont été trouvées (ventes, dépôts, dividendes…).'
          : 'Aucune ligne datée avec des montants trouvée dans ce PDF.'
    return {
      ok: false,
      erreur: `PDF non reconnu comme un historique d'ordres. ${detail} Essaie l'export CSV de ton courtier, ou copie-colle le tableau dans la zone de texte.`,
      ...r,
    }
  }
  return { ok: true, ...r }
}

/**
 * Même détection sur du texte : CSV aux en-têtes inconnus, tableau collé depuis
 * un site ou un mail… Appelée en SECOURS quand le parseur à en-têtes
 * (importPurchases) ne reconnaît rien. Les cellules (tabulation, « ; ») servent
 * de fragments ; la virgule n'est pas un séparateur ici, elle est décimale.
 */
export function parseTexteAchats(text) {
  const lignes = String(text)
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => ({
      texte: l.replace(/[\t;]/g, ' '),
      fragments: /[\t;]/.test(l) ? l.split(/[\t;]/) : [l],
    }))
  return detecterAchats(lignes)
}

// ---------------------------------------------------------------------------
// Conversion vers le CSV du pipeline d'import
// ---------------------------------------------------------------------------

// Nombre → texte français, sans zéros inutiles (« 512,4 », « 0,004512 »)
function fmt(n, max) {
  return Number(n)
    .toFixed(max)
    .replace(/0+$/, '')
    .replace(/\.$/, '')
    .replace('.', ',')
}

/**
 * Le CSV atterrit dans la zone de texte du modal : l'utilisateur VOIT ce qui a
 * été lu et peut le corriger à la main avant l'aperçu — même transparence que
 * pour les relevés bancaires.
 */
export function achatsVersCsv(achats) {
  const avecFrais = achats.some((a) => a.fraisEur > 0)
  const lignes = [`date;montant;prix;qte${avecFrais ? ';frais_eur' : ''}`]
  for (const a of achats) {
    const base = `${a.date};${fmt(a.montant, 2)};${fmt(a.prix, 6)};${fmt(a.qte, 8)}`
    lignes.push(avecFrais ? `${base};${fmt(a.fraisEur, 2)}` : base)
  }
  return lignes.join('\n')
}
