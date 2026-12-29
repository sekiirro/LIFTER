'use client';

/** The Line of a workspace owner as the product runs it, on invented data. */
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useDeckPage } from '../../deck/context';
import { PrioritiesContext, type Priorities } from '../context';
import { planFor } from '../owner/ownerPlan';
import { TheLine } from '../TheLine';
import { TreatmentContext } from '../owner/cards';
import { ownerWords } from '../owner/words';
import { countOf, type Item } from '../model';
import { sampleFor, type Scene } from './ownerSamples';
import { kept } from './place';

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
  const { locale } = useDeckPage();
  const treatment = useSearchParams().get('cards');
  const [sample] = useState(() => {
    const all = sampleFor(ws, scene, now, base);
    const { done, stood } = kept(ws);
    const items = all.items.flatMap((i) => without(i, done));
    /* Whoever stood on somebody who is settled now stands on the next one in that row. */
    const row = stood && items.find((i) => i.key === stood.key);
    const list = row ? peopleOf(row) : [];
    const same = list.find((p) => p.id === stood?.id);
    const back = row
      ? {
          key: row.key,
          id: (same ?? list[Math.min(stood.at, list.length - 1)])?.id,
          settled: stood && !same ? stood.name : undefined,
        }
      : null;
    return {
      ...all,
      items,
      back,
      gone: stood && !same ? stood : null,
      was: all.items,
    };
  });
  const { items, coaches, back } = sample;
  /* Forgotten only once it is on the screen: a render that React throws away must not use it up. */
  useEffect(() => {
    kept(ws).stood = null;
  }, [ws]);
  const [last, setLast] = useState<Priorities['last']>(() => {
    /* The whole row is done: there is no card left to say it in. */
    const gone = sample.back ? null : sample.gone;
    const item = gone && sample.was.find((i) => i.key === gone.key);
    return item
      ? { id: 1, item, n: 1, says: ownerWords(locale).settled(gone.name) }
      : null;
  });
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
    last,
    back,
    leave: (item, p) => {
      const list = peopleOf(item);
      kept(ws).stood = {
        key: item.key,
        id: p.id,
        name: p.name,
        at: list.findIndex((x) => x.id === p.id),
      };
    },
    dismiss: () => setLast(null),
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
    <TreatmentContext
      value={treatment === 'b' || treatment === 'c' ? treatment : 'a'}
    >
      <PrioritiesContext value={page}>
        <TheLine />
      </PrioritiesContext>
    </TreatmentContext>
  );
}

function without(i: Item, done: ReadonlySet<string>): Item[] {
  const cut = <T extends { id: string }>(list: T[]) =>
    list.filter((p) => !done.has(p.id));
  if ('rows' in i) {
    const rows = cut(i.rows);
    const n = countOf(i) - (i.rows.length - rows.length);
    return n
      ? [
          {
            ...i,
            rows,
            n,
            since: Date.now() - (rows[0]?.days ?? 0) * 86_400_000,
          },
        ]
      : [];
  }
  if ('people' in i && i.kind !== 'smaller') {
    const people = cut(i.people);
    const n = i.n - (i.people.length - people.length);
    const band = (p: { at: number | null }) => {
      const d = (Date.now() - (p.at ?? 0)) / 86_400_000;
      return d >= 7 ? 0 : d >= 3 ? 1 : d >= 1 ? 2 : 3;
    };
    const left = i.people.filter((p) => done.has(p.id)).map(band);
    const ages =
      'ages' in i && i.ages
        ? { ages: i.ages.map((x, k) => x - left.filter((b) => b === k).length) }
        : {};
    return n
      ? [
          {
            ...i,
            ...ages,
            people,
            n,
            since: i.kind === 'ending' ? null : (people[0]?.at ?? i.since),
          } as Item,
        ]
      : [];
  }
  return [i];
}

const peopleOf = (i: Item): readonly { id: string; name: string }[] =>
  'rows' in i ? i.rows : 'people' in i && i.kind !== 'smaller' ? i.people : [];
