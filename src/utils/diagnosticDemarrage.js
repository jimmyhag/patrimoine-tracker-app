// 🩺 Que trouve l'app quand elle démarre ? — fonctions PURES, testées.
//
// POURQUOI CE FICHIER EXISTE. « L'app rouverte hors ligne repart sur un compte
// vide » : deux corrections ont été tentées sur la foi d'un raisonnement, deux
// échecs. Raisonner sur le stockage d'un iPhone qu'on n'a pas sous la main ne
// mène nulle part — il faut regarder.
//
// Ce module ne corrige rien. Il dit ce que l'app a réellement trouvé au
// démarrage : quelle version tourne, si le stockage répond, si un compte et
// ses données sont là. Chacun de ces points élimine une cause :
//
//   • une VERSION plus ancienne que le dernier déploiement ⇒ hors ligne, le
//     cache sert un vieux build, et aucune correction récente n'est en jeu ;
//   • un stockage illisible ou non écrivable ⇒ le problème est le stockage
//     lui-même, pas l'authentification ;
//   • un compte retenu SANS miroir ⇒ les données n'ont jamais été copiées ;
//   • tout au vert ⇒ la panne est ailleurs, et c'est déjà une information.
import { dernierUid, lireMiroir } from './miroirLocal'
import { APP_VERSION } from './version'

const octets = (s) => (s ? new Blob([s]).size : 0)

/** Le stockage répond-il vraiment ? On teste en écrivant, pas en supposant. */
export function testerStockage(stockage) {
  if (!stockage) return { lisible: false, ecrivable: false }
  const cle = 'pt:test'
  try {
    stockage.getItem(cle)
  } catch {
    return { lisible: false, ecrivable: false }
  }
  try {
    stockage.setItem(cle, '1')
    stockage.removeItem(cle)
    return { lisible: true, ecrivable: true }
  } catch {
    // Navigation privée, quota plein : on lit mais on n'écrit pas.
    return { lisible: true, ecrivable: false }
  }
}

/**
 * @returns {Array<{ok: boolean, libelle: string}>}
 */
export function diagnosticDemarrage({ stockage, enLigne, version = APP_VERSION, swActif = null } = {}) {
  const points = []
  points.push({ ok: true, libelle: `Version de l'app : ${version}` })
  // Le réseau n'est pas un défaut : hors ligne est un état normal, pas une panne.
  points.push({ ok: true, libelle: enLigne ? 'Réseau : connecté' : 'Réseau : hors connexion' })

  const { lisible, ecrivable } = testerStockage(stockage)
  points.push({
    ok: lisible && ecrivable,
    libelle: !lisible
      ? 'Stockage local : INACCESSIBLE — rien ne peut être conservé sur cet appareil'
      : !ecrivable
        ? 'Stockage local : lecture seule (navigation privée ou espace plein)'
        : 'Stockage local : lisible et écrivable',
  })

  if (swActif !== null)
    points.push({
      ok: !!swActif,
      libelle: swActif ? 'Service worker actif' : 'Service worker absent (l’app n’est pas servie hors ligne)',
    })

  const uid = lisible ? dernierUid(stockage) : null
  points.push({
    ok: !!uid,
    libelle: uid ? 'Un compte a déjà été connecté sur cet appareil' : 'Aucun compte retenu sur cet appareil',
  })

  if (uid) {
    let taille = 0
    try {
      taille = octets(stockage.getItem(`pt:miroir:${uid}`))
    } catch {
      taille = 0
    }
    const miroir = lireMiroir(uid, stockage)
    points.push({
      ok: !!miroir,
      libelle: miroir
        ? `Données conservées : ${(taille / 1024).toFixed(1)} ko`
        : 'Aucune donnée conservée pour ce compte',
    })
  }
  return points
}

/** Le même diagnostic en texte, à coller dans un message. */
export const diagnosticTexte = (points) =>
  points.map((p) => `${p.ok ? '[ok]' : '[!!]'} ${p.libelle}`).join('\n')
