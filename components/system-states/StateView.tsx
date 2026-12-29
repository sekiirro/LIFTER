'use client';

/** One page for every moment a page can't be shown, for every role. The caller says which moment, and what the way on is. */
import { ArrowLeft, ArrowRight, Search, Users } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { buttonVariants } from '../ds/Button';
import { cn } from '../../lib/utils';
import { useDeckContext } from '../po/deck/context';
import { useShellCopy } from '../shell/wo/hooks';
import { Bars, Blank, Ring, Shut, Trio } from './marks';
import { open, takeOpening, type Opening, type Way } from './open';
import { stateWords, type StateWords } from './words';
import './states.css';

export type Kind =
  'lost' | 'denied' | 'failed' | 'suspended' | 'other' | 'none';
export type Lay = 'a' | 'b' | 'c';
/** Where the page comes back through the mark. After "couldn't load" it is simply there. */
const WAYS: Partial<Record<Kind, Way>> = {
  suspended: 'bars',
  none: 'card',
  other: 'bars',
};

const online = (notify: () => void) => {
  addEventListener('online', notify);
  addEventListener('offline', notify);
  return () => {
    removeEventListener('online', notify);
    removeEventListener('offline', notify);
  };
};
export const useOnline = () =>
  useSyncExternalStore(
    online,
    () => navigator.onLine,
    () => true,
  );

export function StateView({
  kind,
  lay = 'a',
  ask,
  onBack,
  onAct,
  onOther,
  name,
  stopped,
  who,
  alone,
  client,
}: {
  kind: Kind;
  lay?: Lay;
  /** True when the page, or the gym, is there again. */
  ask?: () => Promise<boolean>;
  onBack?: () => void;
  onAct?: () => void;
  onOther?: () => void;
  /** The gym the act opens. Always one of the reader's own. */
  name?: string;
  /** The stopped gym, when the server says it is one of the reader's own. Without it the page names nothing. */
  stopped?: string;
  /** The reader's own name, where no frame around it says so. */
  who?: string;
  alone?: boolean;
  /** The dead link was to a client: the frame's own search is the shortest way to them. */
  client?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const w: StateWords = stateWords[locale];
  const net = useOnline();
  const [busy, setBusy] = useState(false);
  const [times, setTimes] = useState(0);
  const [lean, setLean] = useState(0);
  const run = useRef(0);
  const art = useRef<HTMLDivElement>(null);
  const opening = useRef<Opening | null>(null);
  const way = WAYS[kind];
  const tries = kind === 'failed' || !!way;
  const cut = kind === 'failed' && !net;
  const say = cut ? w.offline : w[kind];

  const go = useCallback(async () => {
    if (!tries) return;
    if (run.current < 0) return;
    const id = run.current + 1;
    run.current = -id;
    setBusy(true);
    const ok = await (ask?.() ?? Promise.resolve(false)).catch(() => false);
    if (run.current !== -id) return;
    run.current = id;
    if (ok) {
      const form = art.current?.querySelector<HTMLElement>('.sy-form');
      if (way && form) opening.current = takeOpening(way, form);
      onBack?.();
      return;
    }
    setTimes((n) => n + 1);
    setBusy(false);
  }, [ask, onBack, tries, way]);

  /* When this page leaves, the next one is already in its place and usable: only then is it uncovered. */
  useLayoutEffect(
    () => () => {
      const o = opening.current;
      opening.current = null;
      if (o) queueMicrotask(() => open(o));
    },
    [],
  );
  useEffect(
    () => () => {
      run.current = 1e9;
    },
    [],
  );
  /* The net is back: try once, by itself. */
  const was = useRef(net);
  useEffect(() => {
    if (net && !was.current && kind === 'failed') void go();
    was.current = net;
  }, [net, kind, go]);

  const mark: ReactNode =
    kind === 'lost' ? (
      <Trio lean={lean} drop={lay !== 'a' && lean ? -1 : 0} />
    ) : kind === 'denied' ? (
      <Shut />
    ) : kind === 'failed' ? (
      <Ring state={busy ? 'trying' : cut ? 'dark' : 'open'} />
    ) : kind === 'none' ? (
      <Blank state={busy ? 'asking' : 'still'} />
    ) : (
      <Bars state={busy ? 'asking' : 'still'} />
    );
  const title =
    times > 0 && !cut
      ? kind === 'failed'
        ? w.still
        : kind === 'suspended' || kind === 'other'
          ? w.stillStopped
          : kind === 'none'
            ? w.stillNone
            : say.title
      : say.title;
  const doing = kind === 'failed' ? w.trying : w.checking;
  /* From the ghost, the act lies towards the words. */
  const side = lay === 'a' ? (dir === 'rtl' ? 1 : -1) : 0.001;
  const deck = useDeckContext();
  const find = kind === 'lost' && client && deck ? deck.setCommand : null;
  /* Outside the frame nobody is known, so no list is offered. */
  const act = find ? w.find : kind === 'lost' && alone ? w.home : say.act;
  const other = find ? say.act : say.other;
  /* Which button asks again: the first one, or, where another gym is open, the second. */
  const second = kind === 'other';
  const asks = tries && !second;
  const named = second && stopped;
  const Fwd = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const place = lay === 'c' && !alone;

  return (
    <main
      className="sy"
      data-lay={lay}
      data-kind={kind}
      data-alone={alone || undefined}
      data-state-page
    >
      {alone ? (
        <header className="sy-top">
          <span>
            {/* eslint-disable-next-line @next/next/no-img-element -- fixed local mark */}
            <img src="/lifter-logo.png" alt="" width={32} height={32} />
            <b lang="en">LIFTER</b>
          </span>
          {who ? (
            <small>
              {w.signedIn} <bdi>{who}</bdi>
            </small>
          ) : null}
        </header>
      ) : null}
      {place ? (
        <header className="sy-place">
          <span>
            <Users size={20} aria-hidden />
          </span>
          {locale === 'ar' ? 'العملاء' : 'Clients'}
        </header>
      ) : null}
      <div className="sy-stage">
        <div className="sy-words">
          <h1 tabIndex={-1}>
            {named ? (
              <span className="sy-gym">
                <bdi>{stopped}</bdi>
              </span>
            ) : null}
            {named && !times ? w.stopped : title}
          </h1>
          <p>{say.body}</p>
          <div className="sy-acts">
            <button
              type="button"
              aria-disabled={(asks && busy) || undefined}
              onClick={() => (asks ? void go() : find ? find(true) : onAct?.())}
              onPointerEnter={() => setLean(side)}
              onPointerLeave={() => setLean(0)}
              onFocus={() => setLean(side)}
              onBlur={() => setLean(0)}
              className={cn(
                buttonVariants({ size: 'xl', shape: 'capsule' }),
                'sy-act max-lg:min-h-11 max-lg:min-w-11',
              )}
            >
              {/* Both words hold the place: the button keeps its width under the finger. */}
              <span className="sy-two" data-on={asks && busy ? 'b' : 'a'}>
                <span>
                  <span>
                    {act}
                    {name && kind === 'other' ? (
                      <>
                        {' '}
                        <bdi>{name}</bdi>
                      </>
                    ) : null}
                  </span>
                  {asks ? null : find ? (
                    <Search size={18} aria-hidden />
                  ) : (
                    <Fwd size={18} aria-hidden className="sy-fwd" />
                  )}
                </span>
                {asks ? <span aria-hidden={!busy}>{doing}</span> : null}
              </span>
            </button>
            {/* Without a net there is nowhere else to go. */}
            {other && !cut ? (
              <button
                type="button"
                aria-disabled={(second && busy) || undefined}
                onClick={() =>
                  second ? void go() : find ? onAct?.() : onOther?.()
                }
                className="sy-other max-lg:min-h-11"
              >
                {second ? (
                  <span className="sy-two" data-on={busy ? 'b' : 'a'}>
                    <span>{say.other}</span>
                    <span aria-hidden={!busy}>{doing}</span>
                  </span>
                ) : (
                  other
                )}
              </button>
            ) : null}
          </div>
          <span role="status" className="sr-only">
            {busy
              ? doing
              : times > 0
                ? `${named ? `${stopped} ` : ''}${title} (${times})`
                : ''}
          </span>
        </div>
        <div className="sy-art" ref={art}>
          {mark}
        </div>
      </div>
      {place ? (
        <div className="sy-rows" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i}>
              <i />
              <i />
              <i />
            </span>
          ))}
        </div>
      ) : null}
    </main>
  );
}

/** One part of a page that didn't come. The page around it goes on; the same ring, as small as the part. */
export function PartFailed({
  title,
  ask,
  onBack,
}: {
  title?: string;
  ask: () => Promise<boolean>;
  onBack?: () => void;
}) {
  const { locale } = useShellCopy();
  const w = stateWords[locale];
  const [busy, setBusy] = useState(false);
  const [times, setTimes] = useState(0);
  return (
    <div className="sy-part" role="alert">
      <Ring state={busy ? 'trying' : 'open'} />
      <p>{title ?? w.part}</p>
      <button
        type="button"
        aria-disabled={busy || undefined}
        className="sy-part-act max-lg:min-h-11"
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          const ok = await ask().catch(() => false);
          setBusy(false);
          if (ok) onBack?.();
          else setTimes((n) => n + 1);
        }}
      >
        <span className="sy-two" data-on={busy ? 'b' : 'a'}>
          <span>{w.failed.act}</span>
          <span aria-hidden={!busy}>{w.trying}</span>
        </span>
      </button>
      <span role="status" className="sr-only">
        {busy ? w.trying : times > 0 ? `${w.still} (${times})` : ''}
      </span>
    </div>
  );
}

/** Under a page's own placeholder. Silent for as long as waiting is ordinary. */
export function Slow({
  after = 8000,
  again,
}: {
  after?: number;
  again: () => void;
}) {
  const { locale } = useShellCopy();
  const w = stateWords[locale];
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), after);
    return () => clearTimeout(t);
  }, [after]);
  return (
    <div role="status">
      {late ? (
        <div className="sy-slow">
          {w.slow}
          <button type="button" className="sy-part-act" onClick={again}>
            {w.failed.act}
          </button>
        </div>
      ) : null}
    </div>
  );
}
