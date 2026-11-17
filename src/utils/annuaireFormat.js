// 📦 Lecture de l'annuaire publié — fonction PURE, testée.
//
// Le fichier est passé en format COMPACT : en objets, chaque ligne répétait ses
// noms de champs et la place de cotation (« USA », onze mille fois), soit
// 704 ko. En tableaux, avec la place remplacée par un indice dans une légende,
// on tombe à 385 ko. Moins à télécharger, et surtout moins à analyser — c'est
// ce que coûte la toute première recherche.
//
// Les deux formats sont acceptés : le fichier déployé peut être plus ancien que
// le code qui le lit (cache du navigateur, déploiement partiel), et un annuaire
// illisible priverait la recherche de ses 11 000 titres pour une raison de pure
// forme.

/**
 * @param json contenu de recherche.json, v1 (objets) ou v2 (tableaux)
 * @returns {Array<{n,t,y,p,i}>} la forme utilisée dans toute l'app
 */
export function lireAnnuaire(json) {
  const brut = json?.instruments
  if (!Array.isArray(brut)) return []
  // v1 : déjà des objets
  if (!Array.isArray(brut[0])) return brut.filter((i) => i && i.t)
  const places = Array.isArray(json.places) ? json.places : []
  return brut
    .filter((l) => Array.isArray(l) && l[0] && l[1])
    .map(([n, t, y, p, i]) => ({
      n,
      t,
      y: y === 1 ? 'etf' : 'action',
      p: places[p] || '',
      ...(i ? { i } : {}),
    }))
}
