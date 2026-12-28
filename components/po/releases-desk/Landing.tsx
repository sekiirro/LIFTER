'use client';

/* The four apps with the chosen update open in them; under them what is being written, what goes out by itself and
   what people already have. Each of the three has its own form, because they ask for different things. */
import {
  CircleAlert,
  Keyboard,
  ArrowUp,
  CloudOff,
  Copy,
  EllipsisVertical,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  effectiveStatus,
  PORTALS,
  screensFor,
  type Portal,
  type TemplateId,
  type Tour,
} from '../../../lib/platform-owner/releases';
import {
  newestFirst,
  readText,
  troubles,
  type Lang,
  type Row,
  type Trouble,
} from '../../../lib/releases/model';
import { Cover } from '../../releases/message/Cover';
import { Apps, useStageHeight } from './Apps';
import { count, deskCopy, fill, howClause, STARTS, whenText } from './copy';
import { onKeys } from './keys';
import { askForKeys, tellPageKeys } from '../deck/pageKeys';
import { Glyph, standOf, State, Who } from './marks';
import { exampleOf, TOURS as EXAMPLE_TOURS } from './samples';
import { troubleText } from './Send';
import { Btn, Menu, Tool, Tray, useMedia, type Act } from './ui';

export type RowDo =
  'open' | 'copy' | 'takeDown' | 'putBack' | 'remove' | 'change';

/** A cover on its way from the list to the apps. */
type Flight = {
  id: string;
  from: DOMRect;
  face: HTMLElement;
  run: Animation | null;
  goal: () => Keyframe[] | null;
};
function take(f: Flight, way: Keyframe[]) {
  (document.querySelector('.rd-landing') ?? document.body).append(f.face);
  f.run = f.face.animate(way, {
    duration: 680,
    easing: 'cubic-bezier(0.32,0.72,0,1)',
  });
  f.run.onfinish = f.run.oncancel = () => f.face.remove();
}

/** The one that stands in the apps until another is chosen: the draft worked on last, or the newest one people have. */
export function firstShown(rows: readonly Row[]): Row | null {
  const now = new Date();
  const is = (s: string) => rows.filter((r) => effectiveStatus(r, now) === s);
  const latest = is('draft')
    .filter((r) => !r.attempt)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
  return (
    latest ?? (newestFirst(is('published')) as Row[])[0] ?? rows[0] ?? null
  );
}

export function resultText(r: Row, lang: Lang): string {
  if (!r.reach) return '';
  const c = deskCopy(lang);
  if (r.reach.views === 0) return c.noResults;
  return fill(c.results, { views: r.reach.views, done: r.reach.completions });
}
export function menuFor(r: Row, lang: Lang, act: (a: RowDo) => void): Act[] {
  const c = deskCopy(lang);
  const status = effectiveStatus(r, new Date());
  // Until it is known whether it went out, nothing may be made of it.
  if (r.attempt?.result === 'unknown') return [];
  return [
    {
      label: c.copy,
      icon: <Copy size={16} aria-hidden />,
      onSelect: () => act('copy'),
    },
    ...(status === 'published'
      ? [
          {
            label: c.takeDown,
            icon: <Undo2 size={16} aria-hidden />,
            onSelect: () => act('takeDown'),
          },
        ]
      : []),
    ...(status === 'scheduled'
      ? [
          {
            label: c.change,
            icon: <RotateCcw size={16} aria-hidden />,
            onSelect: () => act('change'),
          },
        ]
      : []),
    ...(status === 'archived'
      ? [
          {
            label: c.putBack,
            icon: <RotateCcw size={16} aria-hidden />,
            onSelect: () => act('putBack'),
          },
        ]
      : []),
    ...(status === 'draft' || status === 'archived'
      ? [
          {
            label: c.remove,
            danger: true,
            icon: <Trash2 size={16} aria-hidden />,
            onSelect: () => act('remove'),
          },
        ]
      : []),
  ];
}

export function NewMenu({
  lang,
  onStart,
  trigger,
  open,
  onOpen,
}: {
  lang: Lang;
  onStart: (t: TemplateId) => void;
  trigger: ReactNode;
  open?: boolean;
  onOpen?: (o: boolean) => void;
}) {
  return (
    <Menu
      lang={lang}
      open={open}
      onOpen={onOpen}
      trigger={trigger}
      title={deskCopy(lang).pickStart}
      gallery
      items={STARTS.map((s) => ({
        label: s[lang][0],
        hint: s[lang][1],
        icon: <StartPicture id={s.id} />,
        onSelect: () => onStart(s.id),
      }))}
    />
  );
}
/** What each start looks like when it opens, drawn small. */
function StartPicture({ id }: { id: TemplateId }) {
  const line = (x: number, y: number, w: number, o = 0.9, h = 5) => (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx={h / 2}
      fill="white"
      opacity={o}
    />
  );
  return (
    <svg className="nw" viewBox="0 0 96 60" aria-hidden>
      <rect width="96" height="60" rx="12" fill="url(#nw-bed)" />
      <path
        d="M96 4C70 10 78 34 46 40S14 62 0 58V60H96Z"
        fill="url(#nw-light)"
        opacity=".85"
      />
      {id === 'simple' ? (
        <>
          {line(10, 20, 44, 1, 7)}
          {line(10, 32, 34, 0.6)}
          {line(10, 44, 20, 1, 8)}
        </>
      ) : null}
      {id === 'feature' ? (
        <>
          {line(10, 22, 28, 1, 7)}
          {line(10, 33, 22, 0.6)}
          {[12, 26, 40].map((y, i) => (
            <g key={y} transform={`translate(${48 + i * 4} ${y})`}>
              <rect
                width="38"
                height="11"
                rx="5.500"
                fill="white"
                opacity=".28"
              />
              <circle cx="6" cy="5.500" r="3.600" fill="white" />
            </g>
          ))}
        </>
      ) : null}
      {id === 'compare' ? (
        <>
          <rect
            x="26"
            y="9"
            width="60"
            height="38"
            rx="6"
            fill="white"
            opacity=".95"
          />
          <path
            d="M56 9h24a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H56Z"
            fill="#7fc4ec"
          />
          <circle
            cx="56"
            cy="28"
            r="6"
            fill="white"
            stroke="#1a5cac"
            strokeWidth="2.500"
          />
          {line(10, 51, 16, 1, 4)}
        </>
      ) : null}
      {id === 'redesign' ? (
        <>
          {[0, 1, 2].map((i) => (
            <rect
              key={i}
              x={30 + i * 10}
              y={18 - i * 5}
              width="46"
              height="31"
              rx="6"
              fill="white"
              opacity={0.35 + i * 0.3}
            />
          ))}
          {line(10, 51, 9, 1, 4)}
          {line(21, 51, 9, 0.45, 4)}
          {line(32, 51, 9, 0.45, 4)}
        </>
      ) : null}
      {id === 'interactive' ? (
        <>
          <path
            d="M82 10C68 14 66 24 54 28S34 42 18 47"
            stroke="white"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
          {[
            [82, 10],
            [54, 28],
            [18, 47],
          ].map(([x, y]) => (
            <circle
              key={x}
              cx={x}
              cy={y}
              r="5"
              fill="white"
              stroke="#2475c4"
              strokeWidth="2.500"
            />
          ))}
        </>
      ) : null}
      {id === 'important' ? (
        <>
          {line(10, 16, 58, 1, 10)}
          {line(10, 30, 40, 0.6)}
          <rect x="10" y="41" width="30" height="11" rx="5.500" fill="white" />
          <path
            d="m21 46.500 2.500 2.500 5-5"
            stroke="#1a5cac"
            strokeWidth="2.200"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
      {id === 'blank' ? (
        <rect
          x="9"
          y="9"
          width="78"
          height="42"
          rx="8"
          fill="none"
          stroke="white"
          strokeWidth="1.800"
          strokeDasharray="4 5"
          opacity=".7"
        />
      ) : null}
      <defs>
        <linearGradient id="nw-bed" x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#0a1a2e" />
          <stop offset="1" stopColor="#1a5cac" />
        </linearGradient>
        <linearGradient id="nw-light" x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#1a5cac" stopOpacity="0" />
          <stop offset=".6" stopColor="#3ea3e1" />
          <stop offset="1" stopColor="#d8f5f3" />
        </linearGradient>
      </defs>
    </svg>
  );
}
const nameOf = (r: Row, lang: Lang) =>
  r.title[lang].trim() || r.title[lang === 'ar' ? 'en' : 'ar'].trim();
const monthOf = (iso: string, l: Lang) =>
  new Intl.DateTimeFormat(l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Cairo',
  }).format(new Date(iso));

export function Landing({
  rows,
  tours,
  lang,
  theme,
  chosen,
  onChoose,
  view,
  onView,
  onDo,
  onAudience,
  onStart,
  onGap,
  load,
  onReload,
}: {
  /** Opens it on the first thing that is missing. */ onGap: (r: Row) => void;
  rows: Row[];
  tours: readonly Tour[];
  lang: Lang;
  theme: 'light' | 'dark';
  chosen: string | null;
  onChoose: (id: string) => void;
  view: Portal;
  onView: (p: Portal) => void;
  onDo: (r: Row, a: RowDo) => void;
  onAudience: (r: Row) => void;
  onStart: (t: TemplateId) => void;
  load: 'ready' | 'loading' | 'error';
  onReload: () => void;
}) {
  const c = deskCopy(lang);
  const phone = useMedia('(max-width: 767px)');
  const reduced = useReducedMotion();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [only, setOnly] = useState<Portal | 'all'>('all');
  const [taken, setTaken] = useState(false);
  const [starting, setStarting] = useState(false);
  const [seeIn, setSeeIn] = useState<Lang>(lang);
  const height = useStageHeight(phone ? 480 : 470, phone ? 412 : 452);
  /** On the empty page a way to start is played on the apps before it is chosen. */
  const [trial, setTrial] = useState<TemplateId | null>(null);
  const example = useMemo(() => (trial ? exampleOf(trial) : null), [trial]);
  const find = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const now = new Date();
  const hit = (r: Row) =>
    `${r.title.en} ${r.title.ar} ${r.summary.en} ${r.summary.ar} ${r.version}`
      .toLowerCase()
      .includes(q.trim().toLowerCase());
  const found = rows.filter(hit);
  const at = (r: Row) => effectiveStatus(r, now);
  const drafts = found
    .filter((r) => at(r) === 'draft')
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const stuck = drafts.filter((r) => r.attempt);
  const writing = drafts.filter((r) => !r.attempt);
  const coming = found
    .filter((r) => at(r) === 'scheduled')
    .sort((a, b) => Date.parse(a.publishAt!) - Date.parse(b.publishAt!));
  const sentAll = newestFirst(
    found.filter((r) => at(r) === 'published'),
  ) as Row[];
  const sent =
    only === 'all' ? sentAll : sentAll.filter((r) => r.portals.includes(only));
  const down = newestFirst(found.filter((r) => at(r) === 'archived')) as Row[];
  const one = rows.find((r) => r.id === chosen) ?? firstShown(rows);
  const shown = all || q ? sent : sent.slice(0, 5);

  useEffect(
    () =>
      onKeys({
        KeyN: () => setStarting(true),
        KeyF: () => {
          find.current?.focus();
          find.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        },
        KeyL: () => setSeeIn((l) => (l === 'ar' ? 'en' : 'ar')),
        Digit1: () => onView(PORTALS[0]!),
        Digit2: () => onView(PORTALS[1]!),
        Digit3: () => onView(PORTALS[2]!),
        Digit4: () => onView(PORTALS[3]!),
      }),
    [onView],
  );

  useEffect(
    () =>
      tellPageKeys(
        c.thisPage,
        [
          [c.k_new, ['N']],
          [c.k_find, ['F']],
          [c.k_apps, ['1', '2', '3', '4']],
          [c.k_lang, ['L']],
        ],
        c.k_none,
      ),
    [c],
  );

  /** It leaves its place in the list and comes to stand in the apps. */
  const flight = useRef<Flight | null>(null);
  const choose = useCallback(
    (r: Row, el: HTMLElement | null) => {
      const face = el
        ?.closest('[data-entry]')
        ?.querySelector<HTMLElement>('.cv');
      flight.current?.run?.cancel();
      flight.current = null;
      if (face && !reduced) {
        const from = face.getBoundingClientRect();
        const goal = () => {
          const to = document
            .querySelector<HTMLElement>(
              '.sg-app[data-open] .ms-card, .sg-app[data-open]',
            )
            ?.getBoundingClientRect();
          if (!to || !from.width) return null;
          // The page scrolls up at the same time, so the end is where it will be then.
          const rise =
            window.scrollY -
            Math.max(
              0,
              window.scrollY +
                (top.current?.getBoundingClientRect().top ?? 0) -
                72,
            );
          const end = `translate(${to.left - from.left}px,${to.top + rise - from.top}px) scale(${to.width / from.width})`;
          return [
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
            { transform: end, opacity: 1, offset: 0.82 },
            { transform: end, opacity: 0 },
          ];
        };
        const f = {
          id: r.id,
          from,
          face: face.cloneNode(true) as HTMLElement,
          run: null as Animation | null,
          goal,
        };
        const set = goal();
        Object.assign(f.face.style, {
          position: 'fixed',
          left: `${from.left}px`,
          top: `${from.top}px`,
          width: `${from.width}px`,
          zIndex: '60',
          pointerEvents: 'none',
          transformOrigin: '0 0',
          margin: '0',
        });
        f.face.classList.add('rd-flying');
        flight.current = f;
        // Without the apps, as while looking for one, it waits until they are back.
        if (set) take(f, set);
      }
      // It is under way before the apps begin with the new one, so nothing it needs is waited for.
      startTransition(() => {
        onChoose(r.id);
        // Looking for one ends when it is found, and the apps come back to show it.
        setQ('');
      });
      top.current?.scrollIntoView({
        block: 'start',
        behavior: reduced ? 'auto' : 'smooth',
      });
    },
    [onChoose, reduced],
  );
  useEffect(() => {
    const f = flight.current;
    if (!f || f.id !== one?.id) return;
    const t = window.setTimeout(
      () => {
        const set = f.goal();
        if (!set || flight.current !== f) return;
        if (!f.run) take(f, set);
        // The new one may stand elsewhere than the one before it.
        else (f.run.effect as KeyframeEffect).setKeyframes(set);
      },
      f.run ? 0 : 80,
    );
    return () => window.clearTimeout(t);
  }, [one?.id]);
  useEffect(() => () => flight.current?.run?.cancel(), []);

  const wait = useRef(0);
  const play = (t: TemplateId | null) => {
    window.clearTimeout(wait.current);
    wait.current = window.setTimeout(
      () => setTrial(t === 'blank' ? null : t),
      t ? 160 : 500,
    );
  };
  useEffect(() => () => window.clearTimeout(wait.current), []);

  const more = (r: Row) =>
    menuFor(r, lang, (a) => onDo(r, a)).length ? (
      <Menu
        lang={lang}
        trigger={
          <Tool label={`${c.more}: ${nameOf(r, lang) || c.untitled}`}>
            <EllipsisVertical size={18} aria-hidden />
          </Tool>
        }
        items={menuFor(r, lang, (a) => onDo(r, a))}
      />
    ) : null;
  const face = (r: Row) => (
    <button
      type="button"
      className="en-face"
      aria-pressed={phone ? undefined : r.id === one?.id}
      onClick={(e) => (phone ? onDo(r, 'open') : choose(r, e.currentTarget))}
    >
      <Cover release={r} lang={lang} readWords />
      {r.attempt ? (
        <span
          className="en-tag"
          data-is={r.attempt.result === 'unknown' ? 'unsure' : 'failed'}
        >
          <CloudOff size={15} strokeWidth={2.3} aria-hidden />
          {r.attempt.result === 'unknown' ? c.tag_unsure : c.tag_failed}
        </span>
      ) : null}
      {r.id === one?.id && !phone ? (
        <span className="en-on">
          <ArrowUp size={14} strokeWidth={2.4} aria-hidden />
          {c.onStage}
        </span>
      ) : null}
      <span className="sr-only">
        {phone ? c.look : c.seeAbove} · {nameOf(r, lang) || c.untitled}
      </span>
    </button>
  );
  const title = (r: Row) => (
    <h3 data-none={!nameOf(r, lang) || undefined}>
      <bdi>{nameOf(r, lang) || c.untitled}</bdi>
    </h3>
  );

  return (
    <div className="rd-landing" ref={top}>
      <header className="rd-head">
        <span className="rd-mark" aria-hidden>
          <svg width="56" height="56" viewBox="0 0 56 56" fill="none">
            <path
              d="M12 15.500 21 18v20l-9 2.500z"
              fill="currentColor"
              opacity=".42"
            />
            <rect
              x="24"
              y="14"
              width="20"
              height="28"
              rx="5"
              fill="currentColor"
            />
            <path
              d="M28 33.500c4.500 0 4.500-9 12-9"
              stroke="var(--blue)"
              strokeWidth="3.200"
              strokeLinecap="round"
            />
          </svg>
        </span>
        <div>
          <h1>{c.title}</h1>
          <p>{c.lead}</p>
        </div>
        {load === 'ready' && rows.length ? (
          <div className="rd-head-do">
            {rows.length > 3 ? (
              <label className="rd-find">
                <Search size={18} aria-hidden />
                <input
                  ref={find}
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setQ('');
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder={c.find}
                  aria-label={c.find}
                  aria-keyshortcuts="F"
                />
                {q ? (
                  <Tool label={c.clear} onClick={() => setQ('')}>
                    <X size={16} aria-hidden />
                  </Tool>
                ) : (
                  <kbd aria-hidden>F</kbd>
                )}
              </label>
            ) : null}
            {phone ? null : (
              <Tool
                label={c.allKeys}
                aria-keyshortcuts="?"
                className="rd-keys"
                onClick={askForKeys}
              >
                <Keyboard size={19} aria-hidden />
              </Tool>
            )}
            <NewMenu
              lang={lang}
              open={starting}
              onOpen={setStarting}
              onStart={onStart}
              trigger={
                <Btn
                  look="main"
                  aria-keyshortcuts="N"
                  icon={<Plus size={18} aria-hidden />}
                >
                  {c.newOne}
                </Btn>
              }
            />
          </div>
        ) : null}
      </header>
      {load === 'loading' ? (
        <Waiting label={c.loading} height={height} />
      ) : load === 'error' ? (
        <div className="rd-none">
          <h2>{c.failed}</h2>
          <p>{c.failedBody}</p>
          <Btn look="main" onClick={onReload}>
            {c.again}
          </Btn>
        </div>
      ) : (
        <>
          {/* While something is looked for, what was found stands first. */}
          {q.trim() ? (
            <div className="rd-seek" />
          ) : (
            <Apps
              row={one ?? example}
              tours={one ? tours : EXAMPLE_TOURS}
              lang={lang}
              theme={theme}
              view={view}
              onView={onView}
              height={height}
              seeIn={seeIn}
              phone={phone}
              onAudience={one ? () => onAudience(one) : undefined}
            >
              {one && rows.length ? (
                <div className="rd-cap" key={one.id}>
                  <div>
                    <State row={one} tours={tours} lang={lang} />
                    <h2 dir="auto">{nameOf(one, lang) || c.untitled}</h2>
                    {one.summary[lang] ? <p>{one.summary[lang]}</p> : null}
                  </div>
                  <div className="rd-cap-do">
                    <Tray
                      label={c.language}
                      value={seeIn}
                      onChange={setSeeIn}
                      options={[
                        { value: 'en', label: 'EN', name: 'English' },
                        { value: 'ar', label: 'ع', name: 'العربية' },
                      ]}
                    />
                    <Btn look="tint" onClick={() => onDo(one, 'open')}>
                      {one.attempt
                        ? c.retryOpen
                        : one.status === 'draft'
                          ? c.carryOn
                          : c.look}
                    </Btn>
                  </div>
                </div>
              ) : (
                <div className="rd-cap rd-cap-new">
                  <div>
                    {trial ? (
                      <span className="st rd-example">{c.example}</span>
                    ) : null}
                    <h2>
                      {trial
                        ? STARTS.find((s) => s.id === trial)![lang][0]
                        : c.empty}
                    </h2>
                    <p>
                      {trial
                        ? STARTS.find((s) => s.id === trial)![lang][1]
                        : c.emptyBody}
                    </p>
                  </div>
                </div>
              )}
            </Apps>
          )}
          {rows.length ? null : (
            <section className="rd-starts" aria-labelledby="rd-0">
              <div className="rd-sec">
                <h2 id="rd-0">{c.pickStart}</h2>
              </div>
              <ul>
                {STARTS.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onStart(s.id)}
                      onPointerEnter={(e) =>
                        e.pointerType === 'mouse' && play(s.id)
                      }
                      onPointerLeave={() => play(null)}
                      onFocus={() => play(s.id)}
                      onBlur={() => play(null)}
                    >
                      <StartPicture id={s.id} />
                      <span>
                        <b>{s[lang][0]}</b>
                        <small>{s[lang][1]}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {rows.length ? (
            <div className="rd-lists" data-seek={q.trim() ? '' : undefined}>
              {/* What did not go out comes first: it is the only one somebody waits for. */}
              {stuck.map((r) => (
                <section
                  key={r.id}
                  className="rd-stuck"
                  data-entry
                  data-lean=""
                  data-is={standOf(r, tours)}
                  data-on={(!phone && r.id === one?.id) || undefined}
                  aria-label={
                    r.attempt?.result === 'unknown'
                      ? c.tag_unsure
                      : c.tag_failed
                  }
                >
                  {face(r)}
                  <div>
                    <State row={r} tours={tours} lang={lang} />
                    {title(r)}
                    <Who portals={r.portals} lang={lang} />
                  </div>
                  <footer>
                    {more(r)}
                    <Btn look="warm" onClick={() => onDo(r, 'open')}>
                      {c.retryOpen}
                    </Btn>
                  </footer>
                </section>
              ))}
              {q && found.length === 0 ? (
                <p className="rd-quiet" role="status">
                  {fill(c.nothingFound, { q })}
                </p>
              ) : null}
              {!q || writing.length ? (
                <section aria-labelledby="rd-w">
                  <Head id="rd-w" title={c.writing} lead={c.writingLead} />
                  {writing.length ? (
                    <ul
                      className="en-drafts"
                      data-few={writing.length < 3 || undefined}
                    >
                      {writing.map((r) => {
                        const s = standOf(r, tours);
                        const left = s === 'left' ? troubles(r, tours) : [];
                        const gap = left[0];
                        const said = gap ? sourceOf(r, gap) : '';
                        return (
                          <li
                            key={r.id}
                            data-entry
                            data-lean=""
                            data-is={s}
                            data-on={(!phone && r.id === one?.id) || undefined}
                          >
                            {face(r)}
                            <div className="en-body">
                              {title(r)}
                              <Who portals={r.portals} lang={lang} />
                              {gap ? (
                                <button
                                  type="button"
                                  className="en-gap"
                                  onClick={() => onGap(r)}
                                >
                                  <span>
                                    <CircleAlert
                                      size={15}
                                      strokeWidth={2.3}
                                      aria-hidden
                                    />
                                    {troubleText(gap, lang, c)}
                                    {left.length > 1 ? (
                                      <i>
                                        {count(
                                          left.length - 1,
                                          c.andMore1,
                                          c.andMoreN,
                                          lang,
                                        )}
                                      </i>
                                    ) : null}
                                  </span>
                                  {said ? <q dir="auto">{said}</q> : null}
                                </button>
                              ) : (
                                <State row={r} tours={tours} lang={lang} />
                              )}
                              <footer>
                                <Btn
                                  look="tint"
                                  onClick={() => onDo(r, 'open')}
                                >
                                  {s === 'ready' ? c.st_ready : c.carryOn}
                                </Btn>
                                {more(r)}
                              </footer>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="rd-quiet">{c.noneWaiting}</p>
                  )}
                </section>
              ) : null}
              {coming.length ? (
                <section aria-labelledby="rd-c">
                  <Head id="rd-c" title={c.coming} lead={c.comingLead} />
                  <ul className="en-coming">
                    {coming.map((r) => (
                      <Coming
                        key={r.id}
                        row={r}
                        lang={lang}
                        face={face(r)}
                        title={title(r)}
                        more={more(r)}
                        onOpen={() => onDo(r, 'open')}
                        on={!phone && r.id === one?.id}
                      />
                    ))}
                  </ul>
                </section>
              ) : null}
              {!q || sentAll.length ? (
                <section aria-labelledby="rd-s">
                  <Head id="rd-s" title={c.gone} lead={c.goneLead}>
                    {sentAll.length > 3 ? (
                      <Tray
                        className="rd-only"
                        label={c.filterBy}
                        value={only}
                        onChange={setOnly}
                        options={[
                          { value: 'all', label: c.everyoneF },
                          ...PORTALS.map((p) => ({
                            value: p,
                            label: <Glyph portal={p} />,
                            name: `${fill('{by} {w}', { by: c.filterBy, w: { trainer: c.f_trainer, workspace_owner: c.f_owner, sales: c.f_sales, client: c.f_client }[p] })}`,
                          })),
                        ]}
                      />
                    ) : null}
                  </Head>
                  {sent.length ? (
                    <ul className="en-sent">
                      {shown.map((r, i) => {
                        const m = monthOf(r.publishAt!, lang);
                        const newMonth =
                          all &&
                          !q &&
                          i > 0 &&
                          m !== monthOf(shown[i - 1]!.publishAt!, lang);
                        return (
                          <Sent
                            key={r.id}
                            row={r}
                            lang={lang}
                            large={i === 0 && !q}
                            month={newMonth ? m : undefined}
                            face={face(r)}
                            title={title(r)}
                            more={more(r)}
                            onOpen={() => onDo(r, 'open')}
                            on={!phone && r.id === one?.id}
                          />
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="rd-quiet">
                      {only === 'all'
                        ? c.noneSent
                        : fill(c.noneFor, {
                            who: {
                              trainer: c.f_trainer,
                              workspace_owner: c.f_owner,
                              sales: c.f_sales,
                              client: c.f_client,
                            }[only],
                          })}
                    </p>
                  )}
                  {sent.length > shown.length ? (
                    <Btn look="soft" onClick={() => setAll(true)}>
                      {fill(c.showAll, { n: sent.length })}
                    </Btn>
                  ) : null}
                </section>
              ) : null}
              {down.length ? (
                <section aria-labelledby="rd-t" className="rd-downs">
                  {q || taken ? (
                    <Head id="rd-t" title={c.downTitle} lead={c.downLead} />
                  ) : null}
                  {q || taken ? (
                    <ul className="en-sent" data-down="">
                      {down.map((r) => (
                        <Sent
                          key={r.id}
                          row={r}
                          lang={lang}
                          face={face(r)}
                          title={title(r)}
                          more={more(r)}
                          onOpen={() => onDo(r, 'open')}
                          on={!phone && r.id === one?.id}
                        />
                      ))}
                    </ul>
                  ) : null}
                  {q ? null : (
                    <Btn
                      look="quiet"
                      aria-expanded={taken}
                      onClick={() => setTaken(!taken)}
                    >
                      {taken
                        ? c.hideTaken
                        : fill(c.showTaken, { n: down.length })}
                    </Btn>
                  )}
                </section>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The words that already stand in the other language, for a line that is missing. */
function sourceOf(r: Row, t: Trouble): string {
  const far = 'lang' in t ? (t.lang === 'ar' ? 'en' : 'ar') : null;
  if (!far) return '';
  if (t.kind === 'title' || t.kind === 'summary') return r[t.kind][far].trim();
  if (t.kind !== 'words' || !t.at.field) return '';
  const at = t.at;
  const list = at.portal ? screensFor(r, at.portal) : r.screens;
  const block = list.flatMap((x) => x.blocks).find((b) => b.id === at.blockId);
  return (block && readText(block, at.field!)?.[far].trim()) ?? '';
}

function Head({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead: string;
  children?: ReactNode;
}) {
  return (
    <div className="rd-sec">
      <div>
        <h2 id={id}>{title}</h2>
        <p>{lead}</p>
      </div>
      {children}
    </div>
  );
}

function Coming({
  row: r,
  lang,
  face,
  title,
  more,
  onOpen,
  on,
}: {
  row: Row;
  lang: Lang;
  face: ReactNode;
  title: ReactNode;
  more: ReactNode;
  onOpen: () => void;
  on: boolean;
}) {
  const c = deskCopy(lang);
  const d = new Date(r.publishAt!);
  const loc = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB';
  const f = (o: Intl.DateTimeFormatOptions, l = loc) =>
    new Intl.DateTimeFormat(l, { timeZone: 'Africa/Cairo', ...o }).format(d);
  const days = Math.max(
    0,
    Math.round((d.getTime() - new Date().getTime()) / 86_400_000),
  );
  return (
    <li data-entry data-lean="" data-on={on || undefined}>
      <time dateTime={r.publishAt!}>
        <span>{f({ weekday: 'long' })}</span>
        <b>{f({ day: 'numeric', month: 'long' })}</b>
        <span>
          {f({ hour: '2-digit', minute: '2-digit' }, 'en-GB')}{' '}
          <i>
            {days > 1
              ? new Intl.RelativeTimeFormat(
                  lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
                ).format(days, 'day')
              : whenText(r.publishAt!, lang).split(/[,،]/)[0]}
          </i>
        </span>
      </time>
      <div className="en-body">
        {title}
        <p className="rd-soft">{howClause(r, lang)}</p>
        <Who portals={r.portals} lang={lang} />
        <footer>
          <Btn look="soft" onClick={onOpen}>
            {c.look}
          </Btn>
          {more}
        </footer>
      </div>
      {face}
    </li>
  );
}

function Sent({
  row: r,
  lang,
  large,
  month,
  face,
  title,
  more,
  onOpen,
  on,
}: {
  row: Row;
  lang: Lang;
  large?: boolean;
  month?: string;
  face: ReactNode;
  title: ReactNode;
  more: ReactNode;
  onOpen: () => void;
  on: boolean;
}) {
  const c = deskCopy(lang);
  const views = r.reach?.views ?? 0;
  const done = r.reach?.completions ?? 0;
  return (
    <>
      {month ? (
        <li className="en-month">
          <h3>{month}</h3>
        </li>
      ) : null}
      <li
        data-entry
        data-lean=""
        data-large={large || undefined}
        data-on={on || undefined}
      >
        {face}
        <div className="en-body">
          <time dateTime={r.publishAt!}>{whenText(r.publishAt!, lang)}</time>
          {title}
          {large && r.summary[lang] ? (
            <p className="rd-soft">{r.summary[lang]}</p>
          ) : null}
          <Who portals={r.portals} lang={lang} />
          {views ? (
            large ? (
              <div className="en-reach">
                <p>
                  <b>{fill(c.ofThem, { done, views })}</b> {c.toTheEnd}
                </p>
                <i
                  aria-hidden
                  style={
                    { '--k': Math.min(1, done / views) } as React.CSSProperties
                  }
                />
              </div>
            ) : (
              <p className="rd-soft">{resultText(r, lang)}</p>
            )
          ) : (
            <p className="rd-soft">{c.noResults}</p>
          )}
        </div>
        <div className="en-do">
          <Btn look="soft" onClick={onOpen}>
            {c.look}
          </Btn>
          {more}
        </div>
      </li>
    </>
  );
}

function Waiting({ label, height }: { label: string; height: number }) {
  const bars = useMemo(() => [0, 1, 2, 3], []);
  return (
    <div
      className="rd-wait"
      role="status"
      aria-label={label}
      style={{ '--h': `${height}px` } as React.CSSProperties}
    >
      {bars.map((i) => (
        <i key={i} />
      ))}
    </div>
  );
}
