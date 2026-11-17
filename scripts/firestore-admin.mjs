// 🔑 Accès administrateur à Firestore depuis un script (CI ou poste local).
//
// Partagé par scripts/rapports.mjs et scripts/utilisateurs.mjs. Les règles de
// sécurité ne s'appliquent PAS ici : un compte de service passe outre. C'est
// justement pourquoi ces scripts ne lisent que ce qu'ils annoncent lire, et
// jamais le contenu financier d'un utilisateur.
//
// Identification : FIREBASE_SERVICE_ACCOUNT (le JSON, comme dans le CI) ou
// GOOGLE_APPLICATION_CREDENTIALS (le chemin du fichier).
import { createSign } from 'node:crypto'
import { readFileSync } from 'node:fs'

const PROJET = 'patrimoine-tracker-app'
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents`

function compteDeService() {
  const brut = process.env.FIREBASE_SERVICE_ACCOUNT
  if (brut) return JSON.parse(brut)
  const chemin = process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (chemin) return JSON.parse(readFileSync(chemin, 'utf8'))
  throw new Error(
    'Aucune clé : renseigne FIREBASE_SERVICE_ACCOUNT (le JSON du compte de service) ou GOOGLE_APPLICATION_CREDENTIALS (son chemin).'
  )
}

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url')

/** Jeton OAuth2 obtenu en signant un JWT avec la clé du compte de service. */
export async function jeton() {
  const sa = compteDeService()
  const maintenant = Math.floor(Date.now() / 1000)
  const entete = b64({ alg: 'RS256', typ: 'JWT' })
  const corps = b64({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: maintenant,
    exp: maintenant + 3600,
  })
  const sign = createSign('RSA-SHA256')
  sign.update(`${entete}.${corps}`)
  const jwt = `${entete}.${corps}.${sign.sign(sa.private_key, 'base64url')}`

  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  })
  if (!r.ok) throw new Error(`Jeton refusé (${r.status}) : ${await r.text()}`)
  return (await r.json()).access_token
}

const REFUS =
  "403 : le compte de service n'a pas accès aux données Firestore. Ajoute-lui le rôle « Utilisateur Cloud Datastore » (roles/datastore.user) dans la console Google Cloud."

async function requete(token, url, options = {}) {
  const r = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}`, ...options.headers } })
  if (r.status === 403) throw new Error(REFUS)
  if (!r.ok) throw new Error(`Firestore a répondu ${r.status} : ${await r.text()}`)
  return r.status === 204 ? null : r.json()
}

/**
 * Liste une collection, page par page.
 * @param champs masque de champs à ramener — n'en demander AUCUN de plus que
 *   nécessaire est la seule vraie garantie de ne pas lire ce qu'on ne doit pas.
 * @param manquants inclut les documents « fantômes » : un parent implicite
 *   (users/{uid}) existe sans avoir jamais été écrit, seulement parce qu'il a
 *   des sous-collections. Sans ça, la liste des comptes revient vide.
 */
export async function lister(token, chemin, { champs = null, manquants = false, taille = 300 } = {}) {
  const docs = []
  let page = null
  do {
    const url = new URL(`${BASE}/${chemin}`)
    url.searchParams.set('pageSize', String(taille))
    if (manquants) url.searchParams.set('showMissing', 'true')
    for (const c of champs || []) url.searchParams.append('mask.fieldPaths', c)
    if (page) url.searchParams.set('pageToken', page)
    const data = await requete(token, url)
    docs.push(...(data.documents || []))
    page = data.nextPageToken
  } while (page)
  return docs
}

export async function supprimer(token, nom) {
  await requete(token, `https://firestore.googleapis.com/v1/${nom}`, { method: 'DELETE' })
}

/** Firestore REST type chaque champ ({stringValue}, {integerValue}…). */
export const valeur = (champ) => {
  if (!champ) return null
  if ('stringValue' in champ) return champ.stringValue
  if ('integerValue' in champ) return Number(champ.integerValue)
  if ('booleanValue' in champ) return champ.booleanValue
  if ('timestampValue' in champ) return champ.timestampValue
  return null
}
