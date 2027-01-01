'use client';
/** Both queues on the invented server. */
import { useState, type ComponentProps } from 'react';
import { Checkins } from '../Checkins';
import { Food } from '../Food';
import { PAGE, type AskRow } from '../port';
import { Pretend } from '../ui';
import { checkinServer, foodServer } from './server';

export function FoodShown({
  kase,
  start,
  base,
  plan = '',
}: {
  kase: string;
  start: ComponentProps<typeof Food>['start'];
  base: string;
  /** Where a client's page stands under `base`, if not at /clients. */
  plan?: string;
}) {
  const [port] = useState(() => foodServer(kase));
  const lab = (a: AskRow) => {
    const q = new URLSearchParams(location.search);
    q.set('request', a.id);
    q.delete('open');
    return `${plan || base}/clients/${a.id}?${q}`;
  };
  return (
    <Pretend value={true}>
      <Food
        port={port}
        offline={kase === 'offline'}
        lab={lab}
        file={(id) => `${base}/clients/${id}`}
        start={start}
      />
    </Pretend>
  );
}
export function CheckinsShown({
  kase,
  start,
  base,
}: {
  kase: string;
  start: ComponentProps<typeof Checkins>['start'];
  base: string;
}) {
  const [port] = useState(() => checkinServer(kase)),
    [first] = useState(() => {
      if (kase === 'slow' || kase === 'failed') return null;
      const all = port.page!({ mine: start.mine, find: start.find, take: 1e5 }),
        at = all.rows.findIndex((r) => r.id === start.open);
      /* A link to somebody further down brings the list that far. */
      return { ...all, rows: all.rows.slice(0, Math.max(PAGE, at + 3)) };
    });
  return (
    <Pretend value={true}>
      <Checkins
        port={port}
        first={first}
        offline={kase === 'offline'}
        file={(id) => `${base}/clients/${id}`}
        today={(id, done) =>
          `${base}?workspace=${new URLSearchParams(location.search).get('workspace') ?? ''}&item=${id}&at=back${done ? '&done=1' : ''}`
        }
        start={start}
      />
    </Pretend>
  );
}
