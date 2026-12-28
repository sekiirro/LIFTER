/* The page before its data: the same three columns in the same places, so nothing moves when it arrives. A file of its
   own, because the loading page shows it before the lab's code is there. */
import './lab.css';

export function Skeleton() {
  return (
    <div className="ec-ghosts" aria-hidden>
      <span />
      <span>
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} style={{ '--i': i } as React.CSSProperties} />
        ))}
      </span>
      <span />
    </div>
  );
}
export function WorkoutLabSkeleton({
  label,
  locale,
}: {
  label: string;
  locale: 'ar' | 'en';
}) {
  return (
    <div
      className="ec"
      role="status"
      aria-label={label}
      data-testid="workout-lab-skeleton"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
    >
      <Skeleton />
    </div>
  );
}
