// Bouton d'action à icône (modifier, supprimer, déplacer…).
//
// Il existait en cinq copies dans l'app, avec les mêmes classes recopiées à la
// main — et deux tailles différentes pour le même geste (« Supprimer » en p-2
// ici, en p-1.5 là). Surtout, la zone tactile mesurait **30 px** : très en
// dessous des 44 px sous lesquels le pouce rate sa cible une fois sur cinq.
// C'est d'autant plus gênant que ces boutons portent les gestes destructifs.
//
// La zone cliquable fait donc 44 px, l'icône garde sa taille visuelle : on
// agrandit la cible, pas le dessin. Sur une rangée dense (4 actions), la barre
// reste tenable parce que les icônes ne bougent pas — seul l'espace autour
// grandit.
// ⚠️ LA CIBLE ÉTAIT BONNE, LE DESSIN NON. Après le passage à 44 px, ces boutons
// restaient signalés comme « trop petits » — et c'était juste : l'icône faisait
// 14 px dans un gris pâle, sans fond. La zone tactile était correcte, mais rien
// ne disait qu'il y avait un bouton là. On visait au jugé.
//
// Donc : un fond au repos (le bouton existe même quand on ne le survole pas),
// une icône plus grande et plus contrastée. La taille du dessin est imposée
// ICI plutôt qu'à chaque appel — elle variait de 14 à 16 px d'un écran à
// l'autre pour le même geste.
const TONS = {
  neutre:
    'text-gray-500 dark:text-zinc-300 bg-black/[0.04] dark:bg-white/[0.07] hover:text-blue-500 hover:bg-blue-500/15',
  danger:
    'text-gray-500 dark:text-zinc-300 bg-black/[0.04] dark:bg-white/[0.07] hover:text-red-500 hover:bg-red-500/15',
  succes:
    'text-gray-500 dark:text-zinc-300 bg-black/[0.04] dark:bg-white/[0.07] hover:text-emerald-500 hover:bg-emerald-500/15',
}

export default function IconButton({ ton = 'neutre', label, className = '', children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-xl transition active:scale-95 disabled:opacity-25 disabled:cursor-not-allowed [&_svg]:w-[18px] [&_svg]:h-[18px] ${TONS[ton]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
