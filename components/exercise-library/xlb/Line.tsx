'use client';

import { Plus } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

/** Text that turns into a field where it stands. */
export function Line({
  value,
  label,
  empty,
  lang,
  multi,
  max,
  check,
  onSave,
  onClose,
  className,
  children,
}: {
  /** Given when it is opened by something else: it starts as a field and says when it is left. */ onClose?: () => void;
  value: string;
  label: string;
  empty: string;
  lang?: string;
  multi?: boolean;
  /** How many characters it holds. */ max?: number;
  check?: (v: string) => string | null;
  onSave: (v: string) => void;
  className?: string;
  children?: ReactNode;
}) {
  const [text, setText] = useState<string | null>(onClose ? value : null);
  const [bad, setBad] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = (back = false) => {
    setText(null);
    setBad(null);
    if (onClose) onClose();
    else if (back) requestAnimationFrame(() => button.current?.focus());
  };
  const done = (back = false) => {
    if (text === null) return;
    const v = text.trim();
    const problem = v ? (check?.(v) ?? null) : null;
    if (problem) return setBad(problem);
    if (v !== value) onSave(v);
    close(back);
  };
  if (text === null)
    return (
      <button
        ref={button}
        type="button"
        className={`xlb-line-text ${className ?? ''}`}
        data-empty={!value || undefined}
        aria-label={value ? `${label}: ${value}` : undefined}
        onClick={() => setText(value)}
      >
        {children ??
          (value ? (
            <bdi lang={lang}>{value}</bdi>
          ) : (
            <>
              {!value && <Plus aria-hidden size={15} />}
              {empty}
            </>
          ))}
      </button>
    );
  const Tag = multi ? 'textarea' : 'input';
  return (
    <span className="xlb-line-edit">
      <Tag
        autoFocus
        className={`xlb-input ${className ?? ''}`}
        lang={lang}
        dir={lang === 'ar' ? 'rtl' : lang === 'en' ? 'ltr' : 'auto'}
        aria-label={label}
        aria-invalid={!!bad}
        value={text}
        rows={multi ? 3 : undefined}
        maxLength={max ?? (multi ? 500 : 300)}
        onChange={(c) => (setText(c.target.value), setBad(null))}
        onBlur={() => (bad ? undefined : done())}
        onKeyDown={(k) => {
          if (
            k.key !== 'Escape' &&
            (k.key !== 'Enter' || (multi && k.shiftKey))
          )
            return;
          k.preventDefault();
          if (k.key === 'Enter') return done(true);
          k.stopPropagation();
          close(true);
        }}
      />
      {bad && (
        <span role="alert" className="xlb-problem">
          {bad}
        </span>
      )}
    </span>
  );
}
