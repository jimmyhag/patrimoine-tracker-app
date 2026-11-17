// Le document utilisateur unique : valeurs par défaut, fusion d'une écriture
// partielle, et la règle qui décide ce que `patch` a le droit d'écrire.
//
// Partagé par l'état (contexts/DataContext) et les adaptateurs du service
// Firestore (le vrai et le faux) : la fonction d'une écriture `modifier` doit
// voir exactement le même document, qu'elle tourne sur la copie de l'appareil
// ou dans une transaction sur la version du serveur.
import { DEFAULT_DATA } from './constants'

/**
 * Fusionne le document avec les valeurs par défaut (sans jamais réécrire le doc).
 * @param {any} raw le document tel que stocké, ou null s'il n'existe pas
 * @returns {any}
 */
export function withDefaults(raw) {
  if (!raw) return { ...DEFAULT_DATA }
  return {
    ...DEFAULT_DATA,
    ...raw,
    bourse: { ...DEFAULT_DATA.bourse, ...raw.bourse },
    cryptoEth: { ...DEFAULT_DATA.cryptoEth, ...raw.cryptoEth },
    cryptoBtc: { ...DEFAULT_DATA.cryptoBtc, ...raw.cryptoBtc },
    objectifs: { ...DEFAULT_DATA.objectifs, ...raw.objectifs },
    parametres: { ...DEFAULT_DATA.parametres, ...raw.parametres },
    comptes: raw.comptes || [],
    historique: raw.historique || [],
    provisions: raw.provisions || [],
    investissements: raw.investissements || [],
    projets: raw.projets || [],
    reglesDepenses: raw.reglesDepenses || {},
  }
}

/**
 * Applique une écriture partielle à la copie de l'appareil : une section
 * objet est fusionnée champ par champ (un niveau), tout le reste est remplacé.
 * Ex. { bourse: { cours: 512 } } ne touche ni bourse.items ni le reste.
 * @param {any} doc
 * @param {Record<string, any>} partiel
 * @returns {any}
 */
export function fusionnerPartiel(doc, partiel) {
  const next = { ...doc }
  for (const [key, value] of Object.entries(partiel || {})) {
    next[key] =
      value && typeof value === 'object' && !Array.isArray(value) && doc[key] && typeof doc[key] === 'object'
        ? { ...doc[key], ...value }
        : value
  }
  return next
}

/**
 * Vrai si la valeur contient une liste, à n'importe quelle profondeur.
 *
 * Firestore ne fusionne pas un tableau : il le remplace en entier. Une liste
 * calculée depuis la copie de l'appareil efface donc ce qu'un autre appareil
 * y a ajouté entre-temps. C'est ce qui interdit une liste dans `patch`.
 * @param {unknown} valeur
 * @returns {boolean}
 */
export function contientUneListe(valeur) {
  if (Array.isArray(valeur)) return true
  if (!valeur || typeof valeur !== 'object') return false
  return Object.values(valeur).some(contientUneListe)
}

/**
 * Vrai si la liste porte déjà un élément de cet identifiant.
 *
 * C'est la garde de tout ajout fait par `modifier` : la fonction peut être
 * rejouée sur une version qui contient déjà l'élément (commit arrivé dont la
 * réponse s'est perdue, repli puis transaction tardive, affichage) — elle ne
 * doit alors rien ajouter, ni débiter, une seconde fois.
 * @param {Array<{ id?: string }> | null | undefined} liste
 * @param {string} id
 * @returns {boolean}
 */
export const contientId = (liste, id) => (liste || []).some((x) => x?.id === id)
