'use client';

/** One page for every moment a page can't be shown, for every role. The caller says which moment, and what the way on is. */
import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import Link from 'next/link';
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
import { open, takeOpening, type Way } from './open';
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

/** Both words hold the place: the button keeps its width under the finger. */
function Two({ on, a, b }: { on: boolean; a: ReactNode; b: string }) {
  return (
    <span className="sy-two" data-on={on ? 'b' : 'a'}>
      <span>{a}</span>
      <span aria-hidden={!on}>{b}</span>
    </span>
  );
}

/** One page's own sentence and ways on, where the general ones are not enough. */
export type Said = {
  title?: string;
  body?: string;
  act?: string;
  other?: string | null;
};
/** What a try left behind when the page around it was built anew: how often, and whether the keyboard stood here. */
export type Tried = { times: number; had: boolean };

const at = (locale: 'ar' | 'en') =>
  new Date().toLocaleTimeString(locale === 'ar' ? 'ar-EG' : 'en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    numberingSystem: 'latn',
  });

/** A real link where it leads somewhere, a button where it does something. Outside the app there is no router to rely on. */
function To({
  href,
  plain,
  ...rest
}: { href?: string; plain?: boolean } & React.HTMLAttributes<HTMLElement> & {
    'aria-disabled'?: true;
  }) {
  if (!href) return <button type="button" {...rest} />;
  return plain ? <a href={href} {...rest} /> : <Link href={href} {...rest} />;
}

export function StateView({
  kind,
  said,
  ask,
  renew,
  tried,
  onBack,
  actHref,
  onAct,
  otherHref,
  onOther,
  onStay,
  leaving,
  note,
  contact,
  name,
  stopped,
  who,
  alone,
  plain,
  client,
}: {
  kind: Kind;
  said?: Said;
  /** True when the page, or the gym, is there again; null when it could not be told. Only ever a read. */
  ask?: () => Promise<boolean | null>;
  /** Asks for the page anew. This view stands until the answer is there, and is then taken away from outside. */
  renew?: (tried: Tried) => void;
  /** This view follows a fruitless try. */
  tried?: Tried;
  onBack?: () => void;
  actHref?: string;
  onAct?: () => void;
  otherHref?: string;
  onOther?: () => void;
  /** Back to the page that is still there underneath. */
  onStay?: () => void;
  /** Signing out is on its way. */
  leaving?: boolean;
  /** Signing out did not work. */
  note?: string;
  /** Where LIFTER answers. Without it there is no such act at all. */
  contact?: { whatsapp: string } | null;
  /** The gym the act opens. Always one of the reader's own. */
  name?: string;
  /** The stopped gym, when the server says it is one of the reader's own. Without it the page names nothing. */
  stopped?: string;
  /** The reader's own name, where no frame around it says so. */
  who?: string;
  alone?: boolean;
  /** Its links fetch a whole page anew. */
  plain?: boolean;
  /** The dead link was to a client: the frame's own search is the shortest way to them. */
  client?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const w: StateWords = stateWords[locale];
  const net = useOnline();
  const [busy, setBusy] = useState(false);
  const [times, setTimes] = useState(tried?.times ?? 0);
  const [when, setWhen] = useState(() => (tried ? at(locale) : ''));
  /* The last try could not even ask: that says nothing about the gym. */
  const [unsure, setUnsure] = useState(false);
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
  const button = useRef<HTMLDivElement>(null);
  /* Taken as a copy only when it goes, so that it is exactly what was last seen. */
  const going = useRef<{ through?: string } | null>(null);
  const here = useRef(false);
  const way = WAYS[kind];
  const tries = !!way;
  const cut = kind === 'failed' && !net;
  const say = cut ? w.offline : w[kind];

  const leave = useCallback((through?: string) => {
    going.current = { through };
  }, []);
  const go = useCallback(async () => {
    if (!tries) return;
    if (run.current < 0) return;
    const id = run.current + 1;
    run.current = -id;
    setBusy(true);
    let ok = await (ask?.() ?? Promise.resolve(false)).catch(() => null);
    if (run.current !== -id) return;
    if (ok && renew) {
      leave();
      renew({ times: times + 1, had: here.current });
      /* Normally this view is gone long before. */
      await new Promise((done) => setTimeout(done, 20_000));
      if (run.current !== -id) return;
      going.current = null;
      ok = false;
    }
    run.current = id;
    setJoined(false);
    if (ok) {
      leave(kind === 'other' ? '[data-shut]' : undefined);
      onBack?.();
      return;
    }
    setUnsure(ok === null);
    setTimes((n) => n + 1);
    setWhen(at(locale));
    setBusy(false);
  }, [ask, renew, times, onBack, tries, leave, kind, locale]);

  /* When this page leaves, the next one is already in its place and usable: only then is it uncovered. */
  const place = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const page = place.current;
    if (tried?.had) {
      here.current = true;
      button.current
        ?.querySelector<HTMLElement>('.sy-act')
        ?.focus({ preventScroll: true });
    }
    return () => {
      const o =
        going.current && way && page
          ? takeOpening(way, page, going.current.through)
          : null;
      going.current = null;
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once in, once out: a page has one kind for as long as it stands
  }, []);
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
    : unsure && waits
      ? w.unsure
      : kind === 'failed'
        ? w.still
        : kind === 'none'
          ? w.stillNone
          : w.stillStopped;
  const doing = kind === 'failed' ? w.trying : w.checking;
  const deck = useDeckContext();
  const find = kind === 'lost' && client && deck ? deck.setCommand : null;
  /* Outside the frame nobody is known, so no list is offered. */
  const act = find ? w.find : (said?.act ?? say.act);
  /* The browser has its own way back; a second one here would lead nowhere when the link opened a new window. */
  const other = onStay
    ? w.stay
    : find
      ? (said?.act ?? say.act)
      : said?.other === undefined
        ? say.other
        : said.other;
  /* Which button asks again: the first one, or, where another gym is open, the second. */
  const second = kind === 'other';
  const asks = tries && !second;
  const named = second && stopped;
  const heading = joined
    ? w.back
    : named
      ? w.stopped
      : ((cut ? null : said?.title) ?? say.title);
  /* Outside the product nothing is known about what was saved, so nothing is said about it. */
  const body =
    kind === 'failed' && !cut && alone
      ? said?.other === null
        ? w.outsideHome
        : w.outside
      : ((cut ? null : said?.body) ?? say.body);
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
      data-again={tried ? '' : undefined}
      ref={place}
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
      <div className="sy-stack" role={kind === 'failed' ? 'alert' : undefined}>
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
        <div className="sy-acts" ref={button}>
          <To
            href={asks || find ? undefined : actHref}
            plain={alone || plain}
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
          </To>
          {/* Without a net there is nowhere else to go, except back to a page that never left. */}
          {other && (onStay || (!joined && !cut)) ? (
            <To
              href={second || onStay ? undefined : find ? actHref : otherHref}
              plain={alone || plain}
              aria-disabled={(second && busy) || leaving || undefined}
              onClick={() => {
                if (onStay) return onStay();
                if (second) return void go();
                if (find) return onAct?.();
                if (!leaving) onOther?.();
              }}
              className="sy-other"
            >
              {second ? (
                <Two on={busy} a={other} b={doing} />
              ) : leaving !== undefined ? (
                <Two on={leaving} a={other} b={w.leaving} />
              ) : (
                other
              )}
            </To>
          ) : null}
        </div>
        {tries ? (
          <small className="sy-when">
            {note ? (
              <strong role="alert" className="sy-new">
                {note}
              </strong>
            ) : when && !joined ? (
              <strong key={times} className="sy-new">
                {still}
                {kind === 'failed' && !cut && times > 1 && !alone && other ? (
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
        {contact && waits ? (
          <a
            className="sy-contact"
            href={`https://wa.me/${contact.whatsapp}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {w.contact}
            <span className="sr-only"> ({w.newTab})</span>
          </a>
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
