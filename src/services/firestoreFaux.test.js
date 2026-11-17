// Le faux service Firestore tient le même contrat que le vrai (Q17).
import { contratModifierUserData } from './firestore.contrat'
import { creerFirestoreFaux } from './firestoreFaux'

contratModifierUserData('faux', async () => {
  const faux = creerFirestoreFaux(null, { uid: 'moi' })
  return {
    service: faux.service,
    uid: 'moi',
    uidInterdit: 'quelqu-un-d-autre',
    // Remplace le document, comme le setDoc de l'émulateur
    ecrire: async (doc) => faux.remplacerLeDocument(doc),
    lire: async () => faux.document(),
  }
})
