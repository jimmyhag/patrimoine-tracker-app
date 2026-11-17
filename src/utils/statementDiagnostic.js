// Que faire quand un relevé n'est pas lu ? — fonctions PURES, testées.
//
// Le lecteur ne connaît aucune banque : il essaie plusieurs façons de lire le
// document et ne garde que celle qui vérifie l'égalité comptable. C'est ce qui
// le rend sûr, mais aussi ce qui le rend muet en cas d'échec : « ça ne boucle
// pas » n'aide personne.
//
// Deux réponses ici :
//
// 1. DIRE CE QUI A ÉTÉ COMPRIS. Période trouvée ? Soldes trouvés ? Colonnes
//    repérées ? Combien d'opérations ? L'utilisateur voit tout de suite si le
//    document est un scan, un relevé d'un autre type, ou une mise en page
//    simplement inconnue.
//
// 2. PERMETTRE D'EN FAIRE UN CAS DE TEST. Une mise en page inconnue ne se
//    devine pas : il faut le document. Or personne n'a envie d'envoyer son
//    relevé. On exporte donc sa GÉOMÉTRIE — la position de chaque morceau de
//    texte — avec les identités, adresses, IBAN et noms de commerçants
//    remplacés par des lettres. Ce qui reste (structure du tableau, mots du
//    vocabulaire bancaire, montants) suffit à reproduire le bogue ; ce qui
//    part ne dit ni qui tu es, ni chez qui tu achètes.

// Mots de structure : ce sont eux qui portent la mise en page, ils doivent
// survivre au masquage sinon le rapport ne sert à rien.
const STRUCTURE = new RegExp(
  '^(?:' +
    [
      'DATE', 'DATES', 'VALEUR', 'OPERATION', 'OPERATIONS', 'NATURE', 'LIBELLE', 'DETAIL',
      'DEBIT', 'DEBITS', 'CREDIT', 'CREDITS', 'MONTANT', 'MONTANTS', 'RETRAIT', 'RETRAITS',
      'DEPOT', 'DEPOTS', 'VERSEMENT', 'VERSEMENTS', 'ENTREE', 'ENTREES', 'SORTIE', 'SORTIES',
      'SOLDE', 'SOLDES', 'ANCIEN', 'NOUVEAU', 'NOUVEL', 'PRECEDENT', 'INITIAL', 'FINAL',
      'CREDITEUR', 'DEBITEUR', 'TOTAL', 'TOTAUX', 'MOUVEMENTS', 'REPORT', 'REPORTER',
      'AU', 'DU', 'DE', 'DES', 'DDU', 'ET', 'A', 'EN', 'PAR', 'SUR', 'SUITE', 'PAGE',
      'RELEVE', 'COMPTE', 'COURANT', 'ARRETE', 'PERIODE', 'EUR', 'EUROS', 'D', 'C',
      'JANVIER', 'FEVRIER', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUILLET', 'AOUT',
      'SEPTEMBRE', 'OCTOBRE', 'NOVEMBRE', 'DECEMBRE',
      'VIR', 'VIREMENT', 'CARTE', 'PRELEVEMENT', 'CHEQUE', 'FRAIS', 'COTISATION',
    ].join('|') +
    ')$'
)

const sansAccent = (s) =>
  String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

const EST_MONTANT = /^[+-]?\s*\d[\d\s.  ]*,\d{2}\s*(?:€|EUROS?)?\s*(?:[+-]|[DC])?$/i
const EST_DATE = /^\d{1,2}[/.-]\d{2}(?:[/.-]\d{2,4})?$/

/**
 * Remplace ce qui identifie quelqu'un, en gardant ce qui décrit la mise en page.
 * Les lettres deviennent des X, les chiffres des 9 — la longueur et donc la
 * largeur du texte sont préservées, ce qui compte pour reproduire la géométrie.
 */
export function masquerTexte(str) {
  const brut = String(str ?? '')
  const mot = sansAccent(brut).trim()
  if (!mot) return brut
  if (EST_MONTANT.test(brut.trim())) return brut // les montants font la démonstration
  if (EST_DATE.test(brut.trim())) return brut // les dates portent le format
  if (STRUCTURE.test(mot)) return brut
  // Ligne mêlant plusieurs mots : on masque mot à mot pour garder les repères
  if (/\s/.test(brut.trim())) {
    return brut.replace(/\S+/g, (m) => masquerTexte(m))
  }
  return brut.replace(/\p{L}/gu, 'X').replace(/\d/g, '9')
}

// Le regroupement en lignes tolère 2 points d'écart vertical. Arrondir les
// positions à l'entier peut donc faire basculer un fragment d'une ligne à
// l'autre : on reproduirait un bogue qui n'est pas celui de l'utilisateur.
// Une décimale suffit à rester fidèle sans alourdir le rapport.
const dixieme = (n) => Math.round((Number(n) || 0) * 10) / 10

// Un relevé de 40 pages produit des dizaines de milliers de fragments. Au-delà,
// on coupe et on le DIT : un rapport tronqué qui s'annonce vaut mieux qu'un
// envoi refusé par Firestore, et les premières pages portent la mise en page.
const MAX_ITEMS = 6000

/**
 * Rapport anonyme : la géométrie du document, sans son contenu personnel.
 *
 * Il est fait pour être rejoué tel quel : `parseStatement(rapport.items)` et
 * `parsePdfAchats(rapport.items)` ne lisent QUE {page, x, y, w, str}. Le
 * rapport n'est donc pas un indice sur la panne, c'est le cas de test.
 *
 * @param {Array<{page,x,y,w,str}>} items
 * @param {object} resultat sortie de parseStatement / parsePdfAchats
 * @param {{source?: string, app?: string, doc?: object}} contexte
 */
export function rapportAnonyme(items, resultat, contexte = {}) {
  const tous = items || []
  const gardes = tous.slice(0, MAX_ITEMS)
  return {
    version: 2,
    // De quel lecteur vient l'échec : les deux mangent la même géométrie mais
    // ne se corrigent pas au même endroit.
    source: contexte.source || 'releve',
    // Version de l'app : sans elle, impossible de savoir si le rapport
    // concerne du code déjà corrigé.
    app: contexte.app || null,
    // Le producteur du PDF identifie le GABARIT. Deux rapports qui le
    // partagent sont la même panne — une correction, pas deux.
    doc: contexte.doc || null,
    // Ce qui a été compris, pour éviter un aller-retour
    lecture: resultat?.lecture || null,
    erreur: resultat?.erreur || null,
    banque: resultat?.banque || null,
    periode: resultat?.periode || null,
    operationsTrouvees: resultat?.operations?.length ?? 0,
    ecart: resultat?.controle?.ecart ?? null,
    candidats: resultat?.candidats || [],
    essais: resultat?.essais || [],
    // Les soldes retenus : un écart ne dit pas si c'est le solde de départ qui
    // a été lu au mauvais endroit ou une opération qui manque.
    soldes: {
      initial: resultat?.soldeInitial || null,
      final: resultat?.soldeFinal || null,
    },
    fragments: tous.length,
    tronque: tous.length > gardes.length,
    items: gardes.map((i) => ({
      page: i.page,
      x: dixieme(i.x),
      y: dixieme(i.y),
      w: dixieme(i.w),
      str: masquerTexte(i.str),
    })),
  }
}

/**
 * Ce que l'app a compris, en clair. Chaque point est soit acquis, soit
 * manquant — pour que l'utilisateur voie tout de suite où ça coince.
 * @returns {Array<{ok: boolean, libelle: string}>}
 */
export function diagnostiquer(resultat, nbItems = 0) {
  const r = resultat || {}
  const points = []
  points.push({
    ok: nbItems > 0,
    libelle: nbItems > 0 ? `${nbItems} morceaux de texte lus dans le PDF` : "Aucun texte dans le PDF (c'est une image ou un scan)",
  })
  // Distinguer « colonnes introuvables » de « aucune lecture ne boucle » :
  // ce n'est pas le même problème, ni la même chose à corriger.
  const nbCandidats = r.candidats?.length || 0
  points.push({
    ok: nbCandidats > 0,
    libelle: nbCandidats
      ? r.lecture
        ? `Colonnes de montants repérées (${LECTURES[r.lecture] || r.lecture})`
        : `Colonnes de montants repérées, ${nbCandidats} façon${nbCandidats > 1 ? 's' : ''} de lire essayée${nbCandidats > 1 ? 's' : ''}`
      : 'Colonnes de montants introuvables',
  })
  points.push({
    ok: !!r.periode?.du,
    libelle: r.periode?.du ? `Période : ${r.periode.du} → ${r.periode.au}` : 'Période couverte introuvable',
  })
  points.push({
    ok: r.soldeInitial != null && r.soldeFinal != null,
    libelle:
      r.soldeInitial != null && r.soldeFinal != null
        ? `Soldes de début et de fin trouvés (${r.soldeInitial.montant} → ${r.soldeFinal.montant})`
        : 'Soldes de début et/ou de fin introuvables',
  })
  points.push({
    ok: (r.operations?.length || 0) > 0,
    libelle: `${r.operations?.length || 0} opérations reconnues`,
  })
  points.push({
    ok: !!r.controle?.ok,
    libelle: r.controle
      ? r.controle.ok
        ? 'Le relevé boucle au centime'
        : `Le relevé ne boucle pas : écart de ${r.controle.ecart} €`
      : 'Contrôle impossible',
  })
  return points
}

const LECTURES = {
  'deux-colonnes': 'débit / crédit, annoncées par la banque',
  'deux-colonnes-devinees': 'deux colonnes, déduites de leur alignement',
  'une-colonne': 'colonne unique, signe porté par le montant',
}
