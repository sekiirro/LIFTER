'use client';

import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { Popover, PopoverContent, PopoverTrigger } from './Overlays';

/** Supporting copy that can be hovered, focused, or pinned with a click or tap. */
export function InfoTooltip({ label, text }: { label: string; text: string }) {
  const { locale } = useLocaleMessages();
  const triggerLabel =
    locale === 'ar' ? `معلومات عن ${label}` : `About ${label}`;
  const descriptionId = useId();
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);
  const focused = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function clearClose() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  function scheduleClose() {
    clearClose();
    if (pinned.current || focused.current) return;
    timer.current = setTimeout(() => setOpen(false), 200);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(visible) => {
        clearClose();
        if (!visible) pinned.current = false;
        setOpen(visible);
      }}
    >
      <PopoverTrigger
        type="button"
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-label-secondary transition-colors hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none max-lg:size-11 pointer-coarse:size-11"
        aria-label={triggerLabel}
        aria-describedby={descriptionId}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse') return;
          clearClose();
          setOpen(true);
        }}
        onPointerLeave={scheduleClose}
        onFocus={(event) => {
          focused.current = event.currentTarget.matches(':focus-visible');
          if (focused.current) {
            clearClose();
            setOpen(true);
          }
        }}
        onBlur={() => {
          focused.current = false;
          scheduleClose();
        }}
        onClick={(event) => {
          event.preventDefault();
          clearClose();
          pinned.current = !pinned.current;
          setOpen(pinned.current);
        }}
      >
        <Info size={16} aria-hidden="true" />
      </PopoverTrigger>
      <span id={descriptionId} hidden>
        {text}
      </span>
      <PopoverContent
        aria-label={label}
        sideOffset={2}
        collisionPadding={12}
        onPointerEnter={clearClose}
        onPointerLeave={scheduleClose}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <p className="m-0 whitespace-pre-line px-2 py-1.5 text-sm text-label">
          {text}
        </p>
      </PopoverContent>
    </Popover>
  );
}
