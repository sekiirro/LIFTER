'use client';

/** Words that light up in the colour of the answer they ask for. */
import {
  forwardRef,
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type TextareaHTMLAttributes,
} from 'react';
import type { KindId } from '../../lib/forms/engine/kinds';
import { FAMILY } from './glyphs';
import { litOf } from './reason';

function parts(text: string, kind: KindId | null) {
  const lit = kind ? litOf(text, kind) : null;
  return lit
    ? ([
        text.slice(0, lit.from),
        text.slice(lit.from, lit.to),
        text.slice(lit.to),
      ] as const)
    : ([text, '', ''] as const);
}

export const LitText = memo(function LitText({
  text,
  kind,
}: {
  text: string;
  kind: KindId;
}) {
  const [a, word, b] = parts(text, kind);
  return (
    <>
      {a}
      {word ? (
        <span className="fr-lit" data-f={FAMILY[kind]}>
          {word}
        </span>
      ) : null}
      {b}
    </>
  );
});

/** A plain text box whose words are drawn underneath it, so the browser keeps doing everything a text box should. */
export const LitInput = forwardRef<
  HTMLTextAreaElement,
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value'> & {
    value: string;
    kind: KindId | null;
    onEnter?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  }
>(function LitInput(
  { value, kind, className = '', onEnter, onKeyDown, ...rest },
  outer,
) {
  const inner = useRef<HTMLTextAreaElement | null>(null);
  const [a, word, b] = useMemo(() => parts(value, kind), [value, kind]);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const fit = () => {
      el.style.blockSize = '0px';
      el.style.blockSize = `${el.scrollHeight}px`;
    };
    fit();
    let w = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth !== w) {
        w = el.clientWidth;
        fit();
      }
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [value]);
  const dir = rest.lang
    ? rest.lang === 'ar'
      ? 'rtl'
      : 'ltr'
    : value
      ? 'auto'
      : undefined;
  return (
    <span className={`fr-li ${className}`}>
      <span className="fr-li-ink" aria-hidden dir={dir}>
        {a}
        {word ? (
          <span
            key={`${kind}${word.split(/\s/)[0]}`}
            className="fr-lit fr-lit-new"
            data-f={kind ? FAMILY[kind] : undefined}
          >
            {word}
          </span>
        ) : null}
        {b}
        {'\u200b'}
      </span>
      <textarea
        ref={(el) => {
          inner.current = el;
          if (typeof outer === 'function') outer(el);
          else if (outer) outer.current = el;
        }}
        rows={1}
        value={value}
        spellCheck={false}
        {...rest}
        dir={dir}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (
            e.key === 'Enter' &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            !e.defaultPrevented
          ) {
            e.preventDefault();
            onEnter?.(e);
          }
        }}
      />
    </span>
  );
});
