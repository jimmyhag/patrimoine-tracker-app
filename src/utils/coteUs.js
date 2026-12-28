// 🇺🇸 Lire le répertoire officiel des symboles américains — fonctions PURES.
//
// L'annuaire de recherche s'arrêtait aux 500 valeurs du S&P 500. Or ce qu'on
// cherche en tapant un nom, c'est souvent ce qui n'y est PAS : IonQ, AST
// SpaceMobile, Rocket Lab… des sociétés bien cotées, mais trop petites ou trop
// jeunes pour l'indice. « L'app ne le trouve pas » alors que le titre existe,
// c'est le même défaut que pour les ETF, avec la même conséquence : on doute
// du reste.
//
// La source est donc la COTE, pas un classement : les fichiers que le Nasdaq
// publie tous les jours ouvrés, et qui listent les symboles de toutes les
// places américaines. Le fichier est au format « pipe » (Symbol|Nom|…).
//
// Ce module ne fait que le tri, sans réseau : il se teste.

// Ce qui n'est ni une action ni un ETF encombrerait la recherche sans jamais
// être ce qu'on cherche. Un bon de souscription porte le nom de la société : si
// on le laissait passer, « Rocket Lab » rendrait trois lignes dont deux
// inachetables au sens où l'entend l'utilisateur.
const PAS_UN_TITRE =
  /\b(warrants?|rights?|units?|preferred|depositary|debentures?|notes?|when[- ]issued)\b/i

/**
 * « IonQ, Inc. - Common Stock » → « IonQ, Inc. »
 * Le suffixe descriptif est identique sur des milliers de lignes : il ne
 * distingue rien et noie le nom qu'on lit.
 */
export const nomPropre = (brut) =>
  String(brut || '')
    .split(' - ')[0]
    .replace(/\s+/g, ' ')
    .trim()

/** Fichier « pipe » → objets, en-têtes compris. La dernière ligne est un horodatage. */
export function lignesPipe(texte) {
  const lignes = String(texte || '').trim().split('\n')
  if (lignes.length < 2) return []
  const entetes = lignes[0].split('|').map((h) => h.trim())
  return lignes
    .slice(1)
    .filter((l) => l.trim() && !l.startsWith('File Creation Time'))
    .map((l) => Object.fromEntries(l.split('|').map((v, i) => [entetes[i], v.trim()])))
}

/**
 * Le nom sous lequel tout le monde connaît un titre, quand la cote en donne un
 * autre. La recherche cherche dans le nom : « SpaceX » ne trouvait pas « Space
 * Exploration Technologies Corp. », et rendait à la place les ETF à levier qui
 * portent « SpaceX » dans le leur. Écrite à la main, sur demande : on ne devine
 * pas d'avance ce que les gens tapent. Ces titres ont aussi leur cours publié
 * (scripts/fetch-cours.mjs) : un titre qu'on prend la peine de nommer est un
 * titre qu'on détient.
 */
export const NOMS_USUELS = { SPCX: 'SpaceX' }

/**
 * Une ligne de la cote → [nom, ticker, type], ou null si elle n'a rien à faire
 * dans un annuaire de recherche.
 */
export function titreDeLaLigne(symbole, nom, { etf, test } = {}) {
  if (!symbole || !nom) return null
  // Les titres de test existent pour éprouver les systèmes ; ils ne cotent pas.
  if (test === 'Y') return null
  if (PAS_UN_TITRE.test(nom)) return null
  // $ et ^ désignent les actions de préférence et les indices, pas des actions.
  if (/[$^]/.test(symbole)) return null
  // Yahoo écrit les classes d'actions avec un tiret : BRK.B → BRK-B
  const t = symbole.trim().replace(/\./g, '-')
  if (!/^[A-Z][A-Z0-9-]{0,8}$/.test(t)) return null
  // Le nom usuel en tête, pour que la recherche le classe avant les noms qui ne
  // font que le contenir ; le nom officiel suit, pour qu'on sache ce qu'on achète.
  const usuel = NOMS_USUELS[t]
  const affiche = usuel ? `${usuel} (${nomPropre(nom)})` : nomPropre(nom)
  return [affiche, t, etf === 'Y' ? 'etf' : 'action']
}

/**
 * Les deux fichiers du répertoire → la liste dédoublonnée des titres.
 * @param nasdaq contenu de nasdaqlisted.txt (colonne « Symbol »)
 * @param autres contenu de otherlisted.txt — NYSE, NYSE American, Cboe
 *   (colonne « ACT Symbol »)
 * @returns {Array<[nom, ticker, 'action'|'etf']>}
 */
export function titresDeLaCote(nasdaq, autres) {
  const out = new Map()
  const avaler = (lignes, colonneSymbole) => {
    for (const r of lignes) {
      const titre = titreDeLaLigne(r[colonneSymbole], r['Security Name'], {
        etf: r['ETF'],
        test: r['Test Issue'],
      })
      // Un symbole vu deux fois (double cotation) garde sa première lecture.
      if (titre && !out.has(titre[1])) out.set(titre[1], titre)
    }
  }
  avaler(lignesPipe(nasdaq), 'Symbol')
  avaler(lignesPipe(autres), 'ACT Symbol')
  return [...out.values()]
}
