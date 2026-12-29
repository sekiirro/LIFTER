'use client';

/** The Line of a workspace owner as the product runs it, on invented data. */
import { useMemo, useState } from 'react';
import { useDeckPage } from '../../deck/context';
import { PrioritiesContext, type Priorities } from '../context';
import { planFor } from '../owner/ownerPlan';
import { TheLine } from '../TheLine';
import { sampleFor, type Scene } from './ownerSamples';

export function OwnerLine({ scene, base }: { scene: Scene; base: string }) {
  const { ws } = useDeckPage();
  return ws ? <Board key={ws.id} ws={ws.id} scene={scene} base={base} /> : null;
}
function Board({
  ws,
  scene,
  base,
}: {
  ws: string;
  scene: Scene;
  base: string;
}) {
  const [now] = useState(() => Date.now());
  const [stale, setStale] = useState(scene === 'stale');
  const [status, setStatus] = useState<Priorities['status']>(
    scene === 'failed' ? 'failed' : scene === 'loading' ? 'loading' : 'ready',
  );
  const [bad, setBad] = useState(scene === 'part');
  const [busy, setBusy] = useState(false);
  const { items, coaches } = useMemo(
    () => sampleFor(ws, scene, now, base),
    [ws, scene, now, base],
  );
  const plan = useMemo(() => planFor(coaches), [coaches]);
  const again = async () => {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 700));
    setBusy(false);
    setStale(false);
    setStatus('ready');
  };
  const page: Priorities = {
    plan,
    now: stale ? now - 38 * 60_000 : now,
    status,
    stale,
    busy,
    items,
    last: null,
    dismiss: () => {},
    retry: () => void again(),
    rowsFailed: (key) => bad && key === 'checkin:c0',
    retryRows: async () => {
      await new Promise((r) => setTimeout(r, 600));
      setBad(false);
    },
    seen: () => {},
    hrefOf: (i) => `${base}/list?workspace=${ws}&kind=${i.kind}&who=${i.ws}`,
  };
  return (
    <PrioritiesContext value={page}>
      <TheLine />
    </PrioritiesContext>
  );
}
