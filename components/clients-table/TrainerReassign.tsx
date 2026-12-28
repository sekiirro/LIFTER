'use client';

/*
 * P04c C03 trainer reassignment (animated staggered dropdown, uniquesonu). Rendered ONLY for the authorised PO role
 * (CT-TRN-2); everyone else gets the read-only trainer name (CT-TRN-1). Motion = upstream variants (scaleY wrapper,
 * staggered items + icon pop, chevron rotate); the list is portalled to the body so the scrolling table never clips it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';
import type { TrainerFilterOption } from '../../lib/client-directory/filter-options';
import type { ClientsActionsCopy } from '../../lib/client-directory/table-actions-copy';
import { fill } from '../../lib/client-directory/table-copy';
import { useListLook } from './list-look';
import './clients-table.css';

const wrapperVariants = {
  open: {
    scaleY: 1,
    opacity: 1,
    transition: { when: 'beforeChildren', staggerChildren: 0.05 },
  },
  closed: {
    scaleY: 0,
    opacity: 0,
    transition: { when: 'afterChildren', staggerChildren: 0.03 },
  },
} as const;
const itemVariants = {
  open: { opacity: 1, y: 0, transition: { when: 'beforeChildren' } },
  closed: { opacity: 0, y: -15, transition: { when: 'afterChildren' } },
} as const;
const iconVariants = { open: { rotate: 180 }, closed: { rotate: 0 } } as const;

export function TrainerReassign({
  clientName,
  currentName,
  currentId,
  trainers,
  copy,
  unassignedLabel,
  dir,
  onPick,
}: {
  clientName: string;
  currentName: string | null;
  currentId: string | null;
  trainers: TrainerFilterOption[];
  copy: ClientsActionsCopy;
  unassignedLabel: string;
  dir: 'ltr' | 'rtl';
  onPick: (trainer: TrainerFilterOption) => Promise<boolean>;
}) {
  const reduced = Boolean(useReducedMotion());
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; start: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const close = useCallback((focus: boolean) => {
    setOpen(false);
    if (focus) requestAnimationFrame(() => trigger.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const r = trigger.current?.getBoundingClientRect();
      if (r)
        setPos({
          top: r.bottom + 6,
          start: dir === 'rtl' ? window.innerWidth - r.right : r.left,
        });
    };
    place();
    requestAnimationFrame(() =>
      list.current?.querySelector<HTMLElement>('[role=menuitemradio]')?.focus(),
    );
    const down = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!trigger.current?.contains(target) && !list.current?.contains(target))
        close(false);
    };
    // the list is fixed: it follows the trigger when the table or page scrolls
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', down);
    return () => {
      document.removeEventListener('pointerdown', down);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, dir, close]);

  const pick = async (trainer: TrainerFilterOption) => {
    if (busy) return;
    setBusy(true);
    setMessage(copy.trainer.saving);
    const ok = await onPick(trainer);
    setBusy(false);
    setMessage(ok ? copy.trainer.saved : copy.trainer.failed);
    if (ok) close(true);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role=menuitemradio]'),
    );
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(at + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(at - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Tab') close(false);
  };

  const { po } = useListLook(),
    label = currentName ?? unassignedLabel;
  return (
    <>
      <motion.span
        animate={open ? 'open' : 'closed'}
        className="ct-trainer-wrap"
      >
        <button
          ref={trigger}
          type="button"
          className="ct-trainer-btn"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={
            po
              ? `${label}, ${fill(copy.trainer.change, { name: clientName })}`
              : fill(copy.trainer.change, { name: clientName })
          }
          onClick={() => setOpen((v) => !v)}
        >
          <span className={currentName ? 'ct-trainer' : 'ct-trainer ct-muted'}>
            <bdi>{label}</bdi>
          </span>
          <motion.span variants={iconVariants} className="ct-trainer-chevron">
            <ChevronDown aria-hidden="true" />
          </motion.span>
        </button>
      </motion.span>
      <span className="sr-only" role="status" aria-live="polite">
        {message}
      </span>
      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {open && pos ? (
                <motion.ul
                  key="trainers"
                  ref={list}
                  role="menu"
                  dir={dir}
                  aria-label={fill(copy.trainer.change, { name: clientName })}
                  initial={reduced ? { opacity: 0 } : wrapperVariants.closed}
                  animate={reduced ? { opacity: 1 } : 'open'}
                  exit={reduced ? { opacity: 0 } : 'closed'}
                  variants={reduced ? undefined : wrapperVariants}
                  style={{
                    position: 'fixed',
                    top: pos.top,
                    insetInlineStart: pos.start,
                    originY: 0,
                  }}
                  className="ct-trainer-list"
                  onKeyDown={onKeyDown}
                >
                  {trainers.map((trainer) => (
                    <motion.li
                      key={trainer.id}
                      role="presentation"
                      variants={reduced ? undefined : itemVariants}
                    >
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={trainer.id === currentId}
                        className="ct-trainer-opt"
                        disabled={busy}
                        onClick={() => void pick(trainer)}
                      >
                        <bdi>{trainer.name}</bdi>
                        {trainer.id === currentId ? (
                          <Check aria-hidden="true" />
                        ) : null}
                      </button>
                    </motion.li>
                  ))}
                </motion.ul>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </>
  );
}
