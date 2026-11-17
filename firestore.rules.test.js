// 🔒 LA question de sécurité de l'app : quelqu'un d'autre peut-il lire mes
// données ? Elle ne se répond pas par la relecture des règles — elle se prouve
// en les exécutant contre le moteur Firestore réel (émulateur).
//
// Lancement : npm run test:rules (démarre l'émulateur, exécute, l'arrête).
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import { addDoc, doc, getDoc, setDoc, deleteDoc, collection, getDocs, serverTimestamp } from 'firebase/firestore'
import { readFileSync } from 'node:fs'

let env

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'patrimoine-tracker-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})
afterAll(() => env?.cleanup())
beforeEach(() => env.clearFirestore())

const docPath = (uid) => `users/${uid}/patrimoine/data`

describe('règles Firestore — chacun chez soi', () => {
  it('je peux lire et écrire MON document', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertSucceeds(setDoc(doc(moi, docPath('moi')), { comptes: [{ solde: 1000 }] }))
    await assertSucceeds(getDoc(doc(moi, docPath('moi'))))
  })

  it('je ne peux PAS lire le document de quelqu’un d’autre', async () => {
    // Le document de l'autre existe vraiment : on écrit en contournant les
    // règles, sinon on testerait juste l'absence de données.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), docPath('voisin')), { comptes: [{ solde: 999999 }] })
    })
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(getDoc(doc(moi, docPath('voisin'))))
  })

  it('je ne peux PAS écrire chez quelqu’un d’autre, ni le supprimer', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(setDoc(doc(moi, docPath('voisin')), { comptes: [] }))
    await assertFails(deleteDoc(doc(moi, docPath('voisin'))))
  })

  it('je ne peux pas lister les documents des autres', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(getDocs(collection(moi, 'users/voisin/patrimoine')))
  })

  it('sans être connecté, rien n’est lisible ni modifiable', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), docPath('moi')), { comptes: [] })
    })
    const anonyme = env.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(anonyme, docPath('moi'))))
    await assertFails(setDoc(doc(anonyme, docPath('moi')), { comptes: [] }))
  })

  it('tout ce qui est hors de users/{uid} est interdit, même connecté', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(getDoc(doc(moi, 'config/global')))
    await assertFails(setDoc(doc(moi, 'config/global'), { x: 1 }))
    await assertFails(setDoc(doc(moi, 'users/voisin'), { x: 1 }))
  })

  it('mon propre document parent users/{moi} m’appartient aussi', async () => {
    // Le joker récursif {document=**} couvre ZÉRO segment ou plus : `users/moi`
    // lui-même entre donc dans la règle. C'est voulu — ce document est le mien.
    // (Vérifié contre l'émulateur : ma première version de ce test l'avait
    // supposé interdit, à tort.)
    const moi = env.authenticatedContext('moi').firestore()
    await assertSucceeds(setDoc(doc(moi, 'users/moi'), { x: 1 }))
  })

  it('un uid qui ressemble au mien ne suffit pas', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), docPath('moi2')), { comptes: [] })
    })
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(getDoc(doc(moi, docPath('moi2'))))
  })

  it('toute la sous-arborescence de mon espace m’appartient', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertSucceeds(setDoc(doc(moi, 'users/moi/patrimoine/data/quoi/que/ce/soit'), { x: 1 }))
  })
})

// 📮 La boîte aux lettres des rapports d'échec. Elle contient de la géométrie
// anonymisée, mais elle reste une collection PARTAGÉE : la seule chose qui
// empêche un utilisateur d'y lire les dépôts des autres, ce sont ces règles.
describe('règles Firestore — les rapports se déposent, ne se relisent pas', () => {
  const rapport = (uid) => ({
    uid,
    source: 'releve',
    app: 'abc1234',
    cree: serverTimestamp(),
    octets: 42,
    tronque: false,
    json: '{"version":2,"items":[]}',
  })

  it('je peux déposer un rapport', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertSucceeds(addDoc(collection(moi, 'rapports'), rapport('moi')))
  })

  it('je ne peux PAS relire les rapports — ni les miens, ni ceux des autres', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'rapports/r1'), { uid: 'voisin', json: '{}' })
    })
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(getDoc(doc(moi, 'rapports/r1')))
    await assertFails(getDocs(collection(moi, 'rapports')))
  })

  it('je ne peux ni modifier ni supprimer un rapport déposé', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'rapports/r1'), { uid: 'moi', json: '{}' })
    })
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(setDoc(doc(moi, 'rapports/r1'), { uid: 'moi', json: '{}' }))
    await assertFails(deleteDoc(doc(moi, 'rapports/r1')))
  })

  it('je ne peux pas déposer sous le nom de quelqu’un d’autre', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(addDoc(collection(moi, 'rapports'), rapport('voisin')))
  })

  it('sans être connecté, on ne dépose rien', async () => {
    const anonyme = env.unauthenticatedContext().firestore()
    await assertFails(addDoc(collection(anonyme, 'rapports'), rapport('moi')))
  })

  it('un champ imprévu fait refuser le dépôt', async () => {
    // La boîte est à sens unique : sans cette clause, elle deviendrait un
    // espace de stockage gratuit pour n'importe quoi.
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(addDoc(collection(moi, 'rapports'), { ...rapport('moi'), releve: 'le PDF entier' }))
  })

  it('un rapport démesuré est refusé', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(addDoc(collection(moi, 'rapports'), { ...rapport('moi'), json: 'x'.repeat(900_001) }))
  })

  it('la date de dépôt ne peut pas être antidatée', async () => {
    const moi = env.authenticatedContext('moi').firestore()
    await assertFails(addDoc(collection(moi, 'rapports'), { ...rapport('moi'), cree: '2020-01-01' }))
  })
})
