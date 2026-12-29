'use client';

/** One line that takes what somebody has. The words stay as they were written; what was understood in them is lit. */
import { useMemo, useState, type ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { Facts, Name } from './Facts';
import { pieces } from './read';
import type { Newcomer } from './store';
import { wordsFor } from './words';

export function Line({
  who,
  l,
  solid,
  children,
}: {
  who: Newcomer;
  l: Locale;
  solid?: boolean;
  children: ReactNode;
}) {
  const t = wordsFor(l);
  const [text, setText] = useState('');
  const found = useMemo(() => pieces(text), [text]);
  const marked: ReactNode[] = [];
  let at = 0;
  for (const p of found) {
    marked.push(
      text.slice(at, p.from),
      <mark key={p.from}>{text.slice(p.from, p.to)}</mark>,
    );
    at = p.to;
  }
  marked.push(text.slice(at));
  return (
    <>
      {solid ? null : (
        <div className="pi-any">
          <label>
            <span>{t.paste}</span>
            <span className="pi-any-box" data-copy={text || t.pasteEg}>
              <span aria-hidden className="pi-any-lit">
                {marked}
              </span>
              <textarea
                rows={1}
                value={text}
                placeholder={t.pasteEg}
                spellCheck={false}
                onChange={(e) => {
                  const v = e.target.value;
                  setText(v);
                  const got = pieces(v);
                  if (got.length) who.land(got);
                }}
              />
            </span>
          </label>
        </div>
      )}
      <div className="pi-record">
        <div className="pi-person" data-small>
          <Name who={who} l={l} solid={solid} />
          <Facts who={who} l={l} solid={solid} />
        </div>
        <div className="pi-side">{children}</div>
      </div>
    </>
  );
}
