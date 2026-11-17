// @vitest-environment jsdom
//
// Ce hook a déjà cassé une fois, en silence : la zone qui écoute le geste
// n'existe pas au premier rendu (on est sur la grille), et un effet à
// dépendances vides s'exécutait une fois sur du vide sans jamais revenir. Les
// écouteurs n'étaient donc jamais posés — aucune erreur, juste un geste qui ne
// fait rien. D'où ce test : il MONTE la zone après coup, comme l'app.
import { describe, expect, it, vi, afterEach } from 'vitest'
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { STYLE_GLISSEMENT, useGlissement } from './useGlissement'

afterEach(cleanup)

// Reproduit le parcours réel : grille → détail. La zone n'apparaît qu'ensuite.
function Ecran({ onGlisse }) {
  const [ouvert, setOuvert] = useState(false)
  const attacher = useGlissement(onGlisse)
  if (!ouvert) return <button onClick={() => setOuvert(true)}>Ouvrir</button>
  return (
    <div ref={attacher} style={STYLE_GLISSEMENT} data-testid="zone">
      détail
    </div>
  )
}

const doigt = (x, y) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })

// Un vrai geste : on part, on bouge (c'est là que le sens se décide), on lâche.
const glisser = (zone, { dx, dy = 0 }) => {
  fireEvent.touchStart(zone, doigt(200, 400))
  fireEvent.touchMove(zone, doigt(200 + dx / 2, 400 + dy / 2))
  fireEvent.touchMove(zone, doigt(200 + dx, 400 + dy))
  fireEvent.touchEnd(zone, doigt(200 + dx, 400 + dy))
}

const ouvrir = (onGlisse) => {
  render(<Ecran onGlisse={onGlisse} />)
  fireEvent.click(screen.getByText('Ouvrir'))
  return screen.getByTestId('zone')
}

describe('useGlissement', () => {
  it('écoute une zone montée APRÈS le premier rendu', () => {
    const onGlisse = vi.fn()
    glisser(ouvrir(onGlisse), { dx: -120 })
    expect(onGlisse).toHaveBeenCalledWith(1) // vers la gauche = suivant
  })

  it('va vers le précédent quand on glisse à droite', () => {
    const onGlisse = vi.fn()
    glisser(ouvrir(onGlisse), { dx: 120 })
    expect(onGlisse).toHaveBeenCalledWith(-1)
  })

  it('ignore un geste trop court — un tap qui a tremblé', () => {
    const onGlisse = vi.fn()
    glisser(ouvrir(onGlisse), { dx: -30 })
    expect(onGlisse).not.toHaveBeenCalled()
  })

  // Le cas qui rendait la lecture pénible : lire la page ne doit pas changer
  // de support.
  it('ignore un geste à dominante verticale', () => {
    const onGlisse = vi.fn()
    glisser(ouvrir(onGlisse), { dx: -100, dy: -200 })
    expect(onGlisse).not.toHaveBeenCalled()
  })

  it('tolère la dérive d’un doigt qui vise l’horizontale', () => {
    const onGlisse = vi.fn()
    glisser(ouvrir(onGlisse), { dx: -160, dy: -40 })
    expect(onGlisse).toHaveBeenCalledWith(1)
  })

  it('laisse le navigateur gérer le défilement vertical', () => {
    // pan-y : on ne lui retire que le geste horizontal
    expect(STYLE_GLISSEMENT.touchAction).toBe('pan-y')
  })
})
