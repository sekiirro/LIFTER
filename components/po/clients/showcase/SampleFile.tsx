'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here */

/** The real client file on an invented client, for both owners. The page, its port and what follows a lost answer are the product's; only the records are made up. */
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef } from 'react';
import type { PlaceInList } from '../../../../lib/client-directory/owner-list.server';
import { useChosenPlace } from '../../../tp/clients/chosen';
import { CoachContact, coachPowers } from '../../../tp/client-file/parts';
import { useShellCopy } from '../../../shell/wo/hooks';
import { ClientFile } from '../ClientFile';
import { LabHead } from '../LabHead';
import type { Client } from '../model';
import type { Done, Port, Why } from '../port';
import { answersOf, db, ME, meanwhile, seen, type Kept } from './file';
import { settle, wait } from './Sample';
import type { Scene } from './scenes';

const LAG = 350;
export function samplePort(
  kept: Kept,
  scene: Scene,
  ar: boolean,
  id: string,
): (now: () => Client) => Port {
  const k = kept;
  let blind = 0,
    met = false,
    fails = scene === 'flaky' ? 1 : 0;
  const pause = () => wait(scene === 'slow' ? 2500 : LAG);
  const log: string[] = [];
  /* One key for one intent, as in the product. */
  const keys = new Map<string, string>();
  return (now) => {
    const run = async (what: string, f: () => string): Promise<Done> => {
      log.push(what);
      (window as unknown as { __did: string[] }).__did = log;
      await pause();
      if (scene === 'refused') return { ok: false, why: 'failed' };
      if (scene === 'lostno') throw new Error('no line');
      if (scene === 'meanwhile' && !met) {
        met = true;
        meanwhile(k);
      }
      const said = f();
      log.push(`${what}=${said}`);
      if (said === 'ok' && what === 'review') settle(id);
      if (scene === 'lost' || scene === 'blind') {
        if (scene === 'blind') blind = 1;
        throw new Error('no answer');
      }
      return said === 'ok' ? { ok: true } : { ok: false, why: said as Why };
    };
    const rev = () => now().sub?.freezeRev ?? -1;
    return {
      read: async () => {
        await pause();
        if (blind-- > 0) return null;
        return seen({ ...k, raw: { ...k.raw, now: new Date().toISOString() } });
      },
      answers: async (ids) => {
        await pause();
        if (fails-- > 0) return null;
        return answersOf(k, ids, ar);
      },
      olderTerms: async () => null,
      olderReadings: async () => null,
      searchNotes: async (w) => {
        await pause();
        return k.more.notes.filter((x) => x.text.toLowerCase().includes(w));
      },
      olderNotes: async () => null,
      freeze: (d) => run('freeze', () => db.freeze(k, d, rev())),
      stopFreeze: (f) => run('stop', () => db.thaw(k, f, 'stop', rev())),
      undoFreeze: (f) => run('undo', () => db.thaw(k, f, 'undo', rev())),
      renew: (o) =>
        run('renew', () => db.renew(k, o, now().sub?.renewRev ?? -1)),
      /* What only the Platform Owner has is not in a gym owner's port at all. */
      ...(k.eye === 'po'
        ? {
            judges: true as const,
            abroad: true as const,
            less: {
              offers: async () => null,
              plan: async () => ({
                ok: false as const,
                why: 'failed' as const,
              }),
              move: async () => ({
                ok: false as const,
                why: 'failed' as const,
              }),
              drop: async () => ({
                ok: false as const,
                why: 'failed' as const,
              }),
            },
            dropNote: (x: string) => run('drop', () => db.dropNote(k, x)),
            coach: (x: string) =>
              run('coach', () => {
                k.raw.coach = x;
                return 'ok';
              }),
          }
        : k.eye === 'coach'
          ? { ...coachPowers, open: async () => ({ ok: true as const }) }
          : {
              /* Stands for the shared upgrade, which is W02-D-money's. */
              upgrade: () => {
                log.push('upgrade');
                window.dispatchEvent(new Event('sample:upgrade'));
              },
            }),
      ...(k.eye === 'po'
        ? {}
        : { mayEdit: (x: Client['notes'][number]) => x.by === ME[k.eye] }),
      addReading: (t, v, on) => run('reading', () => db.reading(k, t, v, on)),
      correct: (x, v, s) => run('correct', () => db.correct(k, x, v, s)),
      reviewed: (x) => run('review', () => db.review(k, x)),
      addNote: async (text, pin) => {
        const intent = text.trim(),
          key = keys.get(intent) ?? crypto.randomUUID();
        keys.set(intent, key);
        const done = await run('note', () => db.addNote(k, text, pin, key));
        if (done.ok) keys.delete(intent);
        return done.ok ? { ok: true, id: `d${key.slice(1)}` } : done;
      },
      editNote: (x, text) => run('edit', () => db.editNote(k, x, text)),
      pinNote: (x, on) => run('pin', () => db.pinNote(k, x, on)),
      goal: (g) =>
        run('goal', () => {
          k.more = { ...k.more, goal: g };
          return 'ok';
        }),
      intake: (f) =>
        run('intake', () => {
          k.more = {
            ...k.more,
            intake: {
              ...k.more.intake,
              state: 'assigned',
              form: k.more.intake.choices.find((x) => x.id === f)!.title,
            },
          };
          return 'ok';
        }),
      recovery: async () => {
        await pause();
        if (scene === 'lost' || scene === 'lostno' || scene === 'blind')
          throw new Error('no answer');
        if (scene === 'refused') return { ok: false, why: 'limited' };
        return {
          ok: true,
          link: 'https://lifter.example/recover/8f1c-sample-only',
        };
      },
    };
  };
}

export function SampleFile({
  kept,
  place,
  list,
  scene,
}: {
  kept: Kept;
  place: PlaceInList;
  list: string;
  scene: Scene;
}) {
  const { locale } = useShellCopy(),
    tab = useSearchParams().get('tab'),
    first = useMemo(() => seen(kept), [kept]),
    make = useMemo(
      () => samplePort({ ...kept }, scene, locale === 'ar', first.id),
      [first.id, kept, locale, scene],
    );
  const at = useChosenPlace(list, first.id, place) as PlaceInList;
  if (tab === 'nutrition' || tab === 'workout')
    return (
      <main data-client-record={first.id}>
        <LabHead
          id={first.id}
          ws={first.ws}
          name={first.name}
          life={first.life}
          tab={tab}
          list={list}
          from={null}
          place={at}
        />
        <p style={{ padding: 40, color: 'var(--label-2-solid)' }}>
          {locale === 'ar' ? 'هنا المعمل نفسه.' : 'The Lab itself stands here.'}
        </p>
      </main>
    );
  return (
    <>
      <ClientFile
        make={make}
        first={first}
        said={{}}
        place={at}
        list={list}
        contact={kept.eye === 'coach' ? <CoachContact c={first} /> : undefined}
      />
      <UpgradeStand ar={locale === 'ar'} />
    </>
  );
}
/** Only here: says what opens in the finished page, so the button is never mistaken for a dead one. */
function UpgradeStand({ ar }: { ar: boolean }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const open = () => box.current?.showModal();
    window.addEventListener('sample:upgrade', open);
    return () => window.removeEventListener('sample:upgrade', open);
  }, []);
  return (
    <dialog
      ref={box}
      style={{
        margin: 'auto',
        maxInlineSize: 380,
        padding: 28,
        border: 0,
        borderRadius: 24,
        background: 'var(--bg-grouped-secondary)',
        color: 'var(--label)',
      }}
    >
      <p>
        {ar
          ? 'هنا بتفتح ترقية الباقة. الشاشة دي بتتصمم مع الفلوس.'
          : 'The upgrade opens here. That window is being designed with Money.'}
      </p>
      <form method="dialog" style={{ marginBlockStart: 20 }}>
        <button className="cx-soft">{ar ? 'اقفل' : 'Close'}</button>
      </form>
    </dialog>
  );
}
