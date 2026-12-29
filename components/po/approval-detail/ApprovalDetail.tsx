'use client';

/**
 * One registration on its own page. What is already true stands on the page; the lit sheet holds the answer and says what
 * it changes. The day is filled in on the line where it will be recorded, and once decided the same lines are the record.
 */
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Minus,
  X,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  PAGE,
  type About,
  type Coach,
  type Detail,
  type Item,
  type List,
  type Room,
  type Tab,
  type Twin,
} from '../../../lib/platform-owner/registration-approvals';
import { shiftDay } from '../../approvals/inbox/format';
import {
  Hold,
  HoldSays,
  type HoldHandle,
  type HoldNote,
} from '../approvals/Hold';
import {
  About as Whose,
  DueNow,
  Amount,
  amountText,
  dayBits,
  daysText,
  Face,
  KeySheet,
  fullDay,
  Month,
  Say,
  say,
  signedText,
  signupIso,
  todayIso,
  twinText,
  TroubleNote,
  useDoubt,
  useKeys,
  usePlaces,
  useWords,
  waitedDays,
  waitText,
  whenText,
  Name,
  CalendarReady,
} from '../approvals/parts';
import { Recheck, Unheard } from '../approvals/Recheck';
import { useApprovals, useReview, type Outcome } from '../approvals/store';
import { Panel } from '../deck/shared';
import { reviewCopy, splitText } from './copy';
import {
  follow,
  listFrom,
  listHref,
  reviewHref,
  takeBox,
  trail,
  useGo,
} from './place';
import { knownStory } from './live';
import type { ReviewPort } from './visit';
import '../approvals/approvals.css';
import '../approvals/arrival.css';
import '../approvals/journey.css';
import '../approvals/hold.css';
import './detail.css';

const itemOf = (d: Detail, nameless: string): Item => ({
  id: d.id,
  name: d.name || nameless,
  signup: d.signup,
  tab: d.tab,
  pkg: d.pkg,
  minor: d.parts[0]!.minor,
  currency: d.currency,
});
const useCopy = () => {
  const w = useWords();
  return { ...w, c: reviewCopy(w.locale) };
};

export function ApprovalDetail({ id }: { id: string }) {
  const { c, t } = useCopy();
  const { stories, port, ws } = useApprovals();
  const params = useSearchParams();
  const [story, setStory] = useState<Detail | null>(() => stories.get(id));
  const [again, setAgain] = useState(0);
  const [reopened, setReopened] = useState(false);
  const [lost, setLost] = useState(false);
  const [turn, setTurn] = useState(0);
  /* The list as it stood when this person was opened. A decision never moves the ground under it. */
  const [list, setList] = useState<List | null>(null);
  const [query] = useState(() => listFrom((k) => params.get(k)));
  const [room, setRoom] = useState<Room | null | undefined>();
  useEffect(() => {
    let on = true;
    if (!story)
      void stories.read(id).then((d) => {
        if (!on) return;
        setStory(d);
        setLost(!d);
      });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per person and try
  }, [id, stories, turn]);
  useEffect(() => {
    let on = true;
    void port
      .list(
        query ?? {
          tab: 'pending',
          q: '',
          pkg: '',
          currency: '',
          sort: 'oldest',
          page: 1,
        },
      )
      .then((got) => {
        if (!on || !got) return;
        stories.learn(got.stories);
        setList(got.list);
      });
    void (port as ReviewPort).room().then((r) => on && setRoom(r));
    return () => {
      on = false;
    };
  }, [port, query, stories]);

  return (
    <main className="ap rv" aria-busy={!story && !lost}>
      <Strip id={id} list={query ? list : null} />
      {story ? (
        <Person
          key={`${story.id}:${again}`}
          first={story}
          reopened={reopened}
          onAgain={(now, reopen) => {
            setStory(now);
            setReopened(reopen);
            setAgain((n) => n + 1);
          }}
          list={list}
          room={room}
          fromList={!!query}
        />
      ) : lost ? (
        <div className="rv-lost" role="alert">
          <h1>{c.lost}</h1>
          <p>{c.lostSub}</p>
          <button
            type="button"
            className="ap-go"
            onClick={() => {
              setLost(false);
              setTurn((n) => n + 1);
            }}
          >
            {t.retry}
          </button>
          <Link className="ap-quiet" href={listHref(ws, query)}>
            {c.toList}
          </Link>
        </div>
      ) : (
        <Bones />
      )}
    </main>
  );
}

const never = () => () => {};
/** What the page looks like on its way. Someone the list already knows is there at once. */
export function OpeningReview() {
  const { c } = useCopy();
  const params = useSearchParams();
  const id = (usePathname() ?? '').split('/').at(-1)!;
  const ws = params.get('workspace') ?? '';
  /* On the server nobody is known yet. */
  const known = useSyncExternalStore<Detail | null>(
    never,
    () => knownStory(ws, id),
    () => null,
  );
  const query = listFrom((k) => params.get(k));
  return (
    <main className="ap rv" aria-busy>
      <nav className="rv-strip" aria-label={c.toList}>
        <Link href={listHref(ws, query, query ? id : '')} className="rv-back">
          <ChevronLeft size={18} className="dk-flip" aria-hidden />
          {query ? c.back[query.tab] : c.toList}
        </Link>
      </nav>
      {known ? <Who now={known} /> : null}
      <Bones who={!known} />
    </main>
  );
}

const Bones = ({ who = true }: { who?: boolean }) => (
  <>
    <div className="rv-who" aria-hidden hidden={!who}>
      <span className="ap-bone rv-bone-face" />
      <div>
        <span className="ap-bone" style={{ inlineSize: 240, blockSize: 30 }} />
        <span className="ap-bone" style={{ inlineSize: 190 }} />
      </div>
    </div>
    <div className="rv-body" aria-hidden>
      <div className="rv-facts rv-bones">
        <span className="ap-bone" style={{ inlineSize: 210, blockSize: 24 }} />
        <span className="ap-bone" style={{ inlineSize: 160 }} />
      </div>
      <div className="rv-sheet rv-bones">
        <span className="ap-bone" style={{ inlineSize: 180, blockSize: 24 }} />
        <span className="ap-bone" style={{ inlineSize: 150, blockSize: 34 }} />
        <span className="rv-days">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="ap-bone rv-bone-day" />
          ))}
        </span>
        {[340, 300, 380].map((w) => (
          <span key={w} className="ap-bone" style={{ inlineSize: w }} />
        ))}
        <span className="ap-bone rv-bone-go" />
      </div>
    </div>
  </>
);

/* -------------------------------------------------------------- strip */

/** The way back, and where this person stands in the list they came from. */
function Strip({ id, list }: { id: string; list: List | null }) {
  const { c, t } = useCopy();
  const { ws } = useApprovals();
  const router = useGo();
  const params = useSearchParams();
  const query = listFrom((k) => params.get(k));
  const at = list?.items.findIndex((i) => i.id === id) ?? -1;
  const near = (by: number) => (at < 0 ? undefined : list!.items[at + by]);
  const { port, stories } = useApprovals();
  /* Past the last one here comes the first one of the next page. */
  const beyond = (by: 1 | -1) =>
    at >= 0 &&
    !near(by) &&
    (by > 0 ? list!.page * PAGE < list!.matched : list!.page > 1);
  const crossing = useRef(false);
  const step = async (by: 1 | -1) => {
    if (near(by)) return go(near(by));
    if (!beyond(by) || !query || crossing.current) return;
    crossing.current = true;
    const to = { ...query, page: list!.page + by };
    const got = await port.list(to).catch(() => null);
    crossing.current = false;
    const who = by > 0 ? got?.list.items[0] : got?.list.items.at(-1);
    if (!got || !who) return;
    stories.learn(got.stories);
    follow(who.id);
    router.turn(reviewHref(ws, who.id, { ...to, page: got.list.page }));
  };
  const go = (to?: Item) => {
    if (!to) return;
    follow(to.id);
    router.turn(reviewHref(ws, to.id, query));
  };
  const client = params.get('from') === 'client';
  const back = client
    ? `/clients/${id}?workspace=${ws}`
    : listHref(ws, query, query ? id : '');
  const only = [
    query?.q ? say(c.named, { q: query.q }) : '',
    query?.pkg,
    query?.currency,
  ]
    .filter(Boolean)
    .join(', ');
  useKeys(
    (code, e) => {
      if (e.shiftKey) return false;
      if (code === 'KeyJ' && (near(1) || beyond(1)))
        return (void step(1), true);
      if (code === 'KeyK' && (near(-1) || beyond(-1)))
        return (void step(-1), true);
      return false;
    },
    (e) => {
      if (e.key !== 'Escape' || document.querySelector('.ap-pop')) return false;
      return (router.push(back), true);
    },
  );
  return (
    <nav className="rv-strip" aria-label={c.toList}>
      <Link href={back} className="rv-back">
        <ChevronLeft size={18} className="dk-flip" aria-hidden />
        {client ? c.toClient : query ? c.back[query.tab] : c.toList}
      </Link>
      {only ? (
        <span className="rv-only">
          <Say text={c.filtered} with={{ x: only }} />
        </span>
      ) : null}
      {at >= 0 && list ? (
        <span className="rv-steps">
          <span>
            {say(c.place, {
              i: String((list.page - 1) * PAGE + at + 1),
              n: String(list.matched),
            })}
          </span>
          <button
            type="button"
            className="ap-icon"
            disabled={!near(-1) && !beyond(-1)}
            aria-label={t.prev}
            data-tip={near(-1) || beyond(-1) ? t.prev : undefined}
            data-tip-key="K"
            onClick={() => void step(-1)}
          >
            <ChevronLeft size={18} className="dk-flip" aria-hidden />
          </button>
          <button
            type="button"
            className="ap-icon"
            disabled={!near(1) && !beyond(1)}
            aria-label={t.next}
            data-tip={near(1) || beyond(1) ? t.next : undefined}
            data-tip-key="J"
            onClick={() => void step(1)}
          >
            <ChevronRight size={18} className="dk-flip" aria-hidden />
          </button>
        </span>
      ) : null}
    </nav>
  );
}

/* ------------------------------------------------------------- person */

/** The person. The same before and after everything about them has arrived. */
function Who({
  now,
  heading,
  client,
}: {
  now: Detail;
  heading?: React.Ref<HTMLHeadingElement>;
  client?: string;
}) {
  const { c, t, locale } = useCopy();
  const { tab } = now;
  const name = now.name || t.noName;
  return (
    <header className="rv-who">
      <Face
        id={now.id}
        name={name}
        badge={
          tab === 'pending' ? undefined : tab === 'approved' ? 'yes' : 'no'
        }
      />
      <div>
        <h1 ref={heading} tabIndex={-1}>
          <Name>{name}</Name>
        </h1>
        <p>
          <span className="rv-long">
            {say(c.signed, { when: signedText(now.signup, locale) })}
          </span>
          <span className="rv-short">
            {say(c.signed, { when: twinText(now.signup, locale) })}
          </span>
          {tab === 'pending' && !now.leaving ? (
            <b data-long={waitedDays(now.signup) >= 7 || undefined}>
              {say(c.waits, { n: waitText(now.signup, locale) })}
            </b>
          ) : null}
        </p>
      </div>
      {tab === 'approved' || !client ? null : (
        <Link className="ap-link rv-file" href={client}>
          {c.openClient}
        </Link>
      )}
    </header>
  );
}

function Person({
  first,
  reopened,
  onAgain,
  list,
  room,
  fromList,
}: {
  first: Detail;
  /** Just rejected here, and being looked at again. */
  reopened: boolean;
  /** Start over with this person as they are now. `reopen`: to take the rejection back. */
  onAgain: (now: Detail, reopen: boolean) => void;
  list: List | null;
  room: Room | null | undefined;
  fromList: boolean;
}) {
  const { c, t } = useCopy();
  const { stories, port, tell } = useApprovals();
  const go = usePlaces(first.id);
  const [now, setNow] = useState(first);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const settle = useCallback(
    (item: Item, o: Outcome) => {
      setOutcome(o);
      trail.drafts.delete(item.id);
      tell();
      /* Without an answer about how it stands, nothing is said about it. The sheet offers to look again. */
      if (o.kind === 'taken') return void (o.detail && setNow(o.detail));
      const today = todayIso();
      const next: Detail =
        o.kind === 'approved'
          ? {
              ...now,
              tab: 'approved',
              receipt: o.receipt.day,
              decided: today,
              subscription: o.receipt.subscription ?? now.subscription ?? 'new',
              dues: null,
            }
          : { ...now, tab: 'rejected', decided: today };
      setNow(next);
      /* What was just recorded is known, even if the person cannot be read again. */
      stories.learn([next]);
      void stories.read(item.id).then((d) => d && setNow(d));
    },
    [stories, tell, now],
  );
  /* The answer belongs to who they were when the page asked for it. */
  const [item] = useState(() => itemOf(first, t.noName));
  const tab = now.tab;
  /* Who else has this name, anywhere in the workspace, and who the coach is. The coach is chosen a while after the approval,
     so that is asked again, less and less often. */
  const [look, setLook] = useState<{ tab: Tab; got: About | null }>();
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    let on = true;
    let id = 0;
    const ask = (n: number) =>
      void (port as ReviewPort).about(first.id).then((got) => {
        if (!on) return;
        /* Who shares the name stays known. A coach is only named by an answer from after the approval. */
        setLook((was) => ({
          tab,
          got:
            got ??
            (was?.got
              ? was.tab === tab
                ? was.got
                : { twins: was.got.twins, coach: null }
              : null),
        }));
        if (tab !== 'approved' || (got && got.coach?.state !== 'waiting'))
          return;
        const again = () =>
          document.hidden ? (id = window.setTimeout(again, 5000)) : ask(n + 1);
        id = window.setTimeout(
          again,
          [1500, 4000, 10_000, 30_000][n] ?? 60_000,
        );
      });
    ask(0);
    return () => {
      on = false;
      window.clearTimeout(id);
    };
  }, [port, first.id, tab, asks]);
  const about = look && look.got;
  const coach: Coach | null =
    look?.tab === tab ? (look.got?.coach ?? null) : { state: 'waiting' };
  /* The page may have been restored, or left open for hours. Look again quietly, and never while something is being sent. */
  const decided = useRef(false);
  useEffect(() => {
    decided.current = !!outcome;
  }, [outcome]);
  useEffect(() => {
    let on = true;
    let at = 0;
    const see = () => {
      if (document.hidden || Date.now() - at < 20_000) return;
      at = Date.now();
      void stories.read(first.id).then((d) => {
        if (!on || !d || decided.current || stories.flights.has(first.id))
          return;
        if (d.tab !== first.tab || d.leaving !== first.leaving)
          return onAgain(d, false);
        setNow((was) => (JSON.stringify(was) === JSON.stringify(d) ? was : d));
      });
    };
    see();
    document.addEventListener('visibilitychange', see);
    window.addEventListener('pageshow', see);
    return () => {
      on = false;
      document.removeEventListener('visibilitychange', see);
      window.removeEventListener('pageshow', see);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one watch per person
  }, [stories, first]);
  const name = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!reopened) name.current?.focus({ preventScroll: true });
  }, [reopened]);
  return (
    <>
      <Who now={now} heading={name} client={go.client} />
      <div className="rv-body">
        <Facts detail={now} twins={about?.twins ?? []} fromList={fromList} />
        <Sheet
          item={item}
          now={now}
          room={room}
          about={about}
          coach={coach}
          lookAgain={() => setAsks((n) => n + 1)}
          outcome={outcome}
          settle={settle}
          list={list}
          fromList={fromList}
          reopened={reopened}
          onRead={setNow}
          onAgain={(d) => onAgain(d ?? now, !d)}
        />
        {tab === 'approved' ? null : (
          <Link className="ap-link rv-file" data-low href={go.client}>
            {c.openClient}
          </Link>
        )}
      </div>
    </>
  );
}

/** What was agreed, before anyone answers. */
function Facts({
  detail: d,
  twins,
  fromList,
}: {
  detail: Detail;
  twins: Twin[];
  fromList: boolean;
}) {
  const { c, t, locale } = useCopy();
  const { ws } = useApprovals();
  const params = useSearchParams();
  const router = useGo();
  const twin = twins[0];
  const [all, setAll] = useState(false);
  const n = d.parts.length;
  const shown = all || n <= 4 ? d.parts : d.parts.slice(0, 3);
  const today = todayIso();
  const word = (seq: number, offset: number | null) => {
    const due = d.dues?.find((x) => x.seq === seq);
    if (seq === 1)
      return d.receipt
        ? say(c.got, { day: fullDay(d.receipt, locale, false) })
        : d.tab === 'pending' && !d.leaving
          ? c.toConfirm
          : '';
    if (due?.paid && due.collected)
      return say(c.got, { day: fullDay(due.collected, locale, false) });
    if (due?.due)
      return say(due.due < today ? c.wasDue : c.due, {
        day: fullDay(due.due, locale, false),
      });
    return offset === null
      ? c.noDay
      : offset
        ? say(t.afterPlans, { n: daysText(offset, locale) })
        : c.sameDay;
  };
  return (
    <section className="rv-facts" aria-labelledby="rv-agreed">
      <h2 id="rv-agreed">{c.agreed}</h2>
      <p className="rv-pkg">
        <Name>{d.pkg}</Name>
      </p>
      <p className="rv-total">
        <Say
          text={n > 1 ? splitText(locale, n) : c.once}
          with={{
            total: <Amount minor={d.total} currency={d.currency} />,
            n: String(n),
          }}
        />
      </p>
      {n > 1 ? (
        <ol className="rv-pays" data-slim={!all || undefined}>
          {shown.map((p) => {
            const paid =
              p.seq === 1
                ? !!d.receipt
                : d.dues?.find((x) => x.seq === p.seq)?.paid;
            return (
              <li key={p.seq} data-paid={paid || undefined}>
                <i aria-hidden>{paid ? <Check size={12} /> : p.seq}</i>
                <Amount minor={p.minor} currency={d.currency} />
                <span>{word(p.seq, p.offset)}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {n > 1 ? (
        <button
          type="button"
          className="ap-link rv-more"
          data-many={n > 4 || undefined}
          aria-expanded={all}
          aria-label={all ? undefined : say(c.allPays, { n: String(n) })}
          onClick={() => setAll(!all)}
        >
          {all ? (
            c.fewPays
          ) : (
            <>
              <span className="rv-long">
                {say(c.allPays, { n: String(n) })}
              </span>
              <span className="rv-short">{c.allPaysShort}</span>
            </>
          )}
        </button>
      ) : null}
      {twin ? (
        <div className="rv-twin">
          <AlertTriangle size={18} aria-hidden />
          <p>
            <b>{c.twin}</b>
            <span>
              <Say
                text={c.twinSub}
                with={{
                  pkg: twin.pkg,
                  amount: (
                    <Amount minor={twin.minor} currency={twin.currency} />
                  ),
                  when: (
                    <>
                      <span className="rv-long">
                        {signedText(twin.signup, locale)}
                      </span>
                      <span className="rv-short">
                        {twinText(twin.signup, locale)}
                      </span>
                    </>
                  ),
                }}
              />{' '}
              {c.twinIs[twin.tab]}
            </span>
            {twins.length > 1 ? (
              <span>{c.twinMore(twins.length - 1)}</span>
            ) : null}
            <button
              type="button"
              className="ap-link"
              onClick={() => {
                follow(twin.id);
                router.turn(
                  reviewHref(
                    ws,
                    twin.id,
                    fromList ? listFrom((k) => params.get(k)) : null,
                  ),
                );
              }}
            >
              {c.twinGo}
            </button>
          </p>
          <ChevronRight size={18} className="rv-short dk-flip" aria-hidden />
        </div>
      ) : null}
    </section>
  );
}

/* -------------------------------------------------------------- sheet */

type Mark = 'will' | 'is' | 'none' | 'warn';
/** One thing that becomes, is, or won't be true. The mark says which, and so do the words. */
function Line({
  mark,
  label,
  i,
  children,
  lead,
}: {
  mark: Mark;
  label: string;
  i: number;
  children: ReactNode;
  lead?: boolean;
}) {
  return (
    <div
      className="rv-line"
      data-mark={mark}
      data-lead={lead || undefined}
      style={{ '--rv-i': i } as React.CSSProperties}
    >
      <dt>
        <i aria-hidden>
          {mark === 'is' ? (
            <Check size={13} strokeWidth={2.6} />
          ) : mark === 'none' ? (
            <Minus size={13} strokeWidth={2.6} />
          ) : mark === 'warn' ? (
            <AlertTriangle size={18} />
          ) : null}
        </i>
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function Sheet({
  reopened,
  onRead,
  onAgain,
  item,
  now,
  room,
  about,
  coach,
  lookAgain,
  outcome,
  settle,
  list,
  fromList,
}: {
  reopened: boolean;
  /** With nobody: take back the rejection just made here. */
  onRead: (now: Detail) => void;
  onAgain: (now?: Detail) => void;
  item: Item;
  now: Detail;
  room: Room | null | undefined;
  /** undefined: not known yet. null: it could not be read. */
  about: About | null | undefined;
  /** null: it could not be read. */
  coach: Coach | null;
  lookAgain: () => void;
  outcome: Outcome | null;
  settle: (item: Item, o: Outcome) => void;
  list: List | null;
  fromList: boolean;
}) {
  const { c, t, locale, shell } = useCopy();
  const { ws, stories, port } = useApprovals();
  const { ways } = port;
  const twin = !!about?.twins.length;
  const params = useSearchParams();
  const router = useGo();
  const go = usePlaces(item.id);
  const [calendar, setCalendar] = useState(false);
  const [help, setHelp] = useState(false);
  const still = !!useReducedMotion();
  const draft = useCallback((id: string, day: string | null) => {
    trail.drafts.set(id, day);
  }, []);
  const review = useReview(
    item,
    settle,
    trail.drafts.get(item.id) ?? null,
    draft,
    still ? 200 : 620,
  );
  const { day, asking, busy, trouble, won, locked, reconsider } = review;
  const { unsure, checking, due, detail } = review;
  /* The plan beside this and the amount in it are always of one reading, whoever read last. */
  useEffect(() => {
    if (detail && !outcome) onRead(detail);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when it was read, not when it was decided
  }, [detail]);
  useEffect(() => {
    if (!outcome && now.tab === item.tab) review.take(now);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the page read them again
  }, [now]);
  const sheet = useRef<HTMLElement>(null);
  const light = useRef<HTMLSpanElement>(null);
  const hold = useRef<HoldHandle>(null);
  const days = useRef<HTMLDivElement>(null);
  const said = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (reopened) reconsider();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);
  useEffect(() => {
    if (reopened && review.open)
      days.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [reopened, review.open]);
  const [note, setNote] = useState<HoldNote>(null);
  const topic = `${day}${asking}`;
  const [topicWas, setTopicWas] = useState(topic);
  if (topicWas !== topic) {
    setTopicWas(topic);
    setNote(null);
  }
  const suspended = shell.byId.get(ws)?.status === 'suspended';
  const leaving = now.leaving || trouble === 'leaving';
  const decided = !!outcome || (now.tab !== 'pending' && !review.open);
  const deciding = !decided && !leaving;
  const ready =
    about !== undefined &&
    !!review.detail &&
    deciding &&
    !!day &&
    !busy &&
    !trouble &&
    !asking &&
    !suspended;
  const second = useDoubt(item, day, false);
  const doubt = review.was ? <DueNow review={review} /> : second;

  /* The light of the row that was pressed becomes the light of this sheet. */
  useLayoutEffect(() => {
    const from = takeBox();
    const el = sheet.current;
    if (!from || !el || still) return;
    const to = el.getBoundingClientRect();
    if (to.top > innerHeight) return;
    light.current?.animate(
      {
        transform: [
          `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
          'none',
        ],
        opacity: [0.9, 1],
      },
      { duration: 480, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
    );
  }, [still]);
  const bring = useCallback(
    (el: Element | null | undefined, block: ScrollLogicalPosition) =>
      el?.scrollIntoView({ block, behavior: still ? 'instant' : 'smooth' }),
    [still],
  );
  /* Once decided, the result is what is read next, whole, from its first word. */
  useEffect(() => {
    if (!outcome) return;
    said.current?.focus({ preventScroll: true });
    const box = sheet.current!.getBoundingClientRect();
    const over = parseFloat(
      getComputedStyle(sheet.current!).scrollMarginBottom,
    );
    /* Whole if it fits between the shell's bars, with what comes next. */
    if (box.height < innerHeight - 72 - over) bring(sheet.current, 'nearest');
    else if (box.top < 64 || box.top > innerHeight * 0.6)
      bring(sheet.current, 'start');
  }, [outcome, bring]);
  /* With an answer or a day chosen, the sentence and its button are what comes next. Not on opening, and not when the page
     would run away from under the keyboard: Tab leads there by itself. */
  const foot = useRef<HTMLElement>(null);
  const opened = useRef(day);
  useEffect(() => {
    if (
      day &&
      day !== opened.current &&
      !days.current?.querySelector(':focus-visible')
    )
      bring(foot.current, 'nearest');
    opened.current = day;
  }, [day, bring]);
  /* Let go too early: what that meant, and the other way to do it, come into sight. Not between two presses, where the
     button has to stay under the finger. */
  useEffect(() => {
    if (note === 'rest')
      bring(foot.current?.querySelector('.hd-says'), 'nearest');
  }, [note, bring]);
  const asked = useRef(asking);
  useEffect(() => {
    if (
      asking &&
      !asked.current &&
      !sheet.current?.querySelector('.rv-answer :focus-visible')
    )
      bring(foot.current, 'nearest');
    asked.current = asking;
  }, [asking, bring]);
  useEffect(() => {
    if (!trouble) return;
    foot.current
      ?.querySelector<HTMLElement>('.ap-trouble :is(button, a)')
      ?.focus({ preventScroll: true });
    bring(foot.current, 'nearest');
  }, [trouble, bring]);

  const toDays = (nudge = true) => {
    const el = days.current;
    if (!el) return;
    (
      el.querySelector<HTMLElement>('[aria-checked="true"]') ??
      el.querySelector<HTMLElement>('button')
    )?.focus({ preventScroll: true });
    el.scrollIntoView({
      block: 'center',
      behavior: still ? 'instant' : 'smooth',
    });
    if (nudge && !still)
      el.animate(
        { transform: ['none', 'translateY(-3px)', 'none'] },
        { duration: 240, easing: 'ease-out' },
      );
  };
  const at = list?.items.findIndex((i) => i.id === item.id) ?? -1;
  const next =
    (outcome || leaving) && list && list.tab === 'pending'
      ? [
          ...list.items.slice(at + 1),
          ...list.items.slice(0, Math.max(0, at)),
        ][0]
      : undefined;
  const query = fromList ? listFrom((k) => params.get(k)) : null;
  const toNext = () => {
    if (!next) return;
    follow(next.id);
    router.turn(reviewHref(ws, next.id, query));
  };
  useKeys(
    (code, e) => {
      if (
        e.key === '؟' ||
        e.key === '?' ||
        (code === 'Slash' && e.shiftKey) ||
        (code === 'KeyH' && !e.shiftKey)
      )
        return (setHelp(true), true);
      if (e.shiftKey) return false;
      if (code === 'KeyN' && next) return (toNext(), true);
      if (!deciding || locked) return false;
      if (code === 'KeyD' && !suspended && !asking)
        return (setCalendar(true), true);
      if ((code === 'KeyT' || code === 'KeyY') && !suspended && !asking)
        return (
          review.setDay(shiftDay(todayIso(), code === 'KeyT' ? 0 : -1)),
          true
        );
      if (code === 'KeyX' && now.tab === 'pending')
        return (review.setAsking(!asking), true);
      return false;
    },
    (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        if (unsure) {
          if (!checking) void review.check();
        } else if (ready) {
          if (e.metaKey) hold.current?.focus();
          else hold.current?.hold('Enter');
        }
        return true;
      }
      return false;
    },
  );

  const [looking, setLooking] = useState(false);
  if (outcome?.kind === 'taken' && !outcome.detail)
    return (
      <section
        ref={sheet}
        className="rv-sheet"
        data-dim
        aria-labelledby="rv-head"
      >
        <h2 id="rv-head" ref={said} tabIndex={-1} className="rv-blind">
          {c.blind}
        </h2>
        <Notice title={c.blindTitle} body={c.blindSub} live>
          <button
            type="button"
            className="ap-quiet"
            aria-disabled={looking}
            onClick={() => {
              if (looking) return;
              setLooking(true);
              void stories.read(item.id).then((d) => {
                setLooking(false);
                if (d) onAgain(d);
              });
            }}
          >
            {t.retry}
          </button>
        </Notice>
      </section>
    );
  const pay = <Amount {...due} />;
  const seat =
    room === undefined ? (
      <span className="ap-bone" style={{ inlineSize: 220 }} />
    ) : !room ? (
      c.seatLost
    ) : room.limit === null ? (
      c.seatOpen
    ) : room.used >= room.limit ? (
      <>
        {say(c.seatFull, { n: String(room.limit) })}{' '}
        {ways.seats ? (
          <Link
            className="ap-link"
            href={`${go.workspace}${go.workspace.includes('?') ? '&' : '?'}section=seats`}
          >
            {c.seatGo}
          </Link>
        ) : (
          c.seatAsk
        )}
      </>
    ) : (
      say(c.seatRoom, { n: String(room.limit - room.used) })
    );
  const full = !!room && room.limit !== null && room.used >= room.limit;
  const yes = now.tab === 'approved';
  const face = decided ? (yes ? 'yes' : 'no') : asking ? 'ifno' : 'ifyes';
  return (
    <section
      ref={sheet}
      className="rv-sheet"
      data-face={face}
      data-dim={(!decided && (suspended || leaving)) || undefined}
      data-fresh={(outcome && outcome.kind !== 'taken') || undefined}
      data-won={won || undefined}
      aria-labelledby="rv-head"
    >
      <span className="rv-amb" aria-hidden>
        <span ref={light} className="rv-light" />
      </span>

      {leaving ? (
        <Notice title={c.leaving} body={c.leavingSub} />
      ) : outcome?.kind === 'taken' ? (
        <Notice
          title={c.taken}
          body={
            day && now.receipt && day !== now.receipt
              ? `${c.takenSub} ${say(c.takenDay, {
                  mine: fullDay(day, locale, false),
                  theirs: fullDay(now.receipt, locale, false),
                })}`
              : c.takenSub
          }
          live
        />
      ) : suspended && deciding ? (
        <Notice
          title={c.suspended}
          body={
            ways.resume ? c.suspendedSub : `${c.suspendedSub} ${c.suspendedAsk}`
          }
        >
          {ways.resume ? (
            <Link className="ap-quiet" href={go.workspace}>
              {c.suspendedGo}
            </Link>
          ) : null}
        </Notice>
      ) : null}

      <div className="rv-top">
        <h2
          id="rv-head"
          ref={said}
          tabIndex={-1}
          role={outcome ? 'status' : undefined}
        >
          {decided ? (
            <>
              <span className="rv-seal" data-no={!yes || undefined} aria-hidden>
                {yes ? (
                  <Check size={16} strokeWidth={3} />
                ) : (
                  <X size={16} strokeWidth={3} />
                )}
              </span>
              <span>
                <Say
                  text={yes ? c.doneYes : c.doneNo}
                  with={{ name: item.name }}
                />
              </span>
              {now.decided ? (
                <small>
                  {say(c.onDay, { day: fullDay(now.decided, locale) })}
                </small>
              ) : null}
            </>
          ) : leaving ? (
            c.isTrue
          ) : asking ? (
            c.ifNo
          ) : suspended ? (
            c.ifResumed
          ) : (
            c.ifYes
          )}
        </h2>
        {deciding && now.tab === 'pending' ? (
          <Answer
            no={asking}
            off={!!locked}
            onPick={(no) => review.setAsking(no)}
          />
        ) : null}
      </div>

      <dl className="rv-lines" key={face}>
        {leaving && !decided ? (
          <Line mark="none" label={c.pay} i={0}>
            {t.neverRecorded}
          </Line>
        ) : decided && yes ? (
          <>
            <Line mark={now.receipt ? 'is' : 'none'} label={c.pay} i={0}>
              {now.receipt ? (
                <Say
                  text={c.payDone}
                  with={{
                    amount: pay,
                    when: whenText(now.receipt, locale, true),
                  }}
                />
              ) : (
                c.payGone
              )}
            </Line>
            <Line mark="is" label={c.sub} i={1}>
              {now.started
                ? say(now.started.by === 'owner' ? c.subOwner : c.subStarted, {
                    day: fullDay(now.started.on, locale),
                  })
                : c.subDone}
            </Line>
            {now.started ? null : (
              <>
                <Line
                  mark={
                    coach?.state === 'assigned'
                      ? 'is'
                      : coach?.state === 'waiting'
                        ? 'will'
                        : 'warn'
                  }
                  label={c.coach}
                  i={2}
                >
                  {!coach ? (
                    <>
                      {c.coachLost}{' '}
                      <button
                        type="button"
                        className="ap-link"
                        onClick={lookAgain}
                      >
                        {t.retry}
                      </button>
                    </>
                  ) : coach.state === 'assigned' ? (
                    <Name>{coach.name}</Name>
                  ) : coach.state === 'none' ? (
                    <>
                      {c.coachNone}{' '}
                      <Link
                        className="ap-link"
                        href={`/clients?workspace=${encodeURIComponent(ws)}&coach=none`}
                      >
                        {c.coachGo}
                      </Link>
                    </>
                  ) : (
                    c.coachWait
                  )}
                </Line>
                <Line mark={full ? 'warn' : 'will'} label={c.seat} i={3}>
                  {seat}
                </Line>
              </>
            )}
          </>
        ) : asking || decided ? (
          <>
            <Line mark="none" label={c.pay} i={0}>
              {decided ? c.payNoDone : c.payNo}
            </Line>
            <Line mark="none" label={c.sub} i={1}>
              {decided ? c.subNoDone : c.subNo}
            </Line>
            <Line mark="will" label={c.clientLabel} i={2}>
              {c.clientNo}
            </Line>
            <Line mark="will" label={c.later} i={3}>
              {c.laterNo}
            </Line>
          </>
        ) : (
          <>
            <Line mark="will" label={c.pay} i={0} lead>
              <span className="rv-amount">{pay}</span>
              {suspended ? null : (
                <Days
                  ref={days}
                  item={item}
                  due={due}
                  signup={signupIso(item.signup)}
                  value={day}
                  open={calendar}
                  setOpen={setCalendar}
                  off={!!locked}
                  onPick={review.setDay}
                />
              )}
              {doubt ? (
                <p className="rv-doubt">
                  <AlertTriangle size={15} aria-hidden />
                  <span>{doubt}</span>
                </p>
              ) : (
                <p className="rv-proof">{c.proof}</p>
              )}
            </Line>
            {/* What may change the answer stands before it. What follows by itself comes after. */}
            <Line mark="will" label={c.sub} i={1}>
              {c.subYes}
            </Line>
            {full ? (
              <Line mark="warn" label={c.seat} i={2}>
                {seat}
              </Line>
            ) : null}
          </>
        )}
      </dl>

      {decided ? (
        <footer className="rv-foot rv-then">
          {next ? (
            <button
              type="button"
              className="ap-go"
              aria-keyshortcuts="N"
              onClick={toNext}
            >
              <span className="rv-clip">
                <Say text={c.next} with={{ name: next.name }} />
              </span>
            </button>
          ) : null}
          {yes ? (
            <>
              <Link className="ap-quiet" href={go.client}>
                {c.openClient}
              </Link>
              <Link
                className="ap-quiet"
                href={
                  now.subscription && now.subscription !== 'new'
                    ? `/payments/${now.subscription}?workspace=${encodeURIComponent(ws)}&client=${item.id}`
                    : go.payments
                }
              >
                <span>
                  <Say
                    text={c.openPayments}
                    with={{
                      more: ways.correct ? (
                        <span className="rv-long">{c.openMore}</span>
                      ) : null,
                    }}
                  />
                </span>
              </Link>
            </>
          ) : leaving || outcome?.kind === 'taken' ? null : (
            <button
              type="button"
              className={outcome ? 'ap-quiet' : 'ap-go'}
              onClick={outcome ? () => onAgain() : reconsider}
            >
              {c.reconsider}
            </button>
          )}
          {outcome && !next && list?.tab === 'pending' && list.matched > 1 ? (
            <Link
              className="ap-quiet"
              href={listHref(ws, query && { ...query, page: 1 })}
            >
              {c.back.pending}
            </Link>
          ) : outcome && !next && list?.tab === 'pending' ? (
            <span className="rv-proof">
              {query && (query.q || query.pkg || query.currency)
                ? c.noneHere
                : c.none}
            </span>
          ) : null}
        </footer>
      ) : leaving ? (
        next ? (
          <footer className="rv-foot rv-then">
            <button type="button" className="ap-go" onClick={toNext}>
              <span className="rv-clip">
                <Say text={c.next} with={{ name: next.name }} />
              </span>
            </button>
          </footer>
        ) : null
      ) : trouble && !unsure ? (
        <footer ref={foot} className="rv-foot">
          <TroubleNote review={review} item={item} />
        </footer>
      ) : (
        <footer ref={foot} className="rv-foot rv-act">
          {asking || !day ? null : (
            <Statement
              item={item}
              due={due}
              day={day}
              twin={twin}
              unknown={about === null}
              last={unsure && !won ? <Unheard review={review} /> : null}
            />
          )}
          {asking && unsure && !won ? <Unheard review={review} /> : null}
          <div className="rv-acts">
            {unsure ? (
              <Recheck review={review} />
            ) : asking ? (
              <Hold
                key="no"
                ref={hold}
                subject={item.id}
                tone="stop"
                ready={!busy}
                busy={busy === 'reject'}
                done={won}
                words={{
                  idle: t.holdNo,
                  idleShort: t.holdNoShort,
                  idleTwice: t.rejectGo,
                  holding: t.holding,
                  armed: t.againNo,
                  busy: t.rejecting,
                  done: t.turned,
                }}
                onNote={setNote}
                onConfirm={review.reject}
              />
            ) : (
              <Hold
                key="yes"
                ref={hold}
                subject={`${item.id} ${day}`}
                tone="go"
                ready={ready}
                busy={busy === 'approve'}
                done={won}
                light={light}
                words={{
                  blocked: suspended
                    ? c.suspended
                    : day
                      ? undefined
                      : t.needDay,
                  idle: t.holdYes,
                  idleShort: t.holdYesShort,
                  idleTwice: t.approve,
                  holding: t.holding,
                  armed: t.againYes,
                  busy: t.approving,
                  done: t.pastDone,
                }}
                onBlocked={() => {
                  if (!busy && !suspended) toDays();
                }}
                onNote={setNote}
                onConfirm={review.approve}
              />
            )}
            {now.tab === 'rejected' ? (
              <button
                type="button"
                className="ap-quiet"
                disabled={!!locked}
                onClick={() =>
                  router.push(listHref(ws, query, query ? item.id : ''))
                }
              >
                {c.stop}
              </button>
            ) : null}
          </div>
          {unsure ? null : (
            <HoldSays
              note={note}
              no={asking}
              onSwitch={() => hold.current?.rest()}
            />
          )}
        </footer>
      )}
      {decided || leaving || asking ? null : (
        <dl className="rv-lines rv-after">
          <Line mark="will" label={c.coach} i={3}>
            {c.coachYes}
          </Line>
          {full ? null : (
            <Line mark="will" label={c.seat} i={4}>
              {seat}
            </Line>
          )}
        </dl>
      )}
      <KeySheet
        open={help}
        onClose={() => setHelp(false)}
        rows={[
          [t.k.move, ['K', 'J']],
          [t.k.today, ['T', 'Y']],
          [t.k.another, ['D']],
          [t.k.approve, ['Ctrl', 'Enter']],
          [t.k.reject, ['X']],
          [t.k.next, ['N']],
          [t.k.close, ['Esc']],
          [t.k.help, ['?']],
        ]}
      />
    </section>
  );
}

/** Exactly what is about to go on record, right above the thing that records it. */
function Statement({
  item,
  due,
  day,
  twin,
  unknown,
  last,
}: {
  item: Item;
  due: { minor: string; currency: string };
  day: string;
  /** Said right above the button instead of what to know beforehand. */
  last: ReactNode;
  /** Nobody could check the names. Silence would look like there is no one else. */
  unknown: boolean;
  /** Someone else has this name, so say which one this is. */
  twin: boolean;
}) {
  const { c, locale } = useCopy();
  const { ways } = useApprovals().port;
  return (
    <div className="rv-state" role="status">
      <span key={day}>
        <Say
          text={c.state}
          with={{
            amount: <b>{amountText(due.minor, due.currency)}</b>,
            name: (
              <b>
                <Name>{item.name}</Name>
              </b>
            ),
            when: <b>{whenText(day, locale, true)}</b>,
          }}
        />
      </span>
      {twin ? (
        <span className="rv-doubt">
          <AlertTriangle size={15} aria-hidden />
          <span>
            <Say
              text={c.which}
              with={{ when: signedText(item.signup, locale), pkg: item.pkg }}
            />
          </span>
        </span>
      ) : null}
      {unknown ? (
        <span className="rv-doubt">
          <AlertTriangle size={15} aria-hidden />
          <span>{c.twinLost}</span>
        </span>
      ) : null}
      {last ?? <small>{ways.correct ? c.history : c.final}</small>}
    </div>
  );
}

function Notice({
  title,
  body,
  live,
  children,
}: {
  title: string;
  body: string;
  live?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="rv-notice" role={live ? 'alert' : undefined}>
      <Info size={19} aria-hidden />
      <p>
        <b>{title}</b>
        <span>{body}</span>
      </p>
      {children}
    </div>
  );
}

/** Two answers. Choosing one only changes what the sheet says; nothing is sent. */
function Answer({
  no,
  off,
  onPick,
}: {
  no: boolean;
  off: boolean;
  onPick: (no: boolean) => void;
}) {
  const { c } = useCopy();
  return (
    <div
      className="rv-answer"
      role="radiogroup"
      aria-label={c.answer}
      data-no={no || undefined}
    >
      <span aria-hidden />
      {[false, true].map((x) => (
        <button
          key={String(x)}
          type="button"
          role="radio"
          aria-checked={no === x}
          tabIndex={no === x ? 0 : -1}
          disabled={off}
          onClick={() => onPick(x)}
          onKeyDown={(e) => {
            if (!/^Arrow/.test(e.key)) return;
            e.preventDefault();
            onPick(!x);
            const el = e.currentTarget;
            (
              (el.nextElementSibling ??
                el.previousElementSibling) as HTMLElement | null
            )?.focus();
          }}
        >
          {x ? <X size={15} aria-hidden /> : <Check size={15} aria-hidden />}
          {x ? c.no : c.yes}
        </button>
      ))}
    </div>
  );
}

/** Today, also when the page stays open past midnight. */
function useToday() {
  return useSyncExternalStore(
    (changed) => {
      const id = window.setInterval(changed, 1000);
      document.addEventListener('visibilitychange', changed);
      return () => {
        window.clearInterval(id);
        document.removeEventListener('visibilitychange', changed);
      };
    },
    todayIso,
    todayIso,
  );
}

/** The likely days one press away, every other day two. None is chosen for you. */
function Days({
  ref,
  item,
  due,
  signup,
  value,
  open,
  setOpen,
  off,
  onPick,
}: {
  ref: React.Ref<HTMLDivElement>;
  item: Item;
  due: { minor: string; currency: string };
  signup: string;
  value: string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  off: boolean;
  onPick: (iso: string) => void;
}) {
  const { c, t, locale } = useCopy();
  const today = useToday();
  const near = [
    { iso: today, name: t.today },
    { iso: shiftDay(today, -1), name: t.yesterday },
    ...(signup < shiftDay(today, -1)
      ? [{ iso: signup, name: c.signupDay }]
      : []),
  ];
  const other = value && !near.some((d) => d.iso === value) ? value : null;
  const date = (iso: string) => {
    const b = dayBits(iso, locale);
    return `${b.short} ${b.n} ${b.mon}${b.year === today.slice(0, 4) ? '' : ` ${b.year}`}`;
  };
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[
      e.key
    ];
    if (!by) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    const turn =
      /Left|Right/.test(e.key) && document.documentElement.dir === 'rtl'
        ? -by
        : by;
    all[(at + turn + all.length) % all.length]!.focus();
  };
  return (
    <div className="rv-when">
      <CalendarReady item={item} />
      <h3 id="rv-ask">{c.ask}</h3>
      <div
        ref={ref}
        className="rv-days"
        role="group"
        aria-labelledby="rv-ask"
        onKeyDown={move}
      >
        {near.map((d) => (
          <button
            key={d.iso}
            type="button"
            aria-pressed={value === d.iso}
            disabled={off}
            /* Pressed in the moment the day changed: the names move on first, and it is chosen again. */
            onClick={() => today === todayIso() && onPick(d.iso)}
          >
            <b>{d.name}</b>
            <span>{date(d.iso)}</span>
          </button>
        ))}
        <Panel
          open={open}
          onOpenChange={setOpen}
          label={t.calendar}
          align="end"
          className="ap-pop ap-cal rv-cal"
          trigger={
            <button type="button" aria-pressed={!!other} disabled={off}>
              <b>{c.another}</b>
              <span>
                {other ? date(other) : <CalendarDays size={17} aria-hidden />}
              </span>
            </button>
          }
        >
          <div className="rv-month">
            <Whose item={item} due={due} />
            <Month
              value={value}
              signup={signup}
              onPick={(iso) => {
                onPick(iso);
                setOpen(false);
              }}
            />
          </div>
        </Panel>
      </div>
    </div>
  );
}
