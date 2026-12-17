'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export function CopyButton({
  value,
  labels = { copy: 'Copy', copied: 'Copied', unavailable: 'Copy unavailable' },
  className,
}: {
  value: string;
  labels?: { copy: string; copied: string; unavailable: string };
  className?: string;
}) {
  const [state, setState] = useState<'idle' | 'copied' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      setState('error');
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };
  const text =
    state === 'copied'
      ? labels.copied
      : state === 'error'
        ? labels.unavailable
        : labels.copy;
  return (
    <button
      type="button"
      className={cn(
        'inline-flex min-h-11 min-w-24 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground shadow-sm transition-[transform,background-color] duration-150 hover:bg-muted active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        className,
      )}
      onClick={() => void copy()}
      aria-label={text}
      data-copy-state={state}
    >
      {state === 'copied' ? (
        <Check size={15} aria-hidden="true" />
      ) : (
        <Copy size={15} aria-hidden="true" />
      )}
      <span>{text}</span>
      <span className="sr-only" role="status" aria-live="polite">
        {state === 'copied' || state === 'error' ? text : ''}
      </span>
    </button>
  );
}
