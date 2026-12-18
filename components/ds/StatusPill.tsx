import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type Tone =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'mint'
  | 'teal'
  | 'cyan'
  | 'blue'
  | 'indigo'
  | 'purple'
  | 'pink'
  | 'gray';

/** Product-state to Apple colour (design-system status table; single source: tokens.source.mjs `status`). */
export const statusTone = {
  active: 'green',
  pending: 'blue',
  expiring: 'red',
  expired: 'red',
  frozen: 'blue',
  awaitingActivation: 'gray',
  packageHighest: 'green',
  packageMiddle: 'blue',
  packageLowest: 'purple',
  urgencyHigh: 'red',
  urgencyMid: 'yellow',
  urgencyLow: 'green',
} as const satisfies Record<string, Tone>;
export type StatusKey = keyof typeof statusTone;

/** Badge / status pill: system colour at the tinted alpha with the AA text variant. Meaning is never colour-only: always pass a label. */
export function StatusPill({
  status,
  tone,
  dot = false,
  children,
  className,
}: {
  status?: StatusKey;
  tone?: Tone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const resolved: Tone = tone ?? (status ? statusTone[status] : 'gray');
  return (
    <span
      data-tone={resolved}
      style={{
        background: `var(--tinted-${resolved})`,
        color: `var(--sys-${resolved}-text)`,
      }}
      className={cn(
        'inline-flex h-5 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-caption-1 font-semibold',
        className,
      )}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className="size-1.5 rounded-full"
          style={{ background: `var(--sys-${resolved})` }}
        />
      ) : null}
      {children}
    </span>
  );
}
