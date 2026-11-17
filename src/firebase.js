// Init Firebase — projet existant patrimoine-tracker-app (NE PAS modifier le projet)
import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyAKZRPr9ehgg0lrrObbRhv0qvceiNATYss',
  authDomain: 'patrimoine-tracker-app.firebaseapp.com',
  projectId: 'patrimoine-tracker-app',
  storageBucket: 'patrimoine-tracker-app.firebasestorage.app',
  messagingSenderId: '944379285069',
  appId: '1:944379285069:web:edf1641e77732ab0f7d604',
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
// Cache local persistant (IndexedDB) : l'app reste consultable hors-ligne,
// les écritures faites sans réseau se synchronisent au retour de connexion.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})
export const googleProvider = new GoogleAuthProvider()
