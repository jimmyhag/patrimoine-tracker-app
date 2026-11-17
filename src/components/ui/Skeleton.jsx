// Squelette de chargement
function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-xl bg-gray-200 dark:bg-white/10 ${className}`} />
}

export function PageSkeleton() {
  return (
    <div className="space-y-4 pt-2">
      <Skeleton className="h-8 w-52" />
      <Skeleton className="h-36 w-full" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-56 w-full" />
    </div>
  )
}
