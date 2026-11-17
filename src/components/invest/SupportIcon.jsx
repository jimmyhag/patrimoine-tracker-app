// Pastille d'identité d'un support : le logo réel de la crypto (₿ Bitcoin,
// le disque violet de Solana…), son symbole Unicode si le logo n'arrive pas,
// et l'emoji du type pour la bourse. Un support se reconnaît ainsi d'un coup
// d'œil dans la liste, comme dans son appli d'échange.
import { useEffect, useState } from 'react'
import { logoCrypto, symboleUnicode } from '../../utils/cryptoSymboles'

export default function SupportIcon({ type, symbole, emoji = '🪙', size = 18, className = '', couleur = null }) {
  const url = type === 'crypto' ? logoCrypto(symbole) : ''
  const [echec, setEchec] = useState(false)
  // Changer de support (chip suivant, autre résultat de recherche) redonne sa
  // chance au logo : sans ça, un échec collerait à la pastille suivante.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- redonner sa chance au logo quand le support change
  useEffect(() => setEchec(false), [url])

  if (!url || echec)
    return (
      <span
        className={`inline-flex items-center justify-center leading-none ${className}`}
        // La teinte de l'actif ne s'applique qu'AU REPLI : quand le vrai logo
        // s'affiche, il porte déjà ses couleurs et n'a pas à être recoloré.
        style={{ width: size, height: size, fontSize: Math.round(size * 0.9), color: couleur || undefined }}
        aria-hidden="true"
      >
        {symboleUnicode(symbole) || emoji}
      </span>
    )

  return (
    <img
      src={url}
      alt=""
      aria-hidden="true"
      loading="lazy"
      onError={() => setEchec(true)}
      className={`inline-block shrink-0 rounded-full object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  )
}
