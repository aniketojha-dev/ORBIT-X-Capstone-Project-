export function Skeleton({ className = '', rounded = true }) {
  return (
    <div
      className={`bg-white/[0.06] animate-pulse ${rounded ? 'rounded-md' : ''} ${className}`}
      aria-hidden="true"
    />
  )
}

export function SkeletonCard({ rows = 4 }) {
  return (
    <div className="card p-5 space-y-3">
      <Skeleton className="h-4 w-1/3" />
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={`h-3 ${i % 2 ? 'w-5/6' : 'w-4/6'}`} />
      ))}
    </div>
  )
}
