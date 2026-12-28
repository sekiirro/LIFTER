'use client';

import { pageKeyAllowed, tellPageKeys } from '../deck/pageKeys';

/** Finds a client by name and goes to the real place. The order itself is never filtered, so no place is ever renumbered. */
import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { put, type Copy, type Words } from './copy';
import type { Result } from './model';

type Hit = { id: string; name: string; where: string };
const LIMIT = 6;

export function Find({
  result,
  old,
  onFound,
  onStart,
  c,
  w,
}: {
  result: Result;
  old?: Result;
  onFound: (id: string) => void;
  /** Just before the field takes the focus and the page with it. */
  onStart: () => void;
  c: Copy;
  w: Words;
}) {
  const [q, setQ] = useState(''),
    [open, setOpen] = useState(false),
    [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null),
    id = useId();
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      if (
        e.shiftKey ||
        (e.code !== 'Slash' && e.key !== '/') ||
        !pageKeyAllowed(e)
      )
        return;
      e.preventDefault();
      onStart();
      input.current?.focus();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });
  useEffect(() => tellPageKeys(c.title, [[c.search, ['/']]]), [c]);
  const term = q.trim().toLowerCase();
  const hits: Hit[] = [];
  if (term) {
    const add = (cid: string, name: string | null, where: string) => {
      if (name?.toLowerCase().includes(term) && !hits.some((h) => h.id === cid))
        hits.push({ id: cid, name, where });
    };
    for (const e of result.entries)
      add(e.id, e.name, put(c.found.row, { n: e.rank }));
    for (const o of result.out ?? []) add(o.id, o.name, c.found.out);
    for (const e of old?.entries ?? [])
      add(e.id, e.name, put(c.found.gone, { month: w.month(old!.month) }));
    hits.sort(
      (a, b) =>
        Number(b.name.toLowerCase().startsWith(term)) -
        Number(a.name.toLowerCase().startsWith(term)),
    );
    hits.length = Math.min(hits.length, LIMIT);
  }
  const show = open && !!term;
  const take = (h?: Hit) => {
    if (!h) return;
    setOpen(false);
    setQ('');
    onFound(h.id);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!hits.length) return;
      e.preventDefault();
      setAt(
        (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      take(hits[at]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      if (q) setQ('');
      else input.current?.blur();
    }
  };
  return (
    <div
      className="lb-find"
      onBlur={(e) =>
        !e.currentTarget.contains(e.relatedTarget) && setOpen(false)
      }
    >
      <Search size={17} aria-hidden />
      <input
        ref={input}
        type="text"
        inputMode="search"
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={show}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={show && hits[at] ? `${id}-${at}` : undefined}
        aria-label={c.search}
        placeholder={c.search}
        value={q}
        onPointerDown={onStart}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setAt(0);
          setOpen(true);
        }}
        onKeyDown={keys}
      />
      {q ? (
        <button
          type="button"
          aria-label={c.clear}
          onClick={() => {
            setQ('');
            input.current?.focus();
          }}
        >
          <X size={16} aria-hidden />
        </button>
      ) : (
        <kbd aria-hidden>/</kbd>
      )}
      <div className="lb-hits" hidden={!show}>
        <ul id={id} role="listbox" aria-label={c.results} hidden={!hits.length}>
          {hits.map((h, i) => (
            <li
              key={h.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              onPointerMove={() => setAt(i)}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => take(h)}
            >
              <bdi>{h.name}</bdi>
              <span>{h.where}</span>
            </li>
          ))}
        </ul>
        <p role="status">
          {show && !hits.length
            ? put(c.noMatch, { q: q.trim(), month: w.month(result.month) })
            : ''}
        </p>
      </div>
    </div>
  );
}
