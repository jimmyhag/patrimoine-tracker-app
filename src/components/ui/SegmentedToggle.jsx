// Toggle segmenté — le choix entre deux ou trois options exclusives.
//
// ⚠️ IL ÉTAIT TROP PETIT, et il l'était PARTOUT : la version d'origine faisait
// 26 px de haut en variante compacte (« % / € »), pour un doigt qui en demande
// 44. Deux conséquences, l'une gênante et l'autre grave :
//   • on rate la cible, ou on tape la mauvaise option ;
//   • surtout, on ne VOIT pas qu'il y a un choix à faire. C'est exactement ce
//     qui a fait saisir « 1 » pour un euro dans un champ réglé sur les
//     pourcents — l'unité était affichée, mais si discrètement qu'elle ne se
//     lisait pas comme un réglage.
//
// Deux tailles seulement, toutes deux tenables au pouce (44 px et 36 px). La
// compacte n'existe que pour les toggles posés en bout de ligne d'un intitulé ;
// tout le reste prend la normale.
const TAILLES = {
  normal: 'px-4 min-h-[40px] text-sm',
  compact: 'px-3.5 min-h-[34px] text-[13px]',
}

export default function SegmentedToggle({
  options,
  value,
  onChange,
  taille = 'normal',
  className = '',
}) {
  return (
    // ⚠️ En sombre, le rail doit rester PLUS FONCÉ que l'option retenue.
    // La première version faisait l'inverse (rail à 10 % de blanc, pilule
    // presque noire) : l'option choisie se lisait comme celle qu'on n'avait
    // pas prise, et seul le gras du texte rattrapait la lecture.
    <div className={`inline-flex rounded-xl bg-gray-200 dark:bg-white/[0.06] p-1 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition ${
            TAILLES[taille] || TAILLES.normal
          } ${
            value === o.value
              ? // L'option retenue doit se lire d'un coup d'œil : fond plein,
                // texte à pleine opacité, et une ombre qui la détache du rail.
                'bg-white dark:bg-white/[0.18] shadow-sm text-gray-900 dark:text-white'
              : // Non retenue ≠ désactivée : assez lisible pour donner envie
                // d'être touchée, sinon le choix passe inaperçu.
                'text-gray-600 dark:text-zinc-300 hover:text-gray-900 dark:hover:text-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
