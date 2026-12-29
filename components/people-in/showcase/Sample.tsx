'use client';

/** Bringing people in, on invented answers inside the approved frame. Nothing reaches a server.
    0100 000 0001 is taken elsewhere, 0100 000 0002 is in this gym; the scene says what happens on saving. */
import { usePathname, useRouter } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';
import { useDeckContext } from '../../po/deck/context';
import { OwnerFixtures } from '../../po/deck-showcase/OwnerFixtures';
import { DeckFixtures } from '../../po/deck-showcase/DeckFixtures';
import { OFFERS } from '../../po/links/showcase/samples';
import { SampleLinks } from '../../po/links/showcase/SampleLinks';
import { Bring } from '../Bring';
import { digits } from '../model';
import type { Many } from '../People';
import type { Country, Port } from '../store';
import { sheetText } from './rows';

export const SCENES = [
  'busy',
  'lost',
  'lost-out',
  'gone',
  'cut',
  'none',
  'blue',
  'days',
  'po',
] as const;
export type Scene = (typeof SCENES)[number];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Sample({
  scene,
  countries,
  children,
}: {
  scene: Scene;
  countries: Country[];
  children: ReactNode;
}) {
  const base = `/showcase/wo-add/${scene}`;
  const page = (
    <Place scene={scene} countries={countries} base={base}>
      {children}
    </Place>
  );
  if (scene === 'po')
    return (
      <DeckFixtures kind="demo" base={base}>
        {page}
      </DeckFixtures>
    );
  return (
    <OwnerFixtures kind={scene === 'blue' ? 'twin' : 'orange'} base={base}>
      {page}
    </OwnerFixtures>
  );
}
function Place({
  scene,
  countries,
  base,
  children,
}: {
  scene: Scene;
  countries: Country[];
  base: string;
  children: ReactNode;
}) {
  const deck = useDeckContext()!;
  const router = useRouter();
  const path = usePathname();
  const ws = deck.ws?.id;
  /* The frame asks about unsaved work before anything leaves the page. */
  const { guard } = deck;
  const [port, many] = useMemo(
    () =>
      answers(
        scene,
        (to) => guard(() => router.push(`${base}${to}?workspace=${ws ?? ''}`)),
        `${base}/registration-approvals?workspace=${ws ?? ''}`,
      ),
    [scene, base, router, ws, guard],
  );
  if (/registration-links$/.test(path))
    return <SampleLinks key={ws} scene="full" />;
  if (!/clients\/add$/.test(path)) return children;
  /* The frame knows its gym a moment later: nothing may be typed into a page that is about to be another gym's. */
  if (!ws) return null;
  return (
    <Bring
      key={ws}

      offers={scene === 'none' ? [] : OFFERS}
      countries={countries}
      port={port}
      many={many}
      l={deck.locale}
      sample={() =>
        new File(
          [sheetText(scene === 'days' ? 'never' : 'told')],
          'clients-december.csv',
        )
      }
    />
  );
}
function answers(
  scene: Scene,
  go: (to: string) => void,
  approvals: string,
): [Port, Many] {
  let tries = 0,
    asked = 0;
  const inside = new Set<string>();
  return [
    {
      look: async (p) => {
        await wait(380);
        const n = digits(p.phone);
        return n.endsWith('1000000001') || n.endsWith('01000000001')
          ? { phone: 'taken' }
          : n.endsWith('1000000002')
            ? { phone: 'here' }
            : p.email === 'taken@example.com'
              ? { email: 'taken' }
              : {};
      },
      save: async () => {
        await wait(900);
        tries++;
        if (scene === 'gone' && tries === 1) return { status: 'gone' };
        if ((scene === 'lost' || scene === 'lost-out') && tries === 1)
          return { status: 'lost' };
        return { status: 'ok', id: 'sample' };
      },
      find: async () => {
        await wait(1600);
        return scene === 'lost' ? { id: 'sample' } : null;
      },
      approval: () => approvals,
      links: () => go('/registration-links'),
      packages: () => go('/packages'),
      leave: () => go('/clients'),
    },
    {
      save: async (rows) => {
        await wait(230);
        if (scene === 'cut' && ++asked === 12) {
          rows.slice(0, 7).forEach((j) => inside.add(j.person.email));
          return null;
        }
        rows.forEach((j) => inside.add(j.person.email));
        return rows.map(() => 'in');
      },
      find: async (rows) => {
        await wait(900);
        return rows.map((j) => inside.has(j.person.email));
      },
      waiting: approvals,
    },
  ];
}
