// Route-level loading state. Shown by Next while a server component for the
// current route is still streaming, so mobile navigation never looks frozen.
export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 h-7 w-40 animate-pulse rounded-md bg-surface-2/70" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-line bg-surface/60"
          />
        ))}
      </div>
      <div className="mt-6 h-64 animate-pulse rounded-xl border border-line bg-surface/60" />
    </div>
  );
}
