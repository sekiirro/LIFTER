'use client';

/** A word in a sentence that can be another word. Press it, pick, and the sentence says the new one. */
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { OUT } from './motion';

export function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; text: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false),
    [at, setAt] = useState(0),
    id = useId(),
    root = useRef<HTMLSpanElement>(null),
    list = useRef<HTMLUListElement>(null),
    now = options.find((o) => o.id === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);
  useEffect(() => {
    if (open) list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at, open]);
  const show = () => {
      setAt(
        Math.max(
          0,
          options.findIndex((o) => o.id === value),
        ),
      );
      setOpen(true);
    },
    take = (o?: { id: T }) => {
      if (o) onChange(o.id);
      setOpen(false);
    };
  return (
    <span
      ref={root}
      className="sx-choice"
      onKeyDown={(e) => {
        if (!open) {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            show();
          }
          return;
        }
        const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (by) {
          e.preventDefault();
          e.stopPropagation();
          setAt((at + by + options.length) % options.length);
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          take(options[at]);
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
        }
        if (e.key === 'Tab') setOpen(false);
      }}
    >
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`${label}: ${now?.text ?? ''}`}
        aria-activedescendant={open ? `${id}${at}` : undefined}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <bdi>{now?.text}</bdi>
        <ChevronDown size={14} strokeWidth={2.6} aria-hidden />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.ul
            ref={list}
            id={id}
            role="listbox"
            aria-label={label}
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.18, ease: OUT }}
          >
            {options.map((o, i) => (
              <li
                key={o.id}
                id={`${id}${i}`}
                role="option"
                aria-selected={o.id === value}
                data-at={i === at || undefined}
                onPointerMove={() => setAt(i)}
                onClick={() => take(o)}
              >
                <bdi>{o.text}</bdi>
                {o.id === value ? (
                  <Check size={15} strokeWidth={2.8} aria-hidden />
                ) : null}
              </li>
            ))}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </span>
  );
}
