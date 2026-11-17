import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'node:fs'

// 🔁 Le service worker doit DIFFÉRER à chaque build.
//
// Un navigateur décide qu'un service worker est « nouveau » en comparant le
// fichier octet par octet. Le nôtre est resté identique pendant 59
// déploiements : aucune mise à jour n'a jamais été détectée, l'installation ne
// s'est plus rejouée, et le cache du tout premier lancement est resté maître —
// l'app installée rouvrait hors ligne sur une version vieille de plusieurs
// semaines.
//
// Ce greffon écrit donc dist/sw.js avec la version du build ET la liste réelle
// des fichiers produits. La liste sert à tout mettre en cache dès
// l'installation : avant, un fichier n'entrait dans le cache qu'une fois
// visité, donc une page jamais ouverte n'existait pas hors ligne.
function serviceWorkerVersionne() {
  // Une variable de fermeture, pas `this` : dans un greffon Rollup, `this` est
  // le contexte du hook et ne se partage pas de l'un à l'autre.
  let fichiersBuild = []
  return {
    name: 'sw-versionne',
    apply: 'build',
    closeBundle() {
      const version = process.env.VITE_APP_VERSION || String(Date.now())
      const modele = readFileSync('public/sw.js', 'utf8')
      // Les fichiers à précharger : la coquille + tout ce que Vite a produit.
      const fichiers = ['/', '/manifest.json', '/icon.svg', ...fichiersBuild]
      writeFileSync(
        'dist/sw.js',
        modele
          .replace('__VERSION__', version)
          .replace('__ASSETS__', JSON.stringify([...new Set(fichiers)]))
      )
      console.warn(`sw.js écrit — version ${version}, ${fichiers.length} fichiers préchargés`)
    },
    generateBundle(_options, bundle) {
      // Les fichiers de code et de style, pas les cartes de source : elles
      // pèsent des mégaoctets et ne servent qu'au débogage.
      fichiersBuild = Object.keys(bundle)
        // .mjs compris : le lecteur de PDF est livré sous cette extension, et
        // l'oublier le rendait introuvable hors ligne.
        .filter((f) => /\.(js|mjs|css)$/.test(f))
        .map((f) => '/' + f)
    },
  }
}

export default defineConfig({
  plugins: [react(), serviceWorkerVersionne()],
  test: {
    // Les tests de règles exigent l'émulateur Firestore (donc Java) : ils ont
    // leur propre commande, `npm run test:rules`. `npm test` doit rester
    // instantané et fonctionner hors ligne.
    exclude: ['**/node_modules/**', 'firestore.rules.test.js', '**/*.emulateur.test.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text'],
      // La cible du cahier des charges porte sur la logique MÉTIER. Les
      // composants React n'ont pas de tests : les inclure ferait passer un
      // chiffre honnête pour un mauvais chiffre.
      include: ['src/utils/**/*.js', 'src/services/prices.js'],
      exclude: ['**/*.test.js', 'src/utils/demoData.js'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        // Gros vendors dans leurs propres chunks : meilleur cache navigateur
        // (une modif de l'app ne re-télécharge ni Firebase ni Recharts)
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          recharts: ['recharts'],
        },
      },
    },
  },
})
