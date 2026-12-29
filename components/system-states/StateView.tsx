'use client';

/** One page for every moment a page can't be shown, for every role. The caller says which moment, and what the way on is. */
import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useDeckContext } from '../po/deck/context';
import { useShellCopy } from '../shell/wo/hooks';
import {
  Closed,
  Drawers,
  Log,
  Lost,
  NextDoor,
  Pass,
  Plug,
  Sheet,
} from './marks';
import { open, takeOpening, type Opening, type Way } from './open';
import { stateWords, type StateWords } from './words';
import './states.css';

export type Kind =
  'lost' | 'denied' | 'failed' | 'suspended' | 'other' | 'none';
/** How the page comes back: through the drawing, or, after "couldn't load", plainly. */
const WAYS: Partial<Record<Kind, Way>> = {
  failed: 'plain',
  suspended: 'door',
  other: 'door',
  none: 'strip',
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

const never = () => () => {};
/** A link opened in a new window has nothing behind it: no way back is offered then. */
const useBehind = () =>
  useSyncExternalStore(
    never,
    () => history.length > 1,
    () => false,
  );

/** Both words hold the place: the button keeps its width under the finger. */
function Two({ on, a, b }: { on: boolean; a: ReactNode; b: string }) {
  return (
    <span className="sy-two" data-on={on ? 'b' : 'a'}>
      <span>{a}</span>
      <span aria-hidden={!on}>{b}</span>
    </span>
  );
}

export function StateView({
  kind,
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
  const [when, setWhen] = useState('');
  const [lean, setLean] = useState(false);
  /* The net just came back and the page is being asked for: the two ends are together, nothing is said to be loaded yet. */
  const [back, setJoined] = useState(false);
  const [had, setHad] = useState(net);
  if (had !== net) {
    /* In the same render, so that no other drawing stands there in between. */
    setHad(net);
    setJoined(net && kind === 'failed');
  }
  const joined = back && net;
  const run = useRef(0);
  const art = useRef<HTMLDivElement>(null);
  const opening = useRef<Opening | null>(null);
  const here = useRef(false);
  const way = WAYS[kind];
  const tries = !!way;
  const cut = kind === 'failed' && !net;
  const say = cut ? w.offline : w[kind];

  const leave = useCallback(
    (through?: string) => {
      const page = art.current?.closest<HTMLElement>('[data-state-page]');
      if (way && page) opening.current = takeOpening(way, page, through);
    },
    [way],
  );
  const go = useCallback(async () => {
    if (!tries) return;
    if (run.current < 0) return;
    const id = run.current + 1;
    run.current = -id;
    setBusy(true);
    const ok = await (ask?.() ?? Promise.resolve(false)).catch(() => false);
    if (run.current !== -id) return;
    run.current = id;
    setJoined(false);
    if (ok) {
      leave(kind === 'other' ? '[data-shut]' : undefined);
      onBack?.();
      return;
    }
    setTimes((n) => n + 1);
    setWhen(
      new Date().toLocaleTimeString(locale === 'ar' ? 'ar-EG' : 'en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        numberingSystem: 'latn',
      }),
    );
    setBusy(false);
  }, [ask, onBack, tries, leave, kind, locale]);

  /* When this page leaves, the next one is already in its place and usable: only then is it uncovered. */
  useLayoutEffect(
    () => () => {
      const o = opening.current;
      opening.current = null;
      const had = here.current;
      queueMicrotask(() => {
        if (o) open(o);
        /* Whoever pressed the button is not left standing nowhere: the page that came is where the keyboard goes on. */
        if (!had || document.activeElement !== document.body) return;
        const to = document.querySelector<HTMLElement>('#po-content, main');
        if (!to) return;
        if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
        to.style.outline = 'none';
        to.focus({ preventScroll: true });
      });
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

  /* Whoever waits for LIFTER goes away to ask, and comes back. Coming back is the question: a read, never a write. */
  const waits = !!way && way !== 'plain';
  const last = useRef(0);
  useEffect(() => {
    if (!waits) return;
    last.current = Date.now();
    const seen = () => {
      if (document.hidden || Date.now() - last.current < 4000) return;
      last.current = Date.now();
      void go();
    };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [waits, go]);

  const asking = busy ? 'asking' : 'down';
  const picture =
    kind === 'lost' ? (
      <Lost lean={lean} />
    ) : kind === 'denied' ? (
      <Drawers lean={lean} />
    ) : cut || joined ? (
      <Plug state={joined ? 'joined' : busy ? 'trying' : 'off'} lean={lean} />
    ) : kind === 'failed' ? (
      <Sheet state={busy ? 'trying' : 'loose'} lean={lean} />
    ) : kind === 'none' ? (
      <Pass state={busy ? 'asking' : 'blank'} lean={lean} />
    ) : kind === 'other' ? (
      <NextDoor state={asking} lean={lean} />
    ) : (
      <Closed state={asking} lean={lean} />
    );
  /* Nothing above the button changes after a fruitless try, so nothing moves under the finger: the answer has a line of
     its own, whose place is kept. */
  const still = cut
    ? w.stillOff
    : kind === 'failed'
      ? w.still
      : kind === 'none'
        ? w.stillNone
        : w.stillStopped;
  const doing = kind === 'failed' ? w.trying : w.checking;
  const deck = useDeckContext();
  const find = kind === 'lost' && client && deck ? deck.setCommand : null;
  /* Outside the frame nobody is known, so no list is offered. */
  const act = find ? w.find : kind === 'lost' && alone ? w.home : say.act;
  const behind = useBehind();
  const goesBack = kind === 'lost' || kind === 'denied';
  const other = find ? say.act : goesBack && !behind ? null : say.other;
  /* Which button asks again: the first one, or, where another gym is open, the second. */
  const second = kind === 'other';
  const asks = tries && !second;
  const named = second && stopped;
  const heading = joined ? w.back : named ? w.stopped : say.title;
  /* Outside the product nothing is known about what was saved, so nothing is said about it. */
  const body = kind === 'failed' && !cut && alone ? w.outside : say.body;
  const Fwd = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const near = {
    onPointerEnter: (e: React.PointerEvent) =>
      e.pointerType === 'mouse' && setLean(true),
    onPointerLeave: () => setLean(false),
    onFocus: (e: React.FocusEvent) =>
      e.currentTarget.matches(':focus-visible') && setLean(true),
    onBlur: () => setLean(false),
  };

  return (
    <main
      className="sy"
      data-kind={kind}
      data-alone={alone || undefined}
      data-state-page
      onFocus={() => (here.current = true)}
      onBlur={(e) => {
        if (e.relatedTarget) here.current = false;
      }}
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
      <div className="sy-stack">
        <div className="sy-art" ref={art}>
          {picture}
        </div>
        <h1 tabIndex={-1}>
          {named ? (
            <span className="sy-gym">
              <bdi>{stopped}</bdi>
            </span>
          ) : null}
          <span key={heading} className={joined ? 'sy-new' : undefined}>
            {heading}
          </span>
        </h1>
        <p>{joined ? w.moment : body}</p>
        <div className="sy-acts">
          <button
            type="button"
            aria-disabled={(asks && busy) || undefined}
            onClick={() => {
              if (asks) return void go();
              if (find) return find(true);
              if (second) leave('[data-door]');
              onAct?.();
            }}
            className="sy-act"
            {...near}
          >
            {asks ? (
              <Two on={busy} a={act} b={doing} />
            ) : (
              <>
                <span>
                  {act}
                  {name && second ? (
                    <>
                      {' '}
                      <bdi>{name}</bdi>
                    </>
                  ) : null}
                </span>
                {find ? (
                  <Search size={18} aria-hidden />
                ) : (
                  <Fwd size={18} aria-hidden className="sy-fwd" />
                )}
              </>
            )}
          </button>
          {/* Without a net there is nowhere else to go. */}
          {other && !cut && !joined ? (
            <button
              type="button"
              aria-disabled={(second && busy) || undefined}
              onClick={() =>
                second ? void go() : find ? onAct?.() : onOther?.()
              }
              className="sy-other"
            >
              {second ? <Two on={busy} a={other} b={doing} /> : other}
            </button>
          ) : null}
        </div>
        {tries ? (
          <small className="sy-when">
            {when && !joined ? (
              <strong key={times} className="sy-new">
                {still}
                {kind === 'failed' && !cut && times > 1 && !alone ? (
                  w.later
                ) : (
                  <>
                    {w.tried} <bdi>{when}</bdi>
                  </>
                )}
              </strong>
            ) : waits ? (
              w.itself
            ) : null}
          </small>
        ) : null}
        <span role="status" className="sr-only">
          {busy
            ? doing
            : times > 0
              ? `${named ? `${stopped} ` : ''}${still} (${times})`
              : ''}
        </span>
      </div>
    </main>
  );
}

/** Nothing here yet, and nothing wrong. Stands inside a page, so it has no act of its own. */
export function NothingYet({ title, body }: { title: string; body: string }) {
  return (
    <section className="sy sy-within" role="status">
      <div className="sy-stack">
        <div className="sy-art">
          <Log />
        </div>
        <h2>{title}</h2>
        <p>{body}</p>
      </div>
    </section>
  );
}

/** One part of a page that didn't come. The page around it goes on; the same loose sheet, as small as the part. */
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
      <Sheet state={busy ? 'trying' : 'loose'} small />
      <p>
        {title ?? w.part}
        <Two on={times > 0 && !busy} a={w.kept} b={w.still} />
      </p>
      <button
        type="button"
        aria-disabled={busy || undefined}
        className="sy-part-act"
        onClick={async () => {
          if (busy) return;
          setBusy(true);
          const ok = await ask().catch(() => false);
          setBusy(false);
          if (ok) onBack?.();
          else setTimes((n) => n + 1);
        }}
      >
        <Two on={busy} a={w.failed.act} b={w.trying} />
      </button>
      <span role="status" className="sr-only">
        {busy ? w.trying : times > 0 ? `${w.still} (${times})` : ''}
      </span>
    </div>
  );
}

/** Under a page's own placeholder. Silent for as long as waiting is ordinary. No drawing: the page is on its way. */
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
          <span>{w.slow}</span>
          <button type="button" className="sy-part-act" onClick={again}>
            {w.failed.act}
          </button>
        </div>
      ) : null}
    </div>
  );
}
