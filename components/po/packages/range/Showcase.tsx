'use client';

/** The page on made-up records, for development only. */
import { useState } from 'react';
import type { Locale } from './model';
import { Bones, Frame, Packages, Unread } from './Packages';
import { STATES, samplePort, shopFor, type State } from './sample';

export function Showcase({ locale, state }: { locale: Locale; state: State }) {
  const [first] = useState(() => shopFor(state));
  const [port] = useState(() => samplePort(state, first));
  return (
    <>
      {state === 'loading' || state === 'failed' ? (
        <Frame locale={locale}>
          {state === 'loading' ? <Bones /> : <Unread />}
        </Frame>
      ) : (
        <Packages locale={locale} first={first} port={port} />
      )}
      <nav
        aria-label="Samples"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          padding: '0 32px 24px',
          font: '400 13px/20px var(--font-latin)',
          opacity: 0.75,
        }}
      >
        {STATES.map((s) => (
          <a
            key={s}
            href={`/showcase/po-packages/${s}/packages?workspace=ws-nile`}
            aria-current={s === state || undefined}
          >
            {s}
          </a>
        ))}
      </nav>
    </>
  );
}
