'use client';

import { AnimatePresence, motion } from 'motion/react';
import { InfoTip } from '../core/InfoTip';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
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
  locale: Locale;
  mode: NutritionMode;
  canEdit: boolean;
  planVersionId: string;
};

const pick = (b: { ar: string; en: string }, locale: Locale) =>
  locale === 'ar' ? b.ar || b.en : b.en || b.ar;

function shares(m: MacroDisplay) {
  const p = Number(m.protein) * 4;
  const c = Number(m.carbs) * 4;
  const f = Number(m.fat) * 9;
  const sum = p + c + f;
  if (!(sum > 0)) return null;
  return { protein: p / sum, carbs: c / sum, fat: f / sum };
}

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
          <span className={styles.srOnly}>{t(`today.macro.${k}`)} </span>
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
  const [text, setText] = useState('');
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
        <span className={styles.deltas} aria-hidden>
          {kcal ? (
            <span className={styles.delta}>
              <bdi dir="ltr">{L(kcal.text)}</bdi> {t('today.macro.kcal')}
            </span>
          ) : null}
          {protein ? (
            <span className={styles.delta}>
              <bdi dir="ltr">{L(protein.text)}</bdi> {t('today.macro.protein')}
            </span>
          ) : null}
        </span>
      ) : null}
    </label>
  );
}

function Item({ item, ctx }: { item: ItemView; ctx: Ctx }) {
  const t = cpCopy(ctx.locale);
  const L = (s: string) => localizeUiDigits(s, ctx.locale);
  const router = useRouter();
  const reduce = usePrefersReducedMotion();
  const panelId = useId();
  const groupName = useId();
  const [open, setOpen] = useState(false);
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
    <li className={styles.item} data-open={open ? '' : undefined}>
      <div className={styles.itemHead}>
        <div className={styles.itemMain}>
          <p className={styles.itemName}>
            <bdi>{name}</bdi>
            {selected !== 0 ? (
              <span className={styles.swapped}>{t('nutrition.swapped')}</span>
            ) : null}
          </p>
          <p className={styles.qty}>
            <bdi>
              {L(current.quantity)} {pick(current.unit, ctx.locale)}
            </bdi>
            {current.macros ? (
              <>
                <span aria-hidden className={styles.dot}>
                  ·
                </span>
                {L(current.macros.kcal)} {t('today.macro.kcal')}
              </>
            ) : null}
          </p>
          {item.note ? (
            <p className={styles.itemNote}>
              <bdi>{item.note}</bdi>
            </p>
          ) : null}
        </div>
        <button
          type="button"
          className={`${styles.swapBtn} cp-press`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          data-has-request={request?.status === 'open' ? '' : undefined}
          data-empty={alternatives === 0 ? '' : undefined}
        >
          <span>{t('nutrition.choices')}</span>
          {alternatives > 0 ? (
            <span className={styles.altCount}>
              {formatUiNumber(alternatives, ctx.locale)}
            </span>
          ) : null}
          <span className={styles.srOnly}> — {name}</span>
          <ChevronDown size={16} aria-hidden className={styles.chev} />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="panel"
            id={panelId}
            className={styles.panel}
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={reduce ? { duration: 0.15 } : spring.ui}
          >
            <div className={styles.panelInner}>
              <fieldset
                className={styles.options}
                aria-busy={pending || undefined}
              >
                <legend className={styles.legend}>
                  {t('nutrition.choicesFor', { name })}
                </legend>
                {alternatives > 0 ? (
                  <>
                    <p className={styles.fine}>
                      {ctx.canEdit
                        ? t('nutrition.choose')
                        : t('nutrition.oldVersion')}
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
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

function Meal({ meal, ctx }: { meal: MealView; ctx: Ctx }) {
  const t = cpCopy(ctx.locale);
  const L = (s: string) => localizeUiDigits(s, ctx.locale);
  const recipe = safeUrl(meal.recipeUrl);
  return (
    <section className={styles.meal} aria-label={pick(meal.name, ctx.locale)}>
      <header className={styles.mealHead}>
        <h3 className={styles.mealName}>
          <bdi>{pick(meal.name, ctx.locale)}</bdi>
        </h3>
        {meal.macros ? (
          <span className={styles.mealKcal}>
            {L(meal.macros.kcal)} {t('today.macro.kcal')}
          </span>
        ) : null}
      </header>
      {meal.note ? (
        <p className={styles.mealNote}>
          <bdi>{meal.note}</bdi>
        </p>
      ) : null}
      <ul className={styles.items}>
        {meal.items.map((item) => (
          <Item key={item.id} item={item} ctx={ctx} />
        ))}
      </ul>
      {recipe ? (
        <a
          className={`${styles.recipe} cp-press`}
          href={recipe}
          target="_blank"
          rel="noopener noreferrer"
        >
          <BookOpen size={16} aria-hidden />
          {t('nutrition.recipe')}
        </a>
      ) : null}
    </section>
  );
}

function DaySummary({ day, locale }: { day: DayView; locale: Locale }) {
  const t = cpCopy(locale);
  const L = (s: string) => localizeUiDigits(s, locale);
  const m = day.macros;
  const s = m ? shares(m) : null;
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
          {m ? (
            <p className={styles.figure}>
              {L(m.kcal)}
              <span className={styles.unit}>{t('today.macro.kcal')}</span>
            </p>
          ) : null}
        </div>
        {day.dayType ? (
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
      {s ? (
        <div className={styles.macroBar} aria-hidden>
          <span style={{ flexGrow: s.protein }} data-macro="protein" />
          <span style={{ flexGrow: s.carbs }} data-macro="carbs" />
          <span style={{ flexGrow: s.fat }} data-macro="fat" />
        </div>
      ) : null}
      {m ? (
        <dl className={styles.macros}>
          {(['protein', 'carbs', 'fat'] as const).map((k) => (
            <div key={k} className={styles.macro}>
              <dt>
                <span className={styles.swatch} data-macro={k} aria-hidden />
                {t(`today.macro.${k}`)}
              </dt>
              <dd>{L(t('today.macro.gram', { n: m[k] }))}</dd>
            </div>
          ))}
        </dl>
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
  const ctx: Ctx = { locale, mode, canEdit, planVersionId: view.planVersionId };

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

  const body = (d: DayView) => (
    <>
      <DaySummary day={d} locale={locale} />
      {d.note ? (
        <p className={tabStyles.dayNotes}>
          <bdi>{d.note}</bdi>
        </p>
      ) : null}
      {d.meals.length ? (
        <div className={styles.meals}>
          {d.meals.map((meal) => (
            <Meal key={meal.id} meal={meal} ctx={ctx} />
          ))}
        </div>
      ) : (
        <p className={tabStyles.empty}>{t('nutrition.empty')}</p>
      )}
    </>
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
        tabIndex={0}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active}
            className={styles.dayBody}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={spring.ui}
          >
            {day ? body(day) : null}
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  );
}
