// 📶 L'app sait-elle qu'elle est hors connexion ?
//
// Elle ne le savait nulle part — d'où un écran de connexion qui proposait un
// bouton Google mort en avion, et des cours affichés sans dire qu'ils dataient.
//
// ⚠️ `navigator.onLine` répond à une question plus étroite qu'il n'y paraît :
// « y a-t-il une interface réseau active ? ». Un wifi d'hôtel sans internet le
// laisse à `true`. Il est donc fiable dans un sens seulement : quand il dit
// FAUX, on est vraiment coupé. C'est ce sens-là qu'on utilise ici — annoncer
// une coupure certaine, jamais promettre une connexion.
import { useEffect, useState } from 'react'

const lire = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false)

export function useEnLigne() {
  const [enLigne, setEnLigne] = useState(lire)

  useEffect(() => {
    const maj = () => setEnLigne(lire())
    window.addEventListener('online', maj)
    window.addEventListener('offline', maj)
    // L'événement peut avoir été manqué entre le premier rendu et l'effet
    maj()
    return () => {
      window.removeEventListener('online', maj)
      window.removeEventListener('offline', maj)
    }
  }, [])

  return enLigne
}
