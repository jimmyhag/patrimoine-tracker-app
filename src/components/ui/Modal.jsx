// Modale plein écran mobile / centrée desktop
import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export default function Modal({ open, title, onClose, children, footer = null }) {
  // Bouton retour (Android / navigateur) : ferme la modale au lieu de quitter
  // la page — le réflexe n°1 sur mobile. Chaque ouverture pousse une entrée
  // d'historique ; « retour » la dépile et ferme. Fermer par la croix dépile
  // l'entrée en silence pour ne pas fausser l'historique. L'URL ne change pas,
  // donc la navigation par onglets (hash) n'est pas affectée.
  //
  // ⚠️ Le popstate déclenché par notre propre history.back() arrive de façon
  // ASYNCHRONE : il peut donc être reçu par le montage SUIVANT et refermer une
  // modale qui vient de s'ouvrir. C'est ce qui arrivait en dev (StrictMode
  // monte / démonte / remonte chaque effet) : le guide se fermait tout seul.
  // On compte donc les retours qu'on déclenche nous-mêmes pour les ignorer.
  const closeRef = useRef(onClose)
  // eslint-disable-next-line react-hooks/refs -- closeRef suit onClose à chaque rendu pour que popstate appelle la dernière closure
  closeRef.current = onClose
  const retoursProgrammes = useRef(0)
  useEffect(() => {
    if (!open) return
    let parRetour = false
    const onPop = () => {
      if (retoursProgrammes.current > 0) {
        retoursProgrammes.current-- // c'est notre back() de nettoyage, pas l'utilisateur
        return
      }
      parRetour = true
      closeRef.current()
    }
    window.history.pushState({ ptModal: true }, '')
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (!parRetour && window.history.state?.ptModal) {
        // eslint-disable-next-line react-hooks/exhaustive-deps -- la ref est un compteur, pas un nœud : la lire dans le nettoyage est le but
        retoursProgrammes.current++
        window.history.back()
      }
    }
  }, [open])

  // Échap ferme + verrou du scroll de fond (le body ne défile plus derrière)
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      <div className="absolute inset-0 bg-black/60 animate-backdrop" onClick={onClose} />
      <div className="relative w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-white dark:bg-[#16181d] rounded-t-2xl sm:rounded-2xl border border-gray-200 dark:border-white/10 shadow-xl animate-sheet">
        {/* Poignée du bottom sheet (mobile uniquement) */}
        <div className="sm:hidden pt-2.5 -mb-1 flex justify-center">
          <div className="w-9 h-1 rounded-full bg-gray-300 dark:bg-white/15" />
        </div>
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-inherit border-b border-gray-100 dark:border-white/5">
          <h3 className="font-semibold">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">{children}</div>
        {footer && (
          <div className="sticky bottom-0 flex justify-end gap-2 px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 bg-inherit border-t border-gray-100 dark:border-white/5">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
