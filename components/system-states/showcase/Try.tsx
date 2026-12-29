'use client';

/** The states on a real page of the product: the owner's Home on invented people. */
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { deriveGymLight, gymPageCss } from '../../../lib/design/gym-light';
import { GYMS, sample } from '../../home/day/samples';
import { DayProvider, type DayPort } from '../../home/day/store';
import { Line } from '../../home/light/Line';
import { Waiting } from '../../home/light/Waiting';
import { OwnerFixtures } from '../../po/deck-showcase/OwnerFixtures';
import type { OwnerCase } from '../../po/deck-showcase/ownerCases';
import { useShellCopy } from '../../shell/wo/hooks';
import { PartFailed, Slow, StateView, type Kind, type Lay } from '../StateView';
import type { Look, Scene } from './SampleStates';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Home() {
  const [first] = useState(() => sample('busy', GYMS.helio.id));
  const port = useMemo<DayPort>(
    () => ({
      again: async () => first,
      look: async (i) => i,
      after: async () => null,
      approve: async () => 'done',
      record: async () => 'done',
    }),
    [first],
  );
  return (
    <DayProvider first={first} port={port} who="sample-states">
      <Line />
    </DayProvider>
  );
}

const KIND: Partial<Record<Scene, Kind>> = {
  root: 'lost',
  lost: 'lost',
  denied: 'denied',
  failed: 'failed',
  journey: 'failed',
  suspended: 'suspended',
  other: 'other',
  none: 'none',
};

/** Invented answers: the first try fails, the second brings the page. */
export function Try({
  look,
  scene,
  kind,
  base,
  children,
}: {
  look: Look;
  scene: Scene;
  kind: OwnerCase;
  base: string;
  children: ReactNode;
}) {
  const { locale } = useShellCopy();
  const [now, setNow] = useState<'waiting' | 'state' | 'page'>(
    scene === 'journey' || scene === 'waiting' ? 'waiting' : 'state',
  );
  const tries = useRef(0);
  const router = useRouter();
  const alone = scene === 'root' || scene === 'suspended' || scene === 'none';
  const state = KIND[scene] ?? 'failed';
  const framed = (what: ReactNode) => (
    <OwnerFixtures kind={kind} base={base}>
      {what}
      {children}
    </OwnerFixtures>
  );
  if (now === 'page') return framed(<Home />);
  if (scene === 'part')
    return framed(
      <main className="sy-sample-part">
        <h1>{locale === 'ar' ? 'الفريق' : 'Team'}</h1>
        <section>
          <PartFailed
            title={
              locale === 'ar'
                ? 'شغل المدربين ماتحمّلش'
                : 'Your coaches’ work didn’t load'
            }
            ask={async () => {
              await wait(1400);
              return ++tries.current > 1;
            }}
            onBack={() => setNow('page')}
          />
        </section>
      </main>,
    );
  if (now === 'waiting')
    return framed(
      <Then
        after={scene === 'waiting' ? 1e8 : 1300}
        run={() => setNow('state')}
      >
        <Waiting locale={locale} />
        {scene === 'waiting' ? (
          <Slow after={1500} again={() => setNow('page')} />
        ) : null}
      </Then>,
    );
  const view = (
    <StateView
      kind={state}
      lay={look as Lay}
      alone={alone}
      client={state === 'lost' && !alone}
      name="Nile Strength Club Heliopolis"
      stopped="Nile Strength Club Maadi"
      who={scene === 'root' ? undefined : 'Hossam El-Masry'}
      ask={async () => {
        await wait(navigator.onLine ? 1400 : 250);
        return navigator.onLine && ++tries.current > 1;
      }}
      onBack={() => setNow('page')}
      onAct={() => setNow('page')}
      /* Go back and Home bring the sample Home; signing out only opens the real sign-in page. */
      onOther={() =>
        alone && scene !== 'root' ? router.push('/login') : setNow('page')
      }
    />
  );
  return alone ? (
    <>
      <style>{gymPageCss(deriveGymLight(null))}</style>
      {view}
    </>
  ) : (
    framed(view)
  );
}

function Then({
  after,
  run,
  children,
}: {
  after: number;
  run: () => void;
  children: ReactNode;
}) {
  useState(() => {
    if (typeof window !== 'undefined') setTimeout(run, after);
  });
  return children;
}
