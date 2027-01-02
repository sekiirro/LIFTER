'use client';
/** Requests for another food: one list, one row each. The planner is where a food is chosen and published; here it is only reached. */
import {
  Check,
  CircleAlert,
  FilePen,
  RotateCw,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Change, Order } from './Change';
import { Compare } from './Compare';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import type { Next, Place } from './order';
import { portionOf } from './portion';
import { useSay, type Bi, type Say } from './say';
import {
  Denied,
  PAGE,
  type AskRow,
  type Closed,
  type Detail,
  type FoodPage,
  type FoodPort,
  type Pick,
  type Query,
} from './port';
import {
  Again,
  Blank,
  Contact,
  Find,
  Fold,
  Head,
  Name,
  NotYours,
  Scope,
  still,
  useEscape,
  useKeys,
  useNote,
  useOffline,
  useTravel,
  walk,
  Who,
} from './ui';

const LEFT = 'tp-desk-left';
type Left = { id: string; at: number; y: number; row: AskRow };
type Done = {
  row: AskRow;
  at: number;
  how: Closed;
  /** What the client has now, only when the server says it was published. */
  food?: { name: Bi; amount: Bi } | null;
  shut?: boolean;
};

/** Never under the frame's own bars: what became of it must be seen. */
const inSight = (el?: Element | null) => {
  const at = el?.getBoundingClientRect();
  if (el && at && (at.top < 88 || at.bottom > innerHeight - 96))
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
};
/** Prepared: what will go out, as an order and as numbers, and the way to where it is published. */
function Prepared({
  a,
  d,
  now,
  s,
}: {
  a: AskRow;
  d: Detail;
  now: Place;
  s: Say;
}) {
  const { t, first } = s,
    next = d.draft as Next,
    will = portionOf(next.main),
    was = portionOf(now.main, d.noValues);
  return (
    <div className="tdk-change" data-picked data-saved>
      <Order {...{ now, next, s }} name={first(a.name)} noValues={d.noValues} />
      <div className="tdk-effect">
        <Compare plan={was} draft={will} />
        {d.total && was.exact !== null && will.exact !== null && (
          <p className="tdk-day-sum">
            {t('اليوم كله', 'The whole day')}{' '}
            <b>{Math.round(d.total.kcal - was.exact + will.exact)}</b>{' '}
            {t('سعر', 'kcal')}
            <span>
              {t('كان', 'was')} {Math.round(d.total.kcal)}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
/** Where the choice is a sheet of its own. Known only after the first picture, which is the same on both sides. */
function usePhone() {
  return useSyncExternalStore(
    (on) => {
      const m = matchMedia('(max-width: 767px)');
      m.addEventListener('change', on);
      return () => m.removeEventListener('change', on);
    },
    () => matchMedia('(max-width: 767px)').matches,
    () => false,
  );
}
function Up({
  a,
  s: { t, say },
  close,
  children,
}: {
  a: AskRow;
  s: Say;
  close: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = box.current;
    el?.showModal();
    el?.querySelector('input')?.focus({ preventScroll: true });
    return () => el?.close();
  }, []);
  return createPortal(
    <dialog
      ref={box}
      className="tdk-sheet-up"
      aria-label={t(`طلب ${a.name}`, `Request of ${a.name}`)}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="tdk">
        <header className="tdk-up-top">
          <Who look={a.look} mine={a.mine} size={44} />
          <span>
            <b>
              <Name>{a.name}</Name>
            </b>
            <small>
              {say(a.food)} {say(a.amount)}
              {t('،', ',')} {say(a.meal)} {a.day && say(a.day)}
            </small>
          </span>
          <button
            type="button"
            className="tdk-icon"
            aria-label={t('اقفل', 'Close')}
            onClick={close}
          >
            <X size={18} aria-hidden />
          </button>
          {a.text && (
            <p dir="auto" className="tdk-up-why">
              {a.text}
            </p>
          )}
        </header>
        {children}
      </div>
    </dialog>,
    document.getElementById('po-content') ?? document.body,
  );
}
function Opened({
  a,
  d,
  s,
  file,
  note,
  decline,
  save,
  plan,
  close,
  foods,
}: {
  foods: () => Promise<readonly LabFood[]>;
  d: Detail;
  a: AskRow;
  s: Say;
  file: (client: string) => string;
  note: (x: string) => void;
  plan: () => void;
  close: () => void;
  save: (p: Pick) => Promise<'done' | 'stale' | 'out' | 'lost'>;
  decline: (a: AskRow) => Promise<'done' | 'taken' | 'lost'>;
}) {
  const { t, say, first } = s,
    [ask, setAsk] = useState(false),
    [again, setAgain] = useState(false),
    [act, setAct] = useState<'idle' | 'busy' | 'lost'>('idle'),
    yes = useRef<HTMLButtonElement>(null),
    no = useRef<HTMLButtonElement>(null),
    name = first(a.name),
    now = d.now,
    ready = d.draft && d.draft !== 'unknown' ? d.draft : null,
    choosing = !!now && d.draft !== 'unknown' && (!ready || again);
  const [library, setLibrary] = useState<readonly LabFood[] | null>(null);
  useEffect(() => {
    let live = true;
    foods().then(
      (x) => live && setLibrary(x),
      () => live && setLibrary([]),
    );
    return () => {
      live = false;
    };
  }, [foods]);
  const phone = usePhone(),
    shut = () => (again ? setAgain(false) : close()),
    change = now && (
      <Change
        now={now}
        name={name}
        library={library}
        noValues={d.noValues}
        note={d.note ?? undefined}
        total={d.total}
        start={ready}
        save={save}
        close={shut}
      />
    );
  const back = () => {
    setAsk(false);
    requestAnimationFrame(() => no.current?.focus({ preventScroll: true }));
  };
  useEscape(ask && act === 'idle', back);
  useEffect(() => {
    if (ask) yes.current?.focus({ preventScroll: true });
  }, [ask]);
  const run = async () => {
    setAct('busy');
    const got = await decline(a);
    if (got === 'lost') setAct('lost');
  };
  return (
    <div className="tdk-ask">
      {a.changed && (
        <p className="tdk-say">
          <CircleAlert size={18} aria-hidden />
          <span>
            {now ? (
              <>
                <b>
                  {say(now.main.food.names) === say(a.food)
                    ? t(
                        `الخطة اتغيرت بعد الطلب، و${say(a.food)} لسه في مكانها.`,
                        `The plan changed after the request. ${say(a.food)} is still in its place.`,
                      )
                    : t(
                        `الخطة اتغيرت بعد الطلب. مكان ${say(a.food)} دلوقتي ${say(now.main.food.names)}.`,
                        `The plan changed after the request. ${say(now.main.food.names)} now stands where ${say(a.food)} was.`,
                      )}
                </b>{' '}
                {say(now.main.food.names) !== say(a.food) &&
                  t(
                    'لو ده يكفي، ارفض الطلب. أو اختار غيره.',
                    'If that is enough, decline the request, or choose another.',
                  )}
              </>
            ) : (
              <>
                <b>
                  {t(
                    `${say(a.food)} مش في الخطة دلوقتي.`,
                    `${say(a.food)} is not in the plan now.`,
                  )}
                </b>{' '}
                {t(
                  'مفيش مكان نبدّل فيه. شوف الخطة أو ارفض الطلب.',
                  'There is no place to change. Look at the plan or decline.',
                )}
              </>
            )}
          </span>
        </p>
      )}
      {d.draft === 'unknown' && (
        <p className="tdk-say">
          <CircleAlert size={18} aria-hidden />
          <span>
            <b>
              {t(
                'فيه اختيار محفوظ في المسودة.',
                'A choice is saved in the draft.',
              )}
            </b>{' '}
            {t(
              'تفاصيله مش ظاهرة هنا، هتلاقيها في الخطة.',
              'Its details cannot be shown here; the plan has them.',
            )}
          </span>
        </p>
      )}
      {choosing ? (
        phone ? (
          <Up a={a} s={s} close={shut}>
            {change}
          </Up>
        ) : (
          change
        )
      ) : (
        ready && now && <Prepared {...{ a, d, now, s }} />
      )}
      <footer className="tdk-foot" aria-live="polite">
        {act === 'lost' ? (
          <div className="tdk-say" data-tone="late" role="alert">
            <CircleAlert size={18} aria-hidden />
            <span>
              <b>{t('الرد ما وصلش.', 'No reply came back.')}</b>{' '}
              {t(
                'ممكن الطلب اترفض فعلاً.',
                'The request may be declined already.',
              )}
            </span>
            <button
              type="button"
              className="tdk-btn tdk-plain"
              onClick={() => void run()}
            >
              <RotateCw size={18} aria-hidden />
              {t('اتأكد', 'Check')}
            </button>
          </div>
        ) : ask ? (
          <div className="tdk-sure" role="group" aria-labelledby="tdk-sure">
            <p id="tdk-sure">
              <b>
                {t(
                  `ترفض طلب ${name} بخصوص ${say(a.food)}؟`,
                  `Decline ${name}’s request about ${say(a.food)}?`,
                )}
              </b>{' '}
              {d.draft
                ? t(
                    'الطلب بيتقفل، والمسودة هتفضل فيها الأكلة الجديدة لحد ما تشيلها من الخطة.',
                    'The request closes. The draft keeps the new food until you take it out in the plan.',
                  )
                : t(
                    'الطلب بيتقفل ومش بيرجع.',
                    'It closes and cannot be reopened.',
                  )}
            </p>
            <button
              ref={yes}
              type="button"
              className="tdk-btn tdk-stop"
              aria-disabled={act === 'busy' || undefined}
              onClick={() => act === 'idle' && void run()}
            >
              {act === 'busy'
                ? t('بنقفله', 'Closing it')
                : t('ارفض الطلب', 'Decline the request')}
            </button>
            <button type="button" className="tdk-btn tdk-quiet" onClick={back}>
              {t('سيبه مفتوح', 'Keep it open')}
            </button>
          </div>
        ) : (
          <>
            <Contact
              who={{ ...a, phone: d.phone === undefined ? a.phone : d.phone }}
              wide
              file={file(a.client ?? a.id)}
              note={note}
            />
            <button
              ref={no}
              type="button"
              className="tdk-btn tdk-quiet tdk-decline"
              data-tip={t(
                'هنسألك مرة قبل ما يتقفل',
                'You are asked once before it closes',
              )}
              onClick={() => setAsk(true)}
            >
              {t('ارفض الطلب', 'Decline')}
            </button>
            {choosing ? (
              <button
                type="button"
                className="tdk-btn tdk-quiet tdk-lab"
                data-tip={t(
                  'بيفتح الخطة كلها على الأكلة دي',
                  'Opens the whole plan at this food',
                )}
                onClick={plan}
              >
                {t('افتح في Nutrition Lab', 'Open in Nutrition Lab')}
              </button>
            ) : (
              <div className="tdk-last">
                {ready && (
                  <button
                    type="button"
                    className="tdk-btn tdk-quiet"
                    onClick={() => setAgain(true)}
                  >
                    {t('غيّر الاختيار', 'Choose again')}
                  </button>
                )}
                <button
                  type="button"
                  className="tdk-btn tdk-go tdk-main"
                  onClick={plan}
                >
                  <span>
                    {d.draft
                      ? t('كمّل النشر', 'Finish publishing')
                      : t('افتح في Nutrition Lab', 'Open in Nutrition Lab')}
                    {/* What else goes out belongs to the step itself, not to a line under it. */}
                    {!!d.draft && !!d.others && (
                      <small>
                        {t(
                          d.others === 1
                            ? 'ومعاه تعديل تاني في المسودة'
                            : `ومعاه ${d.others === 2 ? 'تعديلين تانيين' : `${d.others} تعديلات تانية`} في المسودة`,
                          `with ${d.others} other ${d.others === 1 ? 'change' : 'changes'} in the draft`,
                        )}
                      </small>
                    )}
                  </span>
                </button>
                {d.draft && (
                  <small>
                    {t(
                      `بيفتح خطة ${name}، والنشر بضغطة تانية من هناك.`,
                      `Opens ${name}’s plan. You publish there, with another press.`,
                    )}
                  </small>
                )}
              </div>
            )}
          </>
        )}
      </footer>
    </div>
  );
}

type Kept = 'done' | 'closed' | 'stale' | 'out' | 'lost';
/** What is known of a request is asked for when it is opened, and again after every change of it. */
function Open({
  a,
  s,
  open,
  gone,
  save,
  ...rest
}: Omit<ComponentProps<typeof Opened>, 'd' | 'save'> & {
  save: (p: Pick) => Promise<Kept>;
  open: FoodPort['open'];
  gone: () => void;
}) {
  const { t } = s,
    [round, setRound] = useState(0),
    key = `${a.id}|${a.prepared}|${round}`,
    /* An answer counts only for the question it was given to. */
    [got, setGot] = useState<{ key: string; d: Detail | 'unread' } | null>(
      null,
    ),
    d = got?.key === key ? got.d : null,
    left = useRef(gone);
  useLayoutEffect(() => {
    left.current = gone;
  });
  useEffect(() => {
    let live = true;
    open(a.id).then(
      (x) => live && (x === 'closed' ? left.current() : setGot({ key, d: x })),
      () => live && setGot({ key, d: 'unread' }),
    );
    return () => {
      live = false;
    };
  }, [open, a.id, key]);
  if (d === 'unread')
    return (
      <div className="tdk-ask">
        <div className="tdk-say" data-tone="late" role="alert">
          <CircleAlert size={18} aria-hidden />
          <span>
            <b>
              {t('تفاصيل الطلب ما اتقرتش.', 'The request could not be read.')}
            </b>{' '}
            {t(
              'الطلب لسه مفتوح زي ما هو.',
              'It is still open, nothing changed.',
            )}
          </span>
          <Again go={() => setRound(round + 1)}>
            {t('جرّب تاني', 'Try again')}
          </Again>
        </div>
      </div>
    );
  if (!d)
    return (
      <div
        className="tdk-ask tdk-ask-wait"
        role="status"
        aria-label={t('بنفتح الطلب', 'Opening the request')}
      />
    );
  /* Not saved because the plan moved on: the order is worked out anew from how it stands now, the choice is kept. */
  const keep = async (p: Pick) => {
    const got = await save(p);
    if (got === 'closed') left.current();
    if (got === 'stale' || got === 'out') {
      const now = await open(a.id).catch(() => null);
      if (now === 'closed') left.current();
      else if (now) setGot({ key, d: now });
    }
    return got === 'closed' ? 'stale' : got;
  };
  return <Opened {...{ a, s, d, ...rest }} save={keep} />;
}

/** The page has been on this screen's side of the server once: only then may a first picture come from this tab's own memory. */
let awake = false;
const leftAt = (item: string | null): Left | null => {
  if (!awake || !item) return null;
  const left = JSON.parse(
    sessionStorage.getItem(LEFT) ?? 'null',
  ) as Left | null;
  return left?.id === item ? left : null;
};
export function Food({
  port: server,
  first: given,
  offline: cut,
  lab,
  start,
  file,
}: {
  /** What the page opens with; null: it asks for itself. */
  first?: FoodPage | null;
  /** One for the page's life. */
  port: FoodPort;
  offline?: boolean;
  /** Where the plan opens at this request. */
  lab: (a: AskRow) => string;
  /** The client's own page. */
  file: (client: string) => string;
  start: {
    open: string | null;
    mine: boolean;
    find: string;
    item: string | null;
  };
}) {
  const s = useSay(),
    { t, say, span, alts, first } = s,
    router = useRouter(),
    [mine, setMine] = useState(start.mine),
    [find, setFind] = useState(start.find),
    [finding, setFinding] = useState(!!start.find),
    [take, setTake] = useState(PAGE),
    /* Back from the planner: the row stands as it was left until the server has said what became of it. */
    [left] = useState(() => leftAt(start.item)),
    [page, setPage] = useState<FoodPage | null>(() => {
      /* Without a memory of its own the page takes what came with it; the row comes back with that. */
      if (!left || !server.page) return given ?? null;
      const now = server.page({
          mine: start.mine,
          find: start.find,
          take: PAGE,
        }),
        row = left.row,
        gone = !now.rows.some((r) => r.id === left.id),
        rows = now.rows.filter((r) => r.id !== left.id);
      rows.splice(left.at, 0, row);
      return {
        ...now,
        rows,
        gym: now.gym + +gone,
        mine: now.mine + +(gone && row.mine),
      };
    }),
    /* 'old': right for what was asked, only not of this minute. */
    [state, setState] = useState<'ok' | 'busy' | 'failed' | 'old' | 'denied'>(
      given || (left && server.page) ? 'ok' : 'busy',
    ),
    [open, setOpen] = useState<string | null>(start.open),
    [done, setDone] = useState<Done | null>(null),
    [fresh, setFresh] = useState<string | null>(null),
    [unsure, setUnsure] = useState<string | null>(null),
    /* Back from the planner and the server has not said yet: the row's action waits, visibly. */
    [asking, setAsking] = useState<string | null>(left?.id ?? null),
    [noteLine, note] = useNote(),
    offline = useOffline(!!cut),
    list = useRef<HTMLUListElement>(null),
    ask = useRef(0),
    /* What the rows on the screen answer. */
    about = useRef(page ? `${start.mine}|${start.find}` : null),
    hold = useRef(false);

  const load = useCallback(
    (q: Query, quiet = false) => {
      const id = ++ask.current,
        key = `${q.mine}|${q.find}`;
      if (!quiet) setState('busy');
      server.read(q).then(
        (p) => {
          if (id !== ask.current) return;
          about.current = key;
          setPage(p);
          setState('ok');
        },
        (e) =>
          id === ask.current &&
          setState(
            e instanceof Denied
              ? 'denied'
              : about.current === key
                ? 'old'
                : 'failed',
          ),
      );
    },
    [server],
  );
  const seenAs = `${mine}|${find}|${take}`,
    skip = useRef(page ? seenAs : null);
  useEffect(() => {
    awake = true;
    if (skip.current === seenAs) return;
    skip.current = null;
    const id = setTimeout(() => load({ mine, find, take }), find ? 90 : 0);
    return () => clearTimeout(id);
  }, [mine, find, take, load, seenAs]);
  /* Asked for again when somebody comes back to the list. */
  useEffect(() => {
    if (server.page || !page) return;
    const again = () => load({ mine, find, take }, true),
      seen = Date.now(),
      back = () =>
        document.visibilityState === 'visible' &&
        Date.now() - seen > 60_000 &&
        again();
    document.addEventListener('visibilitychange', back);
    addEventListener('online', again);
    return () => {
      document.removeEventListener('visibilitychange', back);
      removeEventListener('online', again);
    };
  }, [server, page, load, mine, find, take]);
  useEffect(() => {
    const u = new URL(location.href),
      put = (k: string, v: string | null) =>
        v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
    put('open', open);
    put('mine', mine ? '1' : null);
    put('q', find || null);
    put('item', null);
    history.replaceState(history.state, '', u);
  }, [open, mine, find]);

  /* Back from the planner. What happened there is asked of the server, never taken from the address. */
  const settle = useCallback(
    async (left: Left) => {
      try {
        const now = await server.state(left.id),
          fresh = await server.read({ mine, find, take });
        setUnsure(null);
        if (now.closed)
          setDone({
            row: left.row,
            at: left.at,
            how: now.closed,
            food: now.food,
          });
        else if (now.draft && !left.row.prepared) setFresh(left.id);
        setPage(fresh);
        requestAnimationFrame(() => {
          const el = list.current?.querySelector<HTMLElement>(
            now.closed ? '[data-receipt]' : `[data-desk-row="${left.id}"]`,
          );
          el?.focus({ preventScroll: true });
          inSight(el);
        });
      } catch {
        setUnsure(left.id);
      } finally {
        setAsking(null);
      }
    },
    [server, mine, find, take],
  );
  /* A link to exactly one request brings it on the screen. */
  const linked = useRef(start.open);
  useEffect(() => {
    if (!page || !linked.current) return;
    const id = linked.current;
    linked.current = null;
    const el = list.current
      ?.querySelector(`[data-item="${CSS.escape(id)}"]`)
      ?.getBoundingClientRect();
    if (el && el.top > innerHeight * 0.4)
      scrollBy({ top: el.top - 84, behavior: 'instant' });
  }, [page]);
  const came = useRef(false);
  useEffect(() => {
    if (came.current || !page) return;
    came.current = true;
    sessionStorage.removeItem(LEFT);
    if (!left) return;
    scrollTo({ top: left.y, behavior: 'instant' });
    /* Brought into sight before the answer comes, so the answer itself moves nothing. */
    inSight(list.current?.querySelector(`[data-item="${left.id}"]`));
    queueMicrotask(() => void settle(left));
  }, [page, left, settle]);
  /* A receipt stays as long as somebody is on it, then its gap closes. */
  useEffect(() => {
    if (!done || done.shut) return;
    const id = setInterval(
      () => !hold.current && setDone((d) => d && { ...d, shut: true }),
      5200,
    );
    return () => clearInterval(id);
  }, [done]);

  const rows = page?.rows ?? [],
    planOf = (a: AskRow) => {
      sessionStorage.setItem(
        LEFT,
        JSON.stringify({
          id: a.id,
          at: rows.indexOf(a),
          y: scrollY,
          row: a,
        } satisfies Left),
      );
      router.push(lab(a));
    },
    show = (id: string | null) => {
      const was = open;
      setOpen(id);
      if (!id && was)
        requestAnimationFrame(() =>
          list.current
            ?.querySelector<HTMLElement>(`[data-desk-row="${was}"]`)
            ?.focus({ preventScroll: true }),
        );
      if (id)
        setTimeout(
          () => {
            const el = list.current
              ?.querySelector(`[data-item="${CSS.escape(id)}"]`)
              ?.getBoundingClientRect();
            if (el && (el.top < 70 || el.bottom > innerHeight - 20))
              scrollBy({
                top: Math.min(el.top - 84, el.bottom - innerHeight + 40),
                behavior: still() ? 'instant' : 'smooth',
              });
          },
          still() ? 0 : 400,
        );
    };
  useEscape(!!open, () => show(null));
  const decline = async (a: AskRow): Promise<'done' | 'taken' | 'lost'> => {
    try {
      const at = rows.indexOf(a),
        got = await server.decline(a.id),
        /* Somebody was first: what they did is asked, never guessed. */
        now = got === 'taken' ? await server.state(a.id) : null,
        next = await server.read({ mine, find, take });
      setOpen(null);
      setDone({
        row: a,
        at,
        how: got === 'done' ? 'declined' : (now?.closed ?? 'taken'),
        food: now?.food,
      });
      setPage(next);
      return got;
    } catch {
      return 'lost';
    }
  };
  /* The draft is written, the plan is not: the row says so in its own place, and nothing else moves. */
  const save = async (a: AskRow, p: Pick): Promise<Kept> => {
    try {
      const got = await server.prepare(a.id, p);
      if (got.status !== 'prepared') return got.status;
      const next = await server.read({ mine, find, take });
      setFresh(a.id);
      setPage(next);
      show(null);
      return 'done';
    } catch {
      return 'lost';
    }
  };
  const whose = (v: boolean) => {
    setMine(v);
    setTake(PAGE);
  };
  useKeys(t('طلبات البدائل', 'Food requests'), [
    [
      t('اللي بعده في القايمة', 'Next in the list'),
      ['J', '↓'],
      () => walk(list, 1),
      ['KeyJ', 'ArrowDown'],
    ],
    [
      t('اللي قبله', 'Previous'),
      ['K', '↑'],
      () => walk(list, -1),
      ['KeyK', 'ArrowUp'],
    ],
    [
      t('افتح اللي واقف عليه', 'Open the one in focus'),
      ['Enter'],
      () => undefined,
      [],
    ],
    [
      t('عملائي بس أو الجيم كله', 'My clients or the whole gym'),
      ['M'],
      () => whose(!mine),
      ['KeyM'],
    ],
    [
      t('دوّر على عميل أو أكلة', 'Find a client or a food'),
      ['/'],
      () => setFinding(true),
      ['Slash'],
    ],
    [t('ارجع خطوة', 'One step back'), ['Esc'], () => undefined, []],
  ]);

  useTravel(list, rows.map((r) => r.id).join());
  const receipt = done && (
    <li key={`done-${done.row.id}`} className="tdk-done">
      <Fold
        on={!done.shut}
        onGone={() => {
          /* Whoever stood on it goes on with the one that takes its place. */
          const was = document.activeElement?.closest('.tdk-done');
          (was?.nextElementSibling ?? was?.previousElementSibling)
            ?.querySelector<HTMLElement>('[data-desk-row]')
            ?.focus({ preventScroll: true });
          setDone(null);
        }}
      >
        <div
          className="tdk-receipt"
          data-how={done.how}
          data-receipt
          tabIndex={-1}
          role="status"
          onPointerEnter={() => (hold.current = true)}
          onPointerLeave={() => (hold.current = false)}
        >
          <Who look={done.row.look} mine={done.row.mine} size={36} />
          <span>
            <Check size={18} strokeWidth={2.6} aria-hidden />
            <b>
              {done.how === 'published'
                ? t(
                    `اتنشر في خطة ${first(done.row.name)}`,
                    `Published in ${first(done.row.name)}’s plan`,
                  )
                : done.how === 'declined'
                  ? t(
                      `طلب ${first(done.row.name)} اترفض`,
                      `${first(done.row.name)}’s request is declined`,
                    )
                  : done.how === 'taken'
                    ? t(
                        `مدرب تاني قفل طلب ${first(done.row.name)}`,
                        `Another coach closed ${first(done.row.name)}’s request`,
                      )
                    : t(
                        `طلب ${first(done.row.name)} مابقاش مطلوب`,
                        `${first(done.row.name)}’s request is no longer needed`,
                      )}
            </b>
            {done.food && (
              <small>
                {t(
                  `${say(done.food.name)}، ${say(done.food.amount)}`,
                  `${say(done.food.name)}, ${say(done.food.amount)}`,
                )}
              </small>
            )}
          </span>
          <button
            type="button"
            className="tdk-icon"
            aria-label={t('اقفل', 'Close')}
            data-tip={t('اقفل', 'Close')}
            onClick={() => setDone({ ...done, shut: true })}
          >
            <X size={18} aria-hidden />
          </button>
        </div>
      </Fold>
    </li>
  );
  const items = rows.map((a) => {
    const on = open === a.id,
      reason = a.text || t('من غير كلام', 'No words'),
      has = a.changed
        ? t('الخطة اتغيرت بعد الطلب', 'Plan changed since')
        : a.options
          ? alts(a.options)
          : t('مفيش بدايل في الخطة', 'No options in the plan');
    return (
      <li
        key={a.id}
        data-item={a.id}
        data-on={on || undefined}
        data-draft={a.prepared || undefined}
        data-fresh={fresh === a.id || undefined}
        aria-busy={asking === a.id || undefined}
      >
        <div className="tdk-req">
          <button
            type="button"
            className="tdk-row"
            data-desk-row={a.id}
            aria-expanded={on}
            onClick={() => show(on ? null : a.id)}
          >
            <Who look={a.look} mine={a.mine} size={52} />
            <span className="tdk-id">
              <Name>{a.name}</Name>
              <small>
                {a.age < 1
                  ? t('دلوقتي', 'just now')
                  : t(`من ${span(a.age)}`, `${span(a.age)} ago`)}
                {a.mine && (
                  <>
                    {' '}
                    · <em>{t('من عملائك', 'your client')}</em>
                  </>
                )}
              </small>
            </span>
            <span className="tdk-food">
              <b>{say(a.food)}</b>{' '}
              <small>
                {say(a.amount)}
                {t('،', ',')} {say(a.meal)} {a.day && say(a.day)}
              </small>
            </span>
            <span
              className="tdk-why"
              dir="auto"
              data-none={!a.text || undefined}
            >
              {reason}
            </span>
          </button>
          <div className="tdk-next" data-tour="tp-requests-answer">
            {on ? (
              <button
                type="button"
                className="tdk-icon"
                aria-label={t('اقفل الطلب', 'Close the request')}
                data-tip={t('اقفل', 'Close')}
                data-tip-key="Esc"
                onClick={() => show(null)}
              >
                <X size={18} aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                className="tdk-btn tdk-turn"
                data-go={a.prepared || undefined}
                data-tip={
                  a.prepared
                    ? t(
                        'بيفتح الخطة على المسودة، والنشر من هناك',
                        'Opens the plan at the draft; you publish there',
                      )
                    : undefined
                }
                onClick={() =>
                  a.prepared || a.changed === 'gone' ? planOf(a) : show(a.id)
                }
              >
                {a.prepared
                  ? t('كمّل النشر', 'Finish publishing')
                  : a.changed === 'gone'
                    ? t('افتح الخطة', 'Open the plan')
                    : t('اختار بديل', 'Choose a food')}
              </button>
            )}
            <small>
              {a.prepared ? (
                <>
                  <FilePen size={14} aria-hidden />{' '}
                  {t('مسودة محفوظة', 'Draft saved')}
                </>
              ) : (
                has
              )}
            </small>
          </div>
        </div>
        {unsure === a.id && (
          <p className="tdk-say" data-tone="late" role="alert">
            <CircleAlert size={18} aria-hidden />
            <span>
              <b>
                {t(
                  'مش عارفين اتنشر ولا لأ.',
                  'Not sure whether it was published.',
                )}
              </b>{' '}
              {t(
                'الطلب فاضل هنا لحد ما نتأكد.',
                'The request stays here until we know.',
              )}
            </span>
            <button
              type="button"
              className="tdk-btn tdk-plain"
              onClick={() =>
                void settle({
                  id: a.id,
                  at: rows.indexOf(a),
                  y: scrollY,
                  row: a,
                })
              }
            >
              <RotateCw size={18} aria-hidden />
              {t('اتأكد', 'Check')}
            </button>
          </p>
        )}
        <Fold on={on}>
          <Open
            open={server.open}
            gone={() =>
              void settle({
                id: a.id,
                at: rows.indexOf(a),
                y: scrollY,
                row: a,
              })
            }
            {...{ a, s, file, note, decline }}
            foods={server.foods}
            plan={() => planOf(a)}
            save={(p) => save(a, p)}
            close={() => show(null)}
          />
        </Fold>
      </li>
    );
  });
  if (receipt)
    items.splice(Math.min(done.at < 0 ? 0 : done.at, items.length), 0, receipt);
  return (
    <main className="tdk tdk-f" data-tour="tp-requests-list">
      <Head
        mark={<UtensilsCrossed size={28} strokeWidth={2.2} />}
        title={t('طلبات البدائل', 'Food requests')}
        tour="tp-requests-filter"
      >
        <Scope
          mine={mine}
          set={whose}
          all={page?.gym ?? null}
          own={page?.mine ?? null}
        />
        <Find
          value={find}
          set={(v) => (setFind(v), setTake(PAGE))}
          open={finding}
          setOpen={setFinding}
          busy={state === 'busy' && !!find}
          about={t('دوّر على عميل أو أكلة', 'Find a client or a food')}
        />
      </Head>
      {offline && (
        <p className="tdk-say" role="status">
          {t(
            'مفيش إنترنت. اللي ظاهر آخر حاجة اتقرت.',
            'You are offline. This is what was read last.',
          )}
        </p>
      )}
      {state === 'old' && (
        <div className="tdk-say" role="alert">
          <span>
            {t(
              'القايمة ما اتحدثتش. اللي ظاهر آخر حاجة اتقرت.',
              'The list could not be refreshed. This is what was read last.',
            )}
          </span>
          <Again go={() => load({ mine, find, take })}>
            {t('جرّب تاني', 'Try again')}
          </Again>
        </div>
      )}
      {state === 'denied' ? (
        <NotYours />
      ) : state === 'failed' ? (
        <Blank
          alert
          title={t('الطلبات ما اتقرتش', 'The requests could not be read')}
          why={t(
            'ده مش معناه إن مفيش طلبات.',
            'This does not mean that there are none.',
          )}
        >
          <Again go={() => load({ mine, find, take })}>
            {t('جرّب تاني', 'Try again')}
          </Again>
        </Blank>
      ) : !page ? (
        <div
          className="tdk-bones tdk-rows"
          role="status"
          aria-label={t('بنقرا الطلبات', 'Reading the requests')}
        >
          {[34, 26, 40, 30, 37].map((w, i) => (
            <i key={i} style={{ inlineSize: `${w}%` }} />
          ))}
        </div>
      ) : items.length ? (
        <>
          <ul
            ref={list}
            className="tdk-list"
            data-busy={state === 'busy' || undefined}
          >
            {items}
          </ul>
          {page.total > rows.length && (
            <button
              type="button"
              className="tdk-btn tdk-plain tdk-more"
              onClick={() => setTake(take + PAGE * 2)}
            >
              {t(
                `ظاهر ${rows.length} من ${page.total}. هات الباقي`,
                `${rows.length} of ${page.total} shown. Show more`,
              )}
            </button>
          )}
        </>
      ) : find ? (
        <Blank
          title={t(`مفيش طلب فيه «${find}»`, `No request matches “${find}”`)}
          why={
            mine
              ? t('دوّرنا في عملائك بس.', 'Only your clients were searched.')
              : t(
                  'دوّرنا في كل طلبات الجيم.',
                  'All requests of the gym were searched.',
                )
          }
        >
          {mine && (
            <button
              type="button"
              className="tdk-btn tdk-plain"
              onClick={() => whose(false)}
            >
              {t('دوّر في الجيم كله', 'Search the whole gym')}
            </button>
          )}
        </Blank>
      ) : mine && page.gym ? (
        <Blank
          calm
          title={t('مفيش طلبات من عملائك', 'No request from your clients')}
        >
          <button
            type="button"
            className="tdk-btn tdk-plain"
            onClick={() => whose(false)}
          >
            {t('شوف الجيم كله', 'See the whole gym')}
          </button>
        </Blank>
      ) : (
        <Blank
          calm
          title={t('مفيش طلبات بدايل', 'No food requests')}
          why={t(
            'لما عميل يطلب بديل لأكلة في خطته هتلاقيه هنا.',
            'When a client asks for another option it appears here.',
          )}
        />
      )}
      {noteLine}
    </main>
  );
}
