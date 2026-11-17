// Source de vérité : le document Firestore unique de l'utilisateur, en temps réel.
//
// Écrire (docs/specs/synchro-multi-appareils.md, « Modèle final ») :
//   • `modifier(nom, args)` : toute modification d'une LISTE est une opération
//     nommée (utils/operations.js). Elle entre dans la file de l'appareil,
//     enregistrée à côté du miroir, puis part en transaction sur la version à
//     jour du serveur — et seulement ainsi (M2). Confirmée, elle quitte la
//     file ; refusée, elle la quitte avec un message (M4) ; sans réseau ou
//     sans réponse, elle y reste et sera rejouée dans l'ordre (M3).
//   • `patch(partiel)` : les champs simples, en fusion.
//   • `save(document)` : le remplacement total (import, remise à zéro).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { firestoreService } from '../services/firestore'
import { DEMO_DATA, isDemoEmpty, isDemoMode } from '../utils/demoData'
import { contientUneListe, fusionnerPartiel, withDefaults } from '../utils/documentUtilisateur'
import { currentMonthKey, uuid } from '../utils/format'
import { ecrireFile, ecrireMiroir, lireFile, lireMiroir, viderFile } from '../utils/miroirLocal'
import { appliquerOperationUnique, estOperation, inscrireOperations } from '../utils/operations'
import { useAuth } from './AuthContext'
import { useToast } from './ToastContext'

const DataContext = createContext(null)

// M3 : une transaction sans réponse au bout de ce délai est laissée à son
// sort (si elle aboutit quand même, la rejouer ne double rien, Q10) et
// l'opération est retentée plus tard ; entre deux essais, une pause qui
// s'allonge. Le retour du réseau (`online`) réveille la file aussitôt.
const DELAI_SANS_REPONSE_MS = 10_000
// M9 : après tant de délais sans réponse de suite, la transaction en vol est
// oubliée et une nouvelle part — sans danger grâce au registre (M8, M14).
const DELAIS_AVANT_RELANCE = 3
const PAUSE_MIN_MS = 500
const PAUSE_MAX_MS = 60_000
// M5 : une opération confirmée reste appliquée à l'écran jusqu'à la première
// version reçue qui ne vient pas du cache, 30 s au plus.
const DELAI_AFFICHAGE_MS = 30_000

// Q21, Q26 : ce que l'écran dit d'un échec, selon son type — jamais le
// message brut du SDK, qui part dans la console.
const CAUSES = {
  refus: "le serveur l'a refusée (reconnecte-toi, puis réessaie)",
  conflit: 'trop de modifications en même temps sur tes appareils, réessaie',
  interne: "erreur interne de l'app",
}
const messageEchec = (cause) => `Ta modification n'a pas été enregistrée : ${CAUSES[cause] || CAUSES.interne}`

// L'écriture d'une opération, une seule fois (M8 : registre
// `operationsAppliquees`), avec ce que la transaction sait du moment où elle
// s'exécute — le mois en cours (M11).
const ecritureDe = (operation) => (d) => appliquerOperationUnique(d, operation, { moisCourant: currentMonthKey() })

// L'opération appliquée à `doc`, pour l'affichage seulement. Une opération
// qui lève est ignorée ici : sa transaction échouera, et l'écran le dira.
function appliquer(doc, operation) {
  if (!doc) return doc
  try {
    const partiel = ecritureDe(operation)(doc)
    return partiel ? fusionnerPartiel(doc, partiel) : doc
  } catch {
    return doc // voir ci-dessus
  }
}

// `service` : le service Firestore (services/firestore.js par défaut). Les
// tests injectent le faux (services/firestoreFaux.js), au même contrat.
export function DataProvider({ children, service = firestoreService }) {
  const { user } = useAuth()
  const toast = useToast()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  // `base` : la dernière version reçue de Firestore (serveur ou cache), ou le
  // miroir, ou la démo, plus ce que patch et save y ont écrit. Jamais une
  // opération : celles-ci ne s'écrivent que par transaction (M2).
  // `file` : les opérations pas encore confirmées, dans l'ordre (M3).
  // `confirmees` : celles qui viennent de l'être, encore montrées tant
  // qu'aucune version hors cache n'est arrivée (M5). Affichage seulement.
  const base = useRef(null)
  const file = useRef([])
  const confirmees = useRef([])
  // L'utilisateur dont la file tourne. Une réponse qui revient pour un
  // autre (déconnexion, changement de compte) n'écrit plus rien (M6).
  const uidActif = useRef(null)
  const coureur = useRef({ enCours: false, arret: false, reveil: null })
  // M9 : la transaction en vol de chaque opération (par identifiant). Un
  // réveil attend celle-ci au lieu d'en lancer une seconde.
  const enVol = useRef(new Map())
  // Les opérations abandonnées par une déconnexion (M6) ou une remise à zéro
  // (M7) : si leur transaction, déjà partie, s'exécute encore (Firestore
  // relit et rejoue la fonction), elle n'écrit plus rien.
  const annulees = useRef(new Set())

  // L'écran : la base, puis les opérations confirmées et en file, dans l'ordre (M5)
  const afficher = useCallback(() => {
    const maintenant = Date.now()
    confirmees.current = confirmees.current.filter((c) => maintenant - c.depuis <= DELAI_AFFICHAGE_MS)
    let doc = base.current
    for (const { operation } of confirmees.current) doc = appliquer(doc, operation)
    for (const operation of file.current) doc = appliquer(doc, operation)
    setData(doc)
  }, [])

  // La base change : le miroir la suit (jamais pour un autre utilisateur que
  // celui en cours, ni après une déconnexion).
  const poserBase = useCallback(
    (doc, uid) => {
      base.current = doc
      if (uid && uid === uidActif.current) ecrireMiroir(uid, doc)
      afficher()
    },
    [afficher]
  )

  // Réveille la boucle de la file (retour du réseau, arrêt).
  const reveiller = useCallback(() => {
    const r = coureur.current
    r.reveil?.()
    r.reveil = null
  }, [])

  // La première de : la promesse, le délai, un réveil. Une seule boucle
  // attend à la fois, donc un seul réveil.
  const course = useCallback((promesse, ms) => {
    const r = coureur.current
    let minuterie
    let reveil
    const candidats = [
      new Promise((ok) => {
        minuterie = setTimeout(() => ok({ sansReponse: true }), ms)
      }),
      new Promise((ok) => {
        reveil = () => ok({ reveil: true })
        r.reveil = reveil
      }),
    ]
    if (promesse) candidats.push(promesse)
    return Promise.race(candidats).finally(() => {
      clearTimeout(minuterie)
      if (r.reveil === reveil) r.reveil = null
    })
  }, [])

  // La file part, dans l'ordre, une opération à la fois (M3, M4).
  const traiterFile = useCallback(
    async (uid) => {
      const r = coureur.current
      if (r.enCours || !uid) return
      r.enCours = true
      let essais = 0
      let delais = 0 // délais sans réponse de suite, pour l'opération en tête
      try {
        while (!r.arret && uidActif.current === uid && file.current.length) {
          const operation = file.current[0]
          if (!enVol.current.has(operation.id)) {
            const ecriture = ecritureDe(operation)
            enVol.current.set(
              operation.id,
              service.modifierUserData(uid, (d) => (annulees.current.has(operation.id) ? null : ecriture(d)))
            )
          }
          const issue = await course(enVol.current.get(operation.id), DELAI_SANS_REPONSE_MS)
          if (r.arret || uidActif.current !== uid) return
          // Réveil ou délai : la même transaction est attendue de nouveau (M9)
          if (issue.reveil) continue
          if (issue.sansReponse) {
            delais++
            if (delais >= DELAIS_AVANT_RELANCE) {
              // La file ne reste jamais bloquée pour la session : une nouvelle
              // transaction partira ; si les deux aboutissent, une seule agit.
              enVol.current.delete(operation.id)
              delais = 0
            }
            await course(null, Math.min(PAUSE_MIN_MS * 2 ** essais, PAUSE_MAX_MS))
            essais++
            continue
          }
          delais = 0
          enVol.current.delete(operation.id)
          // M12 : une contention n'est pas un refus — elle reste en file
          const definitif = issue.ok || (issue.erreur === 'echec' && issue.cause !== 'conflit')
          if (definitif && !file.current.some((o) => o.id === operation.id)) continue // remise à zéro entre-temps
          if (definitif) {
            file.current = file.current.filter((o) => o.id !== operation.id)
            ecrireFile(uid, file.current, { retirees: [operation.id] })
            if (issue.ok) confirmees.current.push({ operation, depuis: Date.now() })
            afficher()
            if (!issue.ok) {
              // M4 : refus définitif — elle quitte la file et l'écran, et on le dit
              console.error('modifier', operation.nom, issue)
              toast(messageEchec(issue.cause), 'error')
            }
            essais = 0
            continue
          }
          // Hors ligne, erreur réseau, contention : elle reste en file, et
          // repart plus tard dans une nouvelle transaction.
          await course(null, Math.min(PAUSE_MIN_MS * 2 ** essais, PAUSE_MAX_MS))
          essais++
        }
      } finally {
        r.enCours = false
      }
    },
    [service, toast, afficher, course]
  )

  useEffect(() => {
    // Mode démo local (dev) : données d'exemple en mémoire, pas de Firestore
    // (?demo=vide : compte neuf, pour tester le parcours nouvel utilisateur)
    if (isDemoMode()) {
      base.current = withDefaults(isDemoEmpty() ? null : DEMO_DATA)
      afficher()
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mode démo : données d'exemple posées au montage, pas de Firestore
      setLoading(false)
      return
    }
    if (!user) {
      // M6 : déconnexion — la file de ce compte est vidée, rien n'est rejoué,
      // et plus rien n'écrit pour lui (ni file ni miroir).
      if (uidActif.current) viderFile(uidActif.current)
      for (const o of file.current) annulees.current.add(o.id)
      uidActif.current = null
      file.current = []
      confirmees.current = []
      reveiller()
      poserBase(null, null)
      setLoading(true)
      return
    }
    if (uidActif.current !== user.uid) {
      uidActif.current = user.uid
      file.current = lireFile(user.uid) // M3 : ce qui attendait à la fermeture
      confirmees.current = []
    }

    // 🪞 Afficher tout de suite le dernier état connu, avant même que Firestore
    // ait répondu. Indispensable hors ligne au démarrage à froid : Firestore ne
    // sert ses données — fût-ce depuis son propre cache — qu'une fois l'identité
    // résolue, et renouveler un jeton expiré demande le réseau. L'écouteur peut
    // alors n'émettre ni donnée ni erreur, et l'app attendre indéfiniment devant
    // un squelette. Voir utils/miroirLocal.js.
    //
    // En ligne, c'est un bonus : l'app s'affiche peuplée immédiatement au lieu
    // de clignoter un instant sur son squelette.
    const miroir = lireMiroir(user.uid)
    if (miroir) {
      base.current = withDefaults(miroir)
      afficher()
      setLoading(false)
    }

    // Session rouverte depuis le cache (hors ligne, identité non revérifiée
    // par Firebase) : on n'ouvre PAS d'écouteur. Il attendrait un jeton qui ne
    // viendra pas, et l'app resterait sur son squelette. La file attend aussi
    // une identité vérifiée.
    if (user.enCache) return

    const uid = user.uid
    const r = coureur.current
    r.arret = false
    // M3 : la file repart à l'ouverture, et dès que le réseau revient
    traiterFile(uid)
    const surRetourDuReseau = () => {
      reveiller()
      traiterFile(uid)
    }
    window.addEventListener('online', surRetourDuReseau)

    const desabonner = service.subscribeUserData(
      uid,
      (raw, { local = false } = {}) => {
        // ⚠️ « Le document n'existe pas » ne veut pas dire « il est vide ».
        //
        // Hors ligne, Firestore peut répondre que le document est absent —
        // simplement parce qu'il ne l'a pas sous la main. Écrire cette réponse
        // telle quelle remplaçait des données réelles par un compte NEUF :
        // « il ouvre l'app sans compte », alors que tout était sur l'appareil.
        //
        // On ne remet donc jamais à zéro sur une absence quand on garde une
        // copie : le miroir tient jusqu'à ce que Firestore ait vraiment
        // quelque chose à dire. Un document réellement vide (compte neuf) sans
        // miroir passe, lui, normalement.
        if (!raw && miroir) {
          setLoading(false)
          return
        }
        // Firestore a parlé : sa version fait autorité, toujours. Une version
        // qui ne vient pas du cache clôt l'affichage des opérations
        // confirmées : elle les contient, ou a défait leur effet depuis (M5).
        if (!local) confirmees.current = []
        poserBase(withDefaults(raw), uid)
        setLoading(false)
      },
      () => {
        // Avec un miroir déjà affiché, une erreur de synchro n'est plus un
        // écran vide — juste des chiffres qui ne bougeront pas.
        toast('Erreur de synchronisation Firestore', 'error')
        setLoading(false)
      }
    )
    return () => {
      desabonner()
      window.removeEventListener('online', surRetourDuReseau)
      // La boucle s'arrête ; la file, elle, reste enregistrée pour la
      // prochaine ouverture.
      r.arret = true
      reveiller()
    }
  }, [user, toast, service, afficher, poserBase, reveiller, traiterFile])

  // 🔒 Une session rouverte depuis le cache n'a été vérifiée par personne.
  // Laisser écrire dessus, c'est laisser Firestore refuser la modification à la
  // synchro — et perdre la saisie sans le dire. Sur des chiffres d'argent,
  // c'est le pire des comportements : on refuse, et on l'annonce.
  const lectureSeule = !!user?.enCache
  const refuser = useCallback(() => {
    toast('Hors connexion : reconnecte-toi au réseau pour modifier tes données', 'error')
  }, [toast])

  // Sauvegarde l'état complet — réservé au remplacement total (import, reset).
  // Pour tout le reste : `modifier` dès qu'une liste est touchée, `patch` pour
  // les champs simples.
  const save = useCallback(
    async (next) => {
      if (!user) return
      if (lectureSeule) return refuser()
      // Le nouveau document remplace tout : rien de confirmé avant lui ne
      // doit s'y greffer à l'écran, et rien d'ancien en file n'y sera
      // rejoué (M7). Son registre est l'union de celui du serveur (dernière
      // version reçue), de celui du document fourni, et des opérations en
      // file ici ET dans la file enregistrée — un autre onglet a pu y mettre
      // les siennes (M13) : ce qui avait déjà été appliqué une fois, ou part
      // encore, n'y écrira rien (M10).
      const uid = user.uid
      const fileAvant = file.current
      const enregistree = lireFile(uid) // relue avant d'être vidée
      const baseAvant = base.current
      const parties = [...new Set([...enregistree, ...fileAvant].map((o) => o.id))]
      for (const id of parties) annulees.current.add(id)
      confirmees.current = []
      file.current = []
      viderFile(uid)
      const registre = inscrireOperations(baseAvant?.operationsAppliquees, next.operationsAppliquees, parties)
      const nouveau = registre.length ? { ...next, operationsAppliquees: registre } : next
      poserBase(nouveau, uid)
      if (isDemoMode()) return // démo : état local uniquement
      try {
        await service.saveUserData(uid, nouveau)
      } catch (e) {
        // M16 : refusé, rien n'est perdu — les transactions en vol ne sont
        // plus arrêtées, la file d'avant est remise (en mémoire et sur
        // l'appareil) et repart, l'écran revient à la version du serveur.
        console.error('save', e)
        if (uidActif.current !== uid) return
        for (const id of parties) annulees.current.delete(id)
        file.current = [...fileAvant, ...file.current.filter((o) => !fileAvant.some((a) => a.id === o.id))]
        ecrireFile(uid, [...enregistree, ...file.current])
        poserBase(baseAvant, uid)
        toast(messageEchec(e?.typeEchec), 'error')
        traiterFile(uid)
      }
    },
    [user, toast, lectureSeule, refuser, service, poserBase, traiterFile]
  )

  // Écrit UNIQUEMENT les champs simples fournis, en setDoc(merge) partiel.
  // Ex. patch({ bourse: { cours: 512 } }) ne touche ni bourse.items ni le reste.
  //
  // 🛑 Jamais de liste : Firestore la remplacerait en entier par celle de cet
  // appareil, et ce qu'un autre appareil vient d'y mettre disparaîtrait sans
  // un mot. Une liste s'écrit par `modifier`. Refus bruyant en développement
  // et en test (l'oubli fait échouer la suite), refus annoncé en production.
  const patch = useCallback(
    (partial) => {
      if (contientUneListe(partial)) {
        const message = 'patch refuse une liste : passer par une opération (modifier)'
        if (import.meta.env.DEV) throw new Error(message)
        console.error(message, Object.keys(partial))
        toast("Modification refusée par l'app : rien n'a été enregistré", 'error')
        return
      }
      if (!user) return
      if (lectureSeule) return refuser()
      poserBase(base.current ? fusionnerPartiel(base.current, partial) : base.current, user.uid)
      if (isDemoMode()) return // démo : état local uniquement
      service.saveUserData(user.uid, partial).catch((e) => {
        console.error('patch', e)
        toast(messageEchec(e?.typeEchec), 'error')
      })
    },
    [user, toast, lectureSeule, refuser, service, poserBase]
  )

  // Une opération nommée (utils/operations.js) et ses arguments sérialisables.
  // Elle s'affiche tout de suite (Q3), entre dans la file enregistrée, puis
  // part en transaction (M1 à M3).
  const modifier = useCallback(
    (nom, args) => {
      if (!estOperation(nom)) throw new Error(`Opération inconnue : ${nom}`)
      if (!user) return
      if (lectureSeule) return refuser()
      const operation = { id: uuid(), nom, args }
      if (isDemoMode()) {
        // démo : état local uniquement
        base.current = appliquer(base.current, operation)
        afficher()
        return
      }
      file.current = [...file.current, operation]
      ecrireFile(user.uid, file.current) // M13 : fusionnée avec ce qu'un autre onglet y a mis
      afficher()
      traiterFile(user.uid)
    },
    [user, lectureSeule, refuser, afficher, traiterFile]
  )

  const value = useMemo(
    () => ({ data, loading, save, patch, modifier, lectureSeule }),
    [data, loading, save, patch, modifier, lectureSeule]
  )

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export const useData = () => useContext(DataContext)
