// Carte KPI : libellé, valeur, sous-texte optionnel (coloré si delta)
import Card from './Card'

export default function StatCard({ label, value, sub, subClass = '' }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">{label}</div>
      <div className="mt-1.5 text-xl font-bold tabular">{value}</div>
      {sub != null && <div className={`mt-0.5 text-xs font-medium ${subClass}`}>{sub}</div>}
    </Card>
  )
}
