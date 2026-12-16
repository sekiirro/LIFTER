'use client';

/*
 * C04 (uiable tooltip-status) + CT-EXP: the upstream tooltip card (icon + title + description, max-w-64, p-3)
 * wrapped around the C01 sparkline trigger. Radix Tooltip as upstream; opens on hover/focus (desktop)
 * and on tap (touch, controlled). Needs a <Tooltip.Provider> ancestor (the table supplies it). Delta table: components/vendor/uiable__tooltip-status/DELTA-P04.md
 */
import { useId, useRef, useState, type CSSProperties } from 'react';
import { Tooltip } from 'radix-ui';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type {
  ExpiryState,
  ToneName,
} from '../../lib/client-directory/table-model';
import {
  EXPIRY_SERIES,
  EXPIRY_TONE,
} from '../../lib/client-directory/table-model';

const ICON = {
  active: CheckCircle2,
  expiringSoon: AlertTriangle,
  expired: XCircle,
  frozen: Info,
  awaiting: Info,
  none: Info,
} as const;

export function Sparkline({
  state,
  tone = EXPIRY_TONE[state],
}: {
  state: ExpiryState;
  tone?: ToneName;
}) {
  const data = EXPIRY_SERIES[state];
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const y = (value: number) => 20 - ((value - min) / range) * 15;
  const points = data
    .map((value, index) => `${(index / (data.length - 1)) * 60},${y(value)}`)
    .join(' ');
  const color = `var(--sys-${tone})`;
  return (
    <svg
      width="60"
      height="20"
      viewBox="0 0 60 20"
      aria-hidden="true"
      focusable="false"
      style={{ overflow: 'visible', flex: 'none' } as CSSProperties}
    >
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="60" cy={y(data[data.length - 1]!)} r="2" fill={color} />
    </svg>
  );
}

export function ExpiryTooltip({
  state,
  title,
  body,
  label,
  children,
}: {
  state: ExpiryState;
  title: string;
  body: string;
  /** Accessible name of the trigger (cell summary incl. date). */
  label: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const openAtPointerDown = useRef(false);
  const Icon = ICON[state];
  const tone = EXPIRY_TONE[state];
  return (
    <Tooltip.Root open={open} onOpenChange={setOpen}>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          data-expiry-trigger={state}
          aria-label={label}
          aria-describedby={open ? bodyId : undefined}
          onPointerDown={(event) => {
            // touch: Radix closes an open tooltip on pointerdown and on click; own the toggle instead.
            if (event.pointerType === 'touch') {
              openAtPointerDown.current = open;
              event.preventDefault();
            }
          }}
          onClick={(event) => {
            if (!window.matchMedia('(hover: none)').matches) return;
            event.preventDefault();
            setOpen(!openAtPointerDown.current);
          }}
          className="ct-expiry-trigger"
        >
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          align="center"
          sideOffset={8}
          collisionPadding={12}
          className="ct-tooltip"
          onPointerDownOutside={() => setOpen(false)}
        >
          <div className="flex items-start gap-2.5">
            <Icon
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
              style={{ color: `var(--sys-${tone})` }}
            />
            <div className="flex min-w-0 flex-col gap-1">
              <h6 className="ct-tooltip-title">{title}</h6>
              <p id={bodyId} className="ct-tooltip-body">
                {body}
              </p>
            </div>
          </div>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
