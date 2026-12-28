'use client';

import * as Tabs from '@radix-ui/react-tabs';
import { Sheet } from '../../ui/sheet-c25/Sheet';
import '../../ui/sheet-c25/sheet.css';
import { MealOrbit } from './MealOrbit';
import { EnergyDial } from '../core/EnergyDial';
import { AnimatePresence, motion } from 'motion/react';
import NumberFlow from '@number-flow/react';
import { InfoTip } from '../core/InfoTip';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useSyncExternalStore,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Utensils,
  ArrowLeftRight,
  ArrowUpRight,
  ChartPie,
  MessageSquareText,
  BookOpen,
  Check,
  ChevronDown,
  Dumbbell,
  Loader2,
  MessageSquarePlus,
  Moon,
} from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import type {
  DayView,
  FoodOption,
  ItemView,
  MacroDisplay,
  MealView,
  NutritionView,
} from '../../../lib/client-portal/nutrition';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import type { FoodReplacementRequest } from '../../../lib/progress-coaching/food-replacement/validation';
import { spring } from '../core/motion';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import { safeUrl } from './WorkoutReader';
import tabStyles from './WorkoutReader.module.css';
import styles from './NutritionReader.module.css';

/**
 * 'live' posts to the F23 food-replacement routes; 'demo' (showcase only)
 * resolves locally and never touches the network or real data.
 */
export type NutritionMode = 'live' | 'demo';

const REQUEST_MAX = 1000;
const MINUS = '−';

type Ctx = {
  drafts: Map<string, string>;
  locale: Locale;
  mode: NutritionMode;
  canEdit: boolean;
  planVersionId: string;
};

const pick = (b: { ar: string; en: string }, locale: Locale) =>
  locale === 'ar' ? b.ar || b.en : b.en || b.ar;

function delta(
  to: string,
  from: string,
  grams: boolean,
): { text: string; sign: number } | null {
  const d = Number(to) - Number(from);
  if (!Number.isFinite(d)) return null;
  const abs = Math.abs(d);
  const r = grams && abs < 10 ? Math.round(abs * 10) / 10 : Math.round(abs);
  if (r === 0) return null;
  return { text: `${d > 0 ? '+' : MINUS}${r}`, sign: Math.sign(d) };
}

async function post(path: string, body: unknown): Promise<string> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as { status?: unknown };
    return typeof json.status === 'string' ? json.status : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function MacroLine({
  macros,
  locale,
}: {
  macros: MacroDisplay | null;
  locale: Locale;
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  if (!macros) return null;
  return (
    <span className={styles.macroLine}>
      <span className={styles.kcal}>
        {L(macros.kcal)} {t('today.macro.kcal')}
      </span>
      {(['protein', 'carbs', 'fat'] as const).map((k) => (
        <span key={k} className={styles.macroMini}>
          <span className={styles.swatch} data-macro={k} aria-hidden />
          <span>{t(`today.macro.${k}`)}</span>
          {L(t('today.macro.gram', { n: macros[k] }))}
        </span>
      ))}
    </span>
  );
}

function statusKey(s: FoodReplacementRequest['status']) {
  return s === 'stale_closed'
    ? 'nutrition.status.stale'
    : (`nutrition.status.${s}` as const);
}

function RequestBlock({
  item,
  name,
  ctx,
  request,
  onRequest,
}: {
  item: ItemView;
  name: string;
  ctx: Ctx;
  request: FoodReplacementRequest | null;
  onRequest: (r: FoodReplacementRequest | null) => void;
}) {
  const t = cpCopy(ctx.locale);
  const L = (s: string) => localizeUiDigits(s, ctx.locale);
  const router = useRouter();
  const fieldId = useId();
  const countId = useId();
  const draftKey = ctx.planVersionId + ':' + item.id;
  const [text, updateText] = useState(() => ctx.drafts.get(draftKey) ?? '');
  function setText(value: string) {
    updateText(value);
    if (value) ctx.drafts.set(draftKey, value);
    else ctx.drafts.delete(draftKey);
  }
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const keepRef = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const toggled = useRef(false);
  // The trigger unmounts when the confirm appears: move focus in, and back out on "keep".
  useEffect(() => {
    if (!toggled.current) return;
    (confirming ? keepRef : cancelRef).current?.focus();
  }, [confirming]);
  const ask = (v: boolean) => {
    toggled.current = true;
    setConfirming(v);
  };
  const length = [...text].length;
  const open = request?.status === 'open';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || length > REQUEST_MAX || busy) return;
    setBusy(true);
    setMessage(null);
    const status =
      ctx.mode === 'demo'
        ? (await wait(700), 'created')
        : await post('/api/progress-coaching/food-replacement/requests', {
            action: 'submit',
            planVersionId: ctx.planVersionId,
            itemId: item.id,
            requestText: value,
          });
    setBusy(false);
    if (status === 'created') {
      setText('');
      setMessage({ tone: 'ok', text: t('nutrition.request.sent') });
      onRequest({
        id: request?.id === 'demo' ? 'demo-2' : 'demo',
        clientId: '',
        planId: '',
        planVersionId: ctx.planVersionId,
        itemId: item.id,
        requestText: value,
        status: 'open',
        draftPrepared: false,
        createdAt: new Date().toISOString(),
        resolvedAt: null,
      });
      if (ctx.mode === 'live') router.refresh();
    } else if (status === 'already_open') {
      setMessage({ tone: 'error', text: t('nutrition.request.alreadyOpen') });
      if (ctx.mode === 'live') router.refresh();
    } else if (status === 'stale_version') {
      setMessage({ tone: 'error', text: t('nutrition.error.stale') });
    } else {
      setMessage({ tone: 'error', text: t('nutrition.request.error') });
    }
  };

  const cancel = async () => {
    if (!request || busy) return;
    setBusy(true);
    setMessage(null);
    const status =
      ctx.mode === 'demo' || request.id.startsWith('demo')
        ? (await wait(500), 'cancelled')
        : await post('/api/progress-coaching/food-replacement/requests', {
            action: 'cancel',
            requestId: request.id,
          });
    setBusy(false);
    toggled.current = false;
    setConfirming(false);
    if (status === 'cancelled') {
      onRequest({
        ...request,
        status: 'cancelled',
        resolvedAt: new Date().toISOString(),
      });
      if (ctx.mode === 'live') router.refresh();
    } else if (status === 'not_open' || status === 'already_prepared') {
      if (ctx.mode === 'live') router.refresh();
    } else {
      setMessage({ tone: 'error', text: t('nutrition.request.error') });
    }
  };

  return (
    <div className={styles.request}>
      {request ? (
        <div className={styles.requestCard} data-status={request.status}>
          <div className={styles.requestHead}>
            <span className={styles.requestLabel}>
              {t('nutrition.request.yours')}
            </span>
            <span className={styles.pill} data-status={request.status}>
              {t(statusKey(request.status))}
            </span>
          </div>
          <p className={styles.requestText}>
            <bdi>{request.requestText}</bdi>
          </p>
          {request.status !== 'open' &&
          request.status !== 'approved' &&
          item.options.length > 1 ? (
            <p className={styles.fine}>
              {t('nutrition.existingAlternativesVisible')}
            </p>
          ) : null}
          {open && ctx.canEdit ? (
            confirming ? (
              <div
                className={styles.confirm}
                role="group"
                aria-label={t('nutrition.request.cancelConfirm')}
              >
                <p className={styles.confirmText}>
                  {t('nutrition.request.cancelConfirm')}
                </p>
                <div className={styles.confirmActions}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnDanger} cp-press`}
                    onClick={cancel}
                    disabled={busy}
                  >
                    {busy ? (
                      <Loader2 size={16} className={styles.spin} aria-hidden />
                    ) : null}
                    {t('nutrition.request.cancel')}
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPlain} cp-press`}
                    ref={keepRef}
                    onClick={() => ask(false)}
                    disabled={busy}
                  >
                    {t('nutrition.request.keep')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                ref={cancelRef}
                type="button"
                className={`${styles.btn} ${styles.btnPlain} cp-press`}
                onClick={() => ask(true)}
              >
                {t('nutrition.request.cancel')}
              </button>
            )
          ) : null}
        </div>
      ) : null}

      {!open && ctx.canEdit ? (
        <form className={styles.requestForm} onSubmit={submit}>
          <label htmlFor={fieldId} className={styles.requestTitle}>
            <MessageSquarePlus size={16} aria-hidden />
            {t('nutrition.request.title')}
            <span className={styles.srOnly}> — {name}</span>
          </label>
          <textarea
            id={fieldId}
            className={styles.textarea}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('nutrition.request.placeholder')}
            rows={2}
            aria-describedby={countId}
            aria-invalid={length > REQUEST_MAX || undefined}
            dir="auto"
          />
          <div className={styles.formFoot}>
            <span
              id={countId}
              className={styles.count}
              data-over={length > REQUEST_MAX ? '' : undefined}
            >
              {L(
                t('nutrition.request.count', {
                  n: formatUiNumber(length, ctx.locale),
                  max: formatUiNumber(REQUEST_MAX, ctx.locale),
                }),
              )}
            </span>
            <button
              type="submit"
              className={`${styles.btn} ${styles.btnPrimary} cp-press`}
              disabled={busy || !text.trim() || length > REQUEST_MAX}
            >
              {busy ? (
                <Loader2 size={16} className={styles.spin} aria-hidden />
              ) : null}
              {t('nutrition.request.submit')}
            </button>
          </div>
        </form>
      ) : null}
      <p
        className={styles.live}
        role="status"
        aria-live="polite"
        data-tone={message?.tone}
      >
        {message?.text ?? ''}
      </p>
    </div>
  );
}

function OptionCard({
  option,
  index,
  current,
  name,
  ctx,
  disabled,
  onPick,
}: {
  option: FoodOption;
  index: number;
  current: FoodOption;
  name: string;
  ctx: Ctx;
  disabled: boolean;
  onPick: () => void;
}) {
  const t = cpCopy(ctx.locale);
  const L = (s: string) => localizeUiDigits(s, ctx.locale);
  const checked = option === current;
  const kcal =
    !checked && option.macros && current.macros
      ? delta(option.macros.kcal, current.macros.kcal, false)
      : null;
  const protein =
    !checked && option.macros && current.macros
      ? delta(option.macros.protein, current.macros.protein, true)
      : null;
  return (
    <label
      className={styles.option}
      data-checked={checked ? '' : undefined}
      data-disabled={disabled ? '' : undefined}
    >
      <input
        type="radio"
        className={styles.srOnly}
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onPick}
      />
      <span className={styles.radio} aria-hidden>
        <span className={styles.radioDot} />
      </span>
      <span className={styles.optionMain}>
        <span className={styles.optionTop}>
          <span className={styles.optionName}>
            <bdi>{pick(option.name, ctx.locale)}</bdi>
          </span>
          {index === 0 ? (
            <span className={styles.badge}>{t('nutrition.coachPick')}</span>
          ) : null}
        </span>
        <span className={styles.qty}>
          <bdi>
            {L(option.quantity)} {pick(option.unit, ctx.locale)}
          </bdi>
        </span>
        <MacroLine macros={option.macros} locale={ctx.locale} />
      </span>
      {kcal || protein ? (
        <span className={styles.deltas}>
          {kcal ? (
            <span className={styles.delta}>
              <bdi dir="ltr">{L(kcal.text)}</bdi> {t('today.macro.kcal')}
            </span>
          ) : null}
          {protein ? (
            <span className={styles.delta}>
              <bdi dir="ltr">
                {L(t('today.macro.gram', { n: protein.text }))}
              </bdi>{' '}
              {t('today.macro.protein')}
            </span>
          ) : null}
        </span>
      ) : null}
    </label>
  );
}

function Item({ item, ctx }: { item: ItemView; ctx: Ctx }) {
  const t = cpCopy(ctx.locale);
  const router = useRouter();
  const groupName = useId();
  const [selected, setSelected] = useState(item.selected);
  const [request, setRequest] = useState(item.request);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  // Server truth wins after a refresh.
  const [seen, setSeen] = useState({
    selected: item.selected,
    request: item.request,
  });
  if (seen.selected !== item.selected || seen.request !== item.request) {
    setSeen({ selected: item.selected, request: item.request });
    setSelected(item.selected);
    setRequest(item.request);
  }
  const current = item.options[selected] ?? item.options[0]!;
  const name = pick(current.name, ctx.locale);
  const alternatives = item.options.length - 1;

  const choose = async (index: number) => {
    if (index === selected || pending || !ctx.canEdit) return;
    const before = selected;
    setSelected(index);
    setPending(true);
    setNote({ tone: 'ok', text: t('nutrition.saving') });
    const status =
      ctx.mode === 'demo'
        ? (await wait(600), 'selected')
        : await post('/api/progress-coaching/food-replacement/select', {
            planVersionId: ctx.planVersionId,
            itemId: item.id,
            alternativeId: item.options[index]!.alternativeId,
            operationKey: crypto.randomUUID(),
          });
    setPending(false);
    if (status === 'selected') {
      setNote({ tone: 'ok', text: t('nutrition.saved') });
      if (ctx.mode === 'live') router.refresh();
    } else {
      setSelected(before);
      setNote({
        tone: 'error',
        text:
          status === 'stale_version'
            ? t('nutrition.error.stale')
            : t('nutrition.error.generic'),
      });
    }
  };

  return (
    <div className={styles.panelInner}>
      <fieldset className={styles.options} aria-busy={pending || undefined}>
        <legend className={styles.legend}>
          {t('nutrition.choicesFor', { name })}
        </legend>
        {alternatives > 0 ? (
          <>
            <p className={styles.fine}>
              {ctx.canEdit ? t('nutrition.choose') : t('nutrition.oldVersion')}
            </p>
            {item.options.map((o, i) => (
              <OptionCard
                key={o.alternativeId ?? 'coach'}
                option={o}
                index={i}
                current={current}
                name={groupName}
                ctx={ctx}
                disabled={!ctx.canEdit || pending}
                onPick={() => choose(i)}
              />
            ))}
          </>
        ) : (
          <p className={styles.fine}>{t('nutrition.noAlternatives')}</p>
        )}
        <p
          className={styles.live}
          role="status"
          aria-live="polite"
          data-tone={note?.tone}
        >
          {pending ? (
            <Loader2 size={14} className={styles.spin} aria-hidden />
          ) : note?.tone === 'ok' ? (
            <Check size={14} aria-hidden />
          ) : null}
          {note?.text ?? ''}
        </p>
      </fieldset>
      <RequestBlock
        item={item}
        name={name}
        ctx={ctx}
        request={request}
        onRequest={setRequest}
      />
    </div>
  );
}

const kitchenCopy = {
  en: {
    ingredients: 'Ingredients',
    day: 'View full day',
    hide: 'Close full day',
    edit: 'Choose ingredient',
    open: 'Open meal',
    request: 'Request swap',
    todayLabel: 'Today:',
    todayTraining: 'Training',
    todayRest: 'Rest',
    trainingOnlyHeading: 'Training days only',
    trainingOnlyBadge: 'Training days',
  },
  ar: {
    ingredients: 'المكونات',
    day: 'عرض اليوم كاملًا',
    hide: 'إغلاق تفاصيل اليوم',
    edit: 'اختار مكوّن',
    open: 'فتح الوجبة',
    request: 'اطلب بديل',
    todayLabel: 'النهارده:',
    todayTraining: 'تمرين',
    todayRest: 'راحة',
    trainingOnlyHeading: 'لأيام التمرين بس',
    trainingOnlyBadge: 'أيام التمرين',
  },
};

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readStoredDayMode(planVersionId: string): 'training' | 'rest' {
  if (typeof window === 'undefined') return 'training';
  try {
    const key = `lifter:nutrition-day-mode:${planVersionId}:${todayIsoDate()}`;
    return window.localStorage.getItem(key) === 'rest' ? 'rest' : 'training';
  } catch {
    return 'training';
  }
}

function writeStoredDayMode(
  planVersionId: string,
  mode: 'training' | 'rest',
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `lifter:nutrition-day-mode:${planVersionId}:${todayIsoDate()}`;
    window.localStorage.setItem(key, mode);
  } catch {
    // ignore storage quota/privacy failures
  }
}

const foodArt = [
  /\beggs?\b|بيض/i,
  /\boats?\b|oatmeal|شوفان/i,
  /\bchicken\b|فراخ|دجاج/i,
  /\brice\b|أرز|رز بسمتي/i,
  /salmon|سلمون/i,
  /broccoli|بروكلي/i,
  /yogh?urt|زبادي/i,
  /berr(y|ies)|توت|فراولة/i,
  /banana|موز/i,
];
function IngredientArt({ food }: { food: FoodOption }) {
  const index = foodArt.findIndex((pattern) =>
    pattern.test(food.name.en + ' ' + food.name.ar),
  );
  return (
    <span className={styles.art} aria-hidden="true">
      {index < 0 ? (
        <Utensils size={23} />
      ) : (
        <span
          style={{
            backgroundPosition:
              (index % 3) * 50 + '% ' + Math.floor(index / 3) * 50 + '%',
          }}
        />
      )}
    </span>
  );
}

function Ingredients({ meal, ctx }: { meal: MealView; ctx: Ctx }) {
  const t = cpCopy(ctx.locale);
  const copy = kitchenCopy[ctx.locale];
  const L = (s: string) => localizeUiDigits(s, ctx.locale);
  const [tab, setTab] = useState('foods');
  const [active, setActive] = useState(0);
  const swapTab = useRef<HTMLButtonElement>(null);
  const swapBody = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = swapBody.current;
    if (!body || tab !== 'swaps' || !body.closest('[role="dialog"]')) return;
    // The sheet captures pointerdown for drag dismissal. Preserve the label's
    // native click so tapping anywhere on an option activates its radio.
    const keepTap = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('label'))
        event.stopPropagation();
    };
    body.addEventListener('pointerdown', keepTap);
    return () => body.removeEventListener('pointerdown', keepTap);
  }, [tab]);
  const recipe = safeUrl(meal.recipeUrl);
  const currentIndex = Math.min(active, meal.items.length - 1);
  const item = meal.items[currentIndex];
  const current = (entry: ItemView) =>
    entry.options[entry.selected] ?? entry.options[0]!;
  return (
    <Tabs.Root
      className={styles.inspector}
      value={tab}
      dir={ctx.locale === 'ar' ? 'rtl' : 'ltr'}
      onValueChange={setTab}
    >
      <Tabs.List
        className={styles.panelTabs}
        aria-label={pick(meal.name, ctx.locale)}
      >
        <Tabs.Trigger value="foods">{copy.ingredients}</Tabs.Trigger>
        <Tabs.Trigger value="swaps" disabled={!item} ref={swapTab}>
          {t('nutrition.choices')}
        </Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="foods" className={styles.inside}>
        {meal.note && (
          <p className={styles.mealNote}>
            <bdi>{meal.note}</bdi>
          </p>
        )}
        {!item && <p className={styles.fine}>{t('nutrition.empty')}</p>}
        <ul className={styles.ingredients}>
          {meal.items.map((entry, i) => {
            const food = current(entry);
            const name = pick(food.name, ctx.locale);
            const count = entry.options.length - 1;
            return (
              <li key={entry.id} className={styles.ingredient}>
                <IngredientArt food={food} />
                <div className={styles.itemMain}>
                  <p className={styles.itemName}>
                    <bdi>{name}</bdi>
                    {entry.selected !== 0 && (
                      <span className={styles.swapped}>
                        {t('nutrition.swapped')}
                      </span>
                    )}
                  </p>
                  <p className={styles.qty}>
                    <bdi>
                      {L(food.quantity)} {pick(food.unit, ctx.locale)}
                    </bdi>
                    {food.macros && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <bdi>
                          {L(food.macros.kcal)} {t('today.macro.kcal')}
                        </bdi>
                      </>
                    )}
                  </p>
                  {entry.note && (
                    <p className={styles.itemNote}>
                      <bdi>{entry.note}</bdi>
                    </p>
                  )}
                  <button
                    type="button"
                    className={styles.swapBtn}
                    data-has-request={
                      entry.request?.status === 'open' ? '' : undefined
                    }
                    onClick={() => {
                      setActive(i);
                      setTab('swaps');
                      swapTab.current?.focus({ preventScroll: true });
                    }}
                  >
                    <ArrowLeftRight size={15} aria-hidden="true" />
                    {count || !ctx.canEdit || entry.request
                      ? t('nutrition.choices')
                      : copy.request}
                    {count > 0 && (
                      <span className={styles.altCount}>
                        {formatUiNumber(count, ctx.locale)}
                      </span>
                    )}
                    <span className={styles.srOnly}> — {name}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
        {recipe && (
          <a
            className={styles.recipe}
            href={recipe}
            target="_blank"
            rel="noopener noreferrer"
          >
            <BookOpen size={16} aria-hidden />
            {t('nutrition.recipe')}
          </a>
        )}
      </Tabs.Content>
      <Tabs.Content value="swaps" className={styles.inside} ref={swapBody}>
        {item && (
          <>
            <div
              className={styles.foodPicker}
              role="group"
              aria-label={copy.edit}
            >
              {meal.items.map((entry, i) => (
                <button
                  type="button"
                  key={entry.id}
                  aria-pressed={i === currentIndex}
                  onClick={() => {
                    setActive(i);
                    if (swapBody.current) swapBody.current.scrollTop = 0;
                  }}
                >
                  <IngredientArt food={current(entry)} />
                  <bdi>{pick(current(entry).name, ctx.locale)}</bdi>
                </button>
              ))}
            </div>
            <Item item={item} key={item.id} ctx={ctx} />
          </>
        )}
      </Tabs.Content>
    </Tabs.Root>
  );
}

// The tablet layout has room for the inspector below the plate.
const inlineQuery = '(min-width: 721px)';
function subscribeToLayout(notify: () => void) {
  const query = window.matchMedia(inlineQuery);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}
const inlineLayout = () => window.matchMedia(inlineQuery).matches;
const noNews = () => () => undefined;

function NutritionDay({
  day,
  ctx,
  notes,
  isSingleDay,
}: {
  day: DayView;
  ctx: Ctx;
  notes: string | null;
  isSingleDay: boolean;
}) {
  const { locale } = ctx;
  const t = cpCopy(locale),
    copy = kitchenCopy[locale];
  const hasTrainingOnly = isSingleDay && day.meals.some((m) => m.trainingOnly);
  // Today's choice is kept on the phone, so it is read once the page is there; a press replaces it.
  const kept = useSyncExternalStore(
    noNews,
    () => readStoredDayMode(ctx.planVersionId),
    () => 'training' as const,
  );
  const [pressed, setPressed] = useState<{
    plan: string;
    mode: 'training' | 'rest';
  } | null>(null);
  const dayMode = pressed?.plan === ctx.planVersionId ? pressed.mode : kept;
  const changeDayMode = (next: 'training' | 'rest') => {
    setPressed({ plan: ctx.planVersionId, mode: next });
    writeStoredDayMode(ctx.planVersionId, next);
  };
  const isRestMode = hasTrainingOnly && dayMode === 'rest';
  const activeMeals = isRestMode
    ? day.meals.filter((m) => !m.trainingOnly)
    : day.meals;
  const deferredTrainingMeals = isRestMode
    ? day.meals.filter((m) => m.trainingOnly)
    : [];
  const activeMacros =
    isRestMode && day.restMacros ? day.restMacros : day.macros;
  const displayDay: DayView = isRestMode
    ? {
        ...day,
        macros: activeMacros,
        meals: activeMeals.length > 0 ? activeMeals : day.meals,
      }
    : day;
  const [selection, setSelection] = useState({ index: 0, sign: 1 });
  const [sheet, setSheet] = useState(false);
  const [full, setFull] = useState(false);
  const inline = useSyncExternalStore(
    subscribeToLayout,
    inlineLayout,
    () => true,
  );
  if (inline && sheet) setSheet(false);
  const reduced = usePrefersReducedMotion();
  const safeIndex = Math.min(
    selection.index,
    Math.max(0, displayDay.meals.length - 1),
  );
  const meal = displayDay.meals[safeIndex];
  const top = useRef<HTMLDivElement>(null);
  const id = useId();
  const panel = meal ? (
    <Ingredients key={meal.id} meal={meal} ctx={ctx} />
  ) : null;
  const openMeal = (i: number) => {
    setSelection({
      index: i,
      sign: (i < selection.index ? -1 : 1) * (locale === 'ar' ? -1 : 1),
    });
    if (!inline) {
      setSheet(true);
      return;
    }
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({
      block: 'start',
      behavior: reduced ? 'instant' : 'smooth',
    });
  };
  return (
    <div className={styles.dayView}>
      {hasTrainingOnly && (
        <div
          className={styles.dayModeBar}
          role="group"
          aria-label={copy.todayLabel}
        >
          <span className={styles.dayModeLabel}>{copy.todayLabel}</span>
          <div className={styles.dayModeButtons}>
            <button
              type="button"
              className={styles.dayModeBtn}
              aria-pressed={dayMode === 'training'}
              onClick={() => changeDayMode('training')}
            >
              <Dumbbell size={14} aria-hidden />
              {copy.todayTraining}
            </button>
            <button
              type="button"
              className={styles.dayModeBtn}
              aria-pressed={dayMode === 'rest'}
              onClick={() => changeDayMode('rest')}
            >
              <Moon size={14} aria-hidden />
              {copy.todayRest}
            </button>
          </div>
        </div>
      )}
      <div ref={top} tabIndex={-1} className={styles.focusArea}>
        {meal ? (
          <MealOrbit
            day={displayDay}
            locale={locale}
            selection={{ ...selection, index: safeIndex }}
            onSelect={setSelection}
            panel={inline ? panel : null}
            onOpen={() => setSheet(true)}
          />
        ) : (
          <p className={tabStyles.empty}>{t('nutrition.empty')}</p>
        )}
      </div>
      {!inline && meal && (
        <Sheet
          open={sheet}
          onOpenChange={setSheet}
          title={pick(meal.name, locale)}
          closeLabel={t('common.close')}
          size="lg"
        >
          {panel}
        </Sheet>
      )}
      <div className={styles.dailyStrip}>
        <div className={styles.dayFigure}>
          <ChartPie aria-hidden size={22} />
          <div>
            <span>{t('nutrition.dayTotal')}</span>
            {activeMacros && (
              <strong>
                {localizeUiDigits(activeMacros.kcal, locale)}{' '}
                {t('today.macro.kcal')}
              </strong>
            )}
          </div>
        </div>
        {activeMacros && (
          <dl className={styles.dayMacros}>
            {(['protein', 'carbs', 'fat'] as const).map((key) => (
              <div key={key}>
                <dt>{t(`today.macro.${key}`)}</dt>
                <dd>
                  {localizeUiDigits(
                    t('today.macro.gram', { n: activeMacros[key] }),
                    locale,
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <button
          type="button"
          aria-expanded={full}
          aria-controls={id}
          onClick={(event) => {
            const strip = event.currentTarget.parentElement;
            setFull(!full);
            if (!full)
              requestAnimationFrame(() =>
                strip?.scrollIntoView({
                  block: 'start',
                  behavior: reduced ? 'instant' : 'smooth',
                }),
              );
          }}
        >
          {full ? copy.hide : copy.day}
          <ChevronDown aria-hidden size={17} />
        </button>
      </div>
      <div id={id} hidden={!full}>
        {full && (
          <div className={styles.dayExpanded}>
            <DaySummary
              day={isRestMode ? { ...day, macros: activeMacros } : day}
              locale={locale}
              hideDayType={isSingleDay}
            />
            <div className={styles.dayList}>
              {activeMeals.map((entry, i) => (
                <section key={entry.id}>
                  <button type="button" onClick={() => openMeal(i)}>
                    <bdi>{pick(entry.name, locale)}</bdi>
                    {entry.trainingOnly && (
                      <span className={styles.trainingOnlyTag}>
                        {copy.trainingOnlyBadge}
                      </span>
                    )}
                    {entry.macros && (
                      <span>
                        {localizeUiDigits(entry.macros.kcal, locale)}{' '}
                        {t('today.macro.kcal')}
                      </span>
                    )}
                    <ArrowUpRight size={17} aria-hidden />
                    <span className={styles.srOnly}>{copy.open}</span>
                  </button>
                  <ul>
                    {entry.items.map((it) => {
                      const food = it.options[it.selected] ?? it.options[0]!;
                      return (
                        <li key={it.id}>
                          <IngredientArt food={food} />
                          <bdi>{pick(food.name, locale)}</bdi>
                          <bdi>
                            {localizeUiDigits(food.quantity, locale)}{' '}
                            {pick(food.unit, locale)}
                          </bdi>
                        </li>
                      );
                    })}
                  </ul>
                  {entry.note && (
                    <p>
                      <bdi>{entry.note}</bdi>
                    </p>
                  )}
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
      {isRestMode && deferredTrainingMeals.length > 0 && (
        <section className={styles.trainingOnlySection}>
          <h2 className={styles.trainingOnlyHeading}>
            <Dumbbell size={16} aria-hidden />
            {copy.trainingOnlyHeading}
          </h2>
          <div className={styles.dayList}>
            {deferredTrainingMeals.map((entry) => (
              <section key={entry.id} className={styles.trainingOnlyMeal}>
                <div className={styles.trainingOnlyMealHead}>
                  <bdi>{pick(entry.name, locale)}</bdi>
                  {entry.macros && (
                    <span>
                      {localizeUiDigits(entry.macros.kcal, locale)}{' '}
                      {t('today.macro.kcal')}
                    </span>
                  )}
                </div>
                <ul>
                  {entry.items.map((it) => {
                    const food = it.options[it.selected] ?? it.options[0]!;
                    return (
                      <li key={it.id}>
                        <IngredientArt food={food} />
                        <bdi>{pick(food.name, locale)}</bdi>
                        <bdi>
                          {localizeUiDigits(food.quantity, locale)}{' '}
                          {pick(food.unit, locale)}
                        </bdi>
                      </li>
                    );
                  })}
                </ul>
                {entry.note && (
                  <p>
                    <bdi>{entry.note}</bdi>
                  </p>
                )}
              </section>
            ))}
          </div>
        </section>
      )}
      {(notes?.trim() || day.note) && (
        <section className={styles.coach}>
          <MessageSquareText size={18} aria-hidden />
          <h2>{t('plan.coachNotes')}</h2>
          <div>
            {notes?.trim() && (
              <p>
                <bdi>{notes}</bdi>
              </p>
            )}
            {day.note && (
              <p>
                <bdi>{day.note}</bdi>
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function DaySummary({
  day,
  locale,
  hideDayType = false,
}: {
  day: DayView;
  locale: Locale;
  hideDayType?: boolean;
}) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const m = day.macros;
  return (
    <div className={styles.summary}>
      <div className={styles.summaryTop}>
        <div>
          <p className={styles.kicker}>
            {t('nutrition.dayTotal')}{' '}
            <InfoTip label={t('info.nutrition.label')}>
              {t('info.nutrition')}
            </InfoTip>
          </p>
        </div>
        {!hideDayType && day.dayType ? (
          <span
            className={styles.typeChip}
            data-training={day.dayType.trainingDay ? '' : undefined}
          >
            {day.dayType.trainingDay ? (
              <Dumbbell size={14} aria-hidden />
            ) : (
              <Moon size={14} aria-hidden />
            )}
            <bdi>{pick(day.dayType.name, locale)}</bdi>
          </span>
        ) : null}
      </div>
      {m ? (
        <EnergyDial macros={m} locale={locale}>
          {Number.isFinite(Number(m.kcal)) ? (
            <NumberFlow
              value={Number(m.kcal)}
              locales="en-US"
              format={{ useGrouping: false, maximumFractionDigits: 1 }}
              respectMotionPreference
            />
          ) : (
            L(m.kcal)
          )}
        </EnergyDial>
      ) : null}
      {day.dayType?.targets ? (
        <p className={styles.fine}>
          {L(t('nutrition.target', { kcal: day.dayType.targets.kcal }))}
        </p>
      ) : null}
    </div>
  );
}

/**
 * P7-4 — read-only nutrition plan with inline food alternatives (F18 select,
 * F23 requests). Days reuse the workout segmented tabs; each food expands
 * into radio cards that show the difference from what the client eats now
 * (21st 44854 "comparing radio cards" structure) plus the request form.
 */
export function NutritionReader({
  locale,
  view,
  canEdit,
  mode = 'live',
}: {
  locale: Locale;
  view: NutritionView;
  canEdit: boolean;
  mode?: NutritionMode;
}) {
  const t = cpCopy(locale);
  const reduce = usePrefersReducedMotion();
  const [activeRaw, setActive] = useState(0);
  // A shorter revision (version switch) falls back to the first day.
  const active = activeRaw < view.days.length ? activeRaw : 0;
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const base = useId();
  const day = view.days[active];
  const [drafts] = useState(() => new Map<string, string>());
  const ctx: Ctx = {
    locale,
    mode,
    drafts,
    canEdit,
    planVersionId: view.planVersionId,
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = view.days.length - 1;
    const forward = locale === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    const back = locale === 'ar' ? 'ArrowRight' : 'ArrowLeft';
    let next: number | null = null;
    if (e.key === forward) next = active === last ? 0 : active + 1;
    else if (e.key === back) next = active === 0 ? last : active - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    if (next === null) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
    tabs.current[next]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: reduce ? 'auto' : 'smooth',
    });
  };

  const isSingleDay = view.structure === 'single_day' || view.days.length === 1;
  const body = (d: DayView) => (
    <NutritionDay
      key={view.planVersionId + '-' + d.key}
      day={d}
      ctx={ctx}
      notes={view.notes}
      isSingleDay={isSingleDay}
    />
  );

  if (!view.days.length)
    return <p className={tabStyles.empty}>{t('nutrition.empty')}</p>;
  if (view.days.length === 1)
    return <div className={styles.reader}>{body(view.days[0]!)}</div>;

  return (
    <div className={styles.reader}>
      <div className={tabStyles.tabsScroller}>
        <div
          role="tablist"
          aria-label={t('nutrition.days')}
          data-tour="nutrition-days"
          className={tabStyles.tabs}
          onKeyDown={onKey}
        >
          {view.days.map((d, i) => {
            const selected = i === active;
            return (
              <button
                key={d.key}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${base}-tab-${i}`}
                aria-selected={selected}
                aria-controls={`${base}-panel`}
                tabIndex={selected ? 0 : -1}
                className={tabStyles.tab}
                data-rest={d.dayType && !d.dayType.trainingDay ? '' : undefined}
                onClick={() => setActive(i)}
              >
                {selected ? (
                  <motion.span
                    layoutId={`${base}-thumb`}
                    className={tabStyles.thumb}
                    transition={spring.ui}
                    aria-hidden
                  />
                ) : null}
                <span className={tabStyles.tabName}>
                  {localizeUiDigits(
                    t('nutrition.dayN', { n: formatUiNumber(i + 1, locale) }),
                    locale,
                  )}
                </span>
                {d.dayType ? (
                  <span className={tabStyles.tabSub}>
                    <bdi>{pick(d.dayType.name, locale)}</bdi>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <section
        id={`${base}-panel`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${active}`}
        className={tabStyles.day}
        data-tour="nutrition-meals"
        tabIndex={0}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active}
            className={styles.dayBody}
            initial={reduce ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.1 } }}
            transition={{
              duration: reduce ? 0 : 0.2,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {day ? body(day) : null}
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  );
}
