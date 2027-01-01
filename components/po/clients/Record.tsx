'use client';
import {
  Activity,
  CalendarCheck,
  Check,
  CircleHelp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dumbbell,
  Ellipsis,
  KeyRound,
  LayoutDashboard,
  NotebookPen,
  Salad,
  Target,
  Ticket,
  UsersRound,
  X,
} from 'lucide-react';
import { motion, MotionConfig } from 'motion/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { clientsTableCopy } from '../../../lib/client-directory/table-copy';
import { coachOf, isOwed, type Client, type Life } from './model';
import { Act, Ask, useFile, useSay, type File, type Say } from './kit';
import type { Place, Done } from './port';
import { aimed, coached } from './proof';
import { stepsOf, type Step, type Tab } from './steps';
import { Checkins } from './Checkins';
import { Progress } from './Progress';
import { Notes } from './Notes';
import { Subscription } from './Subscription';
import { GOAL, Overview } from './Overview';
import { KeysSheet } from './Keys';
import { airOf } from './Sky';
import { backToList } from '../../../lib/client-directory/list-address';
import { useReach } from './reach';
import { Face, useKeys } from './vis';
import { arrive, travelBack } from './travel';
import './cx.css';
import './tide.css';
import './gym.css';
import './file.css';

export const TABS: Tab[] = [
  'overview',
  'checkins',
  'progress',
  'notes',
  'subscription',
  'nutrition',
  'workout',
];
/** The same words the list uses. */
export const lifeWords = ({
  t,
  lang,
}: Pick<Say, 't' | 'lang'>): { [k in Life]: string } => {
  const c = clientsTableCopy(lang).status;
  return {
    pending_approval: c.pending,
    rejected: t('Not approved', 'مش متوافق عليه'),
    awaiting_activation: c.awaitingActivation,
    future: t('Starts later', 'يبدأ بعدين'),
    active: c.active,
    expiring: c.expiring,
    expired: c.expired,
    frozen: c.frozen,
    refunded: c.refunded,
    other: c.other,
  };
};
export const useLife = () => lifeWords(useSay());
/** Changes the address without leaving the page, so the browser's Back works and nothing is loaded again. */
export function useQuery() {
  const q = useSearchParams();
  return {
    get: (k: string) => q.get(k),
    set: (
      change: Record<string, string | null>,
      how: 'push' | 'replace' = 'push',
    ) => {
      const next = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(change))
        if (v === null) next.delete(k);
        else next.set(k, v);
      const s = next.toString();
      window.history[how === 'push' ? 'pushState' : 'replaceState'](
        null,
        '',
        `${window.location.pathname}${s ? `?${s}` : ''}`,
      );
    },
  };
}

export const sectionNames = (
  t: (en: string, ar: string) => string,
): { [k in Tab]: string } => ({
  overview: t('Overview', 'نظرة عامة'),
  checkins: t('Check-ins', 'المتابعات'),
  progress: t('Progress', 'التقدم'),
  notes: t('Notes', 'الملاحظات'),
  subscription: t('Subscription', 'الاشتراك'),
  nutrition: t('Nutrition Lab', 'معمل التغذية'),
  workout: t('Workout Lab', 'معمل التمرين'),
});
/** Where this client was opened from, when that was not the clients list. */
export type From = 'priority' | 'today' | null;
/** The address of a section of one client. Where they were opened from goes along. */
export const fileHref = (
  id: string,
  ws: string,
  tab: Tab,
  list: string,
  from: From = null,
) => {
  const p = new URLSearchParams();
  if (tab !== 'overview') p.set('tab', tab);
  p.set('workspace', ws);
  if (list) p.set('list', list);
  if (from) p.set('from', from);
  return `/clients/${id}?${p}`;
};
/** The list somebody went through only the ticked clients of: the way back is to all of it. */
const everybody = (list: string) => list.replace('&picked=1', '');
/** The way back, and how it is called. Priorities finds the person and the place again by itself. */
export const wayBack = (list: string, ws: string, id: string, from: From) =>
  from
    ? `/${from === 'priority' ? 'priority' : ''}?${new URLSearchParams({ workspace: ws, at: 'back' })}`
    : backToList(everybody(list), ws, id);
export const fromName = (from: From, t: Say['t']) =>
  from === 'priority'
    ? t('Priorities', 'الأولويات')
    : from === 'today'
      ? t('Today', 'النهارده')
      : null;
/** "4 of 24", and among ticked clients that it is only them. */
export const placeWords = (
  p: Pick<Place, 'position' | 'total' | 'chosen'>,
  { t, n }: Pick<Say, 't' | 'n'>,
) =>
  p.chosen
    ? t(
        `${n(p.position!)} of ${n(p.total)} selected`,
        `${n(p.position!)} من ${n(p.total)} مختارين`,
      )
    : t(
        `${n(p.position!)} of ${n(p.total)}`,
        `${n(p.position!)} من ${n(p.total)}`,
      );
export const listHref = (list: string, ws: string) =>
  `/clients?${everybody(list) || new URLSearchParams({ workspace: ws })}`;
/** A list that was searched or filtered: what it holds is a result, not everybody. */
export const isNarrow = (list: string) =>
  [...new URLSearchParams(list).keys()].some(
    (k) => !['workspace', 'sort', 'dir', 'page', 'picked'].includes(k),
  );

export function Record({
  c,
  tab,
  list,
  from,
  place,
  contact,
}: {
  c: Client;
  tab: Tab;
  list: string;
  from: From;
  place: Place | null;
  contact?: ReactNode;
}) {
  const { drafts, act: change, port, told, tell, doubt } = useFile(),
    say = useSay(),
    { t, n, ar } = say,
    life = c.life,
    words = useLife(),
    q = useQuery(),
    router = useRouter(),
    coach = coachOf(c);
  const narrowed = isNarrow(list),
    at = place?.position ?? null,
    total = place?.total ?? 0;
  const go = (
      x: { id: string; ws: string; name: string } | null | undefined,
    ) =>
      x ? { href: fileHref(x.id, x.ws, tab, list, from), name: x.name } : null,
    prev = go(place?.prev),
    next = go(place?.next);
  const twin = c.twins[0];
  const open = (to: Tab, more: { [k: string]: string | null } = {}) => {
    if (to === 'nutrition' || to === 'workout')
      return router.push(fileHref(c.id, c.ws, to, list, from), {
        scroll: false,
      });
    q.set({
      tab: to === 'overview' ? null : to,
      week: null,
      term: null,
      pay: null,
      checkin: null,
      ...more,
    });
  };
  const home = () => {
    const go = () => router.push(wayBack(list, c.ws, c.id, from));
    /* The face and the drawing travel to a row of the list. Priorities has no such row. */
    if (from) go();
    else travelBack(go);
  };
  const step1 = useRef<(() => void) | undefined>(undefined);
  useKeys({
    KeyK: prev ? () => router.push(prev.href, { scroll: false }) : undefined,
    KeyJ: next ? () => router.push(next.href, { scroll: false }) : undefined,
    ...Object.fromEntries(TABS.map((x, i) => [`Digit${i + 1}`, () => open(x)])),
    KeyN:
      tab === 'notes'
        ? undefined
        : () => {
            open('notes');
            setTimeout(
              () =>
                document
                  .querySelector<HTMLElement>('.nw-sheet textarea')
                  ?.focus(),
              420,
            );
          },
    KeyU: home,
    Enter:
      tab === 'overview' && typeof document !== 'undefined'
        ? () => {
            if (
              (document.activeElement !== document.body &&
                document.activeElement !== document.documentElement) ||
              !step1.current
            )
              return false;
            step1.current();
            return true;
          }
        : undefined,
  });
  /* The list marks who was on the screen last, also after J and K. */
  useEffect(() => {
    sessionStorage.setItem('clients:last', c.id);
  }, [c.id]);
  /* The page arrives by itself the first time. Only a change of section fades. */
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    arrive();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first drawing must not fade
    setEntered(true);
  }, []);
  const names = sectionNames(t),
    owed =
      c.terms.flatMap((x) => x.checkins).filter((x) => isOwed(x, c.now))
        .length + c.past.reviews;
  const Back = ar ? ChevronRight : ChevronLeft,
    Fwd = ar ? ChevronLeft : ChevronRight;
  const [recovery, setRecovery] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    row.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [tab]);
  const head = useRef<HTMLElement>(null),
    [gone, setGone] = useState(false);
  useEffect(() => {
    if (!head.current) return;
    const o = new IntersectionObserver(
      ([e]) => setGone(!e!.isIntersecting && e!.boundingClientRect.top < 60),
      { rootMargin: '-60px 0px 0px 0px' },
    );
    o.observe(head.current);
    return () => o.disconnect();
  }, []);
  /* While a press is unknown the page may not say that nothing was recorded, nor offer it again. */
  const steps = stepsOf(c, say, {
    coach: !!port.coach,
    approve: port.approves,
  }).map((s) =>
    doubt && s.act?.ask === 'renew'
      ? {
          ...s,
          act: undefined,
          why: t(
            'First check what the last press recorded.',
            'الأول اتأكد آخر ضغطة سجّلت إيه.',
          ),
        }
      : s,
  );
  const [ask, setAsk] = useState<null | 'goal' | 'coach'>(null);
  const act = (s: Step) => {
    if (!s.act) return;
    if (s.act.out)
      return router.push(
        `/registration-approvals/${c.id}?workspace=${c.ws}&from=client`,
      );
    if (s.act.ask === 'goal' || s.act.ask === 'coach') return setAsk(s.act.ask);
    open(s.act.tab ?? 'overview', {
      week: s.act.week ? String(s.act.week) : null,
      term: s.term ?? null,
      ask: s.act.ask === 'renew' ? 'renew' : null,
      pay: s.act.pay ?? null,
    });
  };
  useEffect(() => {
    step1.current = steps[0] ? () => act(steps[0]!) : undefined;
  });
  const ICON = {
    overview: LayoutDashboard,
    checkins: CalendarCheck,
    progress: Activity,
    notes: NotebookPen,
    subscription: Ticket,
    nutrition: Salad,
    workout: Dumbbell,
  };
  const nav = (
    <nav
      className="cx-tabs"
      aria-label={t(`${c.name}, sections`, `أقسام ملف ${c.name}`)}
      ref={row}
    >
      {TABS.map((x) => (
        <button
          key={x}
          type="button"
          data-k={x}
          aria-current={x === tab ? 'page' : undefined}
          data-lab={x === 'nutrition' || undefined}
          data-tour={`client-tab-${x}`}
          onClick={() => open(x)}
        >
          {x === tab && (
            <motion.i
              layoutId="cx-tab"
              transition={{ type: 'spring', bounce: 0, duration: 0.34 }}
              aria-hidden
            />
          )}
          <span>
            {(() => {
              const I = ICON[x];
              return <I size={17} aria-hidden />;
            })()}
            {names[x]}
            {((x === 'notes' && drafts[`${c.id}:note`]?.trim()) ||
              (x === 'progress' && drafts[`${c.id}:reading`])) && (
              <u
                className="tab-kept"
                title={t(
                  'Something here is not saved yet',
                  'فيه حاجة هنا لسه ما اتحفظتش',
                )}
              >
                <span className="sr-only">
                  {t('not saved yet', 'لسه ما اتحفظش')}
                </span>
              </u>
            )}
            {x === 'checkins' && owed > 0 && (
              <b aria-label={t('waiting for a review', 'مستنية مراجعة')}>
                {n(owed)}
              </b>
            )}
          </span>
        </button>
      ))}
    </nav>
  );
  const steps2 = total > 1 && at !== null && (
    <div
      className="cx-walk"
      role="group"
      aria-label={
        place?.chosen
          ? t('Selected clients', 'العملاء المختارين')
          : narrowed
            ? t('Clients in your results', 'العملاء اللي في النتيجة')
            : t('Clients in this list', 'العملاء اللي في القايمة')
      }
    >
      <small>{placeWords(place!, say)}</small>
      {[prev, next].map((x, i) => {
        const I = i ? Fwd : Back;
        return x ? (
          <Link
            key={i}
            href={x.href}
            scroll={false}
            aria-label={`${i ? t('Next', 'التالي') : t('Previous', 'السابق')}: ${x.name}`}
            title={x.name}
          >
            <I size={18} aria-hidden />
          </Link>
        ) : (
          <span key={i} aria-hidden>
            <I size={18} />
          </span>
        );
      })}
    </div>
  );
  const back = (
    <Link
      className="cx-back"
      href={from ? wayBack(list, c.ws, c.id, from) : listHref(list, c.ws)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        home();
      }}
    >
      <Back size={18} aria-hidden />
      {from
        ? fromName(from, t)
        : narrowed && total
          ? t(
              `${n(total)} ${total === 1 ? 'result' : 'results'}`,
              total === 1
                ? 'نتيجة واحدة'
                : total === 2
                  ? 'نتيجتين'
                  : `${n(total)} ${total % 100 >= 3 && total % 100 <= 10 ? 'نتايج' : 'نتيجة'}`,
            )
          : t('Clients', 'العملاء')}
    </Link>
  );
  return (
    <MotionConfig reducedMotion="user">
      <main
        className="cx"
        data-tab={tab}
        data-one={port.abroad ? undefined : ''}
        data-tour="client-record"
      >
        <div
          className="cx-stick"
          data-on={gone || undefined}
          aria-hidden="true"
        >
          <div>
            <b>
              <bdi>{c.name}</bdi>
            </b>
            {c.username && <bdi dir="ltr">@{c.username}</bdi>}
            {port.abroad && <bdi>{c.wsName}</bdi>}
          </div>
        </div>
        <div className="cx-top">
          {back}
          <span className="cx-end">
            {steps2}
            <KeysSheet where={tab} />
          </span>
        </div>
        <header className="who" ref={head} data-air={airOf(c)}>
          <span className="who-face" aria-hidden>
            <i>
              {c.name
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => [...w][0])
                .join('\u200c')}
            </i>
            {coach && <Face who={coach} />}
          </span>
          <div>
            <h1>
              <bdi>{c.name}</bdi>
            </h1>
            <p>
              <span className="chip" data-life={life}>
                <i aria-hidden />
                {words[life]}
              </span>
              {port.abroad && (
                <Link className="cx-ws" href={`/clients?workspace=${c.ws}`}>
                  <i aria-hidden>
                    {c.wsName
                      .split(' ')
                      .slice(0, 2)
                      .map((w) => w[0])
                      .join('')}
                  </i>
                  <bdi>{c.wsName}</bdi>
                </Link>
              )}
              {c.approved && !c.closed && (
                <button
                  type="button"
                  className="who-goal"
                  onClick={() => setAsk('goal')}
                >
                  <Target size={16} aria-hidden />
                  <span className="sr-only">
                    {t('Change the goal:', 'غيّر الهدف:')}
                  </span>
                  <b>
                    {c.goal
                      ? t(GOAL[c.goal][0], GOAL[c.goal][1])
                      : t('Set a goal', 'حدد هدف')}
                  </b>
                  {c.near && <span dir="auto">{c.near}</span>}
                </button>
              )}
            </p>
            {contact}
            {twin && (
              <p className="cx-twin" data-twin>
                <UsersRound size={15} aria-hidden />
                <span>
                  {t('Same name:', 'نفس الاسم:')}{' '}
                  <Link href={fileHref(twin.id, twin.ws, 'overview', '')}>
                    {twin.username && <bdi dir="ltr">@{twin.username}</bdi>}{' '}
                    {twin.ws !== c.ws && (
                      <>
                        {t('in', 'في')} <bdi>{twin.wsName}</bdi>
                      </>
                    )}
                  </Link>
                  {c.twins.length > 1 &&
                    t(
                      ` and ${n(c.twins.length - 1)} more`,
                      ` و${n(c.twins.length - 1)} كمان`,
                    )}
                </span>
              </p>
            )}
          </div>
          <DropdownMenu.Root dir={ar ? 'rtl' : 'ltr'} modal={false}>
            <DropdownMenu.Trigger
              className="cx-more"
              aria-label={t('Account actions', 'إجراءات الحساب')}
            >
              <Ellipsis size={18} aria-hidden />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="cx-menu"
                align="end"
                sideOffset={6}
                lang={say.lang}
              >
                <DropdownMenu.Item
                  disabled={!c.approved || c.closed}
                  onSelect={() => setRecovery(true)}
                >
                  <KeyRound size={16} aria-hidden />
                  <span>
                    {t(
                      'Make a sign-in recovery link',
                      'اعمل لينك لاسترجاع الدخول',
                    )}
                    <small>
                      {!c.approved
                        ? t(
                            'After the registration is approved',
                            'بعد الموافقة على التسجيل',
                          )
                        : t(
                            'When the client forgot the password',
                            'لو نسي الباسورد',
                          )}
                    </small>
                  </span>
                </DropdownMenu.Item>
                {port.coach && (
                  <DropdownMenu.Item
                    onSelect={() => setAsk('coach')}
                    disabled={!c.approved || c.closed}
                  >
                    <UsersRound size={16} aria-hidden />
                    <span>
                      {t('Change coach', 'غيّر المدرب')}
                      <small>
                        <bdi>{coach?.name ?? t('None yet', 'لسه مفيش')}</bdi>
                      </small>
                    </span>
                  </DropdownMenu.Item>
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </header>
        {nav}
        <Told line={told} close={() => tell(null)} doubt={doubt} />
        <motion.div
          key={tab}
          className="cx-body"
          initial={entered ? { opacity: 0, y: 10 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.42 }}
        >
          {tab === 'overview' && (
            <Overview
              c={c}
              steps={steps}
              act={act}
              open={open}
              setAsk={setAsk}
            />
          )}
          {tab === 'checkins' && <Checkins c={c} />}
          {tab === 'progress' && <Progress c={c} />}
          {tab === 'notes' && <Notes c={c} />}
          {tab === 'subscription' && <Subscription c={c} />}
        </motion.div>
        <Recovery open={recovery} close={() => setRecovery(false)} c={c} />
        {ask && (
          <Choose
            key={ask}
            kind={ask}
            close={() => setAsk(null)}
            c={c}
            change={change}
            port={port}
          />
        )}
      </main>
    </MotionConfig>
  );
}

export function CopyText({
  text,
  show,
  what,
}: {
  text: string;
  show?: string;
  what: string;
}) {
  const { t } = useSay(),
    [done, setDone] = useState<'' | 'ok' | 'no'>('');
  return (
    <button
      type="button"
      className="cx-copy"
      aria-label={`${show ?? text}, ${what}`}
      title={what}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(
          () => setDone('ok'),
          () => setDone('no'),
        );
        setTimeout(() => setDone(''), 1600);
      }}
    >
      <bdi dir="ltr">{show ?? text}</bdi>
      {done === 'ok' ? (
        <Check size={13} aria-hidden />
      ) : (
        <Copy size={13} aria-hidden />
      )}
      <span role="status" className={done === 'no' ? 'cx-warn' : 'sr-only'}>
        {done === 'ok'
          ? t('Copied', 'اتنسخ')
          : done === 'no'
            ? t(
                'Could not copy. Select it instead.',
                'ما اتنسخش. علّم عليه وانسخه.',
              )
            : ''}
      </span>
    </button>
  );
}

/** What the last press came to, when that is worth saying. It stays until it is closed or the next thing is done. */
function Told({
  line,
  doubt,
  close,
}: {
  line: string | null;
  doubt: (() => Promise<Done>) | null;
  close: () => void;
}) {
  const { t } = useSay(),
    [busy, setBusy] = useState(false),
    box = useRef<HTMLDivElement>(null);
  /* An open question is what somebody has to see next, wherever on the page they were. */
  useReach(box, !!doubt);
  const text = doubt
    ? t(
        'We still can’t tell whether your last press was recorded. Don’t do it again yet.',
        'لسه مش عارفين آخر ضغطة اتسجلت ولا لأ. ما تعملهاش تاني دلوقتي.',
      )
    : line;
  return (
    <div className="told" ref={box} data-doubt={doubt ? '' : undefined}>
      <div>
        <p role="status">
          {text && (
            <>
              {doubt ? (
                <CircleHelp size={18} aria-hidden />
              ) : (
                <Check size={18} aria-hidden />
              )}
              <span>{text}</span>
            </>
          )}
        </p>
        {doubt ? (
          <button
            type="button"
            className="cx-soft"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await doubt();
              setBusy(false);
            }}
          >
            {busy
              ? t('Checking', 'بنتأكد')
              : t('Check what was recorded', 'اتأكد اتسجّل إيه')}
          </button>
        ) : line ? (
          <button
            type="button"
            className="cx-icon"
            aria-label={t('Close', 'اقفل')}
            onClick={() => {
              close();
              document
                .querySelector<HTMLElement>('.cx-tabs [aria-current]')
                ?.focus();
            }}
          >
            <X size={16} aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Recovery({
  open,
  close,
  c,
}: {
  open: boolean;
  close: () => void;
  c: Client;
}) {
  const { t } = useSay(),
    { port } = useFile(),
    [link, setLink] = useState<string | null>(null);
  return (
    <Ask
      open={open}
      close={() => {
        setLink(null);
        close();
      }}
      title={t('Make a recovery link?', 'تعمل لينك استرجاع؟')}
      who={c}
    >
      {link ? (
        <>
          <p>
            {t(
              'Send it to the client privately. It is shown once and stops working soon.',
              'ابعته للعميل على الخاص. بيظهر مرة واحدة وبيقف بسرعة.',
            )}
          </p>
          <div className="cx-link">
            <CopyText text={link} what={t('Copy link', 'انسخ اللينك')} />
          </div>
          <footer>
            <button
              type="button"
              className="cd-main"
              onClick={() => {
                setLink(null);
                close();
              }}
            >
              {t('Done', 'تمام')}
            </button>
          </footer>
        </>
      ) : (
        <>
          <p>
            {t(
              'The client uses it once to choose a new password. The current one works until then.',
              'العميل بيستخدمه مرة واحدة ويختار باسورد جديد. القديم شغال لحد ساعتها.',
            )}
          </p>
          <Act
            label={t('Make the link', 'اعمل اللينك')}
            busyLabel={t('Making it', 'بنعمله')}
            close={() => {}}
            go={async () => {
              const r = await port
                .recovery()
                .catch(() => ({ ok: false as const, why: 'nolink' as const }));
              if (!r.ok) return r;
              setLink(r.link);
              return { ok: true };
            }}
          />
        </>
      )}
    </Ask>
  );
}
function Choose({
  kind,
  close,
  c,
  change,
  port,
}: {
  kind: 'goal' | 'coach';
  close: () => void;
  c: Client;
  change: File['act'];
  port: File['port'];
}) {
  const { t } = useSay(),
    goal = kind === 'goal',
    was = goal ? c.goal : c.coach;
  const list = goal
    ? (Object.keys(GOAL) as (keyof typeof GOAL)[]).map((k) => ({
        id: k as string,
        label: t(GOAL[k][0], GOAL[k][1]),
      }))
    : Object.values(c.people)
        .filter((x) => x.here)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((x) => ({ id: x.id, label: x.name }));
  const [v, setV] = useState<string | null>(was);
  return (
    <Ask
      open
      close={close}
      title={
        goal
          ? t('What is the goal?', 'الهدف إيه؟')
          : t('Who coaches this client?', 'مين المدرب؟')
      }
      who={c}
    >
      {list.length ? (
        <div
          className="cd-pick"
          role="radiogroup"
          aria-label={goal ? t('Goal', 'الهدف') : t('Coach', 'المدرب')}
        >
          {list.map((o) => (
            <label key={o.id} data-on={v === o.id || undefined}>
              <input
                type="radio"
                name="choose"
                checked={v === o.id}
                onChange={() => setV(o.id)}
              />
              {!goal && <Face who={c.people[o.id] ?? null} size={34} />}
              <span>
                <b>
                  <bdi>{o.label}</bdi>
                </b>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p>
          {t(
            'This workspace has no coach yet. Add one in Team first.',
            'المساحة دي لسه مفيهاش مدرب. ضيف واحد من الفريق الأول.',
          )}
        </p>
      )}
      {!goal && c.coach && v !== c.coach && (
        <p className="cd-note">
          {t(
            'New check-ins go to the new coach. Notes and plans stay.',
            'المتابعات الجديدة هتروح للمدرب الجديد. الملاحظات والخطط مكانها.',
          )}
        </p>
      )}
      <Act
        label={t('Save', 'احفظ')}
        busyLabel={t('Saving', 'بنحفظ')}
        disabled={!v || v === was}
        close={close}
        go={() =>
          goal
            ? change(
                () => port.goal(v as NonNullable<Client['goal']>),
                aimed(v as Client['goal']),
              )
            : change(() => port.coach!(v!), coached(v!))
        }
      />
    </Ask>
  );
}
