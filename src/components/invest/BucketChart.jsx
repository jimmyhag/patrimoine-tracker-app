// Répartition des achats par tranche de prix d'achat (barres horizontales)
import Card from '../ui/Card'
import ProgressBar from '../ui/ProgressBar'
import { priceBuckets } from '../../utils/calculations'
import { formatEUR, formatPct } from '../../utils/format'

const ACCENT_BAR = { blue: 'bg-blue-500', violet: 'bg-violet-500', amber: 'bg-amber-500' }

const label = (min, max) =>
  max === Infinity ? `${formatEUR(min)} et +` : `${formatEUR(min)} – ${formatEUR(max)}`

export default function BucketChart({ config, rows }) {
  const buckets = priceBuckets(rows, config.bucketEdges)
  if (!buckets.length) return null
  return (
    <Card className="p-4">
      <h3 className="text-sm font-semibold mb-3">Répartition par tranche de prix d'achat</h3>
      <ul className="space-y-3">
        {buckets.map((b) => (
          <li key={b.min}>
            <div className="flex justify-between text-sm mb-1">
              <span>
                {label(b.min, b.max)}{' '}
                <span className="text-xs text-gray-500 dark:text-zinc-400">
                  · {b.nb} achat{b.nb > 1 ? 's' : ''}
                </span>
              </span>
              <span className="text-gray-500 dark:text-zinc-400 tabular">
                {formatEUR(b.montant)} · {formatPct(b.poids)}
              </span>
            </div>
            <ProgressBar value={b.poids} color={ACCENT_BAR[config.accent]} />
          </li>
        ))}
      </ul>
    </Card>
  )
}
