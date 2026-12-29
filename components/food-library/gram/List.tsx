'use client';

import { Check, Info, Users } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { valuesAt, type Answer } from '../../../lib/food-library/ask';
import { KIND, NO_KIND } from './kinds';
import { EnergyBar, FoodDrawing } from './Food';
import {
  grams,
  kcal,
  nameOf,
  Num,
  plainNumber,
  unitWord,
  basisWord,
  useWeighed,
} from './parts';
import {
  askOf,
  rowAnswer,
  useFl,
  useLocale,
  useStore,
  useT,
  type Line,
  type State,
} from './store';

export const ROW = 64;
const CHAPTER = 48;
const heightOf = (line: Line) => (line.kind === 'chapter' ? CHAPTER : ROW);
export const rowId = (listId: string, key: string) =>
  `${listId}-${key.replace(/[^\w-]/g, '_')}`;

/** The list answers "how much?" instead of "how many calories?". */
const reachingNow = (s: State) =>
  (s.beside !== null && s.mode !== 'new') ||
  askOf(s).reach !== null ||
  (askOf(s).amount === null && s.measure.kind === 'reach');

/** Only what can be seen is in the page, so ten thousand foods scroll like ten. */
function useSlice(
  lines: Line[],
  scrollerRef: RefObject<HTMLElement | null>,
  wholeRef: RefObject<HTMLElement | null>,
  page: boolean,
) {
  const tops = useMemo(() => {
    const out = new Float64Array(lines.length + 1);
    lines.forEach((line, i) => (out[i + 1] = out[i]! + heightOf(line)));
    return out;
  }, [lines]);
  const count = lines.length;
  const [[from, to], setRange] = useState([0, 24]);
  const read = useCallback(() => {
    const el = wholeRef.current;
    const box = page ? null : scrollerRef.current;
    if (!el) return;
    const top = box
      ? box.scrollTop - el.offsetTop
      : -el.getBoundingClientRect().top;
    const height = box ? box.clientHeight : window.innerHeight;
    const find = (y: number) => {
      let low = 0;
      let high = count;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (tops[middle + 1]! <= y) low = middle + 1;
        else high = middle;
      }
      return low;
    };
    const a = Math.max(0, find(top - 260));
    const b = Math.min(count, find(top + height + 260) + 1);
    setRange((old) => (old[0] === a && old[1] === b ? old : [a, b]));
  }, [count, tops, scrollerRef, wholeRef, page]);
  useLayoutEffect(read, [read]);
  useEffect(() => {
    const target: HTMLElement | Window | null = page
      ? window
      : scrollerRef.current;
    target?.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    return () => {
      target?.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
    };
  }, [read, scrollerRef, page]);
  return { tops, from, to: Math.min(to, count) };
}

export function List({
  id,
  lines,
  current,
  onOpen,
  chosen,
  scrollerRef,
  page,
}: {
  id: string;
  lines: Line[];
  /** The key of the line that is open. */
  current: string | null;
  onOpen: (line: Extract<Line, { kind: 'food' }>) => void;
  /** While comparing: the foods that stand side by side. */
  chosen?: readonly string[] | undefined;
  scrollerRef: RefObject<HTMLElement | null>;
  /** The page itself scrolls (phone). */
  page: boolean;
}) {
  const t = useT();
  const wholeRef = useRef<HTMLUListElement>(null);
  const { tops, from, to } = useSlice(lines, scrollerRef, wholeRef, page);
  const foods = useMemo(
    () => lines.filter((line) => line.kind === 'food').length,
    [lines],
  );
  const order = useMemo(() => {
    let n = 0;
    return lines.map((line) => (line.kind === 'food' ? ++n : 0));
  }, [lines]);

  /* The open one is always in sight, wherever it was opened from. */
  useEffect(() => {
    if (!current) return;
    const at = lines.findIndex((line) => line.key === current);
    if (at < 0 || !wholeRef.current) return;
    if (page) {
      const y = wholeRef.current.getBoundingClientRect().top + tops[at]!;
      if (y < 72 || y + ROW > window.innerHeight - 186)
        window.scrollBy({ top: y - window.innerHeight / 3 });
      return;
    }
    const box = scrollerRef.current;
    if (!box) return;
    const top = tops[at]! + wholeRef.current.offsetTop;
    const room = box.clientHeight;
    if (top - CHAPTER < box.scrollTop)
      box.scrollTop = Math.max(0, top - CHAPTER);
    else if (top + ROW + 16 > box.scrollTop + room)
      box.scrollTop = top + ROW + 16 - room;
    // Only when the choice moves: scrolling the list by hand must not be undone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  return (
    <ul
      ref={wholeRef}
      id={id}
      className="gm-list"
      role="listbox"
      data-page-list=""
      tabIndex={-1}
      aria-label={t('الأكلات', 'Foods')}
      aria-multiselectable={chosen ? true : undefined}
      style={{ height: tops[lines.length] }}
    >
      {lines.slice(from, to).map((line, i) => {
        const place = from + i;
        const style = { transform: `translateY(${tops[place]}px)` };
        if (line.kind === 'chapter')
          return (
            <li
              key={line.key}
              className="gm-chapter"
              role="presentation"
              style={style}
            >
              <span>
                {t(...(line.group === null ? NO_KIND : KIND[line.group]!))}
              </span>
              {line.group !== 'recent' && <Num>{line.count}</Num>}
            </li>
          );
        return (
          <Item
            key={line.key}
            id={rowId(id, line.key)}
            line={line}
            on={
              chosen ? chosen.includes(line.row.food.id) : line.key === current
            }
            at={chosen !== undefined && line.key === current}
            beside={chosen !== undefined}
            style={style}
            place={order[place]!}
            of={foods}
            onOpen={onOpen}
          />
        );
      })}
    </ul>
  );
}

const Item = memo(function Item({
  id,
  line,
  on,
  style,
  place,
  of,
  at,
  beside,
  onOpen,
}: {
  id: string;
  line: Extract<Line, { kind: 'food' }>;
  on: boolean;
  style: { transform: string };
  place: number;
  of: number;
  /** The arrows point at it. */
  at: boolean;
  beside: boolean;
  onOpen: (line: Extract<Line, { kind: 'food' }>) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const { food, more, near } = line.row;
  const weighed = useWeighed(food);
  // A row wakes up only when its own answer changes, not with every press on the page.
  const said = useFl(
    useCallback(
      (s: State) => {
        const now = rowAnswer(s, food, askOf(s));
        return `${reachingNow(s) ? 1 : 0}${now.ok ? `${now.basis}:${now.quantity.value}:${now.quantity.unit.kind === 'basis' ? '' : now.quantity.unit.unitKey}` : now.why}`;
      },
      [food],
    ),
  );
  const answer: Answer = useMemo(
    () => rowAnswer(store.get(), food, askOf(store.get())),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `said` stands for the whole answer
    [said, food, store],
  );
  const reaching = said[0] === '1';
  const { protein, carbs, fat } = food.per100;
  const macros = { protein, carbs, fat };
  const name = nameOf(food.names, locale);
  const unit = answer.ok ? unitWord(food, answer.quantity, locale) : '';
  const inServing = answer.ok && answer.quantity.unit.kind === 'serving';
  const says = answer.ok
    ? null
    : answer.why === 'unit'
      ? t('مالهاش الوحدة دي', 'No such unit')
      : answer.why === 'far'
        ? food.basis === 'ml'
          ? t('أكتر من 3 لتر', 'Over 3 litres')
          : t('أكتر من 3 كيلو', 'Over 3 kg')
        : t('مفيهاش', 'Has none');
  return (
    <li
      id={id}
      role="option"
      aria-selected={on}
      aria-setsize={of}
      aria-posinset={place}
      className="gm-row"
      data-on={on ? '' : undefined}
      data-at={at ? '' : undefined}
      data-off={answer.ok ? undefined : ''}
      style={style}
      onClick={() => onOpen(line)}
    >
      <FoodDrawing food={food} />
      <span className="gm-row-main">
        <span className="gm-row-name">
          <bdi>{name}</bdi>
          {beside && on && (
            <Check
              className="gm-row-check"
              size={16}
              strokeWidth={2.5}
              aria-hidden
            />
          )}
          {food.ours && (
            <Users
              className="gm-row-ours"
              size={15}
              strokeWidth={2.1}
              aria-label={t('من الجيم ده', 'From this gym')}
              role="img"
            />
          )}
          {food.trust === 'estimated' && !food.team && (
            <Info
              size={14}
              strokeWidth={2}
              aria-label={t('قيم تقديرية', 'Estimated values')}
              role="img"
            />
          )}
        </span>
        <span className="gm-row-sub">
          {!answer.ok ? (
            <span>
              {says}
              {weighed && <b> {weighed}</b>}
            </span>
          ) : reaching ? (
            <span>
              <EnergyBar {...macros} />
              <Num>{kcal(valuesAt(food, answer.basis).kcal)}</Num>{' '}
              {t('سعر', 'kcal')}
              {inServing && (
                <>
                  {t('، ', ', ')}
                  <Num>{plainNumber(String(answer.basis))}</Num>{' '}
                  {basisWord(food, locale)}
                </>
              )}
            </span>
          ) : (
            <>
              {inServing && (
                <span className="gm-row-serving">
                  <Num>{plainNumber(answer.quantity.value)}</Num> {unit}
                </span>
              )}
              <span className="gm-weld">
                <Num>{plainNumber(String(answer.basis))}</Num>{' '}
                {basisWord(food, locale)}
                {weighed && <b> {weighed}</b>}
              </span>
            </>
          )}
          {near && (
            <span className="gm-quiet gm-near">{t('الأقرب', 'closest')}</span>
          )}
          {more ? (
            <span className="gm-quiet">
              {t('و', 'and')} <Num>{more}</Num>{' '}
              {t('طعم تاني', more === 1 ? 'more flavour' : 'more flavours')}
            </span>
          ) : null}
          {food.team && (
            <span className="gm-quiet">
              {t('لسه متراجعتش', 'not checked yet')}
            </span>
          )}
        </span>
      </span>
      {answer.ok &&
        (reaching ? (
          <span className="gm-row-value">
            <Num>{plainNumber(answer.quantity.value)}</Num>
            <small>{unit}</small>
            {weighed && <b>{weighed}</b>}
          </span>
        ) : (
          <span className="gm-row-value">
            <Num>{kcal(valuesAt(food, answer.basis).kcal)}</Num>
            <small>{t('سعر', 'kcal')}</small>
            <EnergyBar {...macros} />
          </span>
        ))}
      <span className="gm-sr">
        {answer.ok &&
          `${kcal(valuesAt(food, answer.basis).kcal)} ${t('سعر', 'kcal')}، ${grams(valuesAt(food, answer.basis).protein)} ${t('جم بروتين', 'g protein')}`}
      </span>
    </li>
  );
});
