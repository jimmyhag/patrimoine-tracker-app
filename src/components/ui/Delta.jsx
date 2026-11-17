// Variation colorée : vert (↗) si positif, rouge (↘) si négatif
import { formatEURSigned, formatPct } from '../../utils/format'

export default function Delta({ value, pct = null, className = '' }) {
  if (value == null) return <span className={`text-gray-500 dark:text-zinc-400 ${className}`}>—</span>
  // Delta nul : neutre (ni vert ni flèche)
  if (value === 0) return <span className={`font-medium tabular text-gray-500 dark:text-zinc-400 ${className}`}>0 €</span>
  const pos = value >= 0
  return (
    <span className={`font-medium tabular ${pos ? 'text-emerald-500' : 'text-red-500'} ${className}`}>
      {formatEURSigned(value)}
      {pct != null && <> ({formatPct(pct, { sign: true })})</>}
      <span className="ml-0.5">{pos ? '↗' : '↘'}</span>
    </span>
  )
}
