// 🔎 Chercher un support dans l'annuaire publié avec le site.
//
// La règle d'avant exigeait une SOUS-CHAÎNE exacte : « MSCI World PEA » ne
// trouvait pas « iShares MSCI World Swap PEA », à cause du mot « Swap » glissé
// au milieu. Le fonds était pourtant là, et c'est la formulation la plus
// naturelle qu'on puisse taper. Un annuaire qui ne répond qu'au nom officiel
// mot pour mot ne sert à rien : celui qui le connaît par cœur n'en a pas besoin.
//
// Donc : on découpe la saisie en mots, et chacun doit se retrouver quelque part
// (nom, ticker ou ISIN). L'ordre n'importe plus, ni les accents, ni la
// ponctuation — « pea world », « world ishares », « MSCI World PEA » tombent
// tous sur le même fonds.

// « S&P 500 » et « BRK-B » comptent chacun pour leurs morceaux : on ne cherche
// pas à être malin, juste à ne pas dépendre de la ponctuation de l'utilisateur.
const normaliser = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // accents
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const motsDe = (q) => normaliser(q).split(' ').filter(Boolean)

// Chaque instrument est normalisé UNE fois, pas à chaque frappe.
//
// L'annuaire est passé de 560 à plusieurs milliers de titres le jour où on a
// pris toute la cote américaine au lieu du seul S&P 500. Renormaliser la liste
// entière à chaque caractère tapé coûtait ~70 ms sur une machine de bureau —
// donc bien plus sur un téléphone, à chaque lettre. Le WeakMap tient parce que
// l'annuaire est chargé une fois et que ses objets ne bougent plus ; il se vide
// tout seul si la liste est remplacée.
const REPERES = new WeakMap()
const repere = (i) => {
  let r = REPERES.get(i)
  if (!r) {
    const b = normaliser(`${i.n} ${i.t} ${i.i || ''}`)
    // Aussi sans les espaces : « sp500 » et « msciworld » se tapent d'un bloc
    // au moins aussi souvent qu'en deux mots.
    r = { b, colle: b.replace(/ /g, ''), n: normaliser(i.n), t: normaliser(i.t), isin: normaliser(i.i || '') }
    REPERES.set(i, r)
  }
  return r
}

/**
 * @param instruments annuaire publié : { n: nom, t: ticker, y: type, p: place, i: ISIN? }
 * @param query       saisie libre
 * @param type        'etf' | 'action' | null — filtre souple (voir plus bas)
 */
export function chercherInstruments(instruments = [], query = '', { type = null, max = 8 } = {}) {
  const mots = motsDe(query)
  if (!mots.length) return []

  const correspond = (i) => {
    const { b, colle } = repere(i)
    return mots.every((m) => b.includes(m) || colle.includes(m))
  }

  // Filtré par type demandé (onglet Action/ETF)… mais si rien, tous types :
  // mieux vaut corriger l'onglet de l'utilisateur que ne rien lui montrer.
  let trouves = instruments.filter((i) => correspond(i) && (!type || i.y === type))
  if (!trouves.length) trouves = instruments.filter(correspond)

  const q = normaliser(query)
  const score = (i) => {
    const { n, t, isin } = repere(i)
    if (isin === q) return 0 // ISIN collé depuis le plan : c'est LUI
    if (t === q || t.split(' ')[0] === q) return 1 // ticker exact, avec ou sans place
    if (n.startsWith(q)) return 2
    if (t.startsWith(q)) return 3
    return 4
  }
  // Le score est calculé une fois par instrument, pas à chaque comparaison du
  // tri : sur un annuaire large, « a » faisait des centaines de milliers
  // d'appels pour rendre huit lignes.
  return trouves
    .map((i) => ({ i, s: score(i) }))
    .sort((a, b) => a.s - b.s || a.i.n.localeCompare(b.i.n))
    .slice(0, max)
    .map((x) => x.i)
}
