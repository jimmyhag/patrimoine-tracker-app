// Barre de progression, avec marqueur de cible optionnel (allocation vs cible)
export default function ProgressBar({ value = 0, target = null, color = 'bg-blue-500', className = '' }) {
  const pct = Math.max(0, Math.min(100, value * 100))
  return (
    <div className={`relative h-2 rounded-full bg-gray-200 dark:bg-white/10 overflow-visible ${className}`}>
      <div className={`h-full rounded-full ${color} transition-all`} style={{ width: pct + '%' }} />
      {target != null && (
        <div
          className="absolute -top-0.5 h-3 w-0.5 bg-gray-500 dark:bg-zinc-300 rounded"
          style={{ left: Math.max(0, Math.min(100, target * 100)) + '%' }}
          title={`Cible ${Math.round(target * 100)} %`}
        />
      )}
    </div>
  )
}
