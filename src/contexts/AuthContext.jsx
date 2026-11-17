// Contexte d'authentification Google (Firebase Auth)
//
// ⚠️ HORS LIGNE, FIREBASE DIT « PERSONNE ». Au démarrage à froid sans réseau,
// la bibliothèque ne se contente pas de relire la session enregistrée : elle
// revalide le jeton, qui vit une heure. La revalidation échoue, et
// onAuthStateChanged annonce `null`. L'app installée, tuée depuis les récents
// puis rouverte en avion, retombait donc sur son écran de connexion — comme un
// téléphone neuf, alors que la session ET les données sont sur l'appareil.
//
// On rouvre donc sur le dernier compte connu quand DEUX conditions sont
// réunies : on est certainement hors ligne, et cet appareil a un miroir des
// données de ce compte. La session ainsi rouverte est marquée `enCache` et
// reste en LECTURE SEULE (voir DataContext) : personne n'a vérifié cette
// identité, et une écriture serait rejetée à la synchro — donc perdue en
// silence. Dès que le réseau revient, Firebase tranche et reprend la main.
import { createContext, useContext, useEffect, useState } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import { auth, googleProvider } from '../firebase'
import { DEMO_USER, isDemoMode } from '../utils/demoData'
import { dernierUid, effacerMiroir, lireMiroir, oublierDernierUid, retenirDernierUid, viderFile } from '../utils/miroirLocal'
import { useEnLigne } from '../hooks/useEnLigne'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const enLigne = useEnLigne()

  useEffect(() => {
    // Mode démo local (dev) : faux utilisateur, aucun appel Firebase
    if (isDemoMode()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mode démo : utilisateur fictif posé au montage, aucun appel Firebase
      setUser(DEMO_USER)
      setLoading(false)
      return
    }
    return onAuthStateChanged(auth, (u) => {
      if (u) {
        retenirDernierUid(u.uid)
        setUser(u)
        setLoading(false)
        return
      }
      // Firebase dit « personne ». Hors ligne, ça ne veut pas dire déconnecté :
      // ça veut dire « je n'ai pas pu vérifier ». Si cet appareil garde les
      // données d'un compte, on rouvre dessus, en lecture seule.
      const uid = dernierUid()
      if (!navigator.onLine && uid && lireMiroir(uid)) {
        setUser({ uid, enCache: true })
      } else {
        setUser(null)
      }
      setLoading(false)
    })
  }, [])

  // Le réseau revient : Firebase peut enfin trancher. On lui rend la main
  // plutôt que de rester indéfiniment sur une session non vérifiée.
  useEffect(() => {
    if (!enLigne || !user?.enCache) return
    if (auth.currentUser) {
      retenirDernierUid(auth.currentUser.uid)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- session en cache revalidée dès le retour en ligne
      setUser(auth.currentUser)
    } else {
      auth.authStateReady?.().then(() => setUser(auth.currentUser || null))
    }
  }, [enLigne, user])

  const login = () => (isDemoMode() ? null : signInWithPopup(auth, googleProvider))
  const logout = () => {
    if (isDemoMode()) return null
    // Le dernier état connu s'en va avec la session : sur un téléphone
    // partagé, la personne suivante ne doit rien apercevoir. La file des
    // modifications en attente aussi : rien ne sera rejoué (M6).
    const uid = auth.currentUser?.uid || dernierUid()
    if (uid) {
      effacerMiroir(uid)
      viderFile(uid)
    }
    oublierDernierUid()
    return signOut(auth)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
