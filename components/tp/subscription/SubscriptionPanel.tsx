'use client';

/*
 * Subscription tab (T6-1, Decision E). One place for the trainer's authorized subscription work:
 *   summary  — status, package, access-until, days left (authoritative directory projection)
 *   freeze   — Pause (Apply 1–30 days, starts today), End early (Stop), Undo (Remove)
 *   renewal  — confirm an externally received renewal payment (policy-gated, TP-BG-03)
 *   access   — account recovery link, show-once (TP-BG-15)
 * Consequences are projected with the existing pure F13 freeze engine; nothing here invents rules.
 * `actions` decides what is live; in the showcase every action is simulated and labeled.
 */
import {
  AlertTriangle,
  CalendarClock,
  ChevronDown,
  CircleCheck,
  CirclePause,
  Copy,
  KeyRound,
  Receipt,
  RotateCcw,
  Snowflake,
  Undo2,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../../animate-ui/radix/dropdown-menu';
import { InfoTooltip } from '../../ds/InfoTooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ds/Overlays';
import { FreezeDurationSlider } from './FreezeDurationSlider';
import { useShellCopy } from '../../shell/wo/hooks';
import {
  addCairoDays,
  daysBetweenCairoDates,
} from '../../../lib/time/cairo-calendar';
import {
  projectFreezeEnd,
  type FreezeApplication,
} from '../../../lib/subscriptions/freeze-service';
import './subscription.css';

export type RenewalOptionModel = {
  offerId?: string;
  packageName: string;
  amount: string;
  currency: string;
  durationDays?: number;
  /** Agreed with the platform owner for this renewal. */
  planned?: boolean;
};

export type SubscriptionModel = {
  status:
    | 'active'
    | 'expiring'
    | 'expired'
    | 'frozen'
    | 'awaitingActivation'
    | 'pending'
    | 'refunded'
    | 'other';
  statusLabel: string;
  packageName: string | null;
  purchasedDays: number | null;
  /** Cairo date (YYYY-MM-DD) of the exclusive end, i.e. the first day without access. */
  endExclusive: string | null;
  today: string;
  /** Base end before freezes (showcase only; live route projects from facts when available). */
  baseEndExclusive?: string;
  freezes: FreezeApplication[] | null;
  renewal: RenewalOptionModel | null;
  renewalOptions?: RenewalOptionModel[];
};

export type ActionAvailability =
  | { state: 'live' }
  | { state: 'preview' }
  | { state: 'unavailable'; reason: string };

export type ActionOutcome =
  { status: 'ok' } | { status: 'error'; message: string };

export type SubscriptionActions = {
  freeze: ActionAvailability;
  renewal: ActionAvailability;
  recovery: ActionAvailability;
  onRecovery?: () => Promise<
    { status: 'ok'; link: string } | { status: 'error'; message: string }
  >;
  /* Live writes. Without them (showcase) each action is simulated locally. */
  onApply?: (days: number) => Promise<ActionOutcome>;
  onStop?: (freezeId: string) => Promise<ActionOutcome>;
  onRemove?: (freezeId: string) => Promise<ActionOutcome>;
  onRenew?: (offerId?: string) => Promise<ActionOutcome>;
};

const FAILED: ActionOutcome = { status: 'error', message: '' };

const COPY = {
  en: {
    summary: 'Subscription',
    accessUntil: 'Access until',
    daysLeft: '{n} days left',
    dayLeft: '1 day left',
    endsToday: 'Last day today',
    ended: 'Ended',
    noEnd: 'Starts when activated',
    of: 'of {n} days',
    planDays: '{n} days',
    freezeTitle: 'Freeze',
    freezeHint:
      'Pausing moves the end date by the days actually frozen. Freezes start today (Cairo).',
    freezeNotRunning: 'Only a running subscription can be frozen.',
    freezeNotActivated:
      'Freezing is possible once the subscription is activated.',
    pause: 'Pause subscription',
    days: 'Days',
    dayShort: 'd',
    reset: 'Reset to 7 days',
    fewer: 'Fewer days',
    more: 'More days',
    resumes: 'Resumes {d}',
    endMoves: 'End moves {a} → {b}',
    frozenNow: 'Frozen since {a} · resumes {b}',
    stop: 'End freeze today',
    stopHint: 'Keeps the {n} days already frozen. Access resumes today.',
    remove: 'Undo freeze',
    removeHint: 'Cancels it as if it never happened. No days are added.',
    history: 'Freeze history',
    noHistory: 'No freezes yet.',
    histPlanned: '{n} days from {d}',
    histStopped: 'Ended early after {n} days',
    histRemoved: 'Undone',
    confirm: 'Confirm',
    cancel: 'Cancel',
    applyQ: 'Pause for {n} days?',
    stopQ: 'End this freeze today?',
    removeQ: 'Undo this freeze?',
    done: 'Done',
    renewalTitle: 'Renewal payment',
    renewalHint:
      'Record a renewal the client already paid outside LIFTER. LIFTER doesn’t charge anyone.',
    renewalFor: '{p} · {a} {c}',
    renewalCheck: 'I received this payment from the client.',
    renewalConfirm: 'Confirm renewal',
    renewalDone: 'Renewal recorded. Receipt saved to the client’s history.',
    renewalFrozen: 'Unfreeze first — renewals can’t be recorded while frozen.',
    renewalPackage: 'Renewal package',
    renewalNewEnd: 'New access until {d}',
    renewalPlanned: 'Agreed for this renewal: a smaller package.',
    accessTitle: 'Account access',
    dangerZone: 'Danger zone',
    recoveryConfirmTitle: 'Create account recovery link?',
    accessHint:
      'Create a one-time link so the client can set a new password. Share it privately.',
    generate: 'Create recovery link',
    shownOnce: 'Shown once. It expires soon and can’t be shown again.',
    copy: 'Copy link',
    copied: 'Copied',
    preview: 'Preview — nothing is saved',
    activeFreeze: 'Frozen',
    statusL: 'Time left',
    histActive: 'Active now',
    packageL: 'Package',
  },
  ar: {
    summary: 'الاشتراك',
    accessUntil: 'متاح لحد',
    daysLeft: 'فاضل {n} يوم',
    dayLeft: 'فاضل يوم',
    endsToday: 'النهارده آخر يوم',
    ended: 'خلص',
    noEnd: 'بيبدأ أول ما يتفعّل',
    of: 'من {n} يوم',
    planDays: '{n} يوم',
    freezeTitle: 'التجميد',
    freezeHint:
      'التجميد بيأخّر نهاية الاشتراك بعدد الأيام اللي اتجمّدت فعلًا. بيبدأ من النهارده (بتوقيت القاهرة).',
    freezeNotRunning: 'التجميد بيبقى للاشتراك الشغّال بس.',
    freezeNotActivated: 'التجميد متاح بعد ما الاشتراك يتفعّل.',
    pause: 'جمّد الاشتراك',
    days: 'أيام',
    dayShort: 'ي',
    reset: 'رجّع لـ 7 أيام',
    fewer: 'أيام أقل',
    more: 'أيام أكتر',
    resumes: 'بيرجع {d}',
    endMoves: 'النهاية هتبقى {b} بدل {a}',
    frozenNow: 'متجمّد من {a} · بيرجع {b}',
    stop: 'وقّف التجميد النهارده',
    stopHint: 'هيتحسب الـ {n} يوم اللي اتجمّدوا. الاشتراك يرجع النهارده.',
    remove: 'الغي التجميد',
    removeHint: 'كأنه ما حصلش. مفيش أيام هتتضاف.',
    history: 'تجميدات قبل كده',
    noHistory: 'مفيش تجميدات لسه.',
    histPlanned: '{n} يوم من {d}',
    histStopped: 'اتوقف بدري بعد {n} يوم',
    histRemoved: 'اتلغى',
    confirm: 'تأكيد',
    cancel: 'إلغاء',
    applyQ: 'تجمّد {n} يوم؟',
    stopQ: 'توقّف التجميد ده النهارده؟',
    removeQ: 'تلغي التجميد ده؟',
    done: 'تمام',
    renewalTitle: 'دفع التجديد',
    renewalHint:
      'سجّل تجديد العميل دفعه برّه LIFTER. LIFTER مش بيسحب فلوس من حد.',
    renewalFor: '{p} · {a} {c}',
    renewalCheck: 'استلمت الدفعة دي من العميل.',
    renewalConfirm: 'أكّد التجديد',
    renewalDone: 'التجديد اتسجّل والإيصال اتحفظ في سجل العميل.',
    renewalFrozen: 'فك التجميد الأول — مينفعش تسجّل تجديد والاشتراك متجمّد.',
    renewalPackage: 'باقة التجديد',
    renewalNewEnd: 'متاح لحد {d}',
    renewalPlanned: 'المتفق عليه للتجديد ده: باقة أصغر.',
    accessTitle: 'الدخول للحساب',
    dangerZone: 'منطقة خطرة',
    recoveryConfirmTitle: 'تعمل لينك استرجاع للحساب؟',
    accessHint:
      'اعمل لينك مرة واحدة عشان العميل يعمل باسورد جديد. ابعته له على الخاص.',
    generate: 'اعمل لينك استرجاع',
    shownOnce: 'بيظهر مرة واحدة بس، وبينتهي بسرعة.',
    copy: 'انسخ اللينك',
    copied: 'اتنسخ',
    preview: 'معاينة — مفيش حاجة بتتحفظ',
    activeFreeze: 'متجمّد',
    statusL: 'المتبقي',
    histActive: 'شغّال دلوقتي',
    packageL: 'الباقة',
  },
} as const;

type C = (typeof COPY)['en'] | (typeof COPY)['ar'];
const f = (s: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce(
    (acc, [k, val]) => acc.replace(`{${k}}`, String(val)),
    s,
  );

export function SubscriptionPanel({
  model,
  actions,
}: {
  model: SubscriptionModel;
  actions: SubscriptionActions;
}) {
  const { locale, dir } = useShellCopy();
  const c = COPY[locale === 'ar' ? 'ar' : 'en'];
  const reducedMotion = useReducedMotion() === true;
  const enter = (delay: number) =>
    reducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 6 },
          animate: { opacity: 1, y: 0 },
          transition: {
            duration: 0.2,
            delay,
            ease: [0.22, 1, 0.36, 1] as const,
          },
        };
  const [simulated, setFreezes] = useState<FreezeApplication[] | null>(
    model.freezes,
  );
  // Live facts come from the server (refreshed after each write); never guess them.
  const freezes = actions.onApply ? model.freezes : simulated;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (call: () => Promise<ActionOutcome>) => {
    setBusy(true);
    setError(null);
    const result = await call().catch(() => FAILED);
    setBusy(false);
    if (result.status === 'error') setError(result.message);
  };
  const fmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
    [locale],
  );
  const day = (iso: string) => fmt.format(new Date(`${iso}T00:00:00Z`));

  // Effective end: with known base + freeze facts we project; otherwise the authoritative value.
  const endExclusive =
    model.baseEndExclusive && freezes
      ? projectFreezeEnd(model.baseEndExclusive, freezes).effectiveEndExclusive
      : model.endExclusive;
  const active = freezes?.find((fz) => {
    if (fz.removed || fz.stopDate) return false;
    const end = addCairoDays(fz.applyDate, fz.durationDays);
    return fz.applyDate <= model.today && model.today < end;
  });
  const frozen = Boolean(active) || model.status === 'frozen';
  const left = endExclusive
    ? daysBetweenCairoDates(model.today, endExclusive)
    : null;

  const heroTone = frozen ? 'frozen' : model.status;
  const progressPct =
    left !== null && model.purchasedDays
      ? Math.max(0, Math.min(100, (left / model.purchasedDays) * 100))
      : null;

  return (
    <motion.div className="tp-sub" dir={dir} {...enter(0)}>
      <section
        className="tp-sub-summary"
        data-tone={toneOf(heroTone)}
        aria-labelledby="tp-sub-title"
      >
        <div className="tp-sub-hero-id">
          <div className="tp-sub-hero-top">
            <h2 id="tp-sub-title" className="tp-sub-h">
              {model.packageName ? <bdi>{model.packageName}</bdi> : c.summary}
            </h2>
            <span className="tp-status" data-tone={toneOf(heroTone)}>
              {frozen ? c.activeFreeze : model.statusLabel}
            </span>
          </div>
          <div className="tp-sub-hero-meta">
            <span>{c.summary}</span>
            {model.purchasedDays ? (
              <span className="tp-sub-duration">
                · {f(c.planDays, { n: model.purchasedDays })}
              </span>
            ) : null}
          </div>
        </div>
        <dl className="tp-sub-facts">
          <div>
            <dt>{c.accessUntil}</dt>
            <dd>
              {endExclusive ? day(addCairoDays(endExclusive, -1)) : c.noEnd}
            </dd>
          </div>
          <div>
            <dt>{c.statusL}</dt>
            <dd
              data-tone={
                left !== null && left <= 0
                  ? 'ended'
                  : left !== null && left <= 3
                    ? 'warn'
                    : undefined
              }
            >
              {left === null
                ? '—'
                : left <= 0
                  ? c.ended
                  : left === 1
                    ? c.endsToday
                    : f(c.daysLeft, { n: left })}
            </dd>
          </div>
        </dl>
        {progressPct !== null ? (
          <div className="tp-sub-meter" aria-hidden>
            <span
              data-tone={toneOf(heroTone)}
              style={{ inlineSize: `${progressPct}%` }}
            />
          </div>
        ) : null}
      </section>

      <div className="tp-sub-grid">
        <div className="tp-sub-col">
          <FreezeSection
            c={c}
            dir={dir}
            day={day}
            today={model.today}
            endExclusive={endExclusive}
            active={active ?? null}
            frozenUnknown={model.status === 'frozen' && !active}
            notEligible={
              active || ['active', 'expiring', 'frozen'].includes(model.status)
                ? null
                : model.status === 'awaitingActivation' ||
                    model.status === 'pending'
                  ? c.freezeNotActivated
                  : c.freezeNotRunning
            }
            freezes={freezes}
            availability={actions.freeze}
            busy={busy}
            error={error}
            onApply={(days) => {
              const { onApply } = actions;
              if (onApply) void run(() => onApply(days));
              else
                setFreezes((prev) => [
                  ...(prev ?? []),
                  {
                    id: `preview-${Date.now()}`,
                    applyDate: model.today,
                    durationDays: days,
                  },
                ]);
            }}
            onStop={(id) => {
              const { onStop } = actions;
              if (onStop) void run(() => onStop(id));
              else
                setFreezes((prev) =>
                  (prev ?? []).map((fz) =>
                    fz.id === id ? { ...fz, stopDate: model.today } : fz,
                  ),
                );
            }}
            onRemove={(id) => {
              const { onRemove } = actions;
              if (onRemove) void run(() => onRemove(id));
              else
                setFreezes((prev) =>
                  (prev ?? []).map((fz) =>
                    fz.id === id ? { ...fz, removed: true } : fz,
                  ),
                );
            }}
          />
        </div>

        <div className="tp-sub-col">
          <RenewalSection
            c={c}
            dir={dir}
            day={day}
            today={model.today}
            status={model.status}
            endExclusive={endExclusive}
            renewal={model.renewal}
            renewalOptions={model.renewalOptions}
            frozen={frozen}
            availability={actions.renewal}
            onRenew={actions.onRenew}
          />
          <RecoverySection
            c={c}
            availability={actions.recovery}
            onRecovery={actions.onRecovery}
          />
        </div>
      </div>
    </motion.div>
  );
}

function toneOf(status: SubscriptionModel['status']) {
  return status === 'active'
    ? 'green'
    : status === 'expiring' || status === 'expired'
      ? 'red'
      : status === 'frozen' || status === 'pending'
        ? 'blue'
        : 'gray';
}

function Unavailable({ availability }: { availability: ActionAvailability }) {
  if (availability.state !== 'unavailable') return null;
  return <p className="tp-sub-note">{availability.reason}</p>;
}

function PreviewTag({
  availability,
  c,
}: {
  availability: ActionAvailability;
  c: C;
}) {
  return availability.state === 'preview' ? (
    <span className="tp-sub-preview">{c.preview}</span>
  ) : null;
}

function Confirm({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  destructive,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  destructive?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid gap-4">
        <DialogTitle className="m-0 text-title-3 font-semibold">
          {title}
        </DialogTitle>
        <DialogDescription asChild>
          <div className="grid gap-2 text-subheadline text-label-secondary">
            {body}
          </div>
        </DialogDescription>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="tp-sub-btn"
            data-variant="plain"
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="tp-sub-btn"
            data-variant={destructive ? 'destructive' : 'primary'}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FreezeSection({
  c,
  dir,
  day,
  today,
  endExclusive,
  active,
  frozenUnknown,
  notEligible,
  freezes,
  availability,
  busy,
  error,
  onApply,
  onStop,
  onRemove,
}: {
  c: C;
  dir: 'ltr' | 'rtl';
  day: (iso: string) => string;
  today: string;
  endExclusive: string | null;
  active: FreezeApplication | null;
  frozenUnknown: boolean;
  /** Why this subscription can't be frozen now (expired, not activated…); null when it can. */
  notEligible: string | null;
  freezes: FreezeApplication[] | null;
  availability: ActionAvailability;
  busy: boolean;
  error: string | null;
  onApply: (days: number) => void;
  onStop: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const [days, setDays] = useState(7);
  const [ask, setAsk] = useState<null | 'apply' | 'stop' | 'remove'>(null);
  const enabled = availability.state !== 'unavailable' && !busy;
  const resumeOn = addCairoDays(today, days);
  const newEnd = endExclusive ? addCairoDays(endExclusive, days) : null;
  const frozenSoFar = active
    ? daysBetweenCairoDates(active.applyDate, today)
    : 0;
  const lastDay = (exclusive: string) => day(addCairoDays(exclusive, -1));

  return (
    <section className="tp-sub-card" aria-labelledby="tp-freeze-title">
      <header className="tp-sub-card-head">
        <Snowflake size={18} aria-hidden />
        <h3 id="tp-freeze-title">{c.freezeTitle}</h3>
        <InfoTooltip label={c.freezeTitle} text={c.freezeHint} />
        <PreviewTag availability={availability} c={c} />
      </header>

      {active ? (
        <div className="tp-freeze-now">
          <p className="m-0 font-semibold">
            {f(c.frozenNow, {
              a: day(active.applyDate),
              b: day(addCairoDays(active.applyDate, active.durationDays)),
            })}
          </p>
          <div className="tp-freeze-choices">
            <div>
              <button
                type="button"
                className="tp-sub-btn"
                data-variant="secondary"
                disabled={!enabled}
                onClick={() => setAsk('stop')}
              >
                <CirclePause size={16} aria-hidden />
                {c.stop}
              </button>
              <p className="tp-sub-hint">{f(c.stopHint, { n: frozenSoFar })}</p>
            </div>
            <div>
              <button
                type="button"
                className="tp-sub-btn"
                data-variant="secondary"
                disabled={!enabled}
                onClick={() => setAsk('remove')}
              >
                <Undo2 size={16} aria-hidden />
                {c.remove}
              </button>
              <p className="tp-sub-hint">{c.removeHint}</p>
            </div>
          </div>
        </div>
      ) : frozenUnknown ? null : notEligible ? (
        <p className="tp-sub-note m-0">{notEligible}</p>
      ) : (
        <div className="tp-freeze-apply">
          <FreezeDurationSlider
            days={days}
            onDaysChange={setDays}
            disabled={!enabled}
            dir={dir}
            startDateLabel={day(today)}
            endDateLabel={day(resumeOn)}
            durationUnitLabel={c.days}
            dayUnitShort={c.dayShort}
            fewerLabel={c.fewer}
            moreLabel={c.more}
            resetLabel={c.reset}
            ariaLabel={c.days}
          />
          <ul className="tp-sub-consequences">
            <li>
              <CalendarClock size={15} aria-hidden />
              {f(c.resumes, { d: day(resumeOn) })}
            </li>
            {endExclusive && newEnd ? (
              <li>
                <CalendarClock size={15} aria-hidden />
                {f(c.endMoves, {
                  a: lastDay(endExclusive),
                  b: lastDay(newEnd),
                })}
              </li>
            ) : null}
          </ul>
          <button
            type="button"
            className="tp-sub-btn tp-sub-cta"
            data-variant="primary"
            disabled={!enabled}
            onClick={() => setAsk('apply')}
          >
            <Snowflake size={16} aria-hidden />
            {c.pause}
          </button>
        </div>
      )}
      {error ? (
        <p className="tp-sub-note" role="alert">
          {error}
        </p>
      ) : null}
      <Unavailable availability={availability} />

      {freezes && (!notEligible || freezes.length > 0) ? (
        <div className="grid gap-2">
          <h4 className="tp-sub-sub">{c.history}</h4>
          {freezes.length === 0 ? (
            <p className="tp-sub-hint">{c.noHistory}</p>
          ) : (
            <ul className="tp-sub-history">
              {[...freezes].reverse().map((fz) => (
                <li key={fz.id} data-removed={fz.removed || undefined}>
                  <span>
                    {f(c.histPlanned, {
                      n: fz.durationDays,
                      d: day(fz.applyDate),
                    })}
                  </span>
                  <span className="tp-sub-hint">
                    {fz.removed
                      ? c.histRemoved
                      : fz.stopDate
                        ? f(c.histStopped, {
                            n: daysBetweenCairoDates(fz.applyDate, fz.stopDate),
                          })
                        : active && fz.id === active.id
                          ? c.histActive
                          : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <Confirm
        open={ask === 'apply'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={f(c.applyQ, { n: days })}
        body={
          <>
            <p className="m-0">{f(c.resumes, { d: day(resumeOn) })}</p>
            {endExclusive && newEnd ? (
              <p className="m-0">
                {f(c.endMoves, {
                  a: lastDay(endExclusive),
                  b: lastDay(newEnd),
                })}
              </p>
            ) : null}
          </>
        }
        confirmLabel={c.pause}
        cancelLabel={c.cancel}
        onConfirm={() => onApply(days)}
      />
      <Confirm
        open={ask === 'stop'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={c.stopQ}
        body={<p className="m-0">{f(c.stopHint, { n: frozenSoFar })}</p>}
        confirmLabel={c.stop}
        cancelLabel={c.cancel}
        onConfirm={() => active && onStop(active.id)}
      />
      <Confirm
        open={ask === 'remove'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={c.removeQ}
        body={<p className="m-0">{c.removeHint}</p>}
        confirmLabel={c.remove}
        cancelLabel={c.cancel}
        destructive
        onConfirm={() => active && onRemove(active.id)}
      />
    </section>
  );
}

function RenewalSection({
  c,
  dir,
  day,
  today,
  status,
  endExclusive,
  renewal,
  renewalOptions,
  frozen,
  availability,
  onRenew,
}: {
  c: C;
  dir: 'ltr' | 'rtl';
  day: (iso: string) => string;
  today: string;
  status: SubscriptionModel['status'];
  endExclusive: string | null;
  renewal: SubscriptionModel['renewal'];
  renewalOptions?: RenewalOptionModel[];
  frozen: boolean;
  availability: ActionAvailability;
  onRenew?: SubscriptionActions['onRenew'];
}) {
  const options = useMemo(() => {
    if (renewalOptions && renewalOptions.length > 0) return renewalOptions;
    return renewal ? [renewal] : [];
  }, [renewal, renewalOptions]);
  const optionKey = (opt: RenewalOptionModel) => opt.offerId ?? opt.packageName;
  const defaultKey = renewal
    ? optionKey(renewal)
    : options[0]
      ? optionKey(options[0])
      : '';
  const [selectedKey, setSelectedKey] = useState(defaultKey);
  const activeOption =
    options.find((opt) => optionKey(opt) === selectedKey) ??
    options.find((opt) => optionKey(opt) === defaultKey) ??
    options[0] ??
    null;

  const [checked, setChecked] = useState(false);
  const [done, setDone] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enabled =
    availability.state !== 'unavailable' &&
    !busy &&
    !frozen &&
    Boolean(activeOption);

  const projectedNewEnd = activeOption?.durationDays
    ? day(
        addCairoDays(
          addCairoDays(
            status === 'expired' || !endExclusive || endExclusive < today
              ? today
              : endExclusive,
            activeOption.durationDays,
          ),
          -1,
        ),
      )
    : null;

  return (
    <section className="tp-sub-card" aria-labelledby="tp-renew-title">
      <header className="tp-sub-card-head">
        <Receipt size={18} aria-hidden />
        <h3 id="tp-renew-title">{c.renewalTitle}</h3>
        <InfoTooltip label={c.renewalTitle} text={c.renewalHint} />
        <PreviewTag availability={availability} c={c} />
      </header>
      {done ? (
        <p className="tp-sub-success" role="status">
          <CircleCheck size={16} aria-hidden />
          {c.renewalDone}
        </p>
      ) : (
        <>
          {activeOption ? (
            <div className="tp-renewal-ticket">
              {options.length > 1 ? (
                <DropdownMenu dir={dir}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      id="tp-renewal-package"
                      className="tp-renewal-trigger"
                      aria-label={c.renewalPackage}
                      disabled={
                        availability.state === 'unavailable' || busy || frozen
                      }
                    >
                      <span className="truncate">
                        <bdi>{activeOption.packageName}</bdi>
                        {activeOption.durationDays
                          ? ` · ${f(c.planDays, { n: activeOption.durationDays })}`
                          : ''}
                      </span>
                      <ChevronDown size={16} aria-hidden className="shrink-0" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className="tp-renewal-menu w-[var(--radix-dropdown-menu-trigger-width)] min-w-64"
                  >
                    <DropdownMenuRadioGroup
                      value={optionKey(activeOption)}
                      onValueChange={(nextKey) => {
                        setSelectedKey(nextKey);
                        setChecked(false);
                        setError(null);
                      }}
                    >
                      {options.map((opt) => (
                        <DropdownMenuRadioItem
                          key={optionKey(opt)}
                          value={optionKey(opt)}
                          className="tp-renewal-opt"
                        >
                          <div className="tp-renewal-opt-main">
                            <span className="tp-renewal-opt-name">
                              <bdi>{opt.packageName}</bdi>
                            </span>
                            <span className="tp-renewal-opt-price" dir="ltr">
                              {opt.amount}
                              {opt.currency ? ` ${opt.currency}` : ''}
                            </span>
                          </div>
                          {opt.durationDays ? (
                            <span className="tp-renewal-opt-meta">
                              {f(c.planDays, { n: opt.durationDays })}
                            </span>
                          ) : null}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <div className="tp-renewal-row">
                <span className="tp-renewal-pkg">
                  <bdi>{activeOption.packageName}</bdi>
                </span>
                <span className="tp-renewal-amount" dir="ltr">
                  {activeOption.amount}
                  {activeOption.currency ? ` ${activeOption.currency}` : ''}
                </span>
              </div>
              {activeOption.durationDays || projectedNewEnd ? (
                <div className="tp-renewal-meta">
                  {activeOption.durationDays ? (
                    <span>
                      {f(c.planDays, { n: activeOption.durationDays })}
                    </span>
                  ) : null}
                  {projectedNewEnd ? (
                    <span>{f(c.renewalNewEnd, { d: projectedNewEnd })}</span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
          {renewal?.planned &&
          activeOption &&
          optionKey(activeOption) === optionKey(renewal) ? (
            <p className="tp-sub-note">{c.renewalPlanned}</p>
          ) : null}
          {frozen && availability.state !== 'unavailable' ? (
            <p className="tp-sub-note">{c.renewalFrozen}</p>
          ) : null}
          <label className="tp-sub-check">
            <input
              type="checkbox"
              checked={checked}
              disabled={!enabled}
              onChange={(e) => setChecked(e.target.checked)}
            />
            {c.renewalCheck}
          </label>
          <button
            type="button"
            className="tp-sub-btn tp-sub-cta"
            data-variant="primary"
            disabled={!enabled || !checked}
            onClick={() => setAsk(true)}
          >
            {c.renewalConfirm}
          </button>
        </>
      )}
      {error ? (
        <p className="tp-sub-note" role="alert">
          {error}
        </p>
      ) : null}
      <Unavailable availability={availability} />
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title={c.renewalConfirm}
        body={
          activeOption ? (
            <>
              <p className="m-0">
                {f(c.renewalFor, {
                  p: activeOption.packageName,
                  a: activeOption.amount,
                  c: activeOption.currency,
                })}
              </p>
              {projectedNewEnd ? (
                <p className="m-0">
                  {f(c.renewalNewEnd, { d: projectedNewEnd })}
                </p>
              ) : null}
            </>
          ) : null
        }
        confirmLabel={c.confirm}
        cancelLabel={c.cancel}
        onConfirm={async () => {
          if (!onRenew) {
            setDone(true);
            return;
          }
          setBusy(true);
          setError(null);
          const result = await onRenew(activeOption?.offerId).catch(
            () => FAILED,
          );
          setBusy(false);
          if (result.status === 'ok') setDone(true);
          else setError(result.message);
        }}
      />
    </section>
  );
}

function RecoverySection({
  c,
  availability,
  onRecovery,
}: {
  c: C;
  availability: ActionAvailability;
  onRecovery?: SubscriptionActions['onRecovery'];
}) {
  // The link lives only in component memory: never logged, stored, or sent anywhere else.
  const [link, setLink] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement | null>(null);
  const enabled = availability.state !== 'unavailable';

  async function generateLink() {
    setError(null);
    if (!onRecovery) {
      setLink('https://lifter.example/auth/recovery?token_hash=preview-only');
      return;
    }
    setBusy(true);
    const result = await onRecovery().catch(() => ({
      status: 'error' as const,
      message: '',
    }));
    setBusy(false);
    if (result.status === 'ok') setLink(result.link);
    else setError(result.message);
  }

  return (
    <section
      className="tp-sub-danger"
      aria-labelledby="tp-access-title"
      data-testid="subscription-danger-zone"
    >
      <div className="tp-sub-danger-row">
        <div className="tp-sub-danger-info">
          <header className="tp-sub-danger-head">
            <AlertTriangle size={16} aria-hidden />
            <h3 id="tp-access-title">{c.dangerZone}</h3>
            <PreviewTag availability={availability} c={c} />
          </header>
          <p className="tp-sub-hint">
            <strong className="font-medium text-label">{c.accessTitle}:</strong>{' '}
            {c.accessHint}
          </p>
        </div>
        {!link ? (
          <button
            type="button"
            className="tp-sub-btn shrink-0"
            data-variant="destructive-subtle"
            disabled={!enabled || busy}
            aria-busy={busy || undefined}
            onClick={() => setAsk(true)}
          >
            {busy ? (
              <RotateCcw size={15} aria-hidden className="animate-spin" />
            ) : (
              <KeyRound size={15} aria-hidden />
            )}
            {c.generate}
          </button>
        ) : null}
      </div>

      {link ? (
        <div className="grid gap-2">
          <div className="tp-sub-link">
            <input
              ref={field}
              readOnly
              value={link}
              aria-label={c.accessTitle}
              dir="ltr"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              className="tp-sub-btn"
              data-variant="secondary"
              onClick={async () => {
                await navigator.clipboard
                  ?.writeText(link)
                  .catch(() => field.current?.select());
                setCopied(true);
              }}
            >
              <Copy size={15} aria-hidden />
              {copied ? c.copied : c.copy}
            </button>
          </div>
          <p className="tp-sub-note">{c.shownOnce}</p>
        </div>
      ) : null}
      {error ? (
        <p className="tp-sub-note" role="alert">
          {error}
        </p>
      ) : null}
      <Unavailable availability={availability} />
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title={c.recoveryConfirmTitle}
        body={<p className="m-0">{c.accessHint}</p>}
        confirmLabel={c.generate}
        cancelLabel={c.cancel}
        destructive
        onConfirm={() => void generateLink()}
      />
    </section>
  );
}
