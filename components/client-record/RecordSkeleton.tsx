import '../ds/ds.css';
import './record.css';

/**
 * Loading state that mirrors the settled client record (header, tab strip, main column, properties rail)
 * so nothing shifts on arrival (S16/S20). Uses C09 extracted animate-pulse timing (2s cubic-bezier(0.4,0,0.6,1),
 * opacity 1 -> 0.5 -> 1; static under prefers-reduced-motion). Server-renderable.
 */
function PulseBlock({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      aria-hidden="true"
      className={`rec-c09-pulse rounded-md bg-fill-tertiary ${className ?? ''}`}
      style={style}
    />
  );
}

export function RecordSkeleton({ label }: { label: string }) {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-label={label}
      className="mx-auto grid w-full min-w-0 max-w-[var(--content-width)] gap-4 px-4 py-4 md:px-5 md:py-6"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden className="grid gap-1 pb-2">
        <div className="flex min-h-[var(--hit-min)] items-center justify-between">
          <PulseBlock className="h-4 w-20" />
          <div className="flex gap-1">
            <PulseBlock className="size-8 rounded-lg" />
            <PulseBlock className="size-8 rounded-lg" />
          </div>
        </div>
        <PulseBlock className="h-[var(--type-title-1-leading)] w-64 max-w-full" />
        <PulseBlock className="h-[var(--type-subheadline-leading)] w-32" />
      </div>
      <div
        aria-hidden
        className="flex min-h-[var(--hit-min)] items-center gap-5"
      >
        {[64, 72, 60, 72, 84, 84].map((w, i) => (
          <PulseBlock key={i} className="h-5" style={{ width: w }} />
        ))}
      </div>
      <div
        aria-hidden
        className="grid min-w-0 gap-8 pt-2 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <div className="grid gap-3">
          <PulseBlock className="h-[var(--type-headline-leading)] w-24" />
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="flex min-h-[var(--row-min)] items-center justify-between gap-4"
            >
              <PulseBlock className="h-4 w-48 max-w-[60%]" />
              <PulseBlock className="h-4 w-20" />
            </div>
          ))}
        </div>
        <div className="grid gap-3">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="flex min-h-[var(--row-min)] items-center justify-between gap-4"
            >
              <PulseBlock className="h-3 w-20" />
              <PulseBlock className="h-4 w-28" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
