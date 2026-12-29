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
import {
  NothingYet,
  PartFailed,
  Slow,
  StateView,
  type Kind,
} from '../StateView';
import { stateWords } from '../words';
import type { Scene } from './SampleStates';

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
  scene,
  kind,
  base,
  children,
}: {
  scene: Scene;
  kind: OwnerCase;
  base: string;
  children: ReactNode;
}) {
  const { locale } = useShellCopy();
  const ar = locale === 'ar';
  const [now, setNow] = useState<'waiting' | 'state' | 'page' | 'gone'>(
    scene === 'journey' || scene === 'waiting' ? 'waiting' : 'state',
  );
  const tries = useRef(0);
  const router = useRouter();
  const alone = ['root', 'crash', 'suspended', 'none'].includes(scene);
  /* A link from a chat to a client of a gym the reader has left: no net first, then the plain 404. */
  const state = now === 'gone' ? 'lost' : (KIND[scene] ?? 'failed');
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
        <div className="sy-sample-grid">
          <section>
            {now === 'gone' ? (
              <ul className="sy-back">
                {[
                  ['Karim Mahmoud', 41],
                  ['Yasmin Ali', 38],
                  ['Omar Samy', 27],
                ].map(([a, n]) => (
                  <li key={a}>
                    <bdi>{a}</bdi>
                    <span>
                      {ar
                        ? `${n} متابعة الشهر ده`
                        : `${n} check-ins this month`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <PartFailed
                title={
                  locale === 'ar'
                    ? 'شغل المدربين ماظهرش'
                    : 'Your coaches’ work didn’t load'
                }
                ask={async () => {
                  await wait(1400);
                  return ++tries.current > 1;
                }}
                onBack={() => setNow('gone')}
              />
            )}
          </section>
          <Beside
            rows={[
              ['Karim Mahmoud', ar ? '18 عميل' : '18 clients'],
              ['Yasmin Ali', ar ? '22 عميل' : '22 clients'],
              ['Omar Samy', ar ? '11 عميل' : '11 clients'],
            ]}
          />
        </div>
      </main>,
    );
  if (scene === 'empty')
    return framed(
      <main className="sy-sample-part">
        <h1>{locale === 'ar' ? 'المتابعات' : 'Check-ins'}</h1>
        <div className="sy-sample-grid">
          <section>
            <NothingYet
              title={locale === 'ar' ? 'مفيش متابعات لسه' : 'No check-ins yet'}
              body={
                locale === 'ar'
                  ? 'أول متابعة هتظهر هنا.'
                  : 'The first check-in will show here.'
              }
            />
          </section>
          <Beside
            rows={[
              [ar ? 'الباقة' : 'Package', 'Pro'],
              [ar ? 'المدرب' : 'Coach', 'Karim Mahmoud'],
              [ar ? 'بدأ' : 'Started', ar ? 'امبارح' : 'Yesterday'],
            ]}
          />
        </div>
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
      key={state}
      kind={state}
      alone={alone}
      client={state === 'lost' && !alone}
      said={
        scene === 'root'
          ? { act: stateWords[locale].home, other: null }
          : undefined
      }
      name="Nile Strength Club Heliopolis"
      stopped="Nile Strength Club Maadi"
      who={
        scene === 'root' || scene === 'crash' ? undefined : 'Hossam El-Masry'
      }
      ask={async () => {
        await wait(navigator.onLine ? 1400 : 250);
        return navigator.onLine && (++tries.current > 1 || scene === 'left');
      }}
      onBack={() => setNow(scene === 'left' ? 'gone' : 'page')}
      onAct={() => setNow('page')}
      /* Go back and Home bring the sample Home; signing out only opens the real sign-in page. */
      onOther={() =>
        scene === 'suspended' || scene === 'none'
          ? router.push('/login')
          : setNow('page')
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

/** What else such a page holds, so that a part is seen as a part. */
function Beside({ rows }: { rows: [string, string][] }) {
  return (
    <ul>
      {rows.map(([a, b]) => (
        <li key={a}>
          <bdi>{a}</bdi>
          <span>{b}</span>
        </li>
      ))}
    </ul>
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
