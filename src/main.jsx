import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// PWA : enregistrement du service worker (production uniquement)
//
// On demande explicitement une vérification de mise à jour à chaque ouverture.
// Les navigateurs le font d'eux-mêmes, mais avec leurs propres règles de
// fréquence — et on revient d'un bogue où l'app installée est restée figée sur
// une version vieille de plusieurs semaines. Sur un suivi de patrimoine, mieux
// vaut un aller-retour réseau de plus qu'un chiffre calculé par du vieux code.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {})
  })
}
