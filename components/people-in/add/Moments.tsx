import { Check, Hourglass } from 'lucide-react';

/** What has happened, what waits, and when money is recorded: three moments, and where things stand among them. */
export function Moments({
  at,
  of,
}: {
  at: 0 | 1;
  of: readonly (readonly [string, string])[];
}) {
  return (
    <ol className="ad-moments" data-at={at}>
      {of.map(([what, more], i) => (
        <li key={i} aria-current={i === at ? 'step' : undefined}>
          <i aria-hidden>
            {i === 0 && at ? (
              <Check size={14} strokeWidth={3} />
            ) : i === 1 && at ? (
              <Hourglass size={13} strokeWidth={2.4} />
            ) : null}
          </i>
          <b>{what}</b>
          <span>{more}</span>
        </li>
      ))}
    </ol>
  );
}
