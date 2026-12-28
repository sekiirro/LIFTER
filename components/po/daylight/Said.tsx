'use client';

/** What a row says. A figure moves as one piece and a word is never cut into letters: the old one leaves, then the new one arrives. */
import { useEffect, useState } from 'react';

export function Said({
  b,
  s,
  ltr,
}: {
  b: string;
  s: string;
  /** An amount with its currency reads the same way in both languages. */ ltr?: boolean;
}) {
  const [now, setNow] = useState({ b, s, ltr, turn: 0 });
  const [was, setWas] = useState<typeof now | null>(null);
  if (now.b !== b || now.s !== s) {
    setWas(now);
    setNow({ b, s, ltr, turn: now.turn + 1 });
  }
  useEffect(() => {
    if (!was) return;
    const id = window.setTimeout(() => setWas(null), 110);
    return () => window.clearTimeout(id);
  }, [was]);
  const say = (x: typeof now) => (
    <>
      {x.b ? (
        <b>
          <bdi>{x.b}</bdi>
        </b>
      ) : null}
      <small>{x.s}</small>
    </>
  );
  return (
    <span className="dl-said">
      {was ? (
        <span
          key={`was${was.turn}`}
          data-was
          dir={was.ltr ? 'ltr' : undefined}
          aria-hidden
        >
          {say(was)}
        </span>
      ) : null}
      <span
        key={now.turn}
        data-new={now.turn || undefined}
        dir={ltr ? 'ltr' : undefined}
      >
        {say(now)}
      </span>
    </span>
  );
}
