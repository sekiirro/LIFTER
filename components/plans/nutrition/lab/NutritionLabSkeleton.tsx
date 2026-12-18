import '../../../ds/ds.css';
import '../../../client-record/record.css';
import '../../../lab/lab-frame.css';

/**
 * S06-15 / NAV-03 / C09: Loading skeleton matching the Nutrition Lab's settled
 * geometry (toolbar + 3-panel desktop frame / mobile drill-down) so nothing shifts
 * on arrival. Animation-only extraction from C09 (`rec-c09-pulse`, 2s ease, static
 * under `prefers-reduced-motion`). Server-renderable.
 */
function Pulse({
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

export function NutritionLabSkeleton({
  label,
  testId = 'nutrition-lab-skeleton',
  embedded = false,
}: {
  label: string;
  /** P07 reuses this exact 3-panel skeleton for the Workout Lab (same geometry). */
  testId?: string;
  /** When rendered inside the already-mounted ClientDetailsPage header/tabs, omit outer shell. */
  embedded?: boolean;
}) {
  const labBody = (
    <>
      {/* Lab toolbar */}
      <div
        aria-hidden
        className="flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2">
          <Pulse className="h-6 w-16 rounded-full" />
          <Pulse className="h-4 w-28" />
        </div>
        <div className="flex items-center gap-2">
          <Pulse className="h-[var(--control-md)] w-28 rounded-lg" />
          <Pulse className="h-[var(--control-md)] w-36 rounded-lg" />
        </div>
      </div>

      {/* Lab 3-panel frame (desktop) / single-pane drill-down (mobile) */}
      <div aria-hidden className="lab-host">
        <div className="lab-frame">
          <div className="lab-mobile-bar">
            <Pulse className="h-5 w-14" />
            <Pulse className="h-5 w-28" />
            <Pulse className="h-3 w-10" />
          </div>
          <div className="lab-slot" data-active="true">
            <div className="lab-panel" style={{ flexBasis: 224, width: 224 }}>
              <div className="lab-panel-head">
                <Pulse className="h-4 w-16" />
              </div>
              <div className="grid gap-3 p-4">
                <Pulse className="h-[var(--control-md)] w-full rounded-lg" />
                {[0, 1, 2].map((i) => (
                  <div key={i} className="grid gap-1.5 py-2">
                    <Pulse className="h-4 w-36" />
                    <Pulse className="h-3 w-24" />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="lab-slot">
            <div className="lab-panel" style={{ flexBasis: 248, width: 248 }}>
              <div className="lab-panel-head">
                <Pulse className="h-4 w-28" />
              </div>
              <div className="grid gap-4 p-4">
                <div className="grid gap-2">
                  <Pulse className="h-6 w-24" />
                  <Pulse className="h-3 w-48" />
                  <Pulse className="h-1.5 w-full rounded-full" />
                </div>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="grid gap-1.5 py-2">
                    <Pulse className="h-4 w-32" />
                    <Pulse className="h-3 w-24" />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="lab-slot">
            <div className="lab-panel" data-last="true">
              <div className="lab-panel-head">
                <Pulse className="h-4 w-24" />
              </div>
              <div className="grid gap-4 p-4">
                <div className="grid gap-2">
                  <Pulse className="h-5 w-40" />
                  <Pulse className="h-1.5 w-full rounded-full" />
                </div>
                {[0, 1].map((i) => (
                  <div key={i} className="grid gap-2 py-2">
                    <Pulse className="h-4 w-44" />
                    <div className="flex items-center gap-2">
                      <Pulse className="h-9 w-20 rounded-lg" />
                      <Pulse className="h-4 w-12" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );

  if (embedded) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label={label}
        data-testid={testId}
        className="grid gap-3 min-w-0"
      >
        <span className="sr-only">{label}</span>
        {labBody}
      </div>
    );
  }

  return (
    <main
      role="status"
      aria-busy="true"
      aria-label={label}
      data-testid={testId}
      className="mx-auto grid w-full min-w-0 max-w-[var(--content-width)] gap-4 px-4 py-4 md:px-5 md:py-6"
    >
      <span className="sr-only">{label}</span>
      {/* Client header + tab strip placeholder (matches settled P05 shell) */}
      <div aria-hidden className="grid gap-1 pb-2">
        <div className="flex min-h-[var(--hit-min)] items-center justify-between">
          <Pulse className="h-4 w-20" />
          <div className="flex gap-1">
            <Pulse className="size-8 rounded-lg" />
            <Pulse className="size-8 rounded-lg" />
          </div>
        </div>
        <Pulse className="h-[var(--type-title-1-leading)] w-64 max-w-full" />
        <Pulse className="h-[var(--type-subheadline-leading)] w-32" />
      </div>
      <div
        aria-hidden
        className="flex min-h-[var(--hit-min)] items-center gap-5 border-b-[0.5px] border-separator"
      >
        {[64, 72, 60, 72, 84, 84].map((w, i) => (
          <Pulse key={i} className="h-5" style={{ width: w }} />
        ))}
      </div>
      {labBody}
    </main>
  );
}
