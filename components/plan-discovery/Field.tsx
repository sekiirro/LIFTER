'use client';

/*
 * The field coaches write in. The words stay words: what is understood gets a highlighter stroke where it
 * stands, instead of turning into a chip that jumps away. Typing, selection, spelling and Arabic shaping
 * stay entirely the browser's; the strokes are a silent layer under the real text.
 */
import { Search, X } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { key as wordKey, LEXICON } from '../../lib/plan-discovery/lexicon';
import { parseQuery } from '../../lib/plan-discovery/parse';
import type { Part } from '../../lib/plan-discovery/types';
import { discoveryCopy } from './copy';
import { Keys, usePrefersReducedMotion } from './bits';
import { Marker } from './Marker';
import type { Discovery } from './use-unified';
import { WordEditor } from './WordEditor';

export type FieldHandle = {
  focus: () => void;
  node: HTMLTextAreaElement | null;
  markFor: (index: number) => HTMLElement | null;
};

const known = (part: Part) => part.condition.kind !== 'text';
/** A mark keeps its identity while its words are still being typed, so the stroke is drawn once. */
function markKeys(parts: Part[]): string[] {
  const seen = new Map<string, number>();
  return parts.map((part) => {
    const c = part.condition;
    const base = c.kind === 'number' ? `n:${c.field}` : c.kind;
    const at = seen.get(base) ?? 0;
    seen.set(base, at + 1);
    return `${base}:${at}`;
  });
}

function Marked({
  text,
  parts,
  refs,
}: {
  text: string;
  parts: Part[];
  refs?: (index: number, node: HTMLElement | null) => void;
}) {
  const keys = markKeys(parts);
  const out: ReactNode[] = [];
  let at = 0;
  parts.forEach((part, i) => {
    if (part.start > at)
      out.push(<span key={`t${i}`}>{text.slice(at, part.start)}</span>);
    out.push(
      <mark
        key={keys[i]}
        data-known={known(part) || undefined}
        data-assumed={part.assumed || undefined}
        data-not={
          (part.condition.kind === 'food' && part.condition.exclude) ||
          undefined
        }
        ref={(node) => refs?.(i, node)}
      >
        {text.slice(part.start, part.end)}
      </mark>,
    );
    at = part.end;
  });
  out.push(<span key="end">{text.slice(at)}</span>);
  return <>{out}</>;
}

/** Writes an example, lets the strokes land, then moves on. Stops for good after the last one. */
function useExamples(examples: readonly string[], on: boolean) {
  const calm = usePrefersReducedMotion();
  const [at, setAt] = useState({ i: 0, n: 0 });
  const example = examples[at.i] ?? '';
  useEffect(() => {
    if (!on || calm || !example) return;
    const done = at.n >= example.length;
    if (done && at.i === examples.length - 1) return;
    const timer = setTimeout(
      () =>
        setAt((old) =>
          done ? { i: old.i + 1, n: 0 } : { ...old, n: old.n + 1 },
        ),
      done ? 2400 : at.n === 0 ? 500 : 42,
    );
    return () => clearTimeout(timer);
  }, [on, calm, example, at, examples.length]);
  return { shown: calm ? example : example.slice(0, at.n), whole: example };
}

/** The rest of a word that has been started: "تنش" offers "تنشيف". */
function completion(text: string, d: Discovery): string | null {
  const last = /(?:^|\s)([\p{L}]{2,})$/u.exec(text)?.[1];
  if (!last) return null;
  const start = wordKey(last);
  if (!start || LEXICON.has(start) || d.port.foods.has(start)) return null;
  const offered = (d.answer?.words ?? [])
    .map((w) => w.condition)
    .flatMap((c) => (c.kind === 'food' ? [c.food] : []));
  const COMMON =
    d.locale === 'ar' || /[\u0600-\u06ff]/.test(last)
      ? [
          'تنشيف',
          'تضخيم',
          'تثبيت',
          'إعادة تشكيل',
          'سعرة',
          'وجبات',
          'بروتين',
          'أقل من',
          'أكتر من',
          'اقتصادي',
          'سريع',
          'مصري',
          'رمضان',
          'بدايل',
          'نباتي',
          'من غير',
        ]
      : [
          'cut',
          'bulk',
          'maintenance',
          'recomp',
          'kcal',
          'protein',
          'meals',
          'under',
          'over',
          'budget',
          'quick',
          'egyptian',
          'without',
        ];
  const found = [...COMMON, ...offered, ...d.port.foods.keys()].find(
    (word) => wordKey(word).startsWith(start) && wordKey(word) !== start,
  );
  return found ?? null;
}

export const Field = forwardRef<
  FieldHandle,
  {
    d: Discovery;
    examples: readonly string[];
    large?: boolean;
    /** The example is gone over with one stroke of a marker, instead of a mark on every word. */ marker?: boolean;
    autoFocus?: boolean;
    onKey?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  }
>(function Field({ d, examples, large, marker, autoFocus, onKey }, handle) {
  const c = discoveryCopy(d.locale);
  const input = useRef<HTMLTextAreaElement>(null);
  const marks = useRef<(HTMLElement | null)[]>([]);
  const [editing, setEditing] = useState<{
    index: number;
    rect: DOMRect;
  } | null>(null);
  const [atEnd, setAtEnd] = useState(true);
  const formed = useRef<{ key: string; end: number } | null>(null);
  const { text, query } = d;
  const empty = !text;
  const example = useExamples(examples, empty);
  const exampleParts = useMemo(
    () =>
      parseQuery(example.shown, { foods: d.port.foods, tags: d.port.tags })
        .parts,
    [example.shown, d.port],
  );
  const rest = atEnd && !empty ? completion(text, d) : null;

  useImperativeHandle(
    handle,
    () => ({
      focus: () => input.current?.focus(),
      get node() {
        return input.current;
      },
      markFor: (index) => marks.current[index] ?? null,
    }),
    [],
  );
  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  // Remember a word the moment it is understood: one Backspace right then takes the reading back.
  const before = useRef<string[]>([]);
  useLayoutEffect(() => {
    const keys = markKeys(query.parts);
    const fresh = keys.findIndex(
      (k, i) => known(query.parts[i]!) && !before.current.includes(k),
    );
    const part = query.parts[fresh];
    formed.current =
      part && part.condition.kind !== 'number' && part.end === text.length
        ? { key: keys[fresh]!, end: part.end }
        : null;
    before.current = keys.filter((_, i) => known(query.parts[i]!));
  }, [query, text]);

  const write = useCallback(
    (value: string) => {
      d.setText(value.replace(/\n/g, ' '));
    },
    [d],
  );
  const acceptRest = () => {
    if (!rest) return false;
    write(text.replace(/[\p{L}]+$/u, `${rest} `));
    return true;
  };

  return (
    <div
      className="pd-field"
      data-large={large || undefined}
      data-waiting={d.waiting || undefined}
    >
      <Search aria-hidden className="pd-field-icon" size={large ? 22 : 18} />
      <div
        className="pd-write"
        onPointerDown={(e) => {
          if (e.target !== input.current) {
            e.preventDefault();
            input.current?.focus();
          }
        }}
      >
        <div
          className="pd-mirror"
          aria-hidden
          dir="auto"
          data-example={empty || undefined}
        >
          {empty ? (
            <>
              {marker ? (
                <Marker text={example.shown} whole={example.whole} />
              ) : (
                <Marked text={example.shown} parts={exampleParts} />
              )}
              {example.shown && example.shown === example.whole && (
                <span className="pd-hint">
                  <Keys combo="tab" />
                </span>
              )}
            </>
          ) : (
            <>
              <Marked
                text={text}
                parts={query.parts}
                refs={(i, node) => {
                  marks.current[i] = node;
                }}
              />
              {rest && (
                <span className="pd-hint" key={rest}>
                  {rest}
                  <Keys combo="tab" />
                </span>
              )}
            </>
          )}
          {'\u200b'}
        </div>
        <textarea
          ref={input}
          rows={1}
          dir="auto"
          value={text}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          enterKeyHint="search"
          aria-label={c.fieldLabel}
          placeholder=""
          aria-autocomplete="inline"
          onChange={(e) => write(e.target.value)}
          onSelect={(e) =>
            setAtEnd(
              e.currentTarget.selectionStart === e.currentTarget.value.length,
            )
          }
          onClick={() => {
            const node = input.current!;
            if (node.selectionStart !== node.selectionEnd) return;
            const index = query.parts.findIndex(
              (p) =>
                known(p) &&
                node.selectionStart > p.start &&
                node.selectionStart < p.end,
            );
            const mark = marks.current[index];
            setEditing(
              mark ? { index, rect: mark.getBoundingClientRect() } : null,
            );
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey) {
              if (empty && example.whole) {
                e.preventDefault();
                write(example.whole);
                return;
              }
              if (acceptRest()) {
                e.preventDefault();
                return;
              }
            }
            if (
              e.key === 'Backspace' &&
              formed.current &&
              e.currentTarget.selectionStart === e.currentTarget.selectionEnd &&
              e.currentTarget.selectionStart === formed.current.end
            ) {
              const part =
                query.parts[markKeys(query.parts).indexOf(formed.current.key)];
              if (part) {
                e.preventDefault();
                formed.current = null;
                d.asPlainText(part);
                return;
              }
            }
            if (e.key === 'Escape' && editing) {
              e.preventDefault();
              e.stopPropagation();
              setEditing(null);
              return;
            }
            onKey?.(e);
            if (e.key === 'Enter' && !e.defaultPrevented) e.preventDefault();
          }}
        />
      </div>
      {!empty && (
        <button
          type="button"
          className="pd-icon"
          aria-label={c.clear}
          onClick={() => {
            write('');
            input.current?.focus();
          }}
        >
          <X size={16} aria-hidden />
        </button>
      )}
      {editing && query.parts[editing.index] && (
        <WordEditor
          d={d}
          part={query.parts[editing.index]!}
          rect={editing.rect}
          onClose={() => {
            setEditing(null);
            input.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
});
