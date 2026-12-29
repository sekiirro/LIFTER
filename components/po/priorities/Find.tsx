'use client';

/** Looks for a person in everything that waits, and narrows the board to what was not opened yet. */
import { Search, X } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { usePriorities } from './context';
import { useLine } from './use';

const PAUSE = 250;

export function Find({
  field,
  onDown,
}: {
  field: RefObject<HTMLInputElement | null>;
  /** From the field into what it found. */
  onDown: () => void;
}) {
  const { t } = useLine();
  const { find, news } = usePriorities();
  const [text, setText] = useState(find?.text ?? '');
  const [was, setWas] = useState(find?.text ?? '');
  /* Cleared from the board itself. */
  if (find && was !== find.text) {
    setWas(find.text);
    if (find.text !== text.trim()) setText(find.text);
  }
  const set = find?.set;
  const asked = find?.text;
  useEffect(() => {
    const next = text.trim();
    if (!set || next === asked) return;
    const id = setTimeout(() => set(next), next ? PAUSE : 0);
    return () => clearTimeout(id);
  }, [text, set, asked]);
  if (!find) return null;
  return (
    <div className="ln-find">
      {news && (news.n || news.on || find.text) ? (
        <button
          type="button"
          className="ln-news"
          aria-pressed={news.on}
          disabled={!news.n && !news.on}
          onClick={() => news.set(!news.on)}
        >
          {news.on ? <X size={14} aria-hidden /> : <i aria-hidden />}
          <span>{t.news(news.n)}</span>
        </button>
      ) : null}
      <label
        className="ln-field"
        data-busy={find.busy || undefined}
        data-full={text ? true : undefined}
      >
        <Search size={17} aria-hidden />
        <input
          ref={field}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          aria-label={t.find}
          placeholder={t.find}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && text) {
              e.preventDefault();
              e.stopPropagation();
              setText('');
            } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
              e.preventDefault();
              set?.(text.trim());
              onDown();
            }
          }}
        />
        {text ? (
          <button
            type="button"
            aria-label={t.findClear}
            onClick={() => {
              setText('');
              field.current?.focus();
            }}
          >
            <X size={16} aria-hidden />
          </button>
        ) : (
          <kbd aria-hidden>/</kbd>
        )}
      </label>
    </div>
  );
}
