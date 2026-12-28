'use client';

/*
 * What the client wrote, to be read. The answer is what is large; the question is its caption. Answers are kept
 * together by what they are about, not by where the form asked them, and each kind is written the way it is easiest to
 * take in: a number as a number, a choice as a word, foods as foods, a story as a story. Every answer is here.
 */
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  CornerDownLeft,
  Dumbbell,
  FileText,
  HeartPulse,
  Pill,
  Ruler,
  Search,
  ShieldCheck,
  Sunrise,
  Target,
  TriangleAlert,
  UserRound,
  Utensils,
  X,
  Bandage,
  type LucideIcon,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ClientNutritionProfile } from '../../../../lib/nutrition-lab/types';
import {
  findWords,
  hasWords,
  searchWords,
} from '../../../../lib/nutrition-lab/find-in';
import { readLabSubmission } from '../../../client-record/submission-actions';
import {
  captionOf,
  itemOf,
  partOf,
  type Item,
  type PartId,
} from './answer-items';
import { ageOf } from './calc';
import {
  ago,
  Budget,
  clientWeight,
  Dots,
  type Submission,
} from './client-words';
import { reduced } from './motion';
import { Scroll } from './Scroll';
import { useLab, useLabStore, useT, type Lab } from './store';
import { Menu, Tip, useArrival } from './ui';

type Got = Record<string, unknown>;

/* ---- What each question is about --------------------------------------------------------------------- */

export const PARTS: {
  id: PartId;
  icon: LucideIcon;
  ar: string;
  en: string;
  /** On the narrow bar. */
  tab?: string;
}[] = [
  {
    id: 'personal',
    icon: UserRound,
    ar: 'شخصي',
    en: 'Personal',
  },
  {
    id: 'body',
    icon: Ruler,
    ar: 'القياسات',
    en: 'Measurements',
    tab: 'Measures',
  },
  {
    id: 'goals',
    icon: Target,
    ar: 'الأهداف',
    en: 'Goals',
  },
  {
    id: 'health',
    icon: HeartPulse,
    ar: 'الصحة',
    en: 'Health',
  },
  {
    id: 'training',
    icon: Dumbbell,
    ar: 'التمرين',
    en: 'Training',
  },
  {
    id: 'life',
    icon: Sunrise,
    ar: 'يومه',
    en: 'Lifestyle',
  },
  { id: 'food', icon: Utensils, ar: 'التغذية', en: 'Nutrition' },
  { id: 'more', icon: FileText, ar: 'غير كده', en: 'More' },
];
/* The order they are read in. */
const ORDER: PartId[] = [
  'personal',
  'body',
  'goals',
  'health',
  'training',
  'food',
  'life',
  'more',
];
/** The parts this form asks about, known before a single answer is read. */
export const partsIn = (form: Submission | undefined) => {
  const has = new Set(form?.questions.map((question) => partOf(question.id)));
  const list = ORDER.filter((id) => has.has(id)).map((id) =>
    PARTS.find((part) => part.id === id)!,
  );
  /* A form of the coach's own has questions the lab does not know. Alone they are simply its questions. */
  return list.length === 1 && list[0]!.id === 'more'
    ? [{ ...list[0]!, ar: 'الأسئلة', en: 'Questions' }]
    : list;
};

/* ---- What each answer looks like --------------------------------------------------------------------- */

const CHECKS: Record<string, LucideIcon> = {
  N04: TriangleAlert,
  B03: HeartPulse,
  N05: Pill,
  T02: Bandage,
};

/** Beside some answers, the same thing as a drawing. */
function Drawn({ item, raw }: { item: Item; raw: unknown }) {
  if (item.id === 'T03' && item.kind === 'number')
    return <Dots n={Number(item.n)} of={7} />;
  if (item.id === 'N07.meal_count' && item.kind === 'number')
    return <Dots n={Number(item.n)} of={Math.max(6, Number(item.n))} />;
  if (item.id === 'N08' && /^(low|medium|high)$/.test(String(raw)))
    return <Budget level={raw as 'low' | 'medium' | 'high'} />;
  return null;
}

/* ---- Reading it --------------------------------------------------------------------------------------- */

/** Every view of a form is recorded, so within one visit each form is read once. */
const kept = new WeakMap<Lab, Map<string, Got>>();

function useAnswers(showing: string) {
  const lab = useLabStore();
  const { workspaceId } = lab.get().init;
  const store =
    kept.get(lab) ?? kept.set(lab, new Map<string, Got>()).get(lab)!;
  const [, turn] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!showing || store.has(showing)) return;
    let live = true;
    void readLabSubmission({ workspaceId, assignmentId: showing })
      .then((result) => {
        if (result.status === 'ok') store.set(showing, result.answers);
        if (!live) return;
        if (result.status === 'ok') turn((n) => n + 1);
        else setFailed(showing);
      })
      .catch(() => live && setFailed(showing));
    return () => {
      live = false;
    };
  }, [showing, store, workspaceId, tries]);
  return {
    answers: store.get(showing),
    failed: failed === showing,
    again: () => {
      setFailed(null);
      setTries((n) => n + 1);
    },
  };
}

function Marked({ text, find }: { text: string; find: string[] }) {
  const spots = find.length ? findWords(text, find) : [];
  if (!spots.length) return <bdi>{text}</bdi>;
  return (
    <bdi>
      {spots.map(([from, to], i) => (
        <Fragment key={from}>
          {text.slice(i ? spots[i - 1]![1] : 0, from)}
          <mark>{text.slice(from, to)}</mark>
        </Fragment>
      ))}
      {text.slice(spots.at(-1)![1])}
    </bdi>
  );
}

/** A story is read from its first lines, and all of it in one press. While a word is looked for in it, all of it shows. */
function Story({
  children,
  long,
  whole = false,
}: {
  children: ReactNode;
  long: boolean;
  whole?: boolean;
}) {
  const t = useT();
  const [asked, setAll] = useState(false);
  const all = asked || whole;
  const node = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(long);
  useLayoutEffect(() => {
    if (node.current && !all)
      setCut(node.current.scrollHeight > node.current.clientHeight + 4);
  }, [all, children]);
  const press = () => {
    const from = node.current?.offsetHeight ?? 0;
    setAll(!all);
    if (reduced()) return;
    requestAnimationFrame(() => {
      const to = node.current?.offsetHeight ?? 0;
      node.current?.animate(
        [{ blockSize: `${from}px` }, { blockSize: `${to}px` }],
        { duration: 360, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
      );
    });
  };
  return (
    <>
      <p ref={node} className="nx-story" data-all={all || undefined}>
        {children}
      </p>
      {(cut || all) && !whole && (
        <button type="button" className="nx-link" onClick={press}>
          {all ? t('أقل', 'Less') : t('كمّل', 'Read on')}
        </button>
      )}
    </>
  );
}

function Answer({
  item,
  raw,
  now,
  find,
  here = false,
  alias = '',
  onPlace,
}: {
  item: Item;
  raw: unknown;
  now: number | null;
  /** The words that are looked for. */
  find: string[];
  /** The result the coach stands on. */
  here?: boolean;
  /** What the question is called in the other language. It is found by that name too. */
  alias?: string;
  /** Leaves the results for the answer's own place in the form. */
  onPlace?: () => void;
}) {
  const t = useT();
  const Icon = CHECKS[item.id];
  const drawn = <Drawn item={item} raw={raw} />;
  const wide =
    item.kind === 'text' ||
    item.kind === 'tags' ||
    item.kind === 'scale' ||
    (item.kind === 'word' && item.text.length > 20) ||
    (item.kind === 'check' && (Boolean(Icon) || item.more.length > 20));
  /* A result always shows why it is one: when the word is not in the short name or the answer, the question says it whole. */
  const why =
    find.length > 0 &&
    item.name !== null &&
    ![item.name, item.text].some((text) => findWords(text, find).length);
  const whole =
    why && !findWords(item.asked, find).length && alias
      ? `${item.name} (${alias})`
      : item.asked;
  const caption =
    item.name && !why ? (
      <Tip side="top" title={t('السؤال', 'The question')} label={item.asked}>
        <span tabIndex={-1}>
          <Marked text={item.name} find={find} />
        </span>
      </Tip>
    ) : (
      <Marked text={why ? whole : item.asked} find={find} />
    );
  return (
    <div
      data-item={item.id}
      data-here={here || undefined}
      data-kind={item.kind}
      data-wide={wide || find.length > 0 || undefined}
      data-yes={(item.kind === 'check' && item.yes) || undefined}
      data-marked={Icon ? '' : undefined}
    >
      <dt>
        {Icon && <Icon size={17} strokeWidth={2.1} aria-hidden />}
        {caption}
        {onPlace && (
          <button
            type="button"
            className="nx-inplace"
            aria-label={t(
              `شوف «${item.name ?? item.asked}» في مكانها`,
              `Show “${item.name ?? item.asked}” in its place`,
            )}
            title={t('شوفها في مكانها', 'Show it in its place')}
            onClick={onPlace}
          >
            <CornerDownLeft size={14} className="nx-mirror" aria-hidden />
          </button>
        )}
      </dt>
      <dd>
        {item.kind === 'number' ? (
          <>
            <strong>
              <bdi dir="ltr">
                {item.id === 'N12' && '≈'}
                {item.n}
                {item.unit === '%' && '%'}
              </bdi>
            </strong>
            {item.unit && item.unit !== '%' && <small>{item.unit}</small>}
            {drawn}
          </>
        ) : item.kind === 'scale' ? (
          <>
            <strong>
              <bdi dir="ltr">{item.n}</bdi>
            </strong>
            <small>{t('من 10', 'of 10')}</small>
            <Dots n={item.n} of={10} />
          </>
        ) : item.kind === 'tags' ? (
          <ul className="nx-tags" data-kind={item.tone}>
            {item.list.map((one, i) => (
              <li key={`${i}${one}`}>
                <bdi>
                  <Marked text={one} find={find} />
                </bdi>
              </li>
            ))}
          </ul>
        ) : item.kind === 'text' ? (
          <Story long={item.text.length > 220} whole={find.length > 0}>
            <Marked text={item.text} find={find} />
          </Story>
        ) : item.kind === 'check' ? (
          item.more.length > 110 ? (
            <Story long={item.more.length > 220} whole={find.length > 0}>
              <Marked text={item.more} find={find} />
            </Story>
          ) : item.more ? (
            <b>
              <Marked text={item.more} find={find} />
            </b>
          ) : (
            <b data-no={!item.yes || undefined}>
              <Marked text={item.text} find={find} />
            </b>
          )
        ) : (
          <>
            <b>
              <Marked text={item.text} find={find} />
            </b>
            {drawn}
          </>
        )}
        {now !== null && (
          <em>
            {t('الحاسبة على', 'The calculator uses')} <bdi dir="ltr">{now}</bdi>
          </em>
        )}
      </dd>
    </div>
  );
}

export function Reader({ onBack }: { onBack: () => void }) {
  const lab = useLabStore();
  const t = useT();
  const { locale, submissions = [] } = lab.get().init;
  const profile = useLab((s) => s.profile);
  const wanted = useLab((s) => s.reading?.part ?? null);
  const [showing, setShowing] = useState(
    () => profile?.assignmentId ?? submissions[0]?.id ?? '',
  );
  const form =
    submissions.find((entry) => entry.id === showing) ?? submissions[0];
  const { answers, failed, again } = useAnswers(form?.id ?? '');
  const parts = useMemo(() => partsIn(form), [form]);
  const [at, setAt] = useState<PartId>(
    () =>
      parts.find((part) => part.id === wanted)?.id ??
      parts[0]?.id ??
      'personal',
  );
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const find = useMemo(() => searchWords(query), [query]);
  const [turn, setTurn] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const title = useArrival<HTMLHeadingElement>();
  const glass = useRef<HTMLButtonElement>(null);
  /** Where the coach was reading before the search. */
  const before = useRef(0);
  const scroll = useRef<HTMLDivElement>(null);
  /* While the page goes to a part by itself, what it passes on the way is not where the reader is. */
  const going = useRef(0);

  const move = useCallback((part: PartId, now = false) => {
    const box = scroll.current;
    const node = box?.querySelector<HTMLElement>(`[data-part='${part}']`);
    if (!box || !node) return;
    going.current = performance.now() + (now ? 60 : 700);
    box.scrollTo({
      top: node.offsetTop - 10,
      behavior: now || reduced() ? 'auto' : 'smooth',
    });
  }, []);
  const go = (part: PartId) => {
    setAt(part);
    move(part);
  };
  /* Opened on a part: it is there at once when the answers are. */
  const ready = Boolean(answers);
  const [asked, setAsked] = useState(wanted);
  if (asked !== wanted) {
    setAsked(wanted);
    if (wanted) setAt(wanted as PartId);
  }
  useLayoutEffect(() => {
    if (ready && wanted) move(wanted as PartId, true);
  }, [ready, wanted, move]);

  const spy = () => {
    const box = scroll.current;
    if (!box || performance.now() < going.current) return;
    const all = [...box.querySelectorAll<HTMLElement>('[data-part]')];
    const end = box.scrollTop + box.clientHeight > box.scrollHeight - 6;
    const here = end
      ? all.at(-1)
      : all.findLast((node) => node.offsetTop <= box.scrollTop + 48);
    const id = (here ?? all[0])?.dataset.part as PartId | undefined;
    if (id && id !== at) setAt(id);
  };

  /* The form is kept as it was answered. Where the lab now counts with a newer number, the answer says so. */
  const newer = (item: Item) => {
    const now =
      item.id === 'B02'
        ? ageOf(profile ?? null)
        : item.id === 'B04' && profile
          ? (clientWeight(profile as ClientNutritionProfile)?.kg ?? null)
          : null;
    return now !== null && now !== parseFloat(item.text) ? now : null;
  };
  const items = useMemo(
    () =>
      form && answers
        ? form.questions.flatMap((question) => {
            const item = itemOf(question, answers[question.id], t);
            return item ? [item] : [];
          })
        : [],
    [form, answers, t],
  );
  /* A question is found by its name in either language, whichever the page is in. */
  const names = useMemo(
    () =>
      new Map(
        form?.questions.map((question) => [
          question.id,
          /* Turned round, the same names give the other language's. */
          captionOf(question, (ar, en) => (locale === 'ar' ? en : ar)),
        ]),
      ),
    [form, locale],
  );
  const shown = parts
    .map((part) => ({
      ...part,
      items: items.filter(
        (item) =>
          partOf(item.id) === part.id &&
          (!find.length ||
            hasWords(
              [
                item.name ?? '',
                names.get(item.id) ?? '',
                item.asked,
                item.text,
              ],
              find,
            )),
      ),
    }))
    .filter((part) => part.items.length);
  const hits = find.length
    ? shown.flatMap((part) => part.items.map((item) => item.id))
    : [];
  const on = hits.length ? hits[Math.min(turn, hits.length - 1)]! : null;
  const step = (by: number) => {
    if (!hits.length) return;
    const now = Math.min(turn, hits.length - 1);
    setTurn((now + by + hits.length) % hits.length);
  };
  useLayoutEffect(() => {
    if (finding) field.current?.focus({ preventScroll: true });
  }, [finding]);
  /* The result the coach stands on is always in sight. */
  useLayoutEffect(() => {
    const box = scroll.current;
    if (!on || !box) return;
    const node = box.querySelector<HTMLElement>(`[data-item='${on}']`);
    if (!node) return;
    const top = node.offsetTop - box.scrollTop;
    if (top < 34 || top + node.offsetHeight > box.clientHeight - 24)
      box.scrollTo({
        top: node.offsetTop - box.clientHeight / 3,
        behavior: reduced() ? 'auto' : 'smooth',
      });
  }, [on, query]);
  const alarm = items.some(
    (item) => item.kind === 'check' && item.yes && CHECKS[item.id],
  );
  /* Said only when every health question was asked, answered, and answered with "no". Silence is not a "no". */
  const well =
    Boolean(form) &&
    ['N04', 'B03', 'N05'].every((id) =>
      items.some(
        (item) => item.id === id && item.kind === 'check' && !item.yes,
      ),
    ) &&
    form!.questions
      .filter((question) => partOf(question.id) === 'health')
      .every((question) =>
        items.some(
          (item) =>
            item.id === question.id && item.kind === 'check' && !item.yes,
        ),
      );
  const missing = form ? form.questions.length - items.length : 0;
  const startFinding = () => {
    before.current = scroll.current?.scrollTop ?? 0;
    setTurn(0);
    setFinding(true);
  };
  /** Back to the form as it was being read, or at the answer that was asked for. */
  const stopFinding = (id: string | null = null) => {
    setFinding(false);
    setQuery('');
    requestAnimationFrame(() => {
      const box = scroll.current;
      if (!box) return;
      const node = id
        ? box.querySelector<HTMLElement>(`[data-item='${id}']`)
        : null;
      going.current = performance.now() + 80;
      box.scrollTop = node
        ? node.offsetTop - box.clientHeight / 3
        : before.current;
      if (!node) {
        glass.current?.focus({ preventScroll: true });
        return;
      }
      setAt(partOf(id!));
      node.tabIndex = -1;
      node.focus({ preventScroll: true });
      node.animate(
        [
          {
            backgroundColor: 'color-mix(in srgb, var(--blue) 20%, transparent)',
          },
          { backgroundColor: 'transparent' },
        ],
        { duration: 1500, easing: 'ease-out' },
      );
    });
  };
  if (!form) return null;
  return (
    <section
      className="nx-reader"
      aria-label={t('إجابات الاستمارة', 'Form answers')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.stopPropagation();
        /* One step at a time: the words, then the search, then the answers. */
        if (finding && query) {
          setQuery('');
          setTurn(0);
          field.current?.focus({ preventScroll: true });
        } else if (finding) stopFinding();
        else onBack();
      }}
    >
      <header>
        <button
          type="button"
          className="nx-icon"
          aria-label={t('ارجع للعميل', 'Back to the client')}
          onClick={onBack}
        >
          <ChevronLeft size={18} className="nx-mirror" aria-hidden />
        </button>
        <h3 ref={title} tabIndex={-1}>
          {t('الإجابات', 'Answers')}
        </h3>
        {submissions.length > 1 ? (
          <Menu
            align="end"
            label={t('الاستمارات', 'Forms')}
            items={submissions.map((entry) => ({
              id: entry.id,
              label: <bdi>{entry.title}</bdi>,
              hint: ago(entry.submittedAt, t, locale),
              checked: entry.id === form.id,
              run: () => {
                setShowing(entry.id);
                setTurn(0);
              },
            }))}
            trigger={
              <button type="button" className="nx-formpick">
                <bdi>{form.title}</bdi>
                <small>{ago(form.submittedAt, t, locale)}</small>
                <ChevronDown size={14} aria-hidden />
              </button>
            }
          />
        ) : (
          <p className="nx-formpick">
            <bdi>{form.title}</bdi>
            <small>{ago(form.submittedAt, t, locale)}</small>
          </p>
        )}
        <button
          ref={glass}
          type="button"
          className="nx-icon nx-glass"
          aria-expanded={finding}
          aria-label={
            finding
              ? t('اقفل البحث', 'Close search')
              : t('دوّر في الإجابات', 'Search the answers')
          }
          onClick={() => (finding ? stopFinding() : startFinding())}
        >
          {finding ? <X size={17} /> : <Search size={17} />}
          {!finding && <span aria-hidden>{t('دوّر', 'Search')}</span>}
        </button>
      </header>
      {finding ? (
        <div className="nx-field-search" role="search">
          <Search size={15} aria-hidden />
          <input
            ref={field}
            type="text"
            dir="auto"
            enterKeyHint="search"
            autoComplete="off"
            value={query}
            placeholder={t(
              'كلمة من السؤال أو الإجابة',
              'A word from a question or an answer',
            )}
            aria-label={t('دوّر في الإجابات', 'Search the answers')}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setTurn(0);
            }}
            onKeyDown={(event) => {
              const by =
                event.key === 'Enter'
                  ? event.shiftKey
                    ? -1
                    : 1
                  : event.key === 'ArrowDown'
                    ? 1
                    : event.key === 'ArrowUp'
                      ? -1
                      : 0;
              if (!by || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.stopPropagation();
              step(by);
            }}
          />
          {query && (
            <>
              <output aria-live="polite">
                {hits.length ? (
                  <bdi dir="ltr">
                    {Math.min(turn, hits.length - 1) + 1}/{hits.length}
                  </bdi>
                ) : (
                  find.length > 0 && t('مفيش', 'None')
                )}
                <span className="sr-only">
                  {hits.length > 0 && t('نتيجة', 'results')}
                </span>
              </output>
              <span className="nx-steps">
                <button
                  type="button"
                  className="nx-icon"
                  disabled={hits.length < 2}
                  aria-label={t('النتيجة اللي قبلها', 'Previous result')}
                  onClick={() => step(-1)}
                >
                  <ChevronUp size={16} />
                </button>
                <button
                  type="button"
                  className="nx-icon"
                  disabled={hits.length < 2}
                  aria-label={t('النتيجة اللي بعدها', 'Next result')}
                  onClick={() => step(1)}
                >
                  <ChevronDown size={16} />
                </button>
              </span>
              <button
                type="button"
                className="nx-link"
                onClick={() => {
                  setQuery('');
                  setTurn(0);
                  field.current?.focus({ preventScroll: true });
                }}
              >
                {t('امسح', 'Clear')}
              </button>
            </>
          )}
        </div>
      ) : (
        <div
          className="nx-parts"
          role="tablist"
          aria-label={t('أقسام الإجابات', 'Parts of the answers')}
          onKeyDown={(event) => {
            const by =
              event.key === 'ArrowRight' || event.key === 'ArrowUp'
                ? -1
                : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
                  ? 1
                  : 0;
            if (!by) return;
            event.preventDefault();
            event.stopPropagation();
            const turn =
              locale === 'ar' || /Up|Down/.test(event.key) ? by : -by;
            const i = parts.findIndex((part) => part.id === at);
            go(parts[(i + turn + parts.length) % parts.length]!.id);
            const box = event.currentTarget;
            requestAnimationFrame(() =>
              box.querySelector<HTMLElement>('[data-on]')?.focus(),
            );
          }}
        >
          {parts.map((part) => (
            <button
              key={part.id}
              type="button"
              role="tab"
              aria-selected={at === part.id}
              aria-label={t(part.ar, part.en)}
              title={at === part.id ? undefined : t(part.ar, part.en)}
              tabIndex={at === part.id ? 0 : -1}
              data-on={at === part.id || undefined}
              data-alarm={(part.id === 'health' && alarm) || undefined}
              onClick={() => go(part.id)}
            >
              <part.icon size={17} strokeWidth={2.1} aria-hidden />
              <span>
                <span>{t(part.ar, part.tab ?? part.en)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <Scroll
        className="nx-pages"
        innerRef={scroll}
        label={t('الإجابات', 'Answers')}
        onScroll={spy}
      >
        {failed ? (
          <p className="nx-quiet" role="alert">
            {t('الاستمارة ما فتحتش.', 'The form did not open.')}{' '}
            <button type="button" className="nx-link" onClick={again}>
              {t('جرّب تاني', 'Try again')}
            </button>
          </p>
        ) : !answers ? (
          <div className="nx-pages-wait" aria-busy="true">
            <i /> <i /> <i /> <i /> <i />
          </div>
        ) : (
          <>
            {shown.map((part) => (
              <section key={part.id} data-part={part.id}>
                <h4>
                  <part.icon size={18} strokeWidth={2.1} aria-hidden />
                  {t(part.ar, part.en)}
                  {part.id === 'health' && well && !find.length && (
                    <small>
                      <ShieldCheck size={15} aria-hidden />
                      {t('كلها لأ', 'All answered no')}
                    </small>
                  )}
                </h4>
                <dl>
                  {part.items.map((item) => (
                    <Answer
                      key={item.id}
                      item={item}
                      raw={answers[item.id]}
                      now={newer(item)}
                      find={find}
                      here={item.id === on}
                      alias={names.get(item.id)}
                      onPlace={
                        find.length ? () => stopFinding(item.id) : undefined
                      }
                    />
                  ))}
                </dl>
              </section>
            ))}
            {!shown.length && (
              <p className="nx-quiet">
                {find.length
                  ? t(
                      `مفيش سؤال ولا إجابة فيها «${query.trim()}».`,
                      `No question or answer has “${query.trim()}”.`,
                    )
                  : t('الاستمارة وصلت فاضية.', 'The form came back empty.')}
              </p>
            )}
            {missing > 0 && !find.length && shown.length > 0 && (
              <p className="nx-quiet nx-unsaid">
                {t(
                  missing === 1
                    ? 'سؤال واحد من غير إجابة'
                    : missing === 2
                      ? 'سؤالين من غير إجابة'
                      : missing <= 10
                        ? `${missing} أسئلة من غير إجابة`
                        : `${missing} سؤال من غير إجابة`,
                  `${missing} left unanswered`,
                )}
              </p>
            )}
          </>
        )}
      </Scroll>
    </section>
  );
}
