'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here (as in po/clients/Checkins.tsx) */
/** A coach's check-ins, the most urgent first. The gym's whole queue; "my clients" is one press away and in the address. */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FOLLOW_MARK } from '../../wo/coaches/marks';
import type { Sheet } from './answers';
import { coverLine } from './cover';
import {
  Denied,
  PAGE,
  type CheckinPort,
  type Ended,
  type Page,
  type Query,
  type Row,
} from './port';
import { Review, type Act } from './Review';
import { Clock, useSay } from './say';
import {
  context,
  Grid,
  Key,
  later,
  Thread,
  Ticks,
  times,
  which,
} from './Threads';
import {
  Again,
  Blank,
  NotYours,
  Find,
  Head,
  Name,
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

/** The coach's own next one after this, a colleague's only when no own is left. */
const nextOf = (rows: Row[], cur: Row) => {
  const i = rows.findIndex((r) => r.id === cur.id),
    rest = [...rows.slice(i + 1), ...rows.slice(0, Math.max(0, i))];
  return rest.find((r) => r.mine) ?? rest[0] ?? null;
};
/** The rows draw their light once in the life of the page, not again after Back or a filter. */
let drawn = false;

type Known = { row: Row; at: number | undefined };
export function Checkins({
  port,
  first: given,
  offline: cut,
  start,
  file,
  today,
}: {
  /** One for the page's life. */
  port: CheckinPort;
  /** What the page opens with; null: it asks for itself. */
  first: Page | null;
  offline?: boolean;
  /** The client's own page. */
  file: (client: string) => string;
  /** The place on Today this one was opened from. */
  today: (id: string, done: boolean) => string;
  start: {
    open: string | null;
    mine: boolean;
    find: string;
    from: string | null;
  };
}) {
  const s = useSay(),
    { t, first } = s,
    clock = useContext(Clock),
    router = useRouter(),
    [mine, setMine] = useState(start.mine),
    [find, setFind] = useState(start.find),
    [finding, setFinding] = useState(!!start.find),
    [take, setTake] = useState(() => Math.max(PAGE, given?.rows.length ?? 0)),
    [page, setPage] = useState<Page | null>(given),
    /* 'old': the list on the screen is right for what was asked, only not of this minute. */
    [state, setState] = useState<'ok' | 'busy' | 'failed' | 'old' | 'denied'>(
      given ? 'ok' : 'busy',
    ),
    [open, setOpen] = useState<string | null>(start.open),
    /* The opened one stays where it is although the list has moved on without it. */
    [known, setKnown] = useState<Known | null>(() => {
      const row = given?.rows.find((r) => r.id === start.open);
      return row ? { row, at: given!.at } : null;
    }),
    [ended, setEnded] = useState<{
      id: string;
      how: Ended | 'unread';
      client: string | null;
    } | null>(null),
    [sheet, setSheet] = useState<Sheet | 'busy' | 'unread'>('busy'),
    [act, setAct] = useState<Act>('idle'),
    [leaving, setLeaving] = useState<string | null>(null),
    [entered, setEntered] = useState(() => !drawn),
    [noteLine, note] = useNote(),
    offline = useOffline(!!cut),
    from = start.from === 'today',
    main = useRef<HTMLElement>(null),
    list = useRef<HTMLUListElement>(null),
    title = useRef<HTMLHeadingElement>(null),
    ask = useRef(0),
    kept = useRef(0),
    shown = useRef(start.open),
    /* What the rows on the screen answer. */
    about = useRef(given ? `${start.mine}|${start.find}` : null),
    tick = useRef(clock),
    nudged = useRef(0),
    working = useRef(false),
    since = (at: number | undefined) =>
      at === undefined ? 0 : Math.max(0, Math.floor((clock - at) / 60_000)),
    by = since(page?.at),
    rows = useMemo(
      () => (page?.rows ?? []).map((r) => later(r, by)),
      [page, by],
    ),
    cur =
      (open &&
        (rows.find((r) => r.id === open) ??
          (known?.row.id === open
            ? later(known.row, since(known.at))
            : null))) ||
      null,
    next = cur ? nextOf(rows, cur) : null;

  useLayoutEffect(() => {
    tick.current = clock;
  }, [clock]);
  useEffect(() => {
    drawn = true;
    const id = setTimeout(() => setEntered(false), 1500);
    return () => clearTimeout(id);
  }, []);
  const load = useCallback(
    (q: Query, quiet = false) => {
      const id = ++ask.current,
        key = `${q.mine}|${q.find}`;
      if (!quiet) setState('busy');
      port.read(q).then(
        (p) => {
          if (id !== ask.current) return;
          about.current = key;
          setPage(p);
          setState('ok');
        },
        (e) => {
          if (id !== ask.current) return;
          setState(
            e instanceof Denied
              ? 'denied'
              : about.current === key
                ? 'old'
                : 'failed',
          );
        },
      );
    },
    [port],
  );
  const asked = useRef(given ? `${mine}|${find}|${take}` : null);
  useEffect(() => {
    const key = `${mine}|${find}|${take}`;
    if (asked.current === key) return;
    asked.current = key;
    const id = setTimeout(() => load({ mine, find, take }), find ? 90 : 0);
    return () => {
      clearTimeout(id);
      asked.current = null;
    };
  }, [mine, find, take, load]);
  /* The list is asked for again when somebody comes back to it, and when a deadline passes while it is looked at. */
  const passed = rows.some(
    (r, i) => r.band === 'late' && page!.rows[i]!.band !== 'late',
  );
  useEffect(() => {
    if (port.page || !page) return;
    const again = () => load({ mine, find, take }, true),
      back = () =>
        document.visibilityState === 'visible' &&
        Date.now() - seen > 60_000 &&
        again(),
      seen = Date.now();
    if (passed && Date.now() - nudged.current > 30_000) {
      nudged.current = Date.now();
      again();
    }
    document.addEventListener('visibilitychange', back);
    addEventListener('online', again);
    return () => {
      document.removeEventListener('visibilitychange', back);
      removeEventListener('online', again);
    };
  }, [port, page, passed, load, mine, find, take]);
  /* Whose, what is looked for and which one is open stand in the address, so a link and Back find the same place. */
  useEffect(() => {
    const u = new URL(location.href),
      put = (k: string, v: string | null) =>
        v ? u.searchParams.set(k, v) : u.searchParams.delete(k);
    put('open', open);
    put('assignment', null);
    put('mine', mine ? '1' : null);
    put('q', find || null);
    history.replaceState(history.state, '', u);
  }, [open, mine, find]);
  /* Answers are asked for only here: after a press or a link to exactly this one. */
  const readIt = useCallback(
    (r: Row) => {
      setSheet('busy');
      port.open(r).then(
        (x) => {
          if (r.id !== shown.current) return;
          setSheet(x);
          if (x.ended) setAct(x.ended === 'taken' ? 'taken' : 'gone');
        },
        (e) => {
          if (r.id !== shown.current) return;
          setSheet('unread');
          if (e instanceof Denied) setAct('denied');
        },
      );
    },
    [port],
  );
  /** A link to one the list has not come to, or that waits no more. */
  const seek = useCallback(
    (id: string) =>
      port.one(id).then(
        (x) => {
          if (id !== shown.current) return;
          if ('ended' in x)
            return setEnded({ id, how: x.ended, client: x.client });
          setEnded(null);
          setKnown({ row: x, at: tick.current });
          readIt(x);
        },
        () =>
          id === shown.current && setEnded({ id, how: 'unread', client: null }),
      ),
    [port, readIt],
  );
  const linked = useRef(start.open);
  useEffect(() => {
    const id = linked.current;
    if (!id) return;
    linked.current = null;
    queueMicrotask(() => (known ? readIt(known.row) : void seek(id)));
  }, [known, readIt, seek]);

  const show = useCallback(
    (id: string | null) => {
      if (id && !open) kept.current = scrollY;
      setAct('idle');
      shown.current = id;
      setOpen(id);
      setEnded(null);
      const row = id ? rows.find((r) => r.id === id) : null;
      setKnown(row ? { row, at: tick.current } : null);
      if (row) readIt(row);
      const back = open;
      requestAnimationFrame(() => {
        if (id) {
          title.current?.focus({ preventScroll: true });
        } else if (back) {
          if (matchMedia('(max-width: 1023px)').matches)
            scrollTo({ top: kept.current, behavior: 'instant' });
          list.current
            ?.querySelector<HTMLElement>(`[data-desk-row="${back}"]`)
            ?.focus({ preventScroll: true });
        }
      });
    },
    [open, rows, readIt],
  );
  /* The pressed row lights up at once; opening beside the whole list is more work and begins in the next frame. */
  const press = (row: HTMLElement, id: string | null) => {
    if (act === 'busy') return;
    if (open || !id) return show(id);
    row.dataset.pressed = '';
    requestAnimationFrame(() =>
      setTimeout(() => {
        delete row.dataset.pressed;
        show(id);
      }),
    );
  };
  /* The phone reads from the top; beside the list the open one stays in sight. */
  useLayoutEffect(() => {
    if (!open) return;
    if (matchMedia('(max-width: 1023px)').matches) {
      scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    const box = list.current?.closest('.tdk-plane'),
      row = list.current?.querySelector(
        `[data-desk-row="${CSS.escape(open)}"]`,
      );
    if (!box || !row) return;
    const [a, b] = [row.getBoundingClientRect(), box.getBoundingClientRect()];
    if (a.top < b.top || a.bottom > b.bottom)
      box.scrollTop += a.top - b.top - b.height / 3;
  }, [open]);

  /* A notice pressed while the page is already here names another one. */
  const named = useRef(start.open);
  useEffect(() => {
    const id = start.open;
    if (named.current === id) return;
    named.current = id;
    if (!id || id === shown.current) return;
    if (rows.some((r) => r.id === id)) return queueMicrotask(() => show(id));
    shown.current = id;
    queueMicrotask(() => {
      setAct('idle');
      setEnded(null);
      setKnown(null);
      setOpen(id);
      void seek(id);
    });
  }, [start.open, rows, show, seek]);

  const leaveTo = (done: boolean) => router.push(today(start.open ?? '', done));
  const close = () => (from ? leaveTo(false) : show(null));
  useEscape(!!open && act !== 'busy', close);
  /* The row is gone at once; how many are left is the server's to say, right after. */
  const drop = (id: string) => {
    const q = { mine, find, take };
    if (port.page) return setPage(port.page(q));
    setPage((p) => p && { ...p, rows: p.rows.filter((r) => r.id !== id) });
    load(q, true);
  };
  /* Only after the server has said yes, and once. */
  const advance = (id: string) => {
    if (from) return leaveTo(true);
    const to = next?.id ?? null;
    setLeaving(id);
    show(to);
    setTimeout(
      () => {
        setLeaving(null);
        drop(id);
      },
      still() ? 0 : 380,
    );
  };
  const did = (id: string) => {
    setAct('done');
    setTimeout(() => {
      /* Somebody who walked on by hand meanwhile is not pulled along. */
      if (shown.current === id) advance(id);
      else drop(id);
    }, 900);
  };
  const finish = async () => {
    /* A second press may come before the first one is drawn. */
    if (!cur || working.current) return;
    const { id, cover, name } = cur;
    working.current = true;
    setAct('busy');
    try {
      const got = await port.review(cur);
      if (got.how === 'done') {
        if (cover) note(coverLine(got.cover ?? null, first(name), s));
        return did(id);
      }
      if (shown.current === id) setAct(got.how);
    } catch {
      if (shown.current === id) setAct('lost');
    } finally {
      working.current = false;
    }
  };
  const check = async () => {
    if (!cur) return;
    const id = cur.id;
    setAct('checking');
    try {
      const got = await port.state(id);
      if (got === 'done') return did(id);
      if (shown.current === id) setAct(got === 'open' ? 'failed' : got);
    } catch {
      if (shown.current === id) setAct('lost');
    }
  };
  const shut = (v: boolean) => {
    setMine(v);
    setTake(PAGE);
  };
  useKeys(t('المتابعات', 'Check-ins'), [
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
      () => shut(!mine),
      ['KeyM'],
    ],
    [
      t('دوّر على عميل', 'Find a client'),
      ['/'],
      () => setFinding(true),
      ['Slash'],
    ],
    [t('ارجع خطوة', 'One step back'), ['Esc'], () => undefined, []],
  ]);

  useTravel(list, rows.map((r) => r.id).join(), !!cur);
  const totals = page?.totals,
    one = (n: number | null | undefined, a: string, b: string) =>
      n === 1 ? a : b,
    say = {
      late: t(one(totals?.late, 'فات ميعاده', 'فات ميعادهم'), 'Overdue'),
      today: t(
        one(totals?.today, 'ميعاده النهارده', 'ميعادهم النهارده'),
        'Due today',
      ),
      later: t(
        one(totals?.later, 'ميعاده بكرة', 'ميعادهم بكرة'),
        'Due tomorrow',
      ),
      none: t('من غير ميعاد', 'No deadline'),
    };
  const Go = s.ar ? ChevronLeft : ChevronRight;
  return (
    <main
      ref={main}
      className="tdk tdk-c"
      data-tour="tp-checkins-list"
      data-open={!!cur || undefined}
      data-first={entered || undefined}
    >
      <Head
        mark={FOLLOW_MARK}
        title={t('المتابعات', 'Check-ins')}
        tour="tp-checkins-filter"
      >
        <Scope
          mine={mine}
          set={shut}
          all={totals?.gym ?? null}
          own={totals?.mine ?? null}
        />
        <Find
          value={find}
          set={(v) => (setFind(v), setTake(PAGE))}
          open={finding}
          setOpen={setFinding}
          busy={state === 'busy' && !!find}
          about={t('دوّر على عميل', 'Find a client')}
        />
      </Head>
      {offline && (
        <p className="tdk-say" role="status">
          {t(
            'مفيش إنترنت. اللي ظاهر آخر حاجة اتقرت، والمراجعة هتستنى لما النت يرجع.',
            'You are offline. This is what was read last; reviewing waits for the connection.',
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
      {ended && ended.id === open && !cur && (
        <p className="tdk-say" role="status">
          <span>
            {ended.how === 'unread'
              ? t(
                  'المتابعة دي ما اتفتحتش.',
                  'This check-in could not be opened.',
                )
              : ended.how === 'gone'
                ? t(
                    'المتابعة دي مش مستنية مراجعة دلوقتي.',
                    'This check-in is not waiting for a review.',
                  )
                : t(
                    'المتابعة دي اتراجعت خلاص.',
                    'This check-in is already reviewed.',
                  )}
          </span>
          {ended.how === 'unread' ? (
            <Again go={() => void seek(ended.id)}>
              {t('جرّب تاني', 'Try again')}
            </Again>
          ) : (
            ended.client && (
              <a className="tdk-btn tdk-plain" href={file(ended.client)}>
                {t('شوفها في ملف العميل', 'See it in the client’s file')}
              </a>
            )
          )}
        </p>
      )}
      <div className="tdk-body">
        <section
          className="tdk-plane"
          aria-label={t('المتابعات المفتوحة', 'Open check-ins')}
        >
          {state === 'denied' ? (
            <NotYours />
          ) : state === 'failed' ? (
            <Blank
              alert
              title={t(
                'المتابعات ما اتقرتش',
                'The check-ins could not be read',
              )}
              why={t(
                'ده مش معناه إن مفيش حاجة مستنياك.',
                'This does not mean that nothing is waiting.',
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
              aria-label={t('بنقرا المتابعات', 'Reading the check-ins')}
            >
              {[34, 26, 40, 30, 37, 24, 33].map((w, i) => (
                <i key={i} style={{ inlineSize: `${w}%` }} />
              ))}
            </div>
          ) : !rows.length ? (
            find ? (
              <Blank
                title={t(`مفيش حد اسمه «${find}»`, `Nobody called “${find}”`)}
                why={
                  mine
                    ? t(
                        'دوّرنا في عملائك بس.',
                        'Only your clients were searched.',
                      )
                    : t(
                        'دوّرنا في كل المتابعات المفتوحة في الجيم.',
                        'Every open check-in of the gym was searched.',
                      )
                }
              >
                {mine && (
                  <button
                    type="button"
                    className="tdk-btn tdk-plain"
                    onClick={() => shut(false)}
                  >
                    {t('دوّر في الجيم كله', 'Search the whole gym')}
                  </button>
                )}
              </Blank>
            ) : mine && page.totals.gym ? (
              <Blank
                calm
                title={t(
                  'عملائك كلهم اترد عليهم',
                  'All your clients are answered',
                )}
                why={t(
                  `لسه ${page.totals.gym} في الجيم عند مدربين تانيين.`,
                  `${page.totals.gym} in the gym are waiting for other coaches.`,
                )}
              >
                <button
                  type="button"
                  className="tdk-btn tdk-plain"
                  onClick={() => shut(false)}
                >
                  {t('شوف الجيم كله', 'See the whole gym')}
                </button>
              </Blank>
            ) : (
              <Blank
                calm
                title={t('مفيش متابعات مستنية', 'No check-in is waiting')}
                why={t(
                  'أول ما عميل يبعت متابعته هتلاقيها هنا.',
                  'The next one a client sends appears here.',
                )}
              />
            )
          ) : (
            <>
              <div className="tdk-axis">
                <Key s={s} />
                <Ticks s={s} />
              </div>
              <Grid s={s} />
              <ul ref={list}>
                {rows.map((r, i) => {
                  const { band } = r,
                    head = !i || rows[i - 1]!.band !== band ? band : null,
                    on = r.id === open,
                    w = times(r, s),
                    more = context(r, s);
                  return (
                    <li
                      key={r.id}
                      data-item={r.id}
                      data-on={on || undefined}
                      data-leaving={leaving === r.id || undefined}
                      data-band={band}
                    >
                      {head && (
                        <h2 data-k={head}>
                          {totals![head] !== null && <b>{totals![head]}</b>}{' '}
                          {say[head]}
                        </h2>
                      )}
                      <button
                        type="button"
                        className="tdk-row"
                        data-desk-row={r.id}
                        aria-current={on ? 'true' : undefined}
                        onClick={(e) =>
                          press(e.currentTarget, on ? null : r.id)
                        }
                      >
                        <Who look={r.look} mine={r.mine} size={44} />
                        <span className="tdk-id">
                          <span className="tdk-name">
                            <Name>{r.name}</Name>
                            <Go className="tdk-go-in" size={16} aria-hidden />
                          </span>
                          <small>
                            {which(r, s)}
                            {r.mine && !r.left && (
                              <>
                                {' '}
                                · <em>{t('من عملائك', 'your client')}</em>
                              </>
                            )}
                            {more && <span> · {more}</span>}
                          </small>
                        </span>
                        <span className="tdk-time" data-heat={w.heat}>
                          <b>{w.main}</b>
                          <small>{w.sub}</small>
                        </span>
                        <Thread r={r} s={s} i={i} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              {page.total > rows.length && (
                <button
                  type="button"
                  className="tdk-btn tdk-plain tdk-more"
                  aria-disabled={state === 'busy' || undefined}
                  onClick={() => setTake(take + PAGE * 2)}
                >
                  {t(
                    `ظاهر ${rows.length} من ${page.total}. هات الباقي`,
                    `${rows.length} of ${page.total} shown. Show more`,
                  )}
                </button>
              )}
            </>
          )}
        </section>
        {cur && (
          <section
            className="tdk-beside"
            aria-label={t(
              `متابعة ${first(cur.name)}`,
              `Check-in of ${first(cur.name)}`,
            )}
          >
            <Review
              key={cur.id}
              headRef={title}
              {...{ sheet, act, next, from, finish, check, note, close }}
              r={cur}
              again={() => readIt(cur)}
              go={() => advance(cur.id)}
              file={file(cur.client ?? cur.id)}
            />
          </section>
        )}
      </div>
      {noteLine}
    </main>
  );
}
