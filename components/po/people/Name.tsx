'use client';

/**
 * The name is the heading, and the heading is the field. The heading itself never leaves: it keeps the size and the line breaks,
 * and the field lies exactly over it. What was under the name gives its line to Save and Cancel, so nothing on the page moves.
 */
import { Check, Pencil, X } from 'lucide-react';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { put } from './copy';
import {
  cleanName,
  isNameAllowed,
  type Person,
} from '../../../lib/platform-owner/people';
import { useTeam } from './store';
import { moreFor } from './words';

const MAX = 80;
export function Name({ p, children }: { p: Person; children: ReactNode }) {
  const { t, locale, rename } = useTeam();
  const m = moreFor(locale),
    id = useId();
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  /* Saving found another name there, given somewhere else a moment ago: that one is shown, never covered by what was typed here. */
  const [tried, setTried] = useState(false),
    [was, setWas] = useState(p.name);
  if (was !== p.name) {
    setWas(p.name);
    setTried(false);
    if (tried) {
      setText(null);
      setAsked(false);
    }
  }
  const pen = useRef<HTMLButtonElement>(null),
    box = useRef<HTMLTextAreaElement>(null);
  const on = text !== null,
    clean = cleanName(text ?? ''),
    short = on && clean.length < 2,
    odd = on && !short && !isNameAllowed(clean),
    left = MAX - (text ?? '').length;
  useLayoutEffect(() => {
    if (on) {
      box.current?.focus({ preventScroll: true });
      box.current?.select();
    }
  }, [on]);
  const done = () => {
    setText(null);
    setAsked(false);
    requestAnimationFrame(() => pen.current?.focus({ preventScroll: true }));
  };
  const save = async () => {
    if (busy) return;
    if (short || odd) {
      setAsked(true);
      box.current?.focus();
      return;
    }
    if (clean === p.name) return done();
    setBusy(true);
    setTried(true);
    const ok = await rename(p.id, clean);
    setBusy(false);
    if (ok) done();
    else box.current?.focus();
  };
  const says = odd
    ? t.nameLetters
    : short && (asked || !clean)
      ? m.nameShort
      : left <= 12
        ? put(m.nameLeft, { n: left })
        : m.nameHint;
  return (
    <header
      className="ptr-na"
      data-on={on || undefined}
      data-busy={busy || undefined}
    >
      <div className="ptr-na-line">
        <div className="ptr-na-name">
          {/* The space keeps an empty name one line high. */}
          <h2 aria-hidden={on || undefined}>
            <bdi>{on ? text || '\u00a0' : p.name}</bdi>
          </h2>
          {on ? (
            <textarea
              ref={box}
              rows={1}
              dir="auto"
              value={text}
              maxLength={MAX}
              readOnly={busy}
              spellCheck={false}
              autoComplete="off"
              enterKeyHint="done"
              aria-label={t.theirName}
              aria-invalid={odd || (short && asked) || undefined}
              aria-describedby={id}
              onChange={(e) => {
                setTried(false);
                setText(e.target.value.replace(/[\r\n\t]+/g, ' '));
                if (asked && e.target.value.trim().length >= 2) setAsked(false);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void save();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!busy) done();
                }
              }}
            />
          ) : null}
          <span className="ptr-na-ink" aria-hidden />
        </div>
        <button
          ref={pen}
          type="button"
          className="ptr-tm-ico ptr-na-pen"
          aria-label={t.rename}
          title={t.rename}
          tabIndex={on ? -1 : undefined}
          aria-hidden={on || undefined}
          onClick={() => setText(p.name)}
        >
          <Pencil size={16} aria-hidden />
        </button>
      </div>
      <div className="ptr-na-under">
        <div className="ptr-na-rest" inert={on ? true : undefined}>
          {children}
        </div>
        <div className="ptr-na-do" inert={on ? undefined : true}>
          <button
            type="button"
            className="ptr-tm-btn"
            data-main
            aria-disabled={busy || short || odd || undefined}
            onClick={() => void save()}
          >
            <Check size={16} strokeWidth={2.6} aria-hidden />
            {t.save}
          </button>
          <button
            type="button"
            className="ptr-tm-btn"
            data-quiet
            onClick={() => {
              if (!busy) done();
            }}
          >
            <X size={16} aria-hidden />
            {t.cancel}
          </button>
          <span
            id={id}
            role="status"
            data-hint={says === m.nameHint || undefined}
            data-bad={odd || (short && (asked || !clean)) || undefined}
          >
            {on ? says : ''}
          </span>
        </div>
      </div>
    </header>
  );
}
