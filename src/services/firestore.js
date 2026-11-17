// Accès Firestore — document unique users/{uid}/patrimoine/data (schéma v1 conservé).
//
// Contrat du service (le faux, services/firestoreFaux.js, a le même) :
//   subscribeUserData(uid, onData, onError) → désabonnement ; onData(doc, { local })
//     local : la version vient du cache de l'appareil (metadata.fromCache), M5
//   saveUserData(uid, partiel)              → écriture en fusion (patch, save) ;
//     rejette une erreur qui porte son `typeEchec` ('refus' | 'conflit' | 'interne')
//   modifierUserData(uid, fonction)         → { ok: true } | { ok: false, erreur, cause?, message }
//     erreur : 'hors-ligne' (aucun réseau), 'reseau' (erreur passagère en
//     ligne : à retenter) ou 'echec' (définitif), avec sa cause : 'refus'
//     (règles de sécurité), 'conflit' (contention) ou 'interne' (le reste,
//     dont une erreur de la fonction). `message` : le texte brut, pour la console.
import { doc, onSnapshot, runTransaction, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { DOC_PATH } from '../utils/constants'
import { withDefaults } from '../utils/documentUtilisateur'

const userDocRef = (uid) => doc(db, 'users', uid, ...DOC_PATH)

// Abonnement temps réel au document de l'utilisateur
function subscribeUserData(uid, onData, onError) {
  return onSnapshot(
    userDocRef(uid),
    (snap) => onData(snap.exists() ? snap.data() : null, { local: snap.metadata.fromCache }),
    (err) => {
      console.error('Firestore onSnapshot', err)
      onError?.(err)
    }
  )
}

// Sauvegarde (merge) + horodatage lastSync — même comportement que la v1
async function saveUserData(uid, data) {
  const payload = { ...data, lastSync: new Date().toISOString() }
  try {
    await setDoc(userDocRef(uid), payload, { merge: true })
  } catch (e) {
    // Q26 : l'appelant affiche un message selon le type, jamais le texte brut
    e.typeEchec = causeEchec(e)
    throw e
  }
  return payload
}

// Q13 : seul le SDK qui se SAIT hors ligne (« client is offline ») vaut un
// hors-ligne. « unavailable » ou « deadline-exceeded » en ligne ne sont qu'un
// serveur qui n'a pas répondu à temps : l'appelant retente, car écrire en
// fusion effacerait ce qu'un autre appareil vient d'écrire.
const typeErreur = (e) =>
  /offline/i.test(String(e?.message || ''))
    ? 'hors-ligne'
    : e?.code === 'unavailable' || e?.code === 'deadline-exceeded'
      ? 'reseau'
      : 'echec'
// Q21 : le type d'un échec définitif, pour un message en français
const causeEchec = (e) =>
  e?.code === 'permission-denied' || e?.code === 'unauthenticated'
    ? 'refus'
    : e?.code === 'aborted' || e?.code === 'failed-precondition'
      ? 'conflit'
      : 'interne'

/**
 * Lire-modifier-écrire dans une transaction, sur la version du SERVEUR.
 *
 * Firestore rejoue `fonction` si le document a changé entre la lecture et
 * l'écriture (jusqu'à 5 fois) : chaque appareil ajoute, modifie ou retire son
 * élément dans la liste la plus récente, au lieu de réécrire celle qu'il avait
 * sous les yeux. `fonction` rend l'écriture partielle, ou null pour ne rien
 * écrire.
 *
 * Une transaction exige le réseau (« Transactions must be performed while
 * online », doc du SDK) : sans lui, l'échec est rendu comme « hors-ligne »,
 * pour que l'appelant écrive en fusion dans le cache local. Le délai de 5 s
 * (Q13) est celui de l'appelant (contexts/DataContext.jsx).
 */
async function modifierUserData(uid, fonction) {
  // Hors ligne connu : inutile d'attendre les cinq essais du SDK pour l'apprendre.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, erreur: 'hors-ligne', message: 'hors ligne' }
  }
  const ref = userDocRef(uid)
  try {
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref)
      const partiel = fonction(withDefaults(snap.exists() ? snap.data() : null))
      if (!partiel) return
      transaction.set(ref, { ...partiel, lastSync: new Date().toISOString() }, { merge: true })
    })
    return { ok: true }
  } catch (e) {
    console.error('Firestore runTransaction', e)
    const erreur = typeErreur(e)
    return {
      ok: false,
      erreur,
      ...(erreur === 'echec' ? { cause: causeEchec(e) } : {}),
      message: e?.message || String(e),
    }
  }
}

// Le service réel, injecté par défaut dans le DataProvider
export const firestoreService = { subscribeUserData, saveUserData, modifierUserData }
