// 📮 Préparer un rapport d'échec pour l'envoi — fonctions PURES, testées.
//
// Le rapport part dans un document Firestore, et un document Firestore fait au
// maximum 1 Mio. Un relevé de quarante pages peut dépasser : plutôt que de
// laisser l'écriture échouer (l'utilisateur n'y peut rien et ne le saurait
// même pas), on coupe la géométrie par la fin jusqu'à ce que ça passe, et on
// écrit noir sur blanc que c'est coupé.
//
// La géométrie part en CHAÎNE JSON, pas en objet : un tableau de milliers
// d'objets serait indexé élément par élément par Firestore, pour rien — on ne
// requête jamais là-dedans, on le rejoue.

export const MAX_OCTETS = 800_000 // marge sous la limite de 1 Mio du document

const octets = (s) => new TextEncoder().encode(s).length

/**
 * @returns {{json: string, octets: number, tronque: boolean, items: number}}
 */
export function preparerEnvoi(rapport, max = MAX_OCTETS) {
  let courant = rapport
  let json = JSON.stringify(courant)
  let taille = octets(json)
  let coupe = !!rapport?.tronque
  // On divise par deux à chaque tour : la mise en page se lit dans les
  // premières pages, et deux ou trois tours suffisent toujours.
  while (taille > max && (courant.items?.length || 0) > 1) {
    const garde = Math.floor(courant.items.length / 2)
    courant = { ...courant, items: courant.items.slice(0, garde), tronque: true }
    json = JSON.stringify(courant)
    taille = octets(json)
    coupe = true
  }
  return { json, octets: taille, tronque: coupe, items: courant.items?.length || 0 }
}

/**
 * Une ligne qui résume l'échec — titre d'issue, ligne de journal, tri des
 * rapports reçus. Ce qui la compose est ce qui distingue deux pannes :
 * la banque, la façon de lire retenue, et l'écart obtenu.
 */
export function resumeRapport(rapport) {
  const r = rapport || {}
  const bouts = [
    r.banque || 'banque inconnue',
    r.source === 'achats' ? 'achats' : 'relevé',
    r.lecture || (r.candidats?.length ? 'aucune lecture ne boucle' : 'aucune colonne repérée'),
  ]
  if (r.ecart != null && r.ecart !== 0) bouts.push(`écart ${r.ecart} €`)
  if (r.doc?.producteur) bouts.push(r.doc.producteur)
  return bouts.join(' · ')
}

/**
 * Deux rapports qui partagent cette signature sont la MÊME panne : même
 * fabricant de PDF, même banque, même façon d'échouer. C'est ce qui évite de
 * traiter cinquante rapports comme cinquante bogues.
 */
export function signature(rapport) {
  const r = rapport || {}
  return [r.source || 'releve', r.doc?.producteur || '?', r.banque || '?', r.lecture || (r.candidats?.length ? 'ne-boucle-pas' : 'sans-colonnes')]
    .join('|')
    .toLowerCase()
}
