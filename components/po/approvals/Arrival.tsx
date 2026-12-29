'use client';

/**
 * The Arrival. The money already came; what is missing is the day. A person opens where they stand in the list, their
 * payment comes down from their row, and you put it on the day it came.
 */
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  X,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  PAGE,
  queryFrom,
  type Item,
} from '../../../lib/platform-owner/registration-approvals';
import { PHONE, useFlow, useMedia } from './flow';
import {
  Amount,
  Bar,
  Face,
  fullDay,
  Head,
  KeySheet,
  NextKey,
  Pager,
  Quiet,
  Say,
  say,
  shortDay,
  signupIso,
  Tools,
  twinText,
  useKeys,
  usePlaces,
  useTwins,
  useWords,
  Wait,
  whenText,
  Name,
  CalendarReady,
} from './parts';
import { Stamp } from './Hold';
import { Review } from './Review';
import {
  putAddress,
  useApprovals,
  useQueue,
  type Flight,
  type Queue,
  type Row,
} from './store';
import { reviewCopy } from '../approval-detail/copy';
import { remember, trail } from '../approval-detail/place';
import './approvals.css';
import './arrival.css';
import './journey.css';
import './hold.css';

export function Arrival({ find }: { find: string | null }) {
  const { t, shell } = useWords();
  const { ws, stories } = useApprovals();
  const queue = useQueue(t.noName);
  const { rows, query, first, kept, release, ask, list: data } = queue;
  const still = !!useReducedMotion();
  const phone = useMedia(PHONE);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const anchor = useRef<string | null>(null);
  const [open, setOpen] = useState<string | null>(find);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  /* A day chosen for someone waits for them, and only for them, while you look at others. */
  const [drafts, setDrafts] = useState<Record<string, string | null>>(() =>
    Object.fromEntries(trail.drafts),
  );
  const busy = useRef(false);
  const twin = useTwins(queue);
  const shown = rows.some((r) => r.item.id === open && !r.outcome)
    ? open
    : null;

  /* One person waiting needs no choosing. */
  const alone =
    query.tab === 'pending' &&
    !queue.filtered &&
    rows.length === 1 &&
    (data?.matched ?? 0) <= 1;
  const only = alone && !kept ? rows[0]!.item.id : null;
  const [offered, setOffered] = useState<string | null>(null);
  if (only && offered !== only) {
    setOffered(only);
    setOpen(only);
  }

  const [grown, setGrown] = useState(0);
  useFlow(list, still, [rows, shown, leaving, grown], anchor);

  const focusRow = useCallback((id: string) => {
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(`[data-flow="${id}"] .ar-row`)
        ?.focus({ preventScroll: true }),
    );
  }, []);
  const show = useCallback(
    (id: string | null) => {
      if (busy.current) return;
      anchor.current = id ?? shown;
      setLeaving(shown && shown !== id ? shown : null);
      setOpen(id);
      if (id) release();
      const to = id ?? shown;
      if (to) focusRow(to);
    },
    [shown, release, focusRow],
  );
  const draft = useCallback((id: string, day: string | null) => {
    trail.drafts.set(id, day);
    setDrafts((d) => (d[id] === day ? d : { ...d, [id]: day }));
  }, []);
  /* What was just decided folds into its own row. */
  const settle = useCallback<Queue['settle']>(
    (item, outcome) => {
      busy.current = false;
      setLeaving((l) => (item.id === shown ? item.id : l));
      setOpen((o) => (o === item.id ? null : o));
      draft(item.id, null);
      queue.settle(item, outcome);
    },
    [shown, queue, draft],
  );

  /* Somebody may have been read again since the list was. The row then says the same amount as their card. */
  const asKnown = (item: Item): Item => {
    const pay = stories.get(item.id)?.parts[0];
    return pay && pay.minor !== item.minor
      ? { ...item, minor: pay.minor }
      : item;
  };
  const left = rows.filter((r) => !r.outcome);
  const at = left.findIndex((r) => r.item.id === shown);
  const after = (id: string) => {
    const i = rows.findIndex((r) => r.item.id === id);
    return (
      rows.slice(i + 1).find((r) => !r.outcome) ??
      rows.slice(0, Math.max(0, i)).find((r) => !r.outcome)
    )?.item;
  };
  const pages = Math.ceil((data?.matched ?? 0) / PAGE);
  const beyond = (by: 1 | -1) =>
    !!data && (by > 0 ? data.page < pages : data.page > 1);
  /** On the way over the end of a page: who to open there. */
  const edge = useRef<{ page: number; first: boolean } | null>(null);
  const step = (by: 1 | -1) => {
    const to = left[at + by];
    if (to) return show(to.item.id);
    if (at < 0 || busy.current || !beyond(by)) return;
    edge.current = { page: data!.page + by, first: by > 0 };
    setOpen(null);
    ask({ page: data!.page + by });
  };
  useEffect(() => {
    const to = edge.current;
    if (!to) return;
    /* Something else was asked for since. */
    if (query.page !== to.page) return void (edge.current = null);
    if (data?.page !== to.page) return;
    edge.current = null;
    const who = to.first ? data.items[0] : data.items.at(-1);
    if (who) show(who.id);
  }, [data, query.page, show]);
  /* Between closed rows the arrows move focus; a day under the hand keeps its own arrows. */
  const walk = (by: 1 | -1) => {
    if (shown) return step(by);
    const all = [
      ...(list.current?.querySelectorAll<HTMLElement>('button.ar-row') ?? []),
    ];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[
      i < 0
        ? by > 0
          ? 0
          : all.length - 1
        : Math.max(0, Math.min(all.length - 1, i + by))
    ]?.focus();
  };
  const next =
    kept && query.tab === 'pending' ? after(kept.item.id) : undefined;

  /* The address names whoever is open, so coming back from their page finds them open. */
  useEffect(() => {
    if (!first) putAddress({ review: shown ?? '' });
  }, [first, shown]);

  /* The shell heard of someone new, or that someone was decided elsewhere. The list follows, unless a person is open or was
     just decided: nothing moves while it is being used. */
  const waits = shell.waitingOn('approvals');
  const heard = shell.asOf;
  const known = data?.totals.pending;
  /* On the platform a workspace has one of LIFTER's finishes. In its own frame it has its own colour, from the page. */
  const gym = shell.byId.get(ws);
  const finish = gym?.look ? undefined : gym?.finish;
  const { busy: reading, refresh } = queue;
  const followed = useRef<number | null>(null);
  useEffect(() => {
    if (
      heard === null ||
      known === undefined ||
      reading ||
      shown ||
      kept ||
      waits === null ||
      waits === known ||
      heard <= (data?.at ?? 0) ||
      followed.current === heard
    )
      return;
    followed.current = heard;
    refresh();
  }, [heard, waits, known, reading, shown, kept, data, refresh]);

  useKeys(
    (code, e) => {
      if (e.key === '؟' || e.key === '?' || (code === 'KeyH' && !e.shiftKey))
        return (setHelp(true), true);
      if (e.shiftKey && code !== 'Slash') return false;
      if (code === 'Slash')
        return e.shiftKey
          ? (setHelp(true), true)
          : (search.current?.focus(), true);
      if (code === 'KeyF')
        return (window.dispatchEvent(new Event('ap:filter')), true);
      const tab = { Digit1: 'pending', Digit2: 'approved', Digit3: 'rejected' }[
        code
      ];
      if (tab && !shown)
        return (ask({ tab: tab as typeof query.tab, q: '' }), true);
      if (code === 'KeyJ') return (walk(1), true);
      if (code === 'KeyK') return (walk(-1), true);
      if (code === 'KeyN' && next) return (show(next.id), true);
      return false;
    },
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
      const el = e.target as HTMLElement;
      if (el.matches('input, textarea, select, [role=radio]')) return false;
      if (e.key === 'ArrowDown') return (walk(1), true);
      if (e.key === 'ArrowUp') return (walk(-1), true);
      if (e.key === 'Escape' && shown)
        return document.querySelector('.ar-refuse')
          ? false
          : (show(null), true);
      if (e.key === 'Escape' && kept) return (release(), true);
      return false;
    },
  );

  return (
    <main className="ap ar" data-tab={query.tab}>
      {query.tab === 'pending' ? <CalendarReady item={left[0]?.item} /> : null}
      <Head
        queue={queue}
        mark={<ArrivalMark />}
        onKeys={() => setHelp(true)}
        onOldest={(id) => show(id)}
      />
      <Bar queue={queue}>
        <Tools queue={queue} search={search} />
      </Bar>
      {first ? (
        <Bones />
      ) : rows.length ? (
        <div className="ar-table" data-alone={alone || undefined}>
          <div className="ar-cols" aria-hidden>
            <span>{t.person}</span>
            <span>{t.package}</span>
            <span>{t.first}</span>
            <span>{query.tab === 'pending' ? t.since : t.signed}</span>
          </div>
          <ol
            ref={list}
            className="ar-list"
            data-refreshing={queue.busy || undefined}
          >
            {rows.map((r) => {
              const { id } = r.item;
              const on = id === shown;
              return (
                <li
                  key={id}
                  data-flow={id}
                  data-open={on || undefined}
                  data-leaving={(!on && leaving === id) || undefined}
                  data-done={r.outcome ? r.outcome.kind : undefined}
                  data-finish={finish}
                >
                  <span className="ar-plate" aria-hidden />
                  {r.outcome ? (
                    <Done
                      row={r}
                      next={query.tab === 'pending' ? after(id) : undefined}
                      onNext={(n) => show(n)}
                      onFinish={rows.length === 1 ? release : undefined}
                    />
                  ) : (
                    <Line
                      item={asKnown(r.item)}
                      twin={twin(r.item)}
                      open={on}
                      draft={drafts[id] ?? null}
                      unheard={stories.flights.get(id)}
                      onPress={() => show(on ? null : id)}
                      onNear={() => {
                        if (!stories.get(id)) void stories.read(id);
                      }}
                    >
                      <Steps
                        id={id}
                        query={query}
                        place={
                          data && at >= 0
                            ? [(data.page - 1) * PAGE + at + 1, data.matched]
                            : null
                        }
                        first={at <= 0 && !beyond(-1)}
                        last={at === left.length - 1 && !beyond(1)}
                        onStep={step}
                        onClose={() => show(null)}
                      />
                    </Line>
                  )}
                  {on || leaving === id ? (
                    <Review
                      item={asKnown(r.item)}
                      twin={twin(r.item)}
                      phone={phone}
                      folding={!on}
                      draft={drafts[id] ?? null}
                      onDraft={draft}
                      settle={settle}
                      onBusy={(b) => (busy.current = b)}
                      onClose={() => show(null)}
                      onLeft={() => setLeaving((l) => (l === id ? null : l))}
                      onGrow={() => setGrown((n) => n + 1)}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
          <Pager queue={queue} size={PAGE} />
          {query.tab === 'pending' && !queue.filtered && left.length < 2 ? (
            <Floor n={data?.totals.approved ?? 0} ask={ask} />
          ) : null}
        </div>
      ) : (
        <Quiet queue={queue} />
      )}
      <KeySheet
        open={help}
        onClose={() => setHelp(false)}
        rows={[
          [t.k.move, ['↑', '↓']],
          [t.k.open, ['Enter']],
          [t.k.day, ['←', '→']],
          [t.k.place, ['Enter']],
          [t.k.today, ['T', 'Y']],
          [t.k.another, ['D']],
          [t.k.approve, ['Ctrl', 'Enter']],
          [t.k.reject, ['X']],
          [t.k.next, ['N']],
          [t.k.tabs, ['1', '2', '3']],
          [t.k.search, ['/']],
          [t.k.filter, ['F']],
          [t.k.close, ['Esc']],
          [t.k.help, ['?']],
        ]}
      />
    </main>
  );
}

/** What the page looks like before its first answer. The same pieces in the same places, so nothing moves when it comes. */
export function OpeningApprovals() {
  const params = useSearchParams();
  const search = useRef<HTMLInputElement>(null);
  const quiet: Queue = {
    query: queryFrom((key) => params.get(key)),
    ask: () => {},
    list: null,
    rows: [],
    first: true,
    failed: false,
    stale: false,
    busy: true,
    refresh: () => {},
    settle: () => {},
    release: () => {},
    kept: null,
    tally: { n: 0, sums: [] },
    filtered: false,
  };
  return (
    <main className="ap ar" data-tab={quiet.query.tab} aria-busy>
      <Head queue={quiet} mark={<ArrivalMark />} onKeys={() => {}} />
      <Bar queue={quiet}>
        <Tools queue={quiet} search={search} />
      </Bar>
      <Bones />
    </main>
  );
}

const ArrivalMark = () => (
  <span className="ar-mark">
    <b />
    <i />
    <i />
    <i />
  </span>
);
const Bones = () => (
  <div className="ar-table" aria-hidden>
    <div className="ar-bones">
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i}>
          <span>
            <span className="ap-bone" data-face />
            <span
              className="ap-bone"
              style={{ inlineSize: 96 + ((i * 47) % 60) }}
            />
          </span>
          <span className="ap-bone" data-wide style={{ inlineSize: 90 }} />
          <span className="ap-bone" style={{ inlineSize: 84 }} />
          <span className="ap-bone" data-wide style={{ inlineSize: 60 }} />
        </div>
      ))}
    </div>
  </div>
);

/* ---------------------------------------------------------------- row */

/** A person. The same line stays on top when they open, so pressing it again closes them. */
function Line({
  item,
  twin,
  open,
  draft,
  unheard,
  onPress,
  onNear,
  children,
}: {
  item: Item;
  twin: boolean;
  open: boolean;
  draft: string | null;
  /** Something was sent for them. Without an answer nobody may call it unsaved. */
  unheard: Flight | undefined;
  onPress: () => void;
  onNear: () => void;
  children: ReactNode;
}) {
  const { t, locale } = useWords();
  const pending = item.tab === 'pending';
  const lost = unheard?.unheard && unheard.from === item.tab;
  const note = open
    ? null
    : lost
      ? unheard.what === 'approve'
        ? t.unheardYes
        : t.unheardNo
      : draft
        ? say(t.notSaved, { day: shortDay(draft, locale, t) })
        : null;
  const sub =
    open || twin
      ? say(t.signedTip, { when: twinText(item.signup, locale) })
      : null;
  return (
    <div className="ar-line">
      <button
        type="button"
        className="ar-row"
        data-note={!!note || undefined}
        aria-expanded={open}
        aria-controls={open ? `r-${item.id}` : undefined}
        onClick={onPress}
        onPointerEnter={onNear}
        onPointerDown={onNear}
        onFocus={onNear}
      >
        <span className="ar-person">
          <Face id={item.id} name={item.name} />
          <span className="ar-who" data-twin={(twin && !open) || undefined}>
            <Name data-name id={`t-${item.id}`}>
              {item.name}
            </Name>
            <small className="ar-with">
              <Name>{item.pkg}</Name>
              {pending ? <Wait at={item.signup} /> : null}
            </small>
            {sub ? (
              <small key={String(open)} className="ar-when">
                {sub}
              </small>
            ) : null}
          </span>
        </span>
        <Name className="ar-pkg">{item.pkg}</Name>
        <span className="ar-pay">
          <span className="ar-num" data-pay>
            <Amount minor={item.minor} currency={item.currency} />
          </span>
        </span>
        <span className="ar-since">
          {pending ? (
            <Wait at={item.signup} />
          ) : (
            <bdi>{fullDay(signupIso(item.signup), locale, false)}</bdi>
          )}
        </span>
        <ChevronDown size={16} aria-hidden />
        {note ? (
          <small className="ar-note" data-lost={lost || undefined}>
            {note}
          </small>
        ) : null}
        <span className="sr-only">
          {say(pending ? t.open : t.openPast, { name: item.name })}
        </span>
      </button>
      {open ? children : null}
    </div>
  );
}

/** Beside the line, never inside it: these do their own thing and never close the person by accident. */
function Steps({
  id,
  place,
  first,
  last,
  onStep,
  onClose,
  query,
}: {
  id: string;
  query: Queue['query'];
  place: [number, number] | null;
  first: boolean;
  last: boolean;
  onStep: (by: 1 | -1) => void;
  onClose: () => void;
}) {
  const { t, locale } = useWords();
  const go = usePlaces(id);
  const { tab } = query;
  return (
    <div className="ar-steps">
      <Link
        href={tab === 'approved' ? go.client : go.review(query)}
        className="ar-client"
        onClick={(e) => remember(id, e.currentTarget)}
      >
        {tab === 'approved' ? t.openClient : reviewCopy(locale).full}
      </Link>
      {place && !(first && last) ? (
        <span className="ar-walk">
          <span>
            {say(t.queueOf, { i: String(place[0]), n: String(place[1]) })}
          </span>
          <button
            type="button"
            className="ap-icon"
            disabled={first}
            aria-label={t.prev}
            data-tip={first ? undefined : t.prev}
            data-tip-key="↑"
            onClick={() => onStep(-1)}
          >
            <ChevronUp size={16} aria-hidden />
          </button>
          <button
            type="button"
            className="ap-icon"
            disabled={last}
            aria-label={t.next}
            data-tip={last ? undefined : t.next}
            data-tip-key="↓"
            onClick={() => onStep(1)}
          >
            <ChevronDown size={16} aria-hidden />
          </button>
        </span>
      ) : null}
      <button
        type="button"
        className="ap-icon"
        aria-label={t.close}
        data-tip={t.close}
        data-tip-key="Esc"
        onClick={onClose}
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}

/** What happened, in the row it happened to, until you move on. */
function Done({
  row,
  next,
  onNext,
  onFinish,
}: {
  row: Row;
  next?: Item;
  onNext: (id: string) => void;
  onFinish?: () => void;
}) {
  const { t, locale } = useWords();
  const go = usePlaces(row.item.id);
  const o = row.outcome!;
  const { name } = row.item;
  const main = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    (button.current ?? main.current)?.focus({ preventScroll: true });
  }, []);
  const taken = o.kind === 'taken' ? o.detail : null;
  const paid =
    o.kind === 'approved'
      ? o.receipt
      : taken?.receipt
        ? {
            minor: taken.parts[0]!.minor,
            currency: taken.currency,
            day: taken.receipt,
          }
        : null;
  return (
    <div className="ar-line ar-done" ref={main} tabIndex={-1}>
      <div className="ar-row">
        {o.kind === 'taken' ? (
          <span className="ar-seal" data-other aria-hidden>
            <AlertTriangle size={20} />
          </span>
        ) : (
          <span
            className="ar-seal"
            data-no={o.kind === 'rejected' || undefined}
            aria-hidden
          >
            <Stamp no={o.kind === 'rejected'} />
          </span>
        )}
        <p role="status" className="ar-who">
          <b>
            <Say
              text={
                o.kind === 'approved'
                  ? t.done
                  : o.kind === 'rejected'
                    ? t.rejected
                    : t.taken
              }
              with={{ name }}
            />
          </b>
          <small>
            {o.kind === 'approved' ? (
              <>
                <Say
                  text={t.doneSub}
                  with={{
                    amount: <Amount {...o.receipt} />,
                    when: whenText(o.receipt.day, locale, true),
                  }}
                />
              </>
            ) : o.kind === 'rejected' ? (
              t.rejectedSub
            ) : paid ? (
              <Say
                text={t.takenSub}
                with={{
                  amount: <Amount {...paid} />,
                  when: whenText(paid.day, locale, true),
                }}
              />
            ) : (
              t.takenGone
            )}
          </small>
        </p>
      </div>
      <div className="ar-then">
        {o.kind === 'rejected' ? null : (
          <Link href={go.client} className="ar-client">
            {t.openClient}
          </Link>
        )}
        {next ? (
          <button
            ref={button}
            type="button"
            className="ap-go"
            aria-keyshortcuts="N"
            onClick={() => onNext(next.id)}
          >
            <span>
              <Say text={t.reviewNext} with={{ name: next.name }} />
            </span>
            <NextKey />
          </button>
        ) : onFinish ? (
          <button
            ref={button}
            type="button"
            className="ap-go"
            onClick={onFinish}
          >
            {t.finish}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- floor */

/** Where the list ends. Faces only: nobody else's money or dates belong next to a decision. */
function Floor({ n, ask }: { n: number; ask: Queue['ask'] }) {
  const { t } = useWords();
  const { port } = useApprovals();
  const [faces, setFaces] = useState<Item[]>([]);
  useEffect(() => {
    let on = true;
    void port
      .list({
        tab: 'approved',
        q: '',
        pkg: '',
        currency: '',
        sort: 'newest',
        page: 1,
      })
      .then(
        (got) => on && got && setFaces(got.list.items.slice(0, 4)),
        () => {}, // Only faces. The count beside them is already right.
      );
    return () => {
      on = false;
    };
  }, [port, n]);
  return (
    <div className="ar-floor">
      <span>{t.noneElse}</span>
      {n ? (
        <button type="button" onClick={() => ask({ tab: 'approved', q: '' })}>
          <span className="ar-faces" aria-hidden>
            {faces.map((f) => (
              <Face key={f.id} id={f.id} name={f.name} />
            ))}
          </span>
          {t.seeAll(n)}
          <ChevronRight size={14} className="dk-flip" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
