// 🪞 Dernier état connu du document, gardé sur l'appareil — fonctions PURES.
//
// LE PROBLÈME QUE ÇA RÈGLE. L'app installée, tuée depuis les récents, puis
// rouverte SANS RÉSEAU : elle s'ouvre, l'utilisateur est toujours connecté…
// et rien ne s'affiche. Un squelette de chargement, indéfiniment.
//
// La cause est en amont de nous. Firestore ne sert ses données — même celles
// de son propre cache — qu'une fois l'identité résolue. Or un jeton d'identité
// expire au bout d'une heure, et le renouveler exige le réseau. Hors ligne, au
// démarrage à froid, l'écouteur peut donc n'émettre NI donnée NI erreur : il
// attend. Et l'app attend avec lui, sans rien à montrer.
//
// On ne va pas parier sur les entrailles d'une bibliothèque. On garde donc
// notre propre copie du dernier document reçu, et on s'en sert pour afficher
// quelque chose TOUT DE SUITE. Dès que Firestore répond, sa version gagne —
// le miroir n'est jamais une source de vérité, seulement de quoi ne pas
// afficher une app vide à quelqu'un qui a ses données sur son téléphone.
//
// ⚠️ Rien de neuf ne sort de l'appareil : Firestore y stocke déjà exactement
// les mêmes données dans son propre cache. Le miroir est rangé PAR COMPTE, et
// effacé à la déconnexion — deux personnes sur le même téléphone ne se voient
// jamais.

const CLE = (uid) => `pt:miroir:${uid}`

// Un stockage injectable : c'est ce qui rend ces fonctions testables, et ça
// protège du navigateur en navigation privée où localStorage lève à l'écriture.
const parDefaut = () => (typeof localStorage === 'undefined' ? null : localStorage)

export function lireMiroir(uid, stockage = parDefaut()) {
  if (!uid || !stockage) return null
  try {
    const brut = stockage.getItem(CLE(uid))
    if (!brut) return null
    const data = JSON.parse(brut)
    // Un document vide ou d'un autre type ne vaut pas mieux que rien : mieux
    // vaut le squelette qu'une app à moitié peuplée de n'importe quoi.
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null
  } catch {
    return null
  }
}

/** @returns {boolean} true si le miroir a changé (donc a été écrit) */
export function ecrireMiroir(uid, data, stockage = parDefaut()) {
  if (!uid || !stockage || !data) return false
  try {
    const json = JSON.stringify(data)
    // Les cours se rafraîchissent en boucle : sans cette comparaison, on
    // réécrirait le document entier toutes les minutes pour rien.
    if (stockage.getItem(CLE(uid)) === json) return false
    stockage.setItem(CLE(uid), json)
    return true
  } catch {
    // Quota dépassé, mode privé… : le miroir est un confort, jamais un dû.
    return false
  }
}

export function effacerMiroir(uid, stockage = parDefaut()) {
  if (!uid || !stockage) return
  try {
    stockage.removeItem(CLE(uid))
  } catch {
    /* rien à faire : on efface au mieux */
  }
}

// ---------------------------------------------------------------------------
// Qui était connecté la dernière fois ?
// ---------------------------------------------------------------------------
//
// Firebase Auth ne se contente pas de relire la session au démarrage : il
// revalide le jeton, et un jeton vit une heure. Sans réseau, cette
// revalidation échoue et la bibliothèque annonce « personne n'est connecté ».
// L'app installée, tuée puis rouverte en avion, retombait donc sur son écran
// de connexion — comme un téléphone neuf, alors que tout est là.
//
// On retient donc nous-mêmes le dernier compte vu. Associé au miroir, il
// permet de rouvrir sur SES données au lieu d'un écran vide. Ce n'est pas une
// preuve d'identité et ça n'en tient pas lieu : la session ainsi rouverte est
// en LECTURE SEULE (voir DataContext) — écrire sous une identité que personne
// n'a vérifiée ferait rejeter la modification à la synchro, et perdre la
// saisie sans le dire.
const CLE_UID = 'pt:dernierCompte'

export function retenirDernierUid(uid, stockage = parDefaut()) {
  if (!uid || !stockage) return
  try {
    stockage.setItem(CLE_UID, uid)
  } catch {
    /* confort, jamais un dû */
  }
}

export function dernierUid(stockage = parDefaut()) {
  if (!stockage) return null
  try {
    return stockage.getItem(CLE_UID) || null
  } catch {
    return null
  }
}

export function oublierDernierUid(stockage = parDefaut()) {
  if (!stockage) return
  try {
    stockage.removeItem(CLE_UID)
  } catch {
    /* rien à faire */
  }
}

// ---------------------------------------------------------------------------
// La file des opérations en attente (M3, docs/specs/synchro-multi-appareils.md)
// ---------------------------------------------------------------------------
//
// Une opération nommée ({ id, nom, args }) entre ici AVANT de partir en
// transaction, et n'en sort que confirmée ou refusée. Hors ligne, sur un
// réseau muet, ou si l'app est fermée avant, elle y reste et sera rejouée,
// dans l'ordre, à la prochaine occasion. Rangée par compte, à côté du miroir,
// et vidée à la déconnexion (M6).
const CLE_FILE = (uid) => `pt:file:${uid}`

/** @returns {Array<{ id: string, nom: string, args: any }>} */
export function lireFile(uid, stockage = parDefaut()) {
  if (!uid || !stockage) return []
  try {
    const file = JSON.parse(stockage.getItem(CLE_FILE(uid)) || '[]')
    return Array.isArray(file) ? file : []
  } catch {
    return []
  }
}

/**
 * Enregistre la file `file` sans écraser celle d'un autre onglet (M13) : la
 * file enregistrée est relue, privée des opérations `retirees` (confirmées ou
 * refusées ici), et complétée de celles de `file` qu'elle n'a pas encore, par
 * identifiant.
 */
export function ecrireFile(uid, file, { retirees = [] } = {}, stockage = parDefaut()) {
  if (!uid || !stockage) return
  try {
    const fusion = []
    const connus = new Set()
    for (const o of [...lireFile(uid, stockage), ...file]) {
      if (connus.has(o.id) || retirees.includes(o.id)) continue
      connus.add(o.id)
      fusion.push(o)
    }
    if (fusion.length) stockage.setItem(CLE_FILE(uid), JSON.stringify(fusion))
    else stockage.removeItem(CLE_FILE(uid))
  } catch {
    // Quota dépassé, mode privé : la file vit encore en mémoire tant que
    // l'app est ouverte.
  }
}

export function viderFile(uid, stockage = parDefaut()) {
  if (!uid || !stockage) return
  try {
    stockage.removeItem(CLE_FILE(uid))
  } catch {
    /* rien à faire */
  }
}
