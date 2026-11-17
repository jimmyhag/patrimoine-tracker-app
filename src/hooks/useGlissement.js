// 👆 Glisser à gauche / à droite pour passer au suivant.
//
// C'est le geste qu'on fait sans y penser sur un téléphone, et il évite
// l'aller-retour par la grille pour comparer deux placements ou deux comptes.
//
// ⚠️ LE POINT DÉLICAT : empêcher la page de bouger verticalement pendant le
// geste. Un doigt ne trace jamais une horizontale parfaite ; les quelques
// pixels de dérive verticale font défiler la page, et l'écran « tremble » à
// chaque changement d'onglet. On décide donc de la nature du geste dès les
// premiers pixels, et dès qu'il est reconnu horizontal on annule le
// défilement — ce qui EXIGE un écouteur non passif, impossible à obtenir via
// les props React (onTouchMove y est passif, preventDefault y est ignoré).
// D'où un ref et des écouteurs natifs plutôt que des gestionnaires JSX.
//
// Trois autres précautions, toutes apprises à l'usage :
//  1. un glissement diagonal reste un défilement vertical : l'horizontale doit
//     l'emporter nettement, sinon lire la page changerait de support ;
//  2. un tableau qui défile déjà horizontalement (le journal des opérations)
//     garde son geste — on ignore ce qui part d'un élément réellement défilable ;
//  3. au-delà de 600 ms, ce n'est plus un glissement mais un doigt posé qu'on
//     déplace.
import { useCallback, useEffect, useRef, useState } from 'react'

const DISTANCE_MIN = 60 // px parcourus pour valider le changement
const SEUIL_DECISION = 8 // px à partir desquels on tranche horizontal / vertical
const DOMINANCE = 1.4 // l'horizontale doit l'emporter d'autant sur la verticale
const DUREE_MAX = 600 // ms

// Un ancêtre qui défile VRAIMENT à l'horizontale (contenu plus large que la boîte)
const dansUnDefilementHorizontal = (cible) => {
  for (let el = cible; el && el !== document.body; el = el.parentElement) {
    if (!(el instanceof Element)) break
    const style = window.getComputedStyle(el)
    if (/(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 4) return true
  }
  return false
}

/**
 * @param onGlisse (direction) => void — +1 vers la gauche (suivant), −1 vers la droite
 * @returns un ref de rappel à poser sur l'élément qui doit répondre au geste
 */
export function useGlissement(onGlisse) {
  // ⚠️ L'élément est gardé dans un ÉTAT, pas dans un ref.
  //
  // La zone qui écoute le geste n'existe pas au premier rendu : on est sur la
  // grille, le détail n'est pas monté. Avec un ref classique, l'effet se serait
  // exécuté une fois sur du vide et ne serait jamais revenu — les écouteurs
  // n'auraient jamais été posés, et le glissement n'aurait tout simplement
  // jamais fonctionné. Un ref de rappel provoque un rendu quand le nœud
  // apparaît, donc l'effet s'exécute au bon moment.
  const [el, setEl] = useState(null)
  const attacher = useCallback((noeud) => setEl(noeud), [])
  // Les écouteurs sont posés une seule fois par nœud ; ils lisent toujours la
  // version courante du callback, qui change à chaque rendu (il capture
  // l'index affiché).
  const rappel = useRef(onGlisse)
  useEffect(() => {
    rappel.current = onGlisse
  })

  useEffect(() => {
    if (!el) return
    let debut = null
    let sens = null // null = indécis, 'h' = horizontal, 'v' = vertical

    const debuter = (e) => {
      // Deux doigts = un zoom ou un geste système : ce n'est pas pour nous.
      if (e.touches.length !== 1 || dansUnDefilementHorizontal(e.target)) {
        debut = null
        return
      }
      const t = e.touches[0]
      debut = { x: t.clientX, y: t.clientY, t: Date.now() }
      sens = null
    }

    const bouger = (e) => {
      if (!debut || !e.touches.length) return
      const t = e.touches[0]
      const dx = t.clientX - debut.x
      const dy = t.clientY - debut.y
      if (sens === null) {
        if (Math.abs(dx) < SEUIL_DECISION && Math.abs(dy) < SEUIL_DECISION) return
        sens = Math.abs(dx) > Math.abs(dy) * DOMINANCE ? 'h' : 'v'
      }
      // Geste horizontal reconnu : la page ne suit plus le doigt.
      if (sens === 'h' && e.cancelable) e.preventDefault()
    }

    const finir = (e) => {
      const d = debut
      debut = null
      if (!d || sens !== 'h' || Date.now() - d.t > DUREE_MAX) return
      const dx = e.changedTouches[0].clientX - d.x
      if (Math.abs(dx) >= DISTANCE_MIN) rappel.current(dx < 0 ? 1 : -1)
    }

    const annuler = () => {
      debut = null
      sens = null
    }

    el.addEventListener('touchstart', debuter, { passive: true })
    el.addEventListener('touchmove', bouger, { passive: false })
    el.addEventListener('touchend', finir, { passive: true })
    el.addEventListener('touchcancel', annuler, { passive: true })
    return () => {
      el.removeEventListener('touchstart', debuter)
      el.removeEventListener('touchmove', bouger)
      el.removeEventListener('touchend', finir)
      el.removeEventListener('touchcancel', annuler)
    }
  }, [el])

  return attacher
}

// À poser sur le même élément : on annonce au navigateur qu'on ne lui laisse
// que le défilement vertical. Il cesse alors de tenter un geste horizontal de
// son côté, et notre annulation devient fiable dès les premiers pixels.
export const STYLE_GLISSEMENT = { touchAction: 'pan-y' }
