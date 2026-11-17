// État vide d'une page ou d'une carte
export default function EmptyState({ emoji = '📭', title, message, action = null }) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-4">
      <div className="text-3xl mb-2">{emoji}</div>
      <p className="font-semibold">{title}</p>
      {message && <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1 max-w-xs">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
