'use client';

/*
 * S11 (CT-EXP-1 / CT-EXP-2): Lifecycle-aware expiry display with decorative sparkline + C04 Tooltip Status
 * (hover/focus on desktop, tap on mobile via Radix Popover + hover handlers so touch & keyboard both work cleanly).
 */
import * as React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Snowflake,
  XCircle,
} from 'lucide-react';
import type { RecordLifecycle } from '../../lib/client-record/shape';

export type ExpiryStatusCopy = {
  summary: string;
  title: string;
  body: string;
  ariaLabel: string;
};

type SparkKind = 'active' | 'expiring' | 'expired' | 'frozen' | 'awaiting';

function sparkKind(lifecycle: RecordLifecycle): SparkKind {
  switch (lifecycle) {
    case 'active':
      return 'active';
    case 'expiring':
      return 'expiring';
    case 'expired':
      return 'expired';
    case 'frozen':
      return 'frozen';
    default:
      return 'awaiting';
  }
}

const SPARK: Record<
  SparkKind,
  { path: string; stroke: string; textClass: string; icon: typeof CheckCircle2 }
> = {
  active: {
    path: 'M2 14 C8 13, 12 9, 18 7 C24 5, 28 3, 34 2',
    stroke: 'var(--sys-green)',
    textClass: 'text-green-text',
    icon: CheckCircle2,
  },
  expiring: {
    path: 'M2 3 C8 4, 14 7, 20 10 C26 12, 30 13, 34 14',
    stroke: 'var(--sys-red)',
    textClass: 'text-red-text',
    icon: AlertTriangle,
  },
  expired: {
    path: 'M2 3 L12 8 L22 13 L34 14',
    stroke: 'var(--sys-red)',
    textClass: 'text-red-text',
    icon: XCircle,
  },
  frozen: {
    path: 'M2 13 C8 11, 12 7, 16 7 L34 7',
    stroke: 'var(--sys-blue)',
    textClass: 'text-blue-text',
    icon: Snowflake,
  },
  awaiting: {
    path: 'M2 8 L34 8',
    stroke: 'var(--gray)',
    textClass: 'text-label-secondary',
    icon: Clock,
  },
};

export function ExpiryStatus({
  lifecycle,
  copy,
  rtl,
}: {
  lifecycle: RecordLifecycle;
  copy: ExpiryStatusCopy;
  rtl: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // D02-015: Escape returns focus to the trigger; that focus must not re-open the popover.
  const suppressFocusOpen = React.useRef(false);
  const kind = sparkKind(lifecycle);
  const cfg = SPARK[kind] ?? { ...SPARK.awaiting, icon: Info };
  const Icon = cfg.icon;

  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 120);
  };
  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  };

  React.useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={copy.ariaLabel}
          className="inline-flex min-h-[var(--control-md)] max-w-full cursor-pointer items-center gap-2 rounded-lg border-0 bg-transparent px-1.5 py-1 text-start text-subheadline text-label hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-[var(--hit-min)]"
          onMouseEnter={() => {
            cancelClose();
            setOpen(true);
          }}
          onMouseLeave={scheduleClose}
          onFocus={() => {
            cancelClose();
            if (suppressFocusOpen.current) {
              suppressFocusOpen.current = false;
              return;
            }
            setOpen(true);
          }}
          onBlur={scheduleClose}
        >
          <svg
            width="36"
            height="16"
            viewBox="0 0 36 16"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d={cfg.path}
              stroke={cfg.stroke}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="min-w-0 break-words">{copy.summary}</span>
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          dir={rtl ? 'rtl' : 'ltr'}
          aria-label={copy.title}
          onEscapeKeyDown={() => {
            cancelClose();
            suppressFocusOpen.current = true;
            // Radix restores focus synchronously only when focus was outside; clear the flag if no focus event follows.
            window.setTimeout(() => {
              suppressFocusOpen.current = false;
            }, 400);
          }}
          className="ds-pop z-[60] max-w-72 rounded-xl continuous border-[0.5px] border-separator bg-[var(--bg-tertiary)] p-3 text-label shadow-popover"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
        >
          <div className="flex items-start gap-2.5">
            <Icon
              size={16}
              aria-hidden
              className={`mt-0.5 shrink-0 ${cfg.textClass}`}
            />
            <div className="grid gap-1">
              <p className="m-0 text-footnote font-semibold text-label">
                {copy.title}
              </p>
              <p className="m-0 text-caption-1 leading-relaxed text-label-secondary">
                {copy.body}
              </p>
            </div>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
