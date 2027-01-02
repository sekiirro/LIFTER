'use client';

/* eslint react-hooks/refs: off --
   Measured layout, drags and movement read and write the page itself, before it is painted. The rules are about code
   the React compiler may rewrite, and it leaves these components as they are. */

/*
 * The Exercise Lab. The week, the open day and the muscles are one plan seen from three distances: what is changed in
 * one is changed in all of them, and it is shown before it is done.
 */
import {
  ClipboardPaste,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { looksLikeProgram, readProgram } from '../../lib/workout-lab/read';
import { working } from '../../lib/workout-lab/types';
import { dayName, newDay, openDay } from './actions';
import { SCENES, sceneData, type Scene } from './client';
import { Header, PlanName, undoStep } from './Header';
import { foldPage, foldSide, guest, onKey, onPaste } from './keys';
import { DayMarks } from './Marks';
import { Elsewhere } from './Elsewhere';
import { openLive, shelfOf, type LiveInit } from './real';
import {
  openTemplate,
  templateShelfOf,
  type TemplateInit,
} from './real-template';
import { MineButton, MineWindow } from './Mine';
import { capture, play } from './motion';
import { Review } from './Review';
import { Light } from './Light';
import { PasteDraft } from './Paste';
import { Phone } from './Phone';
import { RowMenu } from './Row';
import { SessionPage } from './Session';
import { Bring, Versions } from './Side';
import { Skeleton } from './Skeleton';
import { leave, TemplateWindows } from './Template';
import { whose } from './whose';
import {
  createLab,
  LabContext,
  useLab,
  useLabStore,
  useShown,
  type Lab,
  type Locale,
  type CalcId,
  type Pane,
  type Tab,
  type WindowTab,
} from './store';
import { showTab, Tools, ToolsRail } from './Tools';
import { Icon, Tip, Tips } from './ui';
import { days as daysOf } from './words';
import { Board, Legend, modeAt, WeekPanel, type WeekMode } from './Week';
import { useWhereabouts } from './whereabouts';

const GAP = 12,
  RAIL = 56,
  PAGE = 540;
const LEAST: Record<Pane, number> = { week: 220, muscles: 304 };
const USUAL: Record<Pane, number> = { week: 304, muscles: 348 };
/** A panel that has the page's room, and another plan beside it. */
const ROOM: Record<Pane, number> = { week: 884, muscles: 480 },
  THIRD = 360;
/** Past the last free pixel by this much, the page gives its room up. */
const SNAP = 44;
type Share = {
  week: number;
  page: number;
  muscles: number;
  tight: Record<Pane, boolean>;
  /** The panel beside the page has no room of its own and lies over it. */ over: boolean;
};
/** The page keeps its room until it is folded. The week gives way first, because the open day is already on the page. */
function share(
  width: number,
  sizes: Record<Pane, number | null>,
  folded: Record<Pane, boolean>,
  third: boolean,
  wide: Pane | null,
): Share {
  const free = width - GAP * 2,
    tight = { week: false, muscles: false };
  const want = (p: Pane) =>
    folded[p] ? RAIL : Math.max(LEAST[p], sizes[p] ?? USUAL[p]);
  if (wide) {
    const other: Pane = wide === 'week' ? 'muscles' : 'week';
    let beside =
      third && other === 'muscles'
        ? THIRD
        : Math.min(
            want(other),
            Math.max(LEAST[other], free - RAIL - ROOM[wide]),
          );
    /* The whole week is what was asked for: the panel at the end waits on its rail when both do not fit. */
    if (free - RAIL - beside < ROOM[wide] && !(third && other === 'muscles')) {
      tight[other] = !folded[other];
      beside = RAIL;
    }
    const room = free - RAIL - beside;
    if (third && other === 'muscles' && room < ROOM.muscles)
      return { ...share(width, sizes, folded, false, wide), over: true };
    return {
      week: wide === 'week' ? room : beside,
      page: RAIL,
      muscles: wide === 'week' ? beside : room,
      tight,
      over: false,
    };
  }
  const left = free - PAGE;
  if (third) {
    /* Another plan is open beside this one. The week folds for it first; with no room even then, it lies over the page. */
    if (left < RAIL + THIRD)
      return { ...share(width, sizes, folded, false, null), over: true };
    const week = folded.week
      ? RAIL
      : left - THIRD >= LEAST.week
        ? Math.min(want('week'), left - THIRD)
        : RAIL;
    const muscles = Math.max(
      THIRD,
      Math.min(sizes.muscles ?? USUAL.muscles, left - week),
    );
    return {
      week,
      page: free - week - muscles,
      muscles,
      tight: { week: week === RAIL && !folded.week, muscles: false },
      over: false,
    };
  }
  let week = want('week'),
    muscles = want('muscles');
  const over = () => week + muscles - left;
  if (over() > 0 && !folded.week) week = Math.max(LEAST.week, week - over());
  if (over() > 0 && !folded.muscles)
    muscles = Math.max(LEAST.muscles, muscles - over());
  if (over() > 0 && !folded.week) {
    week = RAIL;
    tight.week = true;
    muscles = want('muscles');
    if (over() > 0 && !folded.muscles)
      muscles = Math.max(LEAST.muscles, muscles - over());
  }
  if (over() > 0 && !folded.muscles) {
    muscles = RAIL;
    tight.muscles = true;
  }
  return { week, page: free - week - muscles, muscles, tight, over: false };
}

/* ---- folded panels still say something ---- */
function WeekRail({ onOpen }: { onOpen: () => void }) {
  const lab = useLabStore();
  const t = lab.t;
  const shown = useShown();
  const dayId = useLab((s) => s.dayId);
  const Open = lab.get().locale === 'ar' ? PanelRightOpen : PanelLeftOpen;
  return (
    <nav className="ec-rail" aria-label={t('أيام الخطة', 'Days of the plan')}>
      <Icon label={t('افتح الأسبوع', 'Open the week')} onClick={onOpen}>
        <Open size={17} aria-hidden />
      </Icon>
      <ol data-scroll="">
        {shown.days.map((d, i) => (
          <li key={d.id} data-day={d.id} data-drop-day={d.id} data-drop-end="">
            <button
              type="button"
              aria-current={d.id === dayId || undefined}
              data-rest={d.kind === 'rest' ? '' : undefined}
              aria-label={t(
                `يوم ${i + 1}: ${d.title || 'راحة'}`,
                `Day ${i + 1}: ${d.title || 'Rest'}`,
              )}
              onClick={() => openDay(lab, d.id)}
            >
              <b>{i + 1}</b>
              <DayMarks
                sets={d.items.reduce((a, x) => a + working(x), 0)}
                per={8}
                w={2}
                h={7}
                gap={2}
              />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
/** The sheet, folded to its edge: which day waits there, and how much is on it. */
function PageRail() {
  const lab = useLabStore();
  const t = lab.t;
  const shown = useShown();
  const dayId = useLab((s) => s.dayId);
  const day = shown.days.find((d) => d.id === dayId);
  const n = day?.items.reduce((a, x) => a + working(x), 0) ?? 0;
  const Open = lab.get().locale === 'ar' ? PanelRightOpen : PanelLeftOpen;
  return (
    <Tip text={t('افتح المحرر', 'Open the editor')} cmd="week">
      <button
        type="button"
        className="ec-page-rail"
        onClick={() => foldPage(lab, false)}
      >
        <Open size={17} aria-hidden />
        {day && <b dir="ltr">{shown.days.indexOf(day) + 1}</b>}
        <DayMarks sets={n} per={6} w={2} h={8} gap={2} lines={8} />
        <span dir="auto">
          {day ? dayName(lab, day) : t('المحرر', 'Editor')}
        </span>
        <em className="sr-only">. {t('افتح المحرر', 'Open the editor')}</em>
      </button>
    </Tip>
  );
}

function WeekPane({
  mode,
  width = 0,
  wide,
  onFold,
  overlay,
}: {
  mode: WeekMode;
  width?: number;
  wide: boolean;
  onFold: () => void;
  overlay?: boolean;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const Fold = lab.get().locale === 'ar' ? PanelRightClose : PanelLeftClose;
  return (
    <section
      className="ec-wk"
      aria-label={t('الأسبوع', 'The week')}
      data-mode={mode}
      data-wide={wide ? '' : undefined}
    >
      <header className="ec-pane-head">
        <h2>{t('الأسبوع', 'The week')}</h2>
        {mode === 'board' && <Legend mode={mode} />}
        {!overlay && (
          <Icon
            label={
              wide
                ? t('رجّع المحرر', 'Back to the editor')
                : t('الأسبوع كله بأرقامه', 'The whole week with its numbers')
            }
            cmd="week"
            onClick={() => foldPage(lab, !wide)}
          >
            {wide ? (
              <Minimize2 size={15} aria-hidden />
            ) : (
              <Maximize2 size={15} aria-hidden />
            )}
          </Icon>
        )}
        {!wide && (
          <Icon
            label={t('اطوي الأسبوع', 'Fold the week')}
            cmd="foldWeek"
            onClick={onFold}
          >
            <Fold size={16} aria-hidden />
          </Icon>
        )}
      </header>
      {mode === 'board' ? (
        <Board width={width} />
      ) : (
        <>
          <Legend mode={mode} />
          <WeekPanel mode={mode} />
        </>
      )}
    </section>
  );
}

/**
 * Between two panels: pull, arrows, or a double press for the usual size. Pulled past the room there is, the page folds
 * to its edge and this panel takes its place; pulled back, the page opens again.
 */
function Divider({
  pane,
  size,
  most,
  wide,
  onLive,
}: {
  pane: Pane;
  size: number;
  /** The widest it can be while the page is open. */ most: number;
  wide: boolean;
  onLive: (pane: Pane, size: number | null) => void;
}) {
  const lab = useLabStore();
  const t = lab.t;
  const from = useRef<{
    x: number;
    size: number;
    now: number;
    snapped: boolean;
  } | null>(null);
  const sign =
    (pane === 'week' ? 1 : -1) * (lab.get().locale === 'ar' ? -1 : 1);
  const top = Math.max(LEAST[pane], most);
  const fit = (n: number) => Math.min(top, Math.max(LEAST[pane], n));
  const keep = (n: number | null) =>
    lab.layout({ sizes: { ...lab.get().sizes, [pane]: n } });
  const snap = (on: boolean) => {
    capture();
    lab.layout({ wide: on ? pane : null });
  };
  return (
    <div
      className="ec-divide"
      role="separator"
      aria-orientation="vertical"
      tabIndex={0}
      aria-label={
        pane === 'week'
          ? t('عرض الأسبوع', 'Width of the week')
          : t('عرض اللوحة', 'Width of the panel')
      }
      aria-valuenow={Math.round(size)}
      aria-valuemin={LEAST[pane]}
      aria-valuemax={Math.round(Math.max(top, size))}
      onPointerDown={(e) => {
        if (e.button) return;
        from.current = { x: e.clientX, size, now: size, snapped: wide };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.documentElement.dataset.ecSize = '';
      }}
      onPointerMove={(e) => {
        const f = from.current;
        if (!f) return;
        const raw = f.size + (e.clientX - f.x) * sign;
        f.now = raw;
        const on =
          raw > top + SNAP ? true : raw < top + SNAP / 4 ? false : f.snapped;
        if (on !== f.snapped) {
          f.snapped = on;
          onLive(pane, on ? null : fit(raw));
          return snap(on);
        }
        if (!on) onLive(pane, fit(raw) + (raw - fit(raw)) * 0.22);
      }}
      onPointerUp={(e) => {
        const f = from.current;
        from.current = null;
        delete document.documentElement.dataset.ecSize;
        onLive(pane, null);
        if (!f || Math.abs(e.clientX - f.x) < 3 || f.snapped) return;
        if (f.now < LEAST[pane] * 0.62)
          lab.layout({ folded: { ...lab.get().folded, [pane]: true } });
        else keep(fit(f.now));
      }}
      onPointerCancel={() => {
        from.current = null;
        delete document.documentElement.dataset.ecSize;
        onLive(pane, null);
      }}
      onDoubleClick={() => {
        if (wide) snap(false);
        keep(null);
      }}
      onKeyDown={(e) => {
        const by =
          (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0) * sign;
        if (by) {
          e.preventDefault();
          if (wide) {
            if (by < 0) {
              keep(top);
              snap(false);
            }
          } else if (by > 0 && size >= top - 1) snap(true);
          else keep(fit(size + by * 16));
        }
        if (e.key === 'Home') {
          e.preventDefault();
          if (wide) snap(false);
          keep(null);
        }
      }}
    />
  );
}

export function Toast() {
  const lab = useLabStore();
  const toast = useLab((s) => s.toast);
  /* Which message the mouse is on. A message that goes takes this along: nothing tells it that the mouse has left. */
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    if (!toast || over === toast.at) return;
    const timer = setTimeout(
      () => lab.set({ toast: null }),
      /* A long sentence stays as long as it takes to read. */
      Math.max(toast.undo ? 5200 : 3600, toast.text.length * 80),
    );
    return () => clearTimeout(timer);
  }, [toast, over, lab]);
  return (
    <div className="ec-toast-place" role="status" aria-live="polite">
      {toast && (
        <div
          key={toast.at}
          className="ec-toast"
          onPointerEnter={() => setOver(toast.at)}
          onPointerLeave={() => setOver(null)}
        >
          <span dir="auto">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => (toast.back ? toast.back() : undoStep(lab))}
            >
              {lab.t('ارجع', 'Undo')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Start() {
  const lab = useLabStore();
  const t = lab.t;
  const { client, template } = lab.get();
  const own = whose(lab);
  /* What the form says, and nothing it does not say. */
  const {
    ar: l,
    days: want,
    minutes,
  } = {
    ar: lab.get().locale === 'ar' ? ('ar' as const) : ('en' as const),
    days: client.days,
    minutes: client.minutes,
  };
  const known = [
    want
      ? t(
          `${daysOf(want, 'ar')} في الأسبوع${minutes ? `، ${minutes} دقيقة في المرة` : ''}`,
          `${daysOf(want, 'en')} a week${minutes ? `, ${minutes} minutes each` : ''}`,
        )
      : '',
    client.place[l],
    client.goal[l],
  ]
    .filter(Boolean)
    .map((x) => `${x}.`)
    .join(' ');
  const paste = useLab((s) => s.paste);
  const [asking, setAsking] = useState(false);
  const give = (text: string) => {
    setAsking(false);
    lab.set({ paste: { days: readProgram(text), at: Date.now() } });
  };
  /* The browser may keep the clipboard to itself; then there is a place to paste into. */
  const take = async () => {
    const text = await navigator.clipboard?.readText?.().catch(() => '');
    if (text && looksLikeProgram(text)) give(text);
    else setAsking(true);
  };
  if (paste)
    return (
      <section className="ec-page ec-start-draft" aria-label={own.fresh}>
        <div className="ec-scroll" data-scroll="">
          <PasteDraft key={paste.at} day={null} />
        </div>
      </section>
    );
  return (
    <section className="ec-page ec-start" aria-label={own.fresh}>
      {template ? (
        <>
          <h2>{own.fresh}</h2>
          <label className="ec-start-name">
            <span>{own.name}</span>
            <PlanName
              like={t('علوي / سفلي، 4 أيام', 'Upper / Lower, 4 days')}
            />
          </label>
        </>
      ) : (
        <h2>{t(`خطة ${client.first.ar}`, `${client.first.en}'s plan`)}</h2>
      )}
      {known && <p>{known}</p>}
      <div>
        <button
          type="button"
          className="ec-go"
          onClick={() => newDay(lab, 'session')}
        >
          {t('اكتب أول يوم', 'Write the first day')}
        </button>
        <button
          type="button"
          className="ec-text"
          onClick={() => lab.set({ side: { kind: 'bring' } })}
        >
          {template
            ? t('ابدأ من قالب أو خطة', 'Start from a template or a plan')
            : t('ابدأ من خطة تانية', 'Start from another plan')}
        </button>
      </div>
      {asking ? (
        <textarea
          className="ec-start-in"
          autoFocus
          rows={4}
          dir="auto"
          placeholder={t('الصق البرنامج هنا', 'Paste the program here')}
          aria-label={t('الصق البرنامج هنا', 'Paste the program here')}
          onChange={(e) => {
            if (e.target.value.trim()) give(e.target.value);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') setAsking(false);
          }}
          onBlur={() => setAsking(false)}
        />
      ) : (
        <button
          type="button"
          className="ec-start-paste"
          onClick={() => void take()}
        >
          <ClipboardPaste size={16} aria-hidden />
          {t(
            'عندك برنامج على واتساب؟ انسخه والصقه هنا',
            'Have a program in WhatsApp? Copy it and paste it here',
          )}
        </button>
      )}
    </section>
  );
}

function Desk({ width, onLeave }: { width: number; onLeave?: () => void }) {
  const lab = useLabStore();
  const root = useRef<HTMLDivElement>(null);
  const program = useShown();
  const sizes = useLab((s) => s.sizes),
    kept = useLab((s) => s.folded),
    focus = useLab((s) => s.focus),
    side = useLab((s) => s.side),
    review = useLab((s) => s.review),
    dayId = useLab((s) => s.dayId),
    tabAt = useLab((s) => s.tabAt),
    weekAt = useLab((s) => s.weekAt),
    all = useLab((s) => s.all);
  const wanted = useLab((s) => s.wide),
    wide = review ? null : wanted;
  const empty = useLab((s) => !s.program.days.length);
  const [live, setLive] = useState<Partial<Record<Pane, number>>>({});
  const [peek, setPeek] = useState<Pane | null>(null);
  useWhereabouts(Boolean(focus));
  const folded = focus ? { week: true, muscles: !focus.guest } : kept;
  const s = share(width, sizes, folded, Boolean(side) && !review, wide);
  const week = live.week ?? s.week,
    muscles = live.muscles ?? s.muscles,
    page = width - GAP * 2 - week - muscles;
  const mode = modeAt(week);
  const seen = useRef(mode);
  const onLive = useCallback((pane: Pane, size: number | null) => {
    if (pane === 'week' && size !== null && modeAt(size) !== seen.current)
      capture();
    setLive(size === null ? {} : { [pane]: size });
  }, []);
  useLayoutEffect(() => {
    seen.current = mode;
    play(root.current);
  }, [program, dayId, wide, side, review, mode, all, peek]);
  /* What lay over the page goes, and with it the guest that had no room beside the sheet. */
  const unpeek = () => {
    setPeek(null);
    if (peek === 'muscles') guest(lab, false);
  };
  const heard = useRef(0);
  /* Not the one asked for a moment ago: leaving focus mode for the week changes the width as well. */
  useEffect(() => {
    if (peek && Date.now() - heard.current > 1500) unpeek();
  }, [dayId, width]); // eslint-disable-line react-hooks/exhaustive-deps
  /* A side asked for by name that has no room of its own lies over the page. Asked for just now: a window that gets
     narrower later, or the end of focus mode, asks for nothing. */
  const { week: noWeek, muscles: noTools } = s.tight;
  useEffect(() => {
    const pane: Pane = weekAt > tabAt ? 'week' : 'muscles',
      at = Math.max(weekAt, tabAt);
    if (
      at === heard.current ||
      Date.now() - at > 1500 ||
      !(pane === 'week' ? noWeek : noTools)
    )
      return;
    heard.current = at;
    setPeek(pane);
  }, [tabAt, weekAt, noWeek, noTools]);
  /* When the window changes, or the page folds, the columns are simply there; what is on them travels. */
  const alone = focus !== null,
    was = useRef({ width, wide, alone });
  const jump =
    was.current.width !== width ||
    was.current.wide !== wide ||
    was.current.alone !== alone;
  useLayoutEffect(() => {
    was.current = { width, wide, alone };
  }, [width, wide, alone]);
  const put = (p: Pane, on: boolean) => {
    if (focus) return foldSide(lab, p);
    if (!on)
      lab.set(p === 'week' ? { weekAt: Date.now() } : { tabAt: Date.now() });
    lab.layout({ folded: { ...kept, [p]: on } });
  };
  const open = (p: Pane) => {
    if (s.tight[p]) setPeek(p);
    else put(p, false);
  };
  const fold = (p: Pane) => {
    if (peek === p) unpeek();
    else put(p, true);
  };
  const openTab = (tab: Tab) => {
    if (focus) return showTab(lab, tab, false);
    lab.layout({ tab });
    open('muscles');
  };
  const beside =
    side?.kind === 'bring' ? (
      <Bring onClose={() => lab.set({ side: null })} />
    ) : side?.kind === 'versions' ? (
      <Versions onClose={() => lab.set({ side: null })} />
    ) : null;
  const lies = Boolean(beside) && (s.over || wide === 'muscles'),
    third = lies ? null : beside;
  const weekFolded = week <= RAIL,
    musFolded = muscles <= RAIL && !third;
  /* Where a pull folds the page is measured on the open page, folded or not, or the limit would move with the fold. */
  const room = width - GAP * 2 - PAGE,
    base = wide ? share(width, sizes, folded, Boolean(third), null) : s;
  return (
    <>
      <Header
        lead={weekFolded || wide ? undefined : week}
        keys={<MineButton />}
        told={<Toast />}
        onLeave={onLeave}
      />
      <h1 className="sr-only">{lab.t('معمل التمارين', 'Exercise Lab')}</h1>
      <Elsewhere />
      <div
        className="ec-desk"
        ref={root}
        style={{
          gridTemplateColumns: `${week}px ${GAP}px ${page}px ${GAP}px ${muscles}px`,
        }}
        data-live={live.week || live.muscles || jump ? '' : undefined}
      >
        <div
          className="ec-pane"
          data-pane="week"
          data-wide={mode === 'board' ? '' : undefined}
          data-folded={weekFolded ? '' : undefined}
        >
          {weekFolded ? (
            <WeekRail onOpen={() => open('week')} />
          ) : (
            <WeekPane
              mode={mode}
              width={week}
              wide={wide === 'week'}
              onFold={() => fold('week')}
            />
          )}
        </div>
        {weekFolded || wide === 'muscles' ? (
          <span />
        ) : (
          <Divider
            pane="week"
            size={week}
            most={room - base.muscles}
            wide={wide === 'week'}
            onLive={onLive}
          />
        )}
        <div className="ec-pane" data-pane="page">
          {wide ? (
            <PageRail />
          ) : review ? (
            <Review />
          ) : empty ? (
            <Start />
          ) : (
            <SessionPage />
          )}
        </div>
        {musFolded || third || wide === 'week' ? (
          <span />
        ) : (
          <Divider
            pane="muscles"
            size={muscles}
            most={room - base.week}
            wide={wide === 'muscles'}
            onLive={onLive}
          />
        )}
        <div
          className="ec-pane"
          data-pane="third"
          data-folded={musFolded ? '' : undefined}
        >
          {third ??
            (musFolded ? (
              <ToolsRail onOpen={openTab} onUnfold={() => open('muscles')} />
            ) : (
              <Tools wide={wide === 'muscles'} onFold={() => fold('muscles')} />
            ))}
        </div>
        {lies && (
          <div className="ec-peek" data-pane="beside">
            {beside}
          </div>
        )}
        {peek && !lies && (
          <>
            <button
              type="button"
              className="ec-peek-veil"
              aria-label={lab.t('اقفل', 'Close')}
              onClick={unpeek}
            />
            <div className="ec-peek" data-pane={peek}>
              {peek === 'week' ? (
                <WeekPane mode="marks" wide={false} overlay onFold={unpeek} />
              ) : (
                <Tools wide={false} overlay="peek" onFold={unpeek} />
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** What a link can open, so every state of the lab can be looked at on its own. */
function openFrom(lab: Lab, q: URLSearchParams) {
  const day = Number(q.get('day'));
  if (day) {
    const d = lab.get().program.days[day - 1];
    if (d) lab.set({ dayId: d.id });
  }
  const items = lab.day()?.items ?? [];
  const nth = (key: string) => items[Number(q.get(key)) - 1]?.id ?? null;
  if (q.get('muscle')) lab.set({ muscle: q.get('muscle') });
  if (q.get('wide'))
    lab.set({ wide: q.get('wide') === 'week' ? 'week' : 'muscles' });
  if (q.get('tab')) lab.set({ tab: q.get('tab') as Tab });
  if (q.get('calc'))
    lab.set({
      tab: 'calc',
      calcs: q.get('calc')!.split(',') as CalcId[],
      own: q.get('own') === null ? [] : (q.get('calc')!.split(',') as CalcId[]),
    });
  if (q.get('focus') !== null) lab.set({ focus: { wide: null, guest: false } });
  if (q.get('dense') !== null) lab.set({ dense: true });
  if (q.get('all') !== null) lab.set({ all: true });
  if (q.get('window')) lab.set({ window: q.get('window') as WindowTab });
  if (q.get('side'))
    lab.set({
      side:
        q.get('side') === 'versions'
          ? { kind: 'versions' }
          : {
              kind: 'bring',
              ...(q.get('from') ? { from: q.get('from')! } : {}),
            },
    });
  if (q.get('review') !== null) lab.set({ review: true });
  if (nth('replace')) lab.set({ replacing: nth('replace') });
  if (nth('sets')) lab.set({ opened: nth('sets') });
  if (q.get('pick'))
    lab.set({
      picked: new Set(
        q
          .get('pick')!
          .split(',')
          .map((n) => items[Number(n) - 1]?.id)
          .filter(Boolean) as string[],
      ),
    });
  if (q.get('write'))
    lab.set({ ask: { text: q.get('write')!, at: Date.now() } });
}

const nobody = () => () => undefined;
export function ExerciseLab({
  scene = 'live',
  locale,
  home,
  live,
}: {
  /** Sample data, for the showcase. */ scene?: string;
  locale: Locale;
  /** Where the client is. */ home: string;
  /** A client's real plans. What came with the page: later refreshes of the server must not take the lab away. */ live?:
    LiveInit | TemplateInit;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<'desk' | 'full' | 'phone'>('desk');
  const [lab, setLab] = useState<Lab | null>(null);
  const [failed, setFailed] = useState(scene === 'error');
  const [box, setBox] = useState<{ width: number; top: number } | null>(null);
  const root = useRef<HTMLDivElement>(null),
    first = useRef(live);
  const t = (ar: string, en: string) => (locale === 'ar' ? ar : en);

  useEffect(() => {
    if (failed || scene === 'loading') return;
    if (first.current) {
      const init = first.current;
      const shelf = 'template' in init ? templateShelfOf(init) : shelfOf(init);
      let close = shelf.close,
        left = false;
      const open = () => {
        if (left) return;
        const made =
          'template' in init
            ? openTemplate(init, locale, shelf)
            : openLive(init, locale, shelf);
        close = made.close;
        made.lab.restore();
        setLab(made.lab);
      };
      /* Unsaved work of before is locked, and its key takes a moment. Opened without it, the coach would write over the
         older version. Nothing else waits for that. */
      if (shelf.waits()) void shelf.ready(20_000).then(open);
      else open();
      return () => {
        left = true;
        close();
      };
    }
    const known =
      (SCENES as readonly string[]).includes(scene) && scene !== 'error'
        ? (scene as Scene)
        : 'omar';
    const made = createLab(sceneData(known, locale), scene, locale);
    const q = new URLSearchParams(window.location.search);
    if (q.get('fresh') !== null) made.forget();
    made.restore();
    openFrom(made, q);
    /* Showcase only, for the checks that press every control. Goes away with the sample data. */
    (window as unknown as { __ecLab?: Lab }).__ecLab = made;
    setLab(made);
  }, [scene, locale, failed]);
  useEffect(() => {
    lab?.routes((href) => {
      router.push(href);
      /* The list of templates shows what was just saved, not what it was when it was left. */
      if (lab.get().template) router.refresh();
    });
  }, [lab, router]);

  /* Under the Deck's own phone width the lab takes the whole screen, and keeps above the system keyboard. */
  useLayoutEffect(() => {
    const small = window.matchMedia('(max-width: 719px)'),
      middle = window.matchMedia('(max-width: 1023px)');
    const page = document.documentElement;
    const pick = () => {
      const k = small.matches ? 'phone' : middle.matches ? 'full' : 'desk';
      setKind(k);
      if (k === 'desk') delete page.dataset.ecFull;
      else page.dataset.ecFull = '';
    };
    const view = window.visualViewport;
    const fit = () => {
      if (root.current && view) {
        root.current.style.setProperty(
          '--ec-vh',
          `${Math.round(view.height)}px`,
        );
        root.current.style.setProperty(
          '--ec-vt',
          `${Math.round(view.offsetTop)}px`,
        );
      }
    };
    pick();
    fit();
    small.addEventListener('change', pick);
    middle.addEventListener('change', pick);
    view?.addEventListener('resize', fit);
    view?.addEventListener('scroll', fit);
    return () => {
      delete page.dataset.ecFull;
      small.removeEventListener('change', pick);
      middle.removeEventListener('change', pick);
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
    };
  }, []);

  /* In focus mode the app round the lab is put away, and the lab has the whole screen. A phone gives it that anyway. */
  const focus =
    useSyncExternalStore(
      lab?.subscribe ?? nobody,
      () => Boolean(lab?.get().focus),
      () => false,
    ) && kind !== 'phone';
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    document.documentElement.toggleAttribute('data-ec-focus', focus);
    /* The place under the app's bar is read only while the bar is there. */
    const read = () => {
      const r = node.getBoundingClientRect(),
        pad = getComputedStyle(node);
      setBox((b) => {
        const next = {
          width: Math.round(
            r.width -
              parseFloat(pad.paddingLeft) -
              parseFloat(pad.paddingRight),
          ),
          top: focus && b ? b.top : Math.round(r.top + window.scrollY),
        };
        return b && b.width === next.width && b.top === next.top ? b : next;
      });
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(node);
    watch.observe(document.body);
    return () => {
      watch.disconnect();
      document.documentElement.removeAttribute('data-ec-focus');
    };
  }, [kind, focus]);

  useEffect(() => {
    if (!lab) return;
    let held: ReturnType<typeof setTimeout> | undefined;
    const drop = () => {
      clearTimeout(held);
      held = undefined;
      if (lab.get().keys) lab.set({ keys: false });
    };
    const down = (e: KeyboardEvent) => {
      if (
        e.key === 'Shift' &&
        !e.repeat &&
        !(
          e.target instanceof HTMLElement && e.target.matches('input, textarea')
        )
      ) {
        held = setTimeout(() => lab.set({ keys: true }), 420);
        return;
      }
      drop();
      if (
        document.querySelector('.ec-keys') ||
        (document.querySelector(
          '[data-radix-popper-content-wrapper] .ec-menu, [role="dialog"][data-state="open"]',
        ) &&
          !(e.ctrlKey || e.metaKey))
      )
        return;
      onKey(e, lab);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Shift') drop();
    };
    const paste = (e: ClipboardEvent) => onPaste(e, lab);
    /* One step before the app's own keys: inside the lab H is the lab's list, whoever opened the page. */
    document.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', drop);
    window.addEventListener('pointerdown', drop);
    document.addEventListener('paste', paste);
    return () => {
      clearTimeout(held);
      document.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', drop);
      window.removeEventListener('pointerdown', drop);
      document.removeEventListener('paste', paste);
    };
  }, [lab]);

  return (
    <div
      className="ec"
      ref={root}
      data-focus={focus ? '' : undefined}
      data-kind={kind === 'desk' ? undefined : kind}
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      style={
        box
          ? ({ '--ec-from': `${box.top}px` } as React.CSSProperties)
          : undefined
      }
      aria-busy={!lab && !failed}
    >
      {failed ? (
        <div className="ec-failed" role="alert">
          <h2>{t('الخطة مفتحتش', 'The plan did not open')}</h2>
          <p>
            {t(
              'حصل مشكلة في التحميل. ولا حاجة من شغلك ضاعت.',
              'Something went wrong while loading. None of your work is lost.',
            )}
          </p>
          <button
            type="button"
            className="ec-go"
            onClick={() => setFailed(false)}
          >
            {t('جرّب تاني', 'Try again')}
          </button>
        </div>
      ) : !lab || !box ? (
        <Skeleton />
      ) : (
        <LabContext.Provider value={lab}>
          <>
            <Shown>
              {kind === 'phone' ? (
                <Phone start={<Start />} onLeave={() => leave(lab, home)} />
              ) : (
                <Desk
                  width={box.width}
                  onLeave={
                    kind === 'full' && !focus
                      ? () => leave(lab, home)
                      : undefined
                  }
                />
              )}
              {kind === 'phone' && <Toast />}
              <Light />
              <Tips />
              <RowMenu />
              <MineWindow phone={kind === 'phone'} />
              {lab.get().template && <TemplateWindows />}
            </Shown>
          </>
        </LabContext.Provider>
      )}
    </div>
  );
}
/** Shift shows the shortcut of every control that has one. */
function Shown({ children }: { children: React.ReactNode }) {
  const keys = useLab((s) => s.keys);
  return (
    <div className="ec-in" data-keys={keys ? '' : undefined}>
      {children}
    </div>
  );
}
