'use client';
/* eslint-disable react-hooks/preserve-manual-memoization -- the compiler does not run here; these hold what is heavy to draw */
/** A term's weeks as discs the client opens and the coach closes. Drag them, pick one, read both halves. */
import { Check, FileText, Quote } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { wordsOf, type Answer, type Said } from './answers';
import {
  between,
  coachOf,
  currentTerm,
  dayOf,
  faceOf,
  scaleOf,
  usualHours,
  isOwed,
  spentOf,
  type Cell,
  type Checkin,
  type Client,
  type Term,
} from './model';
import { Disc, stateOf } from './Disc';
import { Act, Ask, firstName, Pick, useFile, useSay } from './kit';
import type { Done, Port, Why } from './port';
import { formed, reviewed } from './proof';
import { Clock24, Mark } from './Overview';
import { useQuery } from './Record';
import { DAY, Face, isImeKey, SPRING, useDrag, useKeys, useWide } from './vis';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Optional, and an owner's page has neither: then this page asks and says what it always did. */
type Opens = Port & {
  /** Writes down that this reader opened a waiting check-in and had its answers in front of them. */
  open?: (checkin: string) => Promise<Done>;
  /** false: a review somebody else reported is not this reader's to confirm. */
  confirms?: false;
};
type Assigned = Client & {
  /** Somebody coaches this client, also when this reader is not told who. */
  assigned?: boolean;
};
/** What the server decided about a review done for another coach. It alone decides; this page only says it. */
type Cover = {
  status: 'earned' | 'held' | 'none' | 'confirmed' | 'revoked';
  points: number;
  reason?: string;
};
type Covered = Done & { coverage?: Cover };
/** Another coach's client, for a reader whose own openings count. */
const isCover = (c: Assigned, port: Opens) =>
  !!port.open && !!c.assigned && c.coach !== c.me;
const NOT_COUNTED: Record<string, [string, string]> = {
  own_client: ['the client is yours now', 'العميل بقى من عملائك'],
  own_responsibility: [
    'this review was yours to do',
    'المراجعة دي كانت عليك إنت',
  ],
  was_clients_coach: [
    'the client was yours after sending it',
    'العميل كان معاك بعد ما بعتها',
  ],
  no_responsible_coach: [
    'no coach was responsible for it',
    'ماكانش فيه مدرب مسؤول عنها',
  ],
  not_client_submitted: [
    'the client did not send it alone, or the team corrected it',
    'العميل ما بعتهاش بنفسه، أو الفريق صحّح فيها',
  ],
  answers_not_opened: [
    'opening it first was not recorded',
    'ما اتسجلش إنك فتحتها الأول',
  ],
};
/** One line after a review done for somebody else: earned, held, or nothing and why. */
function coverLine(
  got: Cover | undefined,
  { t, n }: Pick<ReturnType<typeof useSay>, 't' | 'n'>,
) {
  if (!got)
    return t(
      'Recorded. Whether this cover counts did not come back. You will find it in My work.',
      'اتسجلت. الرد على التغطية ما وصلش، هتلاقيه في شغلي.',
    );
  if (got.status === 'earned' || got.status === 'confirmed')
    return t(
      `Recorded. The cover counted: ${n(got.points)} point for you.`,
      `اتسجلت. التغطية اتحسبت: ${n(got.points)} نقطة ليك.`,
    );
  if (got.status === 'held')
    return t(
      'Recorded. The cover is waiting to be checked before it counts.',
      'اتسجلت. التغطية مستنية تتراجع قبل ما تتحسب.',
    );
  const why = NOT_COUNTED[got.reason ?? ''];
  return why
    ? t(
        `Recorded. It did not count as cover: ${why[0]}.`,
        `اتسجلت. ما اتحسبتش تغطية: ${why[1]}.`,
      )
    : t('Recorded. It did not count as cover.', 'اتسجلت. ما اتحسبتش تغطية.');
}
type Resting = Checkin & {
  /** Sent, and nobody has to review it now. */
  idle?: true;
};
/** Somebody still has to review it, and it is asked for now. */
const owes = (x: Resting, now: number) => !x.idle && isOwed(x, now);
/** `no`: not asked yet, the answers are not here. `off`: this reader's openings are not written down at all. Else why it did not happen. */
type Opening = 'off' | 'no' | 'busy' | 'ok' | Why;
/** One call for one check-in as long as the file is open, also when its tab is left and entered again. Only one that did not happen is forgotten. */
const openings = new WeakMap<Port, Map<string, Promise<'ok' | Why>>>();
function openOnce(port: Opens, id: string): Promise<'ok' | Why> {
  const all = openings.get(port) ?? new Map<string, Promise<'ok' | Why>>();
  openings.set(port, all);
  const known = all.get(id);
  if (known) return known;
  const call = Promise.resolve(port.open!(id)).then(
    (done) => (done.ok ? 'ok' : done.why),
    (): Why => 'unsure',
  );
  all.set(id, call);
  void call.then((is) => is === 'ok' || all.delete(id));
  return call;
}
/** The file moved on: asking the same again cannot help, reading it again does. */
const MOVED: readonly string[] = ['changed', 'taken', 'closed'];
/** `id`: the waiting check-in that is selected, `here`: its answers stand on the page, `anew`: reads the file again and says so. */
function useOpening(
  port: Opens,
  id: string | null,
  here: boolean,
  anew: () => Promise<boolean>,
) {
  const [got, setGot] = useState<{ id: string; is: 'ok' | Why } | null>(null),
    [round, setRound] = useState(0),
    can = !!port.open,
    read = useRef(anew);
  useEffect(() => {
    read.current = anew;
  });
  useEffect(() => {
    if (!can || !id || !here) return;
    let live = true;
    void openOnce(port, id).then(async (is) => {
      if (!live) return;
      /* Could the file not be read either, the whole thing may be tried again. */
      const now = MOVED.includes(is) && !(await read.current()) ? 'failed' : is;
      if (live) setGot({ id, is: now });
    });
    return () => {
      live = false;
    };
  }, [can, port, id, here, round]);
  const again = useCallback(() => {
    setGot(null);
    setRound((x) => x + 1);
  }, []);
  const is: Opening =
    !can || !id ? 'off' : !here ? 'no' : got?.id !== id ? 'busy' : got.is;
  return [is, again] as const;
}
/** Stands in the list of subscriptions for the ones that are not here yet. */
const MORE = 'more';
export function Checkins({ c }: { c: Client }) {
  const s = useSay(),
    { t, n, date, unit } = s,
    {
      port,
      act,
      answers,
      ask: want,
      unread,
      past,
      olderTerms,
      olderReadings,
      look,
      tell,
    } = useFile(),
    q = useQuery();
  const now = currentTerm(c),
    terms = c.terms.filter((x) => x.start);
  /* A link can name the check-in itself, in whichever subscription it was. */
  const named = q.get('checkin'),
    home = named
      ? terms.find((x) => x.checkins.some((y) => y.id === named))
      : undefined,
    link = home?.checkins.find((y) => y.id === named);
  const term =
    home ??
    terms.find((x) => x.id === q.get('term')) ??
    (now?.start ? now : null);
  const all = term?.cells ?? NONE,
    cells = useMemo(
      () => all.filter((x): x is WeekCell => x.type === 'week'),
      [all],
    );
  const asked = link ? link.k : Number(q.get('week'));
  const owed = term?.checkins.find((x) => owes(x, c.now)),
    lastSent = [...(term?.checkins ?? [])].reverse().find((x) => x.sent);
  const k = cells.some((x) => x.k === asked && x.state !== 'ahead')
    ? asked
    : (owed?.k ?? lastSent?.k ?? cells.find((x) => x.state === 'now')?.k ?? 1);
  const cell = cells.find((x) => x.k === k),
    x = cell?.type === 'week' ? cell.x : null;
  const line = useMemo(
    () =>
      terms.flatMap((y) =>
        y.cells.flatMap((w) =>
          w.type === 'week' && w.state !== 'ahead'
            ? [{ term: y, k: w.k, x: w.x }]
            : [],
        ),
      ),
    [terms],
  );
  const at = line.findIndex((y) => y.term.id === term?.id && y.k === k),
    before =
      [...line.slice(0, Math.max(0, at))].reverse().find((y) => y.x?.sent) ??
      null;
  /* The answers of this subscription come together, with the one before it to compare with. */
  const needed = useMemo(
    () =>
      [
        ...(term?.checkins ?? []).filter((y) => y.sent).map((y) => y.id),
        ...(before?.x ? [before.x.id] : []),
      ]
        .slice(-60)
        .join(),
    [term, before],
  );
  useEffect(() => {
    if (needed) want(needed.split(','));
  }, [needed, want]);
  /* What the team measured, or corrected, stands beside the answers: an older subscription brings its own readings. */
  const start = term?.start;
  useEffect(() => {
    if (start && c.past.readings && start < c.past.readings)
      void olderReadings(start);
  }, [start, c.past.readings, olderReadings]);
  /* Whoever came for one check-in is told when it is not what they expected. */
  const [came, setCame] = useState<{ id: string; done: boolean } | null>(null);
  if (link && came?.id !== link.id)
    setCame({
      id: link.id,
      done: !!link.seen && link.mark !== 'rejected',
    });
  const say2 =
    named && !link
      ? past.terms === 'busy' || (c.past.terms > 0 && past.terms !== 'failed')
        ? t('Opening the check-in', 'بنفتح المتابعة')
        : past.terms === 'failed'
          ? t(
              'That check-in could not be read. These are the newest ones.',
              'مقدرناش نقرا المتابعة دي. اللي تحت أحدث المتابعات.',
            )
          : t(
              'That check-in is not here any more. These are the ones there are.',
              'المتابعة دي مش موجودة دلوقتي. اللي تحت هي الموجودة.',
            )
      : link && came?.id === link.id && came.done
        ? t('This one is reviewed already.', 'المتابعة دي اتراجعت خلاص.')
        : null;
  const [dir, setDir] = useState(1);
  const go = (to: { term: Term; k: number } | undefined) => {
    if (!to) return;
    setDir(
      line.findIndex((y) => y.term.id === to.term.id && y.k === to.k) < at
        ? -1
        : 1,
    );
    q.set(
      {
        week: String(to.k),
        term: to.term.id === now?.id ? null : to.term.id,
        checkin: null,
      },
      'replace',
    );
  };
  const [opening, openAgain] = useOpening(
      port,
      x && owes(x, c.now) ? x.id : null,
      !!x && !!answers[x.id],
      /* As after a review that came too late. */
      async () => {
        tell(
          t(
            'Somebody changed this first. You see it as it is now.',
            'حد غيّر ده قبلك. اللي قدامك هو الوضع دلوقتي.',
          ),
        );
        /* The list behind this file reads itself again, too. */
        sessionStorage.setItem('clients:stale', '1');
        const fresh = await look();
        if (!fresh) tell(null);
        return !!fresh;
      },
    ),
    ready = opening === 'off' || opening === 'ok',
    covers = isCover(c, port);
  const [ask, setAsk] = useState(false),
    [form, setForm] = useState(false),
    [peek, setPeek] = useState<number | null>(null),
    [fresh, setFresh] = useState<string | null>(null),
    who = firstName(c);
  useKeys({
    Comma: () => (at > 0 ? go(line[at - 1]) : void olderTerms()),
    Period: () => go(line[at + 1]),
    KeyR: x && owes(x, c.now) && ready ? () => setAsk(true) : undefined,
  });
  const intake = (
    <div className="intake2" data-state={c.intake.state}>
      <i aria-hidden>
        <FileText size={18} />
      </i>
      <span>
        <b>
          {t('Intake form', 'فورم البداية')}:{' '}
          <bdi>
            {c.intake.state === 'none'
              ? t('not chosen', 'لسه ما اتحددش')
              : (c.intake.form?.[s.lang] ?? t('chosen', 'متحدد'))}
          </bdi>
        </b>
        <small>
          {c.intake.state === 'sent'
            ? t(`${who} filled it in`, `${who}: الفورم اتملى`)
            : c.intake.state === 'assigned'
              ? t(`${who} can open it now`, `${who}: الفورم متاح دلوقتي`)
              : c.approved
                ? c.intake.choices.length
                  ? t(
                      'Nothing is sent until you choose one',
                      'مفيش حاجة هتتبعت قبل ما تختار',
                    )
                  : t(
                      'This workspace has no published form yet',
                      'المساحة دي لسه مفيهاش فورم منشور',
                    )
                : t(
                    'Choose one after the registration is approved',
                    'تقدر تختار بعد الموافقة على التسجيل',
                  )}
        </small>
      </span>
      {c.intake.state !== 'sent' && (
        <button
          type="button"
          className="cx-soft"
          disabled={!c.approved || c.closed || !c.intake.choices.length}
          onClick={() => setForm(true)}
        >
          {c.intake.state === 'none'
            ? t('Choose a form', 'اختار فورم')
            : t('Change', 'غيّر')}
        </button>
      )}
    </div>
  );
  if (!term || !cell)
    return (
      <div className="ck">
        <section className="ck-none">
          <div aria-hidden>
            {Array.from({ length: 7 }, (_, i) => (
              <Disc key={i} s={i ? 'ahead' : 'now'} part={0} size={64} />
            ))}
          </div>
          <h2>
            {t('Check-ins begin with the term', 'المتابعات بتبدأ مع الاشتراك')}
          </h2>
          <p>
            {t(
              `${who} is asked once a week, starting seven days after both first plans are delivered.`,
              'المتابعة مرة كل أسبوع، وأول واحدة بعد 7 أيام من وصول أول خطتين.',
            )}
          </p>
        </section>
        {intake}
        {form && <Intake close={() => setForm(false)} c={c} />}
      </div>
    );
  const state = cell.state;
  const due = cells.filter((w) => w.x && w.state !== 'now').length,
    sent = cells.filter((w) => w.x?.sent).length,
    mid = usualHours(term.checkins)?.hours;
  const seen =
    peek !== null && peek !== k ? cells.find((w) => w.k === peek) : null;
  return (
    <div className="ck">
      {say2 && (
        <p className="ck-came" role="status">
          {say2}
        </p>
      )}
      <section className="ck-top" aria-labelledby="ck-h">
        <header>
          <div>
            <h2 id="ck-h">
              {due
                ? t(
                    `${n(sent)} of ${n(due)} sent`,
                    `${n(sent)} من ${n(due)} اتبعتوا`,
                  )
                : term.end && term.end <= c.today
                  ? t(
                      'No check-in was asked in this subscription',
                      'مفيش متابعة اتطلبت في الاشتراك ده',
                    )
                  : t('The first week is running', 'أول أسبوع شغال')}
            </h2>
            <p className="ck-peek" data-on={seen ? '' : undefined}>
              {seen ? (
                <>
                  <b>{t(`Week ${n(seen.k)}`, `الأسبوع ${n(seen.k)}`)}</b>{' '}
                  {date(seen.from)} – {date(seen.to)} ·{' '}
                  <span dir="auto">
                    {seen.x?.sent
                      ? answers[seen.x.id]
                        ? (wordsOf(answers[seen.x.id])[0] ??
                          t('no comment', 'من غير تعليق'))
                        : t('sent', 'اتبعتت')
                      : seen.state === 'now'
                        ? t('not sent yet', 'لسه ما اتبعتتش')
                        : seen.state === 'unasked'
                          ? t('not asked', 'ما اتطلبتش')
                          : t('not sent', 'ما اتبعتتش')}
                  </span>
                </>
              ) : mid !== undefined ? (
                t(
                  `In this subscription, usually reviewed in ${unit(mid, 'hour')}`,
                  `في الاشتراك ده، المراجعة عادةً في ${unit(mid, 'hour')}`,
                )
              ) : !due && term.end && term.end <= c.today ? (
                ''
              ) : (
                t('Nothing reviewed yet', 'لسه مفيش مراجعات')
              )}
            </p>
          </div>
          <ul
            className="ck-key"
            aria-label={t('What the halves mean', 'معنى كل نص')}
          >
            <li data-k="top">
              <i aria-hidden />
              {t('Sent', 'اتبعتت')}
            </li>
            <li data-k="low">
              <i aria-hidden />
              {t('Reviewed', 'اتراجعت')}
            </li>
            <li data-k="wait">
              <i aria-hidden />
              {t('Waiting', 'مستنية')}
            </li>
          </ul>
          {(terms.length > 1 || c.past.terms > 0) && (
            <Pick
              label={t('Subscription', 'الاشتراك')}
              value={term.id}
              set={(v) => {
                if (v === MORE) return void olderTerms();
                const y = terms.find((z) => z.id === v)!;
                go({
                  term: y,
                  k: [...y.checkins].reverse().find((z) => z.sent)?.k ?? 1,
                });
              }}
              options={[
                ...[...terms].reverse().map((y) => ({
                  id: y.id,
                  label:
                    y.id === now?.id
                      ? t('This subscription', 'الاشتراك الحالي')
                      : y.pack.name,
                  about: `${date(y.start!, 'long')}`,
                })),
                ...(c.past.terms > 0
                  ? [
                      {
                        id: MORE,
                        label:
                          past.terms === 'busy'
                            ? t('Opening', 'بنفتح')
                            : past.terms === 'failed'
                              ? t(
                                  'Earlier ones could not be read. Try again',
                                  'مقدرناش نقرا اللي قبلهم. جرّب تاني',
                                )
                              : t('Earlier ones', 'اللي قبلهم'),
                        about: n(c.past.terms),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </header>
        <River
          key={term.id}
          cells={all}
          k={k}
          pick={(w) => go({ term, k: w })}
          peek={setPeek}
          fresh={fresh}
        />
      </section>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.section
          key={`${term.id}-${k}`}
          className="ck-one"
          aria-labelledby="ck-one"
          initial={{ opacity: 0, x: 28 * dir }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -18 * dir, transition: { duration: 0.12 } }}
          transition={SPRING}
        >
          <One
            {...{
              c,
              cell,
              x,
              state,
              said: x ? corrected(c, answers[x.id], x.id) : undefined,
              was: before?.x
                ? corrected(c, answers[before.x.id], before.x.id)
                : undefined,
              failed: !!x && unread.has(x.id),
              again: () => x && want([x.id]),
              before: before?.x ?? null,
              ask: () => setAsk(true),
              opening,
              openAgain,
            }}
          />
        </motion.section>
      </AnimatePresence>
      {intake}
      <Ask
        open={ask}
        close={() => setAsk(false)}
        title={t(
          `Mark week ${n(k)} as reviewed?`,
          `تعلّم إن متابعة الأسبوع ${n(k)} اتراجعت؟`,
        )}
        who={c}
      >
        <p>
          {t(
            'This confirms the check-in was read and followed up on Telegram. LIFTER sends nothing. It is recorded under your name and cannot be undone.',
            'ده بيأكد إن المتابعة اتقرت واترد عليها على تيليجرام. LIFTER مش بيبعت حاجة. بتتسجل باسمك ومش بترجع.',
          )}
        </p>
        {covers && (
          <p>
            {t(
              'Another coach’s client. This is cover, 0.5 point if accepted.',
              'عميل مدرب تاني. دي تغطية، 0.5 نقطة لو اتقبلت.',
            )}
          </p>
        )}
        <Act
          label={t('Mark as reviewed', 'علّم إنها اتراجعت')}
          busyLabel={t('Saving', 'بنحفظ')}
          close={() => setAsk(false)}
          go={async () => {
            setFresh(x!.id);
            const cover = covers;
            const done: Covered = await act(
              () => port.reviewed(x!.id),
              reviewed(x!.id),
            );
            /* An answer that got lost has its own line. */
            if (done.ok && !done.late && cover)
              tell(coverLine(done.coverage, s));
            return done;
          }}
        />
      </Ask>
      {form && <Intake close={() => setForm(false)} c={c} />}
    </div>
  );
}
function River({
  cells,
  k,
  pick,
  peek,
  fresh,
}: {
  fresh: string | null;
  cells: Cell[];
  k: number;
  pick: (k: number) => void;
  peek: (k: number | null) => void;
}) {
  const { t, n, date, unit } = useSay(),
    strip = useRef<HTMLDivElement>(null),
    [box, W] = useWide<HTMLDivElement>(1300),
    first = useRef(true),
    [view, setView] = useState({ l: 0, w: 1 });
  useDrag(strip);
  const small = W < 640,
    size = small ? 58 : 74,
    each = small ? 78 : 104,
    long = cells.length * each > W + 8;
  const see = () => {
    const e = strip.current;
    if (e)
      setView({
        l: e.scrollLeft / e.scrollWidth,
        w: e.clientWidth / e.scrollWidth,
      });
  };
  useEffect(() => {
    const e = strip.current,
      o = e?.querySelector<HTMLElement>(`[data-k="${k}"]`);
    if (!e || !o) return;
    e.scrollTo({
      left: o.offsetLeft + o.offsetWidth / 2 - e.clientWidth / 2,
      behavior: first.current || still() ? 'auto' : 'smooth',
    });
    first.current = false;
    see();
  }, [k, W]);
  const weeks = cells.filter((x) => x.type === 'week' && x.state !== 'ahead');
  return (
    <div className="rv" ref={box}>
      <div
        className="rv-strip"
        ref={strip}
        dir="ltr"
        onScroll={see}
        role="group"
        aria-label={t('Weeks. Arrow keys move.', 'الأسابيع. الأسهم بتتنقل.')}
        onKeyDown={(e) => {
          if (
            e.defaultPrevented ||
            isImeKey(e.nativeEvent) ||
            e.metaKey ||
            e.ctrlKey ||
            e.altKey ||
            e.shiftKey
          )
            return;
          const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!d) return;
          const i = weeks.findIndex((x) => x.k === k),
            x = weeks[i + d];
          if (x) {
            e.preventDefault();
            pick(x.k);
            requestAnimationFrame(() =>
              strip.current
                ?.querySelector<HTMLElement>(`button[data-k="${x.k}"]`)
                ?.focus({ preventScroll: true }),
            );
          }
        }}
      >
        {cells.map((x, i) => {
          if (x.type === 'ice')
            return (
              <span
                key={`i${i}`}
                className="rv-ice"
                style={{ inlineSize: each }}
              >
                <Disc s="ice" size={size} />
                <small dir="auto">
                  {t(
                    `${unit(x.len, 'day')} frozen`,
                    `تجميد ${unit(x.len, 'day')}`,
                  )}
                </small>
              </span>
            );
          const st = stateOf(x),
            h =
              x.x?.seen && x.x.sent
                ? Math.max(
                    1,
                    Math.round(
                      (Date.parse(x.x.seen) - Date.parse(x.x.sent!)) /
                        3_600_000,
                    ),
                  )
                : null,
            on = x.k === k;
          const say =
            st === 'answered'
              ? t(`${h}h`, `${n(h!)} س`)
              : st === 'sent'
                ? t('sent', 'اتبعتت')
                : st === 'waiting'
                  ? t('waiting', 'مستنية')
                  : st === 'late'
                    ? t('late', 'متأخرة')
                    : st === 'missed'
                      ? t('not sent', 'ما اتبعتتش')
                      : st === 'now'
                        ? x.x
                          ? t('asked', 'اتطلبت')
                          : t('this week', 'الأسبوع ده')
                        : st === 'unasked'
                          ? t('not asked', 'ما اتطلبتش')
                          : '';
          const full = {
            answered: t(
              `sent and reviewed in ${unit(h ?? 1, 'hour')}`,
              `اتبعتت واتراجعت في ${unit(h ?? 1, 'hour')}`,
            ),
            sent: t(
              'sent, nobody has to review it now',
              'اتبعتت، ومفيش مراجعة مطلوبة دلوقتي',
            ),
            waiting: t('sent, waiting for a review', 'اتبعتت ومستنية مراجعة'),
            late: t('sent, the review is late', 'اتبعتت والمراجعة متأخرة'),
            missed: t('not sent', 'ما اتبعتتش'),
            now: t('not sent yet', 'لسه ما اتبعتتش'),
            ahead: t('still ahead', 'لسه جاي'),
            unasked: t('no check-in was asked', 'مفيش متابعة اتطلبت'),
            ice: '',
          }[st];
          if (st === 'ahead')
            return (
              <span
                key={x.k}
                className="rv-week"
                data-s={st}
                style={{ inlineSize: each }}
              >
                <Disc s={st} size={size} />
                <b>{n(x.k)}</b>
                <small dir="auto">{date(x.to)}</small>
              </span>
            );
          return (
            <button
              key={x.k}
              type="button"
              className="rv-week"
              data-fresh={(!!x.x?.seen && x.x.id === fresh) || undefined}
              data-k={x.k}
              data-s={st}
              aria-pressed={on}
              tabIndex={on ? 0 : -1}
              onClick={() => pick(x.k)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && peek(x.k)}
              onPointerLeave={() => peek(null)}
              style={{ inlineSize: each, '--i': i } as CSSProperties}
            >
              {on && (
                <motion.i
                  layoutId="rv-on"
                  className="rv-on"
                  transition={SPRING}
                  aria-hidden
                />
              )}
              <Disc s={st} size={size} part={x.part} />
              <b>
                <span className="sr-only">{t('Week', 'الأسبوع')} </span>
                {n(x.k)}
              </b>
              <small dir="auto">{say}</small>
              <span className="sr-only">
                , {date(x.from)}, {full}
              </span>
            </button>
          );
        })}
      </div>
      {long && (
        <div
          className="rv-map"
          dir="ltr"
          aria-hidden
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect(),
              el = strip.current!,
              to = (x: number) => {
                el.scrollLeft =
                  ((x - r.left) / r.width) * el.scrollWidth -
                  el.clientWidth / 2;
              };
            to(e.clientX);
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.onpointermove = (m) => to(m.clientX);
            e.currentTarget.onpointerup = (u) => {
              (u.currentTarget as HTMLElement).onpointermove = null;
            };
          }}
        >
          {cells.map((x, i) => (
            <i
              key={i}
              data-s={stateOf(x)}
              data-on={(x.type === 'week' && x.k === k) || undefined}
            >
              <u />
              <u />
            </i>
          ))}
          <span
            style={{ left: `${view.l * 100}%`, width: `${view.w * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
type WeekCell = Extract<Cell, { type: 'week' }>;
const NONE: Cell[] = [];
/** What was measured with a check-in is what the measurement says today: a correction counts here too, and says what it replaced. */
function corrected(
  c: Client,
  s: Said | undefined,
  id: string,
): Said | undefined {
  if (!s) return s;
  return {
    ...s,
    answers: s.answers.map((a) => {
      const p =
        a.kind === 'number'
          ? c.metrics
              .find((k) => k.type === a.id)
              ?.points.find((q) => q.week === id && q.was.length > 0)
          : null;
      return p ? { ...a, value: p.value, first: a.value } : a;
    }),
  };
}
function One({
  c,
  cell,
  x,
  state,
  said,
  was,
  failed,
  again,
  before,
  ask,
  opening,
  openAgain,
}: {
  c: Client;
  cell: WeekCell;
  x: Checkin | null;
  state: string;
  said: Said | undefined;
  was: Said | undefined;
  failed: boolean;
  again: () => void;
  before: Checkin | null;
  ask: () => void;
  opening: Opening;
  openAgain: () => void;
}) {
  const s = useSay(),
    { t, n, date, time, ago, unit, lang, why } = s,
    { port } = useFile(),
    who = firstName(c),
    by = coachOf(c),
    NOW = c.now;
  const head = (
    <header>
      <h3 id="ck-one">{t(`Week ${n(cell.k)}`, `الأسبوع ${n(cell.k)}`)}</h3>
      <p>
        <bdi>{date(cell.from)}</bdi> – <bdi>{date(cell.to)}</bdi>
      </p>
    </header>
  );
  if (!x?.sent)
    return (
      <div className="ck-void" data-s={state}>
        <Disc
          s={
            state === 'now' ? 'now' : state === 'unasked' ? 'unasked' : 'missed'
          }
          part={cell.part}
          size={92}
        />
        <div>
          {head}
          <h4>
            {state === 'now'
              ? x?.until
                ? t(
                    `${who} can send it until ${date(x.until, 'day')}`,
                    `${who}: ممكن تتبعت لحد ${date(x.until, 'day')}`,
                  )
                : cell.ask
                  ? t(
                      `It is asked on ${date(cell.ask, 'day')}`,
                      `هتتطلب ${date(cell.ask, 'day')}`,
                    )
                  : t(
                      'The last days, no check-in after them',
                      'آخر أيام، ومفيش متابعة بعدها',
                    )
              : state === 'unasked'
                ? t(
                    'No check-in was asked for this week',
                    'الأسبوع ده مفيش متابعة اتطلبت فيه',
                  )
                : t(
                    `${who} did not send this one`,
                    `المتابعة دي ما اتبعتتش من ${who}`,
                  )}
          </h4>
          <p>
            {state === 'now'
              ? t(
                  'Nothing is late. The answers land here once they are sent.',
                  'مفيش تأخير. الإجابات هتظهر هنا أول ما تتبعت.',
                )
              : state === 'unasked'
                ? t(
                    'There is nothing to send or to review.',
                    'مفيش حاجة تتبعت أو تتراجع.',
                  )
                : t(
                    `It was open until ${date(x!.until ?? cell.to)}. There is nothing to review.`,
                    `كانت مفتوحة لحد ${date(x!.until ?? cell.to)}. مفيش حاجة محتاجة مراجعة.`,
                  )}
          </p>
        </div>
      </div>
    );
  const done = !!x.seen && x.mark !== 'rejected',
    /* Sent, and nobody has to review it now: no clock, nothing late, nothing to press. */
    rests = !done && x.mark !== 'rejected' && !!(x as Resting).idle,
    spent = done
      ? (Date.parse(x.seen!) - Date.parse(x.sent)) / DAY
      : spentOf(x, NOW),
    h = Math.max(1, Math.round(spent * 24)),
    marked = faceOf(c, x.by),
    sentOn = dayOf(x.sent),
    lastDay = x.until ? dayOf(x.until) : null;
  const words = (said?.answers ?? []).filter(
      (a) => a.kind === 'text' && a.said,
    ),
    numbers = (said?.answers ?? []).filter(
      (a) => a.kind === 'number' && a.value !== null,
    ),
    picks = (said?.answers ?? []).filter((a) => a.kind === 'pick' && a.said),
    old = (id: string) => was?.answers.find((a) => a.id === id);
  /* Measured by the team that same day, and not part of the answers. */
  const measures = c.metrics.flatMap((m) =>
    m.points
      .filter((p) => p.on === sentOn && p.from === 'manual')
      .map((p) => ({ m, p })),
  );
  return (
    <div className="ck-two">
      <div className="ck-sent">
        {head}
        {!said ? (
          failed ? (
            <p className="ck-lost" role="alert">
              {t('The answers could not be read.', 'مقدرناش نقرا الإجابات.')}{' '}
              <button type="button" className="cx-text" onClick={again}>
                {t('Try again', 'جرّب تاني')}
              </button>
            </p>
          ) : (
            <div className="ck-wait" role="status">
              <span className="sr-only">
                {t('Reading the answers', 'بنقرا الإجابات')}
              </span>
              <i />
              <i />
              <i />
            </div>
          )
        ) : (
          <>
            {words.length ? (
              words.map((a, i) => (
                <blockquote
                  key={a.id}
                  dir="auto"
                  data-more={i ? '' : undefined}
                >
                  <Quote size={18} aria-hidden />
                  {words.length > 1 && <small>{a.label[lang]}</small>}
                  {a.said![lang]}
                </blockquote>
              ))
            ) : (
              <p className="cx-none">
                {t('No comment this week.', 'مفيش تعليق الأسبوع ده.')}
              </p>
            )}
            {measures.length > 0 && (
              <p className="ck-body">
                {measures.map(({ m, p }) => (
                  <span key={p.id} data-m={m.hue}>
                    <Mark k={m.hue} />
                    {m.name[lang]}{' '}
                    <b>
                      <bdi dir="ltr">{n(p.value)}</bdi>
                    </b>{' '}
                    {m.unit[lang]}
                  </span>
                ))}
              </p>
            )}
            {numbers.length > 0 && (
              <p className="ck-was">
                {before?.sent
                  ? t(
                      `From the check-in of ${date(before.sent)} to this one`,
                      `من متابعة ${date(before.sent)} للمتابعة دي`,
                    )
                  : t(
                      'The first one: nothing to compare with yet.',
                      'دي الأولى: لسه مفيش حاجة تتقارن بيها.',
                    )}
              </p>
            )}
            {numbers.length > 0 && (
              <ul className="ans">
                {numbers.map((a) => {
                  const o = old(a.id);
                  return (
                    <Slope
                      key={a.id}
                      a={a}
                      old={
                        o && (o.unit?.en ?? '') === (a.unit?.en ?? '')
                          ? o.value
                          : null
                      }
                    />
                  );
                })}
              </ul>
            )}
            {picks.length > 0 && (
              <dl className="ck-said">
                {picks.map((a) => {
                  const o = old(a.id)?.said?.[lang];
                  return (
                    <div key={a.id}>
                      <dt>{a.label[lang]}</dt>
                      <dd dir="auto">
                        {a.said![lang]}
                        {o && o !== a.said![lang] && (
                          <small>
                            {t('was', 'كانت')} <bdi>{o}</bdi>
                          </small>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </>
        )}
      </div>
      <aside className="ck-seen" data-s={rests ? 'sent' : state}>
        <Face who={done && marked ? marked : by} />
        {x.mark === 'rejected' || rests ? null : done ? (
          <Clock24 part={Math.min(1, spent)} size={108}>
            <span aria-hidden>
              <Check size={22} />
              <small>
                {h > 48 ? (
                  unit(Math.round(h / 24), 'day')
                ) : (
                  <>
                    {n(h)} {t('h', 'س')}
                  </>
                )}
              </small>
            </span>
          </Clock24>
        ) : (
          <Clock24 part={spent} late={spent > 1} size={132} />
        )}
        <h4>
          {done
            ? x.by === c.me
              ? t('Reviewed by you', 'إنت راجعتها')
              : t(
                  `Reviewed in ${h > 48 ? unit(Math.round(h / 24), 'day') : unit(h, 'hour')}`,
                  `اتراجعت في ${h > 48 ? unit(Math.round(h / 24), 'day') : unit(h, 'hour')}`,
                )
            : x.mark === 'rejected'
              ? t('Not reviewed', 'ما اتراجعتش')
              : rests
                ? t('Nobody has to review it now', 'مفيش مراجعة مطلوبة دلوقتي')
                : spent > 1
                  ? by
                    ? by.id === c.me
                      ? t(
                          `Your review is ${late(spent, unit)} late`,
                          `مراجعتك متأخرة ${late(spent, unit)}`,
                        )
                      : t(
                          `${firstName(by)}’s review is ${late(spent, unit)} late`,
                          `مراجعة ${firstName(by)} متأخرة ${late(spent, unit)}`,
                        )
                    : t(
                        `Review is ${late(spent, unit)} late`,
                        `المراجعة متأخرة ${late(spent, unit)}`,
                      )
                  : t(
                      `${unit(Math.max(1, Math.floor(24 - spent * 24)), 'hour')} left to review`,
                      `فاضل ${unit(Math.max(1, Math.floor(24 - spent * 24)), 'hour')} على المراجعة`,
                    )}
        </h4>
        <p>
          {t(
            `Sent ${date(x.sent)}, ${time(x.sent)}`,
            `اتبعتت ${date(x.sent)}، ${time(x.sent)}`,
          )}
          {done ? '' : ` (${ago(x.sent, NOW)})`}
          {lastDay && sentOn > lastDay
            ? t(
                `, ${unit(between(lastDay, sentOn), 'day')} after its deadline`,
                `، بعد ميعادها بـ ${unit(between(lastDay, sentOn), 'day')}`,
              )
            : ''}
          <br />
          {/* Whose openings are written down has a clock of their own, and is told when it ends. */}
          {opening !== 'off' && x.due && (
            <>
              {t(
                `Review due ${date(x.due)}, ${time(x.due)}`,
                `ميعاد المراجعة ${date(x.due)}، ${time(x.due)}`,
              )}
              <br />
            </>
          )}
          {done
            ? t(
                `Marked ${date(x.seen!)}, ${time(x.seen!)}${marked && x.by !== c.me ? ` by ${marked.name}` : ''}`,
                `اتعلّم ${date(x.seen!)}، ${time(x.seen!)}${marked && x.by !== c.me ? ` (${marked.name})` : ''}`,
              )
            : by
              ? by.id === c.me
                ? t(`You coach ${who}`, `${who} من عملائك`)
                : t(
                    `${firstName(by)} coaches ${who}`,
                    `المدرب: ${firstName(by)}`,
                  )
              : (c as Assigned).assigned
                ? t('Another coach’s client', 'عميل مدرب تاني')
                : t('Nobody coaches this client', 'مفيش مدرب مع العميل ده')}
        </p>
        {x.mark === 'rejected' && (
          <p className="ck-mark" data-tone="red">
            {port.judges
              ? t(
                  'You said this review did not happen',
                  'إنت قلت إن المراجعة دي ما حصلتش',
                )
              : t(
                  'LIFTER counted this review as not done',
                  'LIFTER حسبت إن المراجعة دي ما حصلتش',
                )}
            {x.why ? (
              <>
                : <q dir="auto">{x.why}</q>
              </>
            ) : (
              '.'
            )}
          </p>
        )}
        {port.judges && x.open && (
          <p className="ck-mark" data-tone="orange">
            {t(
              'Somebody objected to how this one was counted. It is open in Team.',
              'فيه اعتراض على حساب المتابعة دي، ولسه مفتوح في الفريق.',
            )}
          </p>
        )}
        {!done && !rests && x.mark !== 'rejected' && by && by.id !== c.me && (
          <p className="ck-whose">
            {t(
              `Waiting for ${firstName(by)}. Press only if you did it instead: it is recorded under your name.`,
              `مستنية ${firstName(by)}. اضغط بس لو إنت اللي عملتها بداله: بتتسجل باسمك.`,
            )}
          </p>
        )}
        {MOVED.includes(opening) ? (
          <p className="ck-whose" role="alert">
            {t(
              'It changed meanwhile, so it can’t be marked here now.',
              'حاجة اتغيرت في النص، فمش هتقدر تعلّمها من هنا دلوقتي.',
            )}
          </p>
        ) : opening === 'denied' ||
          opening === 'refused' ||
          opening === 'limited' ? (
          <p className="ck-whose" role="alert">
            {why(opening)}
          </p>
        ) : opening === 'no' && failed ? (
          <p className="ck-whose">
            {t(
              'You can mark it once its answers are read.',
              'تقدر تعلّمها أول ما إجاباتها تتقري.',
            )}
          </p>
        ) : opening === 'off' ||
          opening === 'no' ||
          opening === 'busy' ||
          opening === 'ok' ? null : (
          <p className="ck-whose" role="alert">
            {t(
              'LIFTER could not record that you opened this check-in, so it can’t be marked yet. Nothing was marked.',
              'ما اتسجلش إنك فتحت المتابعة دي، فمش هتقدر تعلّمها دلوقتي. مفيش حاجة اتعلّمت.',
            )}{' '}
            <button type="button" className="cx-text" onClick={openAgain}>
              {t('Try again', 'جرّب تاني')}
            </button>
          </p>
        )}
        {rests ? null : !done && x.mark !== 'rejected' ? (
          <button
            type="button"
            className="sky-go"
            disabled={(opening !== 'off' && opening !== 'ok') || undefined}
            onClick={ask}
          >
            <Check size={17} aria-hidden />
            {t('Mark as reviewed', 'علّم إنها اتراجعت')}
          </button>
        ) : x.mark === 'reported' &&
          x.by !== c.me &&
          (port as Opens).confirms !== false ? (
          <button type="button" className="sky-soft" onClick={ask}>
            <Check size={17} aria-hidden />
            {t('Confirm this review', 'أكد المراجعة دي')}
          </button>
        ) : null}
      </aside>
    </div>
  );
}
const late = (spent: number, unit: ReturnType<typeof useSay>['unit']) => {
  const h = Math.max(1, Math.floor(spent * 24 - 24));
  return h > 48 ? unit(Math.floor(h / 24), 'day') : unit(h, 'hour');
};
const DRAWN: { [id: string]: string } = {
  bodyWeight: 'weight',
  waist: 'waist',
  hips: 'hips',
  chest: 'chest',
  arm: 'arm',
  thigh: 'thigh',
  workoutAdherence: 'training',
  dietAdherence: 'food',
  sleepHours: 'sleep',
  energy: 'energy',
};
/** One answer: where it stood last time, and where it stands now. A scale is drawn on its whole length. */
function Slope({ a: x, old }: { a: Answer; old: number | null }) {
  const { t, n, lang } = useSay(),
    id = useId().replace(/\W/g, ''),
    k = DRAWN[x.id] ?? 'other',
    v = x.value!,
    [a, b] =
      x.lo !== null && x.hi !== null
        ? [x.lo, x.hi]
        : scaleOf(k, old === null ? [v] : [v, old]);
  const y = (q: number) => 14 + ((b - q) / (b - a || 1)) * 62,
    l = old === null ? null : y(old),
    r = y(v);
  return (
    <li data-k={k}>
      <small>{x.label[lang]}</small>
      <b>
        <bdi dir="ltr">{n(v)}</bdi>{' '}
        <i>
          {x.unit?.[lang] ??
            (x.hi !== null ? t(`of ${n(x.hi)}`, `من ${n(x.hi)}`) : '')}
        </i>
      </b>
      <span className="slope" dir="ltr">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--dl)" stopOpacity="0.55" />
              <stop offset="1" stopColor="var(--dl)" stopOpacity="0.08" />
            </linearGradient>
          </defs>
          {l !== null ? (
            <>
              <path d={`M12 ${l}L86 ${r}V100H12Z`} fill={`url(#${id})`} />
              <path d={`M12 ${l}L86 ${r}`} className="slope-l" />
            </>
          ) : (
            <path d={`M86 ${r}V100`} className="slope-l" data-only />
          )}
        </svg>
        {typeof x.first === 'number' && x.first !== v && (
          <small className="slope-fix" dir="auto">
            {t(`sent as ${n(x.first)}`, `اتبعت ${n(x.first)}`)}
          </small>
        )}
        {l !== null && (
          <i style={{ left: '12%', top: `${l}%` }} data-was>
            <bdi>{n(old!)}</bdi>
            <span className="sr-only">{t('last time', 'المرة اللي فاتت')}</span>
          </i>
        )}
        <i style={{ left: '86%', top: `${r}%` }} />
      </span>
    </li>
  );
}
function Intake({ close, c }: { close: () => void; c: Client }) {
  const { t, lang } = useSay(),
    { port, act } = useFile(),
    forms = c.intake.choices,
    [v, setV] = useState(0);
  return (
    <Ask
      open
      close={close}
      title={t(
        'Which form should they fill in first?',
        'أنهي فورم يتملي الأول؟',
      )}
      who={c}
    >
      <div
        className="cd-pick"
        role="radiogroup"
        aria-label={t('Intake form', 'فورم البداية')}
      >
        {forms.map((f, i) => (
          <label key={f.id} data-on={v === i || undefined}>
            <input
              type="radio"
              name="intake"
              checked={v === i}
              onChange={() => setV(i)}
            />
            <span>
              <b>{f.title[lang]}</b>
            </span>
          </label>
        ))}
      </div>
      <Act
        label={t('Send this form', 'ابعت الفورم ده')}
        busyLabel={t('Sending', 'بنبعت')}
        close={close}
        go={() =>
          act(
            () => port.intake(forms[v]!.id, forms[v]!.version),
            formed(forms[v]!.title.en),
          )
        }
      />
    </Ask>
  );
}
