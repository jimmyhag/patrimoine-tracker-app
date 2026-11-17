// Faux service Firestore, en mémoire et déterministe : même contrat que
// services/firestore.js (subscribeUserData, saveUserData, modifierUserData).
//
// Il tient la version du SERVEUR, à part de ce que chaque appareil a reçu, et
// sait simuler ce que les tests de synchronisation doivent pouvoir produire :
//   • un autre appareil qui écrit sans que celui-ci l'ait encore vu ;
//   • un autre appareil qui écrit ENTRE la lecture et l'écriture d'une
//     transaction (la fonction est alors rejouée, comme le fait Firestore) ;
//   • un commit arrivé dont la réponse se perd (Firestore rejoue la fonction) ;
//   • la latence du serveur (réponses retenues puis rendues) ;
//   • une transaction qui ne répond pas, puis aboutit plus tard sur la version
//     du serveur d'alors (comme runTransaction qui relit et rejoue) ;
//   • un commit arrivé dont l'appareil ne reçoit qu'une erreur réseau ;
//   • un réseau présent qui ne répond pas, une erreur réseau, un refus ;
//   • le hors-ligne : transaction refusée, écriture en fusion gardée dans le
//     cache local jusqu'au retour du réseau.
// Les règles de sécurité sont réduites à l'essentiel : seul `uid` a accès au
// document. Comme onSnapshot, chaque version livrée dit si elle vient du cache
// (`{ local }` : hors ligne, ou réseau muet). Horloge injectée (lastSync),
// appels et écritures enregistrés.
import { withDefaults } from '../utils/documentUtilisateur'

const MAX_ESSAIS = 5 // comme runTransaction
const REFUS = 'Missing or insufficient permissions.'
const copier = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)))

// setDoc(…, { merge: true }) : les objets se fusionnent à toute profondeur,
// les listes et les valeurs simples sont remplacées.
function fusionProfonde(cible, source) {
  const out = cible && typeof cible === 'object' && !Array.isArray(cible) ? { ...cible } : {}
  for (const [k, v] of Object.entries(source || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) ? fusionProfonde(out[k], v) : copier(v)
  }
  return out
}

// Firestore refuse `undefined` (« Unsupported field value ») : le faux aussi,
// pour qu'un test le voie avant la production.
const contientUndefined = (v) =>
  v === undefined || (!!v && typeof v === 'object' && Object.values(v).some(contientUndefined))

/**
 * @param {any} documentInitial la version du serveur au départ (null : pas de document)
 * @param {{ horloge?: () => string, uid?: string }} [options]
 */
export function creerFirestoreFaux(
  documentInitial = null,
  { horloge = () => '2026-10-30T08:00:00.000Z', uid: proprietaire = 'moi' } = {}
) {
  let serveur = copier(documentInitial)
  let version = 0
  let enLigne = true
  let muet = false // réseau présent, mais aucune réponse
  let synchroRetenue = false
  let reponsePerdue = false
  let erreurApresCommit = false
  let porte = null // { promesse, ouvrir } quand les réponses sont retenues
  const ecouteurs = new Set()
  const cache = [] // écritures gardées sans réseau : { partiel, resoudre }
  const intercalees = [] // écritures d'un autre appareil, à glisser dans la prochaine transaction
  const echecs = [] // réponses imposées aux prochaines transactions
  const appels = []
  const ecritures = []

  const appliquer = (partiel) => {
    serveur = fusionProfonde(serveur, { ...partiel, lastSync: horloge() })
    version++
  }
  const depuisAutreAppareil = (modification) =>
    appliquer(typeof modification === 'function' ? modification(withDefaults(copier(serveur))) : modification)
  // Ce que l'écouteur d'un appareil voit : le serveur, plus ses propres
  // écritures encore en attente dans le cache (compensation de latence).
  const vueLocale = () => cache.reduce((doc, e) => fusionProfonde(doc, e.partiel), serveur)
  const meta = () => ({ local: !enLigne || muet })
  // `m` : les métadonnées de la version livrée (par défaut, celles du moment)
  const livrer = (doc, m = meta()) => {
    for (const e of ecouteurs) e(copier(doc), m)
  }
  const diffuser = () => {
    if (!synchroRetenue) livrer(vueLocale())
  }
  const refus = () => Object.assign(new Error(REFUS), { typeEchec: 'refus' })
  const attendre = () => porte?.promesse
  // Les transactions retenues : sans réponse, puis exécutées plus tard
  const retenues = []
  let aRetenir = 0

  const service = {
    subscribeUserData(uid, onData) {
      appels.push({ operation: 'subscribeUserData', uid })
      let actif = true
      const ecouteur = (doc, m) => actif && onData(doc, m)
      ecouteurs.add(ecouteur)
      // Comme onSnapshot : jamais d'appel synchrone, la première réponse suit.
      queueMicrotask(() => ecouteur(copier(vueLocale()), meta()))
      return () => {
        actif = false
        ecouteurs.delete(ecouteur)
      }
    },

    async saveUserData(uid, partiel) {
      appels.push({ operation: 'saveUserData', uid, partiel: copier(partiel) })
      await attendre()
      if (uid !== proprietaire) throw refus()
      if (contientUndefined(partiel)) {
        throw Object.assign(new Error('Unsupported field value: undefined'), { typeEchec: 'interne' })
      }
      if (!enLigne || muet) {
        // Gardée par le cache, envoyée au retour du réseau : la promesse ne se
        // résout qu'à ce moment-là, comme celle de setDoc.
        return new Promise((resoudre) => {
          cache.push({ partiel: copier(partiel), resoudre })
          diffuser()
        })
      }
      appliquer(partiel)
      ecritures.push({ type: 'fusion', partiel: copier(partiel) })
      diffuser()
    },

    async modifierUserData(uid, fonction) {
      appels.push({ operation: 'modifierUserData', uid })
      await attendre()
      if (!enLigne) return { ok: false, erreur: 'hors-ligne', message: 'client is offline' }
      // Réseau muet, ou transaction retenue : pas de réponse… jusqu'à ce que
      // le réseau revienne ou qu'on la relâche ; elle s'exécute alors sur la
      // version du serveur de ce moment-là.
      if (muet || aRetenir > 0) {
        if (!muet) aRetenir--
        return new Promise((resoudre) => retenues.push({ uid, fonction, resoudre }))
      }
      return transaction(uid, fonction)
    },
  }

  // Une transaction sur la version du serveur de ce moment-là
  async function transaction(uid, fonction) {
    if (uid !== proprietaire) return { ok: false, erreur: 'echec', cause: 'refus', message: REFUS }
    const impose = echecs.shift()
    if (impose) return { ok: false, ...impose }
    for (let essai = 0; essai < MAX_ESSAIS; essai++) {
      const lue = version
      let partiel
      try {
        partiel = fonction(withDefaults(copier(serveur)))
      } catch (e) {
        // Comme runTransaction : une erreur de la fonction n'est pas rejouée
        return { ok: false, erreur: 'echec', cause: 'interne', message: e?.message || String(e) }
      }
      const intercalee = intercalees.shift()
      if (intercalee) depuisAutreAppareil(intercalee)
      // Le document a changé depuis la lecture : Firestore rejoue la fonction.
      if (version !== lue) continue
      if (!partiel) return { ok: true }
      if (contientUndefined(partiel)) {
        return { ok: false, erreur: 'echec', cause: 'interne', message: 'Unsupported field value: undefined' }
      }
      appliquer(partiel)
      ecritures.push({ type: 'transaction', partiel: copier(partiel) })
      diffuser()
      if (reponsePerdue) {
        // Le commit a eu lieu, mais le SDK ne le sait pas : il rejoue.
        reponsePerdue = false
        continue
      }
      if (erreurApresCommit) {
        // Le commit a eu lieu ; l'appareil, lui, ne reçoit qu'une erreur réseau.
        erreurApresCommit = false
        return { ok: false, erreur: 'reseau', message: 'deadline-exceeded' }
      }
      return { ok: true }
    }
    return { ok: false, erreur: 'echec', cause: 'conflit', message: 'too much contention' }

  }
  const relacher = async () => {
    for (const r of retenues.splice(0)) r.resoudre(await transaction(r.uid, r.fonction))
  }

  const pilotage = {
    /** La version du serveur. */
    document: () => copier(serveur),
    appels,
    /** Les écritures arrivées au serveur par ce service. */
    ecritures,
    /** Un autre appareil écrit ; aucun appareil branché ici ne l'a encore vu. */
    ecrireDepuisUnAutreAppareil: depuisAutreAppareil,
    /** Un autre appareil écrira entre la lecture et l'écriture de la prochaine transaction. */
    entreLectureEtEcriture: (modification) => intercalees.push(modification),
    /** La prochaine transaction rend cet échec : { erreur: 'reseau' | 'echec', cause?, message }. */
    echouerProchaineTransaction: (echec) => echecs.push(echec),
    /** Le prochain commit aboutit, mais sa réponse se perd : la fonction est rejouée. */
    perdreLaProchaineReponse: () => {
      reponsePerdue = true
    },
    /** Envoie la version du serveur aux appareils (une mise à jour qui arrive). */
    diffuser,
    /** Livre aux appareils une version quelconque (ex. lue avant un commit, livrée après). */
    livrer,
    /** Remplace la version du serveur telle quelle. */
    remplacerLeDocument: (doc) => {
      serveur = copier(doc)
      version++
    },
    retenirLaSynchro: () => {
      synchroRetenue = true
    },
    relacherLaSynchro: () => {
      synchroRetenue = false
      diffuser()
    },
    /** Latence : les réponses du serveur attendent `repondre()`. */
    retenirLesReponses: () => {
      let ouvrir
      const promesse = new Promise((r) => (ouvrir = r))
      porte = { promesse, ouvrir }
    },
    repondre: () => {
      porte?.ouvrir()
      porte = null
    },
    /** Le prochain commit aboutit, mais l'appareil ne reçoit qu'une erreur réseau. */
    perdreLaReponseApresCommit: () => {
      erreurApresCommit = true
    },
    /** La prochaine transaction ne répond pas, jusqu'à `relacherLesTransactions()`. */
    retenirLaProchaineTransaction: () => {
      aRetenir++
    },
    /** Les transactions retenues aboutissent maintenant, sur la version du serveur d'aujourd'hui. */
    relacherLesTransactions: relacher,
    /** Combien de transactions attendent encore une réponse. */
    transactionsEnVol: () => retenues.length,
    /** Un réseau présent qui ne répond pas : transactions sans réponse jusqu'à son retour. */
    rendreLeReseauMuet: () => {
      muet = true
    },
    mettreHorsLigne: () => {
      enLigne = false
    },
    // Le réseau revient : le cache part, puis les transactions sans réponse
    // aboutissent (rendre la main avant de vérifier : elles sont asynchrones).
    remettreEnLigne: () => {
      enLigne = true
      const etaitMuet = muet
      muet = false
      for (const e of cache.splice(0)) {
        appliquer(e.partiel)
        ecritures.push({ type: 'fusion', partiel: e.partiel })
        e.resoudre()
      }
      diffuser()
      if (etaitMuet) relacher()
    },
  }

  return { service, ...pilotage }
}
