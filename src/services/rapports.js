// 📮 Envoi des rapports d'échec de lecture (relevés PDF, imports d'achats).
//
// POURQUOI L'ENVOI EST AUTOMATIQUE. Un bouton « télécharger un rapport »
// suppose que l'utilisateur télécharge un JSON, comprenne à quoi il sert, et
// pense à me l'envoyer. Personne ne le fait. Résultat : les mises en page
// inconnues restent inconnues, et l'import échoue pour les mêmes gens tous les
// mois. L'envoi automatique est la seule version qui répare quelque chose.
//
// CE QUI PART, ET SEULEMENT ÇA : la géométrie du document (position de chaque
// morceau de texte), avec les identités, adresses, IBAN et noms de commerçants
// remplacés par des lettres — voir utils/statementDiagnostic.js. Rien n'est
// envoyé avant que l'utilisateur ait dit oui une fois, et il peut revenir sur
// son accord dans les paramètres.
//
// LA BOÎTE AUX LETTRES EST À SENS UNIQUE. La collection `rapports` est
// accessible en CRÉATION seulement (voir firestore.rules) : personne ne peut
// relire, modifier ni supprimer ce qui y est déposé — pas même celui qui l'a
// déposé, ni un autre utilisateur connecté. Seul l'administrateur du projet y
// accède, via scripts/rapports.mjs.
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase'
import { preparerEnvoi } from '../utils/rapportEnvoi'
import { isDemoMode } from '../utils/demoData'
import { APP_VERSION } from '../utils/version'

/**
 * @param {object} rapport sortie de rapportAnonyme()
 * @returns {Promise<boolean>} true si le rapport est parti
 */
async function envoyerRapport(rapport) {
  const uid = auth.currentUser?.uid
  if (!uid || isDemoMode()) return false
  const { json, tronque, octets } = preparerEnvoi(rapport)
  await addDoc(collection(db, 'rapports'), {
    // uid : exigé par les règles (on ne dépose que sous son propre nom) et
    // utile à une seule chose — regrouper les échecs d'une même personne pour
    // ne pas prendre trois envois du même relevé pour trois bogues.
    uid,
    source: rapport?.source || 'releve',
    app: rapport?.app || APP_VERSION,
    cree: serverTimestamp(),
    octets,
    tronque,
    json,
  })
  return true
}

/**
 * Envoi silencieux : un rapport qui ne part pas ne doit jamais interrompre
 * l'utilisateur, qui a déjà un import raté sur les bras.
 * Hors ligne, Firestore garde l'écriture et la rejouera au retour du réseau.
 */
export function envoyerRapportSansBruit(rapport) {
  try {
    return envoyerRapport(rapport).catch((e) => {
      console.warn('rapport non envoyé', e)
      return false
    })
  } catch (e) {
    console.warn('rapport non envoyé', e)
    return Promise.resolve(false)
  }
}
