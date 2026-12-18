'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import {
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Locale } from '../../lib/design/preferences';
import { nutritionCopy } from './nutrition-copy';

const narrow = '(max-width: 1179px)';
function subscribe(update: () => void) {
  const query = window.matchMedia(narrow);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}
export function useNarrowLibrary() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(narrow).matches,
    () => false,
  );
}

export function navigateLibraryRows(event: KeyboardEvent<HTMLDivElement>) {
  if (
    !(event.target instanceof HTMLButtonElement) ||
    !event.target.matches('.fl-row')
  )
    return;
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('.fl-row'),
  );
  const index = rows.indexOf(event.target);
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? rows.length - 1
        : Math.min(
            rows.length - 1,
            Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)),
          );
  event.preventDefault();
  rows[next]?.focus();
}

export function LibraryPanels({
  locale,
  title,
  open,
  onClose,
  children,
  detail,
}: {
  locale: Locale;
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  detail: ReactNode;
}) {
  const isNarrow = useNarrowLibrary();
  const drawer = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ pointer: number; start: number } | null>(null);
  return (
    <div className="fl-panels">
      <div className="fl-card fl-list">{children}</div>
      {isNarrow ? (
        <Dialog.Root
          open={open}
          onOpenChange={(next) => {
            if (!next) onClose();
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fl-overlay" />
            <Dialog.Content
              ref={drawer}
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
              className="nutrition-library fl-card fl-inspector fl-drawer"
              aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                document
                  .querySelector<HTMLElement>('[data-fl-selected=true]')
                  ?.focus();
              }}
            >
              <div
                className="fl-grab"
                aria-hidden
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  swipe.current = {
                    pointer: event.pointerId,
                    start: event.clientY,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drawer.current?.setAttribute('data-dragging', 'true');
                }}
                onPointerMove={(event) => {
                  const active = swipe.current;
                  if (!active || active.pointer !== event.pointerId) return;
                  drawer.current?.style.setProperty(
                    '--fl-drag-y',
                    `${Math.max(0, event.clientY - active.start)}px`,
                  );
                }}
                onPointerUp={(event) => {
                  const active = swipe.current;
                  if (!active || active.pointer !== event.pointerId) return;
                  swipe.current = null;
                  drawer.current?.removeAttribute('data-dragging');
                  if (event.clientY - active.start > 80) onClose();
                  else drawer.current?.style.removeProperty('--fl-drag-y');
                }}
                onLostPointerCapture={() => {
                  if (!swipe.current) return;
                  swipe.current = null;
                  drawer.current?.removeAttribute('data-dragging');
                  drawer.current?.style.removeProperty('--fl-drag-y');
                }}
              />
              <Dialog.Title className="sr-only">{title}</Dialog.Title>
              <Dialog.Close
                className="fl-icon fl-inspector-close"
                aria-label={nutritionCopy(locale).close}
              >
                <X size={16} />
              </Dialog.Close>
              {detail}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : (
        <aside className="fl-card fl-inspector" aria-label={title}>
          {detail}
        </aside>
      )}
    </div>
  );
}

export const macroKeys = ['protein', 'carbs', 'fat'] as const;
export type LibraryMacros = Record<(typeof macroKeys)[number], number | null>;
export function macroShares(values: LibraryMacros, weight = false) {
  if (macroKeys.some((key) => values[key] == null)) return null;
  const amounts = macroKeys.map(
    (key, index) => Number(values[key]) * (weight ? 1 : index === 2 ? 9 : 4),
  );
  const sum = amounts.reduce((a, b) => a + b, 0);
  return sum > 0 ? amounts.map((amount) => amount / sum) : null;
}
export function EnergyBar({
  values,
  weight = false,
  large = false,
}: {
  values: LibraryMacros;
  weight?: boolean;
  large?: boolean;
}) {
  const shares = macroShares(values, weight);
  return (
    <span className={`fl-energy ${large ? 'fl-energy-large' : ''}`} aria-hidden>
      {macroKeys.map((key, index) => (
        <span
          key={key}
          data-macro={key}
          style={{ flexGrow: shares?.[index] ?? 0 }}
          hidden={!shares?.[index]}
        />
      ))}
    </span>
  );
}

export function MacroLegend({ locale }: { locale: Locale }) {
  const copy = nutritionCopy(locale);
  return (
    <div className="fl-legend">
      {macroKeys.map((key) => (
        <span key={key}>
          <i data-macro={key} />
          {copy[key]}
        </span>
      ))}
      <span>{copy.estimated}</span>
    </div>
  );
}
