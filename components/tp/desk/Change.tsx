'use client';
/** Choosing another main food for one place in the plan. On one side the library, on the other exactly what the client will
 *  see: the new food first, the old one after it, and by name whatever no longer has room. Nothing is saved before the
 *  last press, and that press only writes the draft. */
import {
  Check,
  CircleAlert,
  Minus,
  Plus,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  suggestFoods,
  mainCriterion,
} from '../../../lib/nutrition-lab/equivalents';
import { basisAmount } from '../../../lib/nutrition-lab/foods';
import {
  buildSearchIndex,
  searchFoods,
} from '../../../lib/nutrition-lab/search';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import { Compare } from './Compare';
import { changeMain, type Next, type Place, type Slot } from './order';
import { amountOf, portionOf, sameJobAs } from './portion';
import { useSay, type Say } from './say';
import type { Pick } from './port';
import { css, EASE, still } from './ui';

const MAIN = 88,
  ROW = 52,
  LABEL = 40;
type Seat = { key: string; slot: Slot; at: 'main' | number | 'out' | 'off' };

/** Where everybody sits. The food that rises keeps its own key, so it is seen rising. */
function seats(now: Place, next: Next | null): Seat[] {
  if (!next)
    return [now.main, ...now.options].map((slot, i) => ({
      key: slot.id,
      slot,
      at: i ? i - 1 : 'main',
    }));
  const risen = now.options.find((o) => o.food.id === next.main.food.id);
  const out: Seat[] = [
    {
      key: risen?.id ?? `new-${next.main.food.id}`,
      slot: next.main,
      at: 'main',
    },
  ];
  for (const slot of [now.main, ...now.options]) {
    if (slot === risen) continue;
    const i = next.options.indexOf(slot);
    out.push({
      key: slot.id,
      slot,
      at: i >= 0 ? i : slot === next.out ? 'out' : 'off',
    });
  }
  /* The order on the page stays the order of the plan, so a row that moves is the same element and can turn round. */
  const place = (k: string) => now.options.findIndex((o) => o.id === k);
  return out.sort((a, b) => place(a.key) - place(b.key));
}

/** What the client sees, in order. Also without any movement: numbers, names and the heading of who leaves say it all. */
export function Order({
  now,
  next,
  name,
  s,
  from,
  noValues,
  setQ,
  toggle,
  busy,
}: {
  now: Place;
  next: Next | null;
  name: string;
  s: Say;
  /** Where the chosen food was pressed. */
  from?: DOMRect | null;
  noValues?: boolean;
  setQ?: (q: NutritionQuantity) => void;
  /** Keep the old food among the options, or not. */
  toggle?: () => void;
  busy?: boolean;
}) {
  const { t, say } = s,
    all = seats(now, next),
    count = (next ?? now).options.length,
    leaving = all.filter((x) => x.at === 'out' || x.at === 'off'),
    list = useRef<HTMLUListElement>(null),
    /* A long name takes a second line, on a phone also a third: every place is as high as what stands in it. */
    [high, setHigh] = useState<Record<string, number>>({}),
    first = next?.main.food.id ?? null,
    came = useRef(first);
  useLayoutEffect(() => {
    if (came.current === first) return;
    came.current = first;
    const el = list.current?.querySelector<HTMLElement>('[data-at="main"] b');
    if (!from || !first || !el || still()) return;
    const to = el.getBoundingClientRect(),
      rtl = getComputedStyle(el).direction === 'rtl',
      x = rtl ? from.right - to.right : from.left - to.left;
    el.animate(
      [
        { transform: `translate(${x}px, ${from.top - to.top}px)` },
        { transform: 'none' },
      ],
      { duration: 420, easing: EASE },
    );
  }, [first, from]);
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const see = () => {
      const now: Record<string, number> = {};
      for (const li of box.querySelectorAll<HTMLElement>('[data-seat]'))
        now[li.dataset.seat!] = li.offsetHeight;
      setHigh((was) =>
        Object.keys(now).length === Object.keys(was).length &&
        Object.entries(now).every(([k, v]) => was[k] === v)
          ? was
          : now,
      );
    };
    const eye = new ResizeObserver(see);
    for (const li of box.querySelectorAll('[data-seat]')) eye.observe(li);
    see();
    return () => eye.disconnect();
  }, [first, count, leaving.length]);
  const tall = (x: Seat | undefined) =>
      x?.at === 'main'
        ? Math.max(MAIN, (high[x.key] ?? 0) + 12)
        : Math.max(ROW, (high[x?.key ?? ''] ?? 0) + 4),
    sum = (xs: Seat[]) => xs.reduce((n, x) => n + tall(x), 0),
    options = all
      .filter((x) => typeof x.at === 'number')
      .sort((a, b) => Number(a.at) - Number(b.at)),
    top = tall(all.find((x) => x.at === 'main')),
    foot = top + sum(options);
  const y = (at: Seat['at'], i: number) =>
    at === 'main'
      ? 0
      : typeof at === 'number'
        ? top + sum(options.slice(0, at))
        : foot + LABEL + sum(leaving.slice(0, i));
  return (
    <div className="tdk-order">
      <h3>
        {next
          ? t(
              `اللي هيظهر عند ${name} بعد النشر`,
              `What ${name} will see once published`,
            )
          : t(`اللي في خطة ${name} دلوقتي`, `In ${name}’s plan now`)}
      </h3>
      <ol className="tdk-sr">
        {[(next ?? now).main, ...(next ?? now).options].map((x) => (
          <li key={x.id + x.food.id}>
            {say(x.food.names)}, {say(amountOf(x.food, x.q))}
          </li>
        ))}
      </ol>
      <ul
        ref={list}
        style={{
          blockSize: foot + (leaving.length ? LABEL + sum(leaving) : 0),
        }}
      >
        {all.map(({ key, slot, at }) => {
          const main = at === 'main',
            old = slot === now.main && !!next,
            p = portionOf(slot, noValues);
          return (
            <li
              key={key}
              data-seat={key}
              data-at={typeof at === 'number' ? 'option' : at}
              data-new={(main && !!next) || undefined}
              style={css({
                translate: `0 ${y(
                  at,
                  leaving.findIndex((l) => l.key === key),
                )}px`,
              })}
            >
              <i aria-hidden>{typeof at === 'number' ? at + 1 : ''}</i>
              <span>
                <b>{say(slot.food.names)}</b>
                {!(main && next && setQ) && (
                  <small>
                    {say(p.amount)}
                    {p.kcal !== null && (
                      <>
                        {' · '}
                        {p.kcal} {t('سعر', 'kcal')}
                      </>
                    )}
                  </small>
                )}
              </span>
              {main && next && setQ && (
                <Amount food={slot.food} q={slot.q} set={setQ} s={s} />
              )}
              {old && toggle && !main && (
                <button
                  type="button"
                  className="tdk-btn tdk-quiet"
                  aria-label={
                    at === 'off'
                      ? t(
                          `رجّع ${say(slot.food.names)} للبدايل`,
                          `Keep ${say(slot.food.names)} as an option`,
                        )
                      : t(
                          `شيل ${say(slot.food.names)} من البدايل`,
                          `Leave ${say(slot.food.names)} out of the options`,
                        )
                  }
                  aria-disabled={busy || undefined}
                  onClick={() => busy || toggle()}
                >
                  {at === 'off'
                    ? t('رجّعه', 'Keep it')
                    : t('شيله من البدايل', 'Leave it out')}
                </button>
              )}
            </li>
          );
        })}
        <li
          className="tdk-leaves"
          data-on={leaving.length > 0 || undefined}
          style={css({ translate: `0 ${foot}px` })}
          aria-hidden
        >
          {t('مش هيبقى في الخطة', 'No longer in the plan')}
        </li>
      </ul>
    </div>
  );
}
function Amount({
  food,
  q,
  set,
  s: { t, ar },
}: {
  food: LabFood;
  q: NutritionQuantity;
  set: (q: NutritionQuantity) => void;
  s: Say;
}) {
  const step = q.unit.kind === 'serving' ? 1 : (food.practical?.step ?? 5),
    [text, setText] = useState<string | null>(null),
    n = Number(q.value),
    put = (x: number) =>
      x > 0 &&
      x <= 5000 &&
      set({ ...q, value: String(Math.round(x * 100) / 100) }),
    unit = amountOf(food, { ...q, value: '' });
  return (
    <span
      className="tdk-amount"
      role="group"
      aria-label={t('الكمية', 'Amount')}
    >
      <button
        type="button"
        aria-label={t(`أقل ${step}`, `${step} less`)}
        onClick={() => put(n - step)}
      >
        <Minus size={16} aria-hidden />
      </button>
      <label>
        <input
          inputMode="decimal"
          value={text ?? q.value}
          aria-label={t('الكمية', 'Amount')}
          onChange={(e) => {
            const x = e.target.value.replace(/[٠-٩]/g, (d) =>
              String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)),
            );
            if (!/^\d{0,4}(\.\d{0,2})?$/.test(x)) return;
            setText(x);
            put(Number(x));
          }}
          onBlur={() => setText(null)}
        />
        {(ar ? unit.ar : unit.en).trim()}
      </label>
      <button
        type="button"
        aria-label={t(`أكتر ${step}`, `${step} more`)}
        onClick={() => put(n + step)}
      >
        <Plus size={16} aria-hidden />
      </button>
    </span>
  );
}

const NONE: readonly LabFood[] = [];
type Row = { food: LabFood; q: NutritionQuantity; has: boolean };
export function Change({
  now,
  name,
  library: known,
  noValues,
  note,
  total,
  start,
  save,
  close,
}: {
  now: Place;
  name: string;
  /** null while it comes. */
  library: readonly LabFood[] | null;
  noValues?: boolean;
  note?: string;
  total: { kcal: number; protein: number } | null;
  /** Already prepared once: the choice it starts from. */
  start: Next | null;
  save: (p: Pick) => Promise<'done' | 'stale' | 'out' | 'lost'>;
  close: () => void;
}) {
  const s = useSay(),
    { t, say } = s,
    library = known ?? NONE,
    id = useId(),
    [find, setFind] = useState(''),
    [pick, setPick] = useState<{ food: LabFood; q: NutritionQuantity } | null>(
      start && { food: start.main.food, q: start.main.q },
    ),
    [keep, setKeep] = useState(
      !start || start.options.concat(start.out ?? []).includes(now.main),
    ),
    [keepNote, setKeepNote] = useState(false),
    [at, setAt] = useState(0),
    [act, setAct] = useState<'idle' | 'busy' | 'stale' | 'lost'>('idle'),
    [from, setFrom] = useState<DOMRect | null>(null),
    field = useRef<HTMLInputElement>(null),
    list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
  }, []);
  const index = useMemo(() => buildSearchIndex(library), [library]),
    by = noValues ? null : mainCriterion(now.main.food);
  const rows = useMemo<Row[]>(() => {
    const row = (food: LabFood): Row => {
      const own = now.options.find((o) => o.food.id === food.id);
      return {
        food,
        q: own?.q ?? sameJobAs(now.main, food, noValues).q,
        has: !!own,
      };
    };
    if (find.trim())
      return searchFoods(index, find, {}, 12)
        .filter((h) => h.food.id !== now.main.food.id)
        .slice(0, 8)
        .map((h) => row(h.food));
    const size = basisAmount(now.main.food, now.main.q) ?? 100,
      has = new Set(now.options.map((o) => o.food.id));
    return [
      ...now.options.map((o) => row(o.food)),
      ...suggestFoods(
        now.main.food,
        size,
        library,
        mainCriterion(now.main.food),
        { exclude: has, take: 7 - has.size },
      ).map((x) => row(x.food)),
    ];
  }, [find, index, library, now, noValues]);
  const got = pick && changeMain(now, pick.food, pick.q, keep),
    next = got && got !== 'same' ? got : null,
    was = portionOf(now.main, noValues),
    will = next && portionOf(next.main);
  const choose = (r: Row, el: Element | null) => {
    if (act === 'busy') return;
    setFrom(el?.querySelector('b')?.getBoundingClientRect() ?? null);
    setAct('idle');
    /* Pressed again: back to how it was. */
    setPick(pick?.food.id === r.food.id ? null : { food: r.food, q: r.q });
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const to = Math.max(
        0,
        Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)),
      );
      setAt(to);
      list.current?.children[to]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && rows[at] && !e.repeat) {
      e.preventDefault();
      choose(rows[at], list.current?.children[at] ?? null);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      /* One step at a time: the choice, then the words, then the whole thing. */
      if (pick && !start) setPick(null);
      else if (find) setFind('');
      else close();
    }
  };
  const go = async () => {
    if (!next || !pick || act === 'busy') return;
    setAct('busy');
    const done = await save({
      ...pick,
      keepOld: keep,
      keepNote,
      out: next.out?.id ?? null,
    });
    if (done !== 'done') setAct(done === 'lost' ? 'lost' : 'stale');
  };
  const food = next && say(next.main.food.names),
    old = say(now.main.food.names);
  return (
    <div
      className="tdk-change"
      data-picked={!!next || undefined}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) keys(e);
      }}
    >
      <div className="tdk-lib">
        <div className="tdk-field">
          <Search size={18} aria-hidden />
          <input
            ref={field}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            dir={find ? 'auto' : undefined}
            role="combobox"
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={rows[at] ? `${id}-${at}` : undefined}
            value={find}
            placeholder={t('دوّر في كل الأكل', 'Search every food')}
            aria-label={t('دوّر في كل الأكل', 'Search every food')}
            onChange={(e) => (setFind(e.target.value), setAt(0))}
            onKeyDown={keys}
          />
          {find && (
            <button
              type="button"
              aria-label={t('امسح البحث', 'Clear search')}
              onClick={() => (setFind(''), field.current?.focus())}
            >
              <X size={16} aria-hidden />
            </button>
          )}
        </div>
        <p className="tdk-cols2" aria-hidden>
          <span>
            {by === 'protein'
              ? t('كميات قريبة في البروتين', 'Amounts close in protein')
              : by === 'carbs'
                ? t('كميات قريبة في الكارب', 'Amounts close in carbs')
                : by === 'fat'
                  ? t('كميات قريبة في الدهون', 'Amounts close in fat')
                  : by
                    ? t('كميات قريبة في السعرات', 'Amounts close in calories')
                    : t('كميات معتادة', 'Usual amounts')}
          </span>
          <span data-macro="protein">{t('بروتين', 'Protein')}</span>
          <span data-macro="carbs">{t('كارب', 'Carbs')}</span>
          <span data-macro="fat">{t('دهون', 'Fat')}</span>
        </p>
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={t('نتايج البحث', 'Foods')}
        >
          {rows.map((r, i) => {
            const p = portionOf(r);
            return (
              <li
                key={r.food.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={pick?.food.id === r.food.id}
                data-at={i === at || undefined}
                onPointerMove={() => i !== at && setAt(i)}
                onClick={(e) => choose(r, e.currentTarget)}
              >
                <span>
                  <b>{say(r.food.names)}</b>
                  <small>
                    {say(p.amount)} · {p.kcal} {t('سعر', 'kcal')}
                    {r.has && <em> · {t('بديل', 'option')}</em>}
                  </small>
                </span>
                {(['p', 'c', 'f'] as const).map((k) => (
                  <span key={k} className="tdk-g">
                    {p[k]}
                    <span className="tdk-sr">
                      {k === 'p'
                        ? t(' جم بروتين', ' g protein')
                        : k === 'c'
                          ? t(' جم كارب', ' g carbs')
                          : t(' جم دهون', ' g fat')}
                    </span>
                  </span>
                ))}
              </li>
            );
          })}
        </ul>
        {!rows.length && (
          <p className="tdk-none">
            {!known
              ? t('بنجيب الأكل', 'Fetching the foods')
              : find
                ? t(`مفيش أكل اسمه «${find}»`, `No food called “${find}”`)
                : t('اكتب اسم أكلة', 'Type the name of a food')}
          </p>
        )}
      </div>
      <Order
        {...{ now, next, name, s, from, noValues }}
        setQ={(q) => pick && setPick({ ...pick, q })}
        toggle={() => setKeep(!keep)}
        busy={act === 'busy'}
      />
      <div className="tdk-effect" aria-live="polite">
        {next && will ? (
          <>
            <Compare plan={was} draft={will} />
            {total && was.exact !== null && will.exact !== null && (
              <p className="tdk-day-sum">
                {t('اليوم كله', 'The whole day')}{' '}
                <b>{Math.round(total.kcal - was.exact + will.exact)}</b>{' '}
                {t('سعر', 'kcal')}
                <span>
                  {t('كان', 'was')} {Math.round(total.kcal)}
                </span>
              </p>
            )}
            {note && (
              <label className="tdk-note-keep">
                <input
                  type="checkbox"
                  checked={keepNote}
                  onChange={(e) => setKeepNote(e.target.checked)}
                />
                <span>
                  {t('سيب ملاحظة', 'Keep the note of')} {old}:{' '}
                  <q dir="auto">{note}</q>
                </span>
              </label>
            )}
          </>
        ) : (
          <>
            <Compare plan={was} draft={null} />
            <p className="tdk-hint">
              {t(
                'اختار أكلة وهتتقارن هنا قبل ما تحفظ.',
                'Pick a food and it is compared here, before anything is saved.',
              )}
            </p>
          </>
        )}
      </div>
      <div className="tdk-go-line">
        {next && (
          <p>
            {next.out && (
              <b>
                {t(
                  `${say(next.out.food.names)} مش هيبقى من البدايل. `,
                  `${say(next.out.food.names)} will no longer be an option. `,
                )}
              </b>
            )}
            {keep
              ? t(`${old} هيفضل بديل.`, `${old} stays as an option.`)
              : t(`${old} مش هيفضل خالص.`, `${old} goes completely.`)}{' '}
            <span>
              {t(
                `بيتحفظ مسودة، ومفيش حاجة هتوصل لـ ${name} غير لما تنشر.`,
                `Saved as a draft. ${name} sees nothing until you publish.`,
              )}
            </span>
          </p>
        )}
        {act === 'stale' && (
          <p className="tdk-say" data-tone="late" role="alert">
            <CircleAlert size={18} aria-hidden />
            <span>
              <b>{t('ما حفظناش حاجة.', 'Nothing was saved.')}</b>{' '}
              {t(
                'الخطة اتغيرت من مكان تاني. راجع الترتيب واحفظ تاني.',
                'The plan changed elsewhere. Look at the order and save again.',
              )}
            </span>
          </p>
        )}
        {act === 'lost' && (
          <p className="tdk-say" data-tone="late" role="alert">
            <CircleAlert size={18} aria-hidden />
            <span>
              <b>{t('الرد ما وصلش.', 'No reply came back.')}</b>{' '}
              {t(
                'احفظ تاني، مش هيتحفظ مرتين.',
                'Save again; it is never saved twice.',
              )}
            </span>
          </p>
        )}
        {next && (
          <button
            type="button"
            className="tdk-btn tdk-quiet"
            onClick={() => (
              setPick(null),
              setKeep(true),
              field.current?.focus()
            )}
          >
            {t('رجّع زي ما كان', 'Put it back')}
          </button>
        )}
        {next && (
          <button
            type="button"
            className="tdk-btn tdk-go"
            aria-disabled={act === 'busy' || undefined}
            onClick={() => void go()}
          >
            {act === 'busy' ? (
              <RotateCw size={18} data-spin aria-hidden />
            ) : (
              <Check size={18} strokeWidth={2.6} aria-hidden />
            )}
            <span>
              {act === 'busy'
                ? t('بنحفظ المسودة', 'Saving the draft')
                : t(`خلّي ${food} أساسية`, `Make ${food} the main food`)}
              <small>
                {t('في المسودة، من غير نشر', 'In the draft, not published')}
              </small>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
