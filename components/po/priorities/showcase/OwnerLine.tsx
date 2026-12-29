'use client';

/** The Line of a workspace owner as the product runs it, on invented data. */
import { useState } from 'react';
import { useDeckPage } from '../../deck/context';
import { OwnerBoard } from '../owner/store';
import { TheLine } from '../TheLine';
import type { Scene } from './ownerSamples';
import { samplePort } from './samplePort';

export function OwnerLine({ scene, base }: { scene: Scene; base: string }) {
  const { ws } = useDeckPage();
  return ws ? <One key={ws.id} ws={ws.id} scene={scene} base={base} /> : null;
}
function One({ ws, scene, base }: { ws: string; scene: Scene; base: string }) {
  const [port] = useState(() => samplePort(ws, scene, Date.now(), base));
  return (
    <OwnerBoard
      ws={ws}
      port={port}
      first={
        scene === 'failed'
          ? null
          : scene === 'loading'
            ? undefined
            : scene === 'stale'
              ? { ...port.first, asOf: port.first.asOf - 38 * 60_000 }
              : port.first
      }
    >
      <TheLine />
    </OwnerBoard>
  );
}
