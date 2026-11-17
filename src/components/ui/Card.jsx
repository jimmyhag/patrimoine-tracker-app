// Carte de base du design system.
// forwardRef : certaines cartes doivent pouvoir être amenées à l'écran
// (scrollIntoView) — ex. « Achats prévus » ouverte depuis le Conseiller.
import { forwardRef } from 'react'

const Card = forwardRef(function Card({ className = '', children, ...props }, ref) {
  return (
    <div
      ref={ref}
      className={`bg-white dark:bg-[#16181d] border border-gray-200 dark:border-white/5 rounded-2xl shadow-sm ${className}`}
      {...props}
    >
      {children}
    </div>
  )
})

export default Card
