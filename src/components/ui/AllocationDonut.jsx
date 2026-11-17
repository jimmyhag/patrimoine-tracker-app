// 🍩 Répartition du patrimoine — UN graphe, DEUX interrupteurs indépendants.
//
// Même système que la courbe d'évolution : au même endroit, avec les mêmes
// mots, et UN seul anneau à la fois.
//
//   • Poches / Détail — le niveau de lecture :
//       Poches : les cinq poches (liquidités, livrets, fonds, actions, crypto).
//       Détail : les mêmes 100 %, mais ligne par ligne — chaque support détenu.
//                Les poches de cash n'ont rien « dedans » : elles restent
//                elles-mêmes, sinon le camembert ne ferait plus le tour.
//
//   • Investi / Valeur — la base des pourcentages, même interrupteur et mêmes
//     mots que la carte d'allocation juste en dessous (Dashboard.jsx) :
//       Valeur  : ce que chaque poche vaut aujourd'hui, gains et pertes
//                 latents compris. La lecture naturelle d'un donut de
//                 PATRIMOINE — « où est mon argent, là, maintenant ? ».
//       Investi : le prix payé pour ce qu'on détient encore. Une poche dont
//                 les cours montent ne grossit pas dans ce donut-là.
//
// ⚠️ Cet écran COMPTE, il ne juge pas. Aucune part n'est signalée comme trop
// grosse : viser 45 % de crypto et en mettre 43 sur ETH est un choix, pas une
// erreur. On montre les parts, assez précisément pour trancher soi-même.
import { useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { POCKET_COLORS } from '../../utils/constants'
import { couleurDansLaPoche } from '../../utils/couleurSupport'
import { formatEUR, formatPct } from '../../utils/format'
import SegmentedToggle from './SegmentedToggle'

const styleTooltip = {
  background: '#16181d',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 12,
  color: '#fff',
  fontSize: 13,
}

export default function AllocationDonut({ allocation, details = [], base = 'investi' }) {
  const [mode, setMode] = useState('poches')
  // La base (Investi / Valeur) vient du PARENT : c'est le même interrupteur
  // pour le donut et les barres d'allocation en dessous — deux toggles qui
  // disaient la même chose avec des défauts différents, c'était deux réglages
  // pour une seule question.
  const investi = base === 'investi'
  const mnt = (x) => (investi ? x.montantInvesti ?? x.investi : x.montant)
  const pds = (x) => (investi ? x.poidsInvesti : x.poids)

  const poches = allocation.filter((a) => mnt(a) > 0)
  if (!poches.length) return null
  const aDuDetail = details.some((d) => mnt(d) > 0)
  const detaille = mode === 'detail' && aDuDetail

  // Les mêmes 100 %, découpés plus fin. On parcourt les poches DANS L'ORDRE
  // pour que les couleurs restent groupées par famille, et une poche sans
  // support (compte courant, livrets) se représente elle-même.
  const parts = detaille
    ? poches.flatMap((p) => {
        const dedans = details.filter((d) => d.poche === p.key && mnt(d) > 0)
        if (!dedans.length)
          return [{ id: `poche:${p.key}`, nom: p.label, sousTitre: null, montant: mnt(p), poids: pds(p), couleur: POCKET_COLORS[p.key] }]
        return dedans.map((d, i) => ({
          id: d.id,
          nom: d.nom,
          // La part DANS sa poche : « ETH pèse 12 % de tout » et « ETH, c'est
          // 86 % de ma crypto » ne répondent pas à la même question. En mode
          // Investi, poidsPocheInvesti existe déjà (utilisé par l'allocation).
          sousTitre: `${p.label} · ${formatPct(investi ? d.poidsPocheInvesti : d.poidsPoche)}`,
          montant: mnt(d),
          poids: pds(d),
          couleur: couleurDansLaPoche(d, i, POCKET_COLORS[d.poche]),
        }))
      })
    : poches.map((p) => ({ id: p.key, nom: p.label, sousTitre: null, montant: mnt(p), poids: pds(p), couleur: POCKET_COLORS[p.key] }))

  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2 mb-2">
        {aDuDetail && (
          <SegmentedToggle
            taille="compact"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'poches', label: 'Poches' },
              { value: 'detail', label: 'Détail' },
            ]}
          />
        )}
      </div>
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="w-44 h-44 shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={parts} dataKey="montant" nameKey="nom" innerRadius={52} outerRadius={80} paddingAngle={2} strokeWidth={0}>
                {parts.map((p) => (
                  <Cell key={p.id} fill={p.couleur} />
                ))}
              </Pie>
              <Tooltip formatter={(v, nom) => [formatEUR(v), nom]} contentStyle={styleTooltip} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="flex-1 w-full space-y-2">
          {parts.map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.couleur }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{p.nom}</span>
                {p.sousTitre && (
                  <span className="block text-[11px] text-gray-500 dark:text-zinc-400 truncate">{p.sousTitre}</span>
                )}
              </span>
              <span className="text-gray-500 dark:text-zinc-400 tabular shrink-0">{formatPct(p.poids)}</span>
              <span className="font-semibold tabular shrink-0">{formatEUR(p.montant)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
