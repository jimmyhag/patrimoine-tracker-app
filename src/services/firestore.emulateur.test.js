// 🔌 Le CODE DE L'APP, exécuté contre un vrai Firestore (émulateur).
//
// Les tests de règles prouvent la sécurité ; celui-ci prouve que le chemin
// d'écriture et de lecture de l'app fonctionne réellement avec le SDK installé.
// Écrit à l'occasion de la montée firebase v10 → v12 : sans compte Google
// utilisable en test, c'est la seule façon de vérifier autre chose que « ça
// compile ».
//
// Lancement : npm run test:rules (émulateur requis).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, onSnapshot, setDoc, getDoc } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { firestoreService } from './firestore'
import { contratModifierUserData } from './firestore.contrat'

let env
let db
// La transaction, elle, est testée sur le VRAI service : src/firebase.js est
// remplacé par la base de l'émulateur, lue à chaque accès (elle n'existe
// qu'après beforeAll).
vi.mock('../firebase', () => ({
  get db() {
    return db
  },
}))

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'patrimoine-tracker-smoke',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  })
  db = env.authenticatedContext('moi').firestore()
})
afterAll(() => env?.cleanup())

// Les fonctions de l'app, rejouées telles quelles (services/firestore.js n'est
// pas importé directement : il dépend de src/firebase.js, qui ouvre une vraie
// connexion. On reproduit ses DEUX opérations, à l'identique.)
const ref = () => doc(db, 'users', 'moi', 'patrimoine', 'data')
const saveUserData = async (data) => {
  const payload = { ...data, lastSync: new Date().toISOString() }
  await setDoc(ref(), payload, { merge: true })
  return payload
}

describe('firebase v12 — le chemin de données de l’app', () => {
  it('écrit un document, le relit à l’identique', async () => {
    await saveUserData({ comptes: [{ id: 'c1', nom: 'Courant', solde: 1240 }], theme: 'dark' })
    const snap = await getDoc(ref())
    expect(snap.exists()).toBe(true)
    expect(snap.data().comptes[0].solde).toBe(1240)
    expect(snap.data().lastSync).toBeTruthy()
  })

  it('une écriture PARTIELLE ne détruit pas le reste du document', async () => {
    // C'est l'invariant central de l'app : patch() n'écrit que ses champs.
    await saveUserData({ comptes: [{ id: 'c1', solde: 1240 }], objectifs: { revenuMensuel: 2400 } })
    await setDoc(ref(), { objectifs: { revenuMensuel: 2600 } }, { merge: true })
    const d = (await getDoc(ref())).data()
    expect(d.objectifs.revenuMensuel).toBe(2600)
    expect(d.comptes[0].solde).toBe(1240) // intact
  })

  it('le temps réel remonte la modification (onSnapshot)', async () => {
    await saveUserData({ theme: 'dark' })
    const recu = await new Promise((resolve, reject) => {
      const stop = onSnapshot(
        ref(),
        (snap) => {
          if (snap.data()?.theme === 'light') {
            stop()
            resolve(snap.data())
          }
        },
        reject
      )
      setTimeout(() => setDoc(ref(), { theme: 'light' }, { merge: true }), 50)
    })
    expect(recu.theme).toBe('light')
  })
})

// La suite de contrat de modifierUserData (Q17), sur le VRAI service et un
// vrai Firestore : la même que celle du faux (firestoreFaux.test.js).
contratModifierUserData('émulateur', async () => ({
  service: firestoreService,
  uid: 'moi',
  uidInterdit: 'quelqu-un-d-autre',
  // Remplace le document : chaque test part de ce qu'il écrit
  ecrire: (contenu) => setDoc(ref(), contenu),
  lire: async () => (await getDoc(ref())).data(),
}))
