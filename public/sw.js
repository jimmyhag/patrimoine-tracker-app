// Service worker : ce qui permet à l'app installée de s'ouvrir sans réseau.
//
// ⚠️ CE FICHIER DOIT CHANGER À CHAQUE BUILD. C'est la leçon d'un vrai bogue :
// il est resté identique à l'octet près pendant 59 déploiements, et un
// navigateur décide qu'un service worker est « nouveau » en comparant
// exactement ça. Aucune mise à jour n'a donc jamais été détectée : l'étape
// d'installation ne s'est plus rejouée, et le cache posé au tout premier
// lancement est resté maître. Sur le téléphone, l'app installée rouvrait hors
// ligne sur une version vieille de plusieurs semaines — « il repart de zéro
// mais avec un affichage d'avant ».
//
// Les deux marqueurs ci-dessous sont remplacés au build (voir vite.config.js) :
// la version rend le fichier différent à chaque déploiement, la liste des
// fichiers permet de tout mettre en cache d'un coup plutôt qu'au fil des
// visites. Sans elle, une page jamais ouverte n'existait pas hors ligne.
const VERSION = '__VERSION__'
const CACHE = `patrimoine-${VERSION}`
const FICHIERS = __ASSETS__

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) =>
      // addAll échoue en bloc si UN fichier manque : on tolère les absents
      // plutôt que de se retrouver sans cache du tout.
      Promise.all(FICHIERS.map((f) => c.add(f).catch(() => null)))
    )
  )
  // La nouvelle version prend la main sans attendre la fermeture de l'ancienne.
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

// Le dernier filet : une page minimale, servie quand l'app n'est ni joignable
// ni en cache. Elle ne remplace pas l'app — elle évite l'écran blanc et dit
// quoi faire.
function pageDeSecours() {
  return new Response(
    `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Patrimoine — hors connexion</title>
<style>
 body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;
 background:#0a0a0a;color:#fff;font-family:-apple-system,system-ui,sans-serif;text-align:center;padding:24px}
 p{color:#a1a1aa;font-size:15px;line-height:1.5;max-width:22rem}
 button{margin-top:20px;padding:12px 22px;border:0;border-radius:14px;background:#2563eb;color:#fff;font:inherit;font-weight:600}
</style></head><body>
<div style="font-size:44px">💎</div>
<h1 style="font-size:20px;margin:12px 0 4px">Hors connexion</h1>
<p>L'app n'a pas encore été enregistrée sur cet appareil. Reconnecte-toi au réseau et ouvre-la une fois : ensuite elle s'ouvrira sans internet, avec tes données.</p>
<button onclick="location.reload()">Réessayer</button>
</body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 200 }
  )
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return

  // Navigations : réseau d'abord (pour ne jamais servir une page périmée quand
  // le réseau est là), cache en secours.
  //
  // ⚠️ CE BLOC DOIT TOUJOURS RENDRE UNE RÉPONSE. La version précédente
  // s'appuyait sur `caches.match('/')` sans filet : quand la page n'était pas
  // dans le cache, la promesse valait `undefined`, et répondre `undefined` à
  // une navigation donne un ÉCRAN BLANC. C'est la pire panne possible — rien à
  // lire, rien à comprendre, rien à faire. On termine donc toujours par une
  // page écrite en dur, qui dit au moins ce qui se passe.
  if (e.request.mode === 'navigate') {
    e.respondWith(
      (async () => {
        try {
          const res = await fetch(e.request)
          const copie = res.clone()
          caches.open(CACHE).then((c) => c.put('/', copie))
          return res
        } catch {
          // On cherche large : le cache courant, puis TOUS les caches (une
          // version précédente vaut mieux que rien), sous les deux clés
          // possibles selon la façon dont la page a été mise en cache.
          const c = await caches.open(CACHE)
          const secours =
            (await c.match('/')) ||
            (await c.match('/index.html')) ||
            (await caches.match('/')) ||
            (await caches.match('/index.html'))
          return secours || pageDeSecours()
        }
      })()
    )
    return
  }

  // Fichiers de build (nom haché : un contenu = un nom) → cache d'abord.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      (async () => {
        const hit = await caches.match(e.request)
        if (hit) return hit
        try {
          const res = await fetch(e.request)
          const copie = res.clone()
          caches.open(CACHE).then((c) => c.put(e.request, copie))
          return res
        } catch {
          // Un morceau de l'app manque et le réseau est coupé : on le dit au
          // navigateur proprement plutôt que de laisser une promesse vide.
          return new Response('', { status: 504, statusText: 'hors connexion' })
        }
      })()
    )
    return
  }

  // Données publiées avec le site (cours, annuaire des titres) : réseau d'abord,
  // dernière version connue en secours. Sans ça, hors ligne, aucun cours ne
  // s'affichait — et la recherche de titres ne trouvait rien.
  if (url.pathname === '/cours.json' || url.pathname === '/recherche.json' || url.pathname === '/cours-historique.json') {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copie = res.clone()
          caches.open(CACHE).then((c) => c.put(e.request, copie))
          return res
        })
        .catch(async () => (await caches.match(e.request)) || new Response('null', { headers: { 'Content-Type': 'application/json' } }))
    )
    return
  }

  // Le reste de la coquille (manifeste, icône)
  if (['/manifest.json', '/icon.svg'].includes(url.pathname)) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)))
  }
})
