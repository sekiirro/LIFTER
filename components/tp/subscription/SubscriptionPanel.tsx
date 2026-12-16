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
  CalendarClock,
  CircleCheck,
  CirclePause,
  Copy,
  KeyRound,
  Minus,
  Plus,
  Receipt,
  RotateCcw,
  Snowflake,
  Undo2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../ds/Overlays';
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
  renewal: { packageName: string; amount: string; currency: string } | null;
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
  onRenew?: () => Promise<ActionOutcome>;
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
    freezeTitle: 'Freeze',
    freezeHint:
      'Pausing moves the end date by the days actually frozen. Freezes start today (Cairo).',
    freezeNotRunning: 'Only a running subscription can be frozen.',
    freezeNotActivated:
      'Freezing is possible once the subscription is activated.',
    pause: 'Pause subscription',
    days: 'Days',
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
    accessTitle: 'Account access',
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
    freezeTitle: 'التجميد',
    freezeHint:
      'التجميد بيأخّر نهاية الاشتراك بعدد الأيام اللي اتجمّدت فعلًا. بيبدأ من النهارده (بتوقيت القاهرة).',
    freezeNotRunning: 'التجميد بيبقى للاشتراك الشغّال بس.',
    freezeNotActivated: 'التجميد متاح بعد ما الاشتراك يتفعّل.',
    pause: 'جمّد الاشتراك',
    days: 'أيام',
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
    accessTitle: 'الدخول للحساب',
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

  return (
    <div className="tp-sub" dir={dir}>
      <section className="tp-sub-summary" aria-labelledby="tp-sub-title">
        <div className="grid min-w-0 gap-1">
          <h2 id="tp-sub-title" className="tp-sub-h">
            {c.summary}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="tp-status"
              data-tone={toneOf(frozen ? 'frozen' : model.status)}
            >
              {frozen ? c.activeFreeze : model.statusLabel}
            </span>
            {model.packageName ? (
              <span className="text-subheadline text-label-secondary">
                · <bdi>{model.packageName}</bdi>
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
            <dd data-tone={left !== null && left <= 3 ? 'warn' : undefined}>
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
        {left !== null && model.purchasedDays ? (
          <div className="tp-sub-meter" aria-hidden>
            <span
              style={{
                inlineSize: `${Math.max(0, Math.min(100, (left / model.purchasedDays) * 100))}%`,
              }}
            />
          </div>
        ) : null}
      </section>

      <FreezeSection
        c={c}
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

      <RenewalSection
        c={c}
        renewal={model.renewal}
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
        <PreviewTag availability={availability} c={c} />
      </header>
      <p className="tp-sub-hint">{c.freezeHint}</p>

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
          <div className="tp-stepper" role="group" aria-label={c.days}>
            <button
              type="button"
              aria-label={c.fewer}
              disabled={!enabled || days <= 1}
              onClick={() => setDays((d) => Math.max(1, d - 1))}
            >
              <Minus size={16} aria-hidden />
            </button>
            <output aria-live="polite">
              <strong>{days}</strong> {c.days}
            </output>
            <button
              type="button"
              aria-label={c.more}
              disabled={!enabled || days >= 30}
              onClick={() => setDays((d) => Math.min(30, d + 1))}
            >
              <Plus size={16} aria-hidden />
            </button>
          </div>
          <input
            type="range"
            min={1}
            max={30}
            value={days}
            disabled={!enabled}
            aria-label={c.days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="tp-range"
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
            className="tp-sub-btn"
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

      {freezes ? (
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
  renewal,
  frozen,
  availability,
  onRenew,
}: {
  c: C;
  renewal: SubscriptionModel['renewal'];
  frozen: boolean;
  availability: ActionAvailability;
  onRenew?: SubscriptionActions['onRenew'];
}) {
  const [checked, setChecked] = useState(false);
  const [done, setDone] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enabled =
    availability.state !== 'unavailable' &&
    !busy &&
    !frozen &&
    Boolean(renewal);
  return (
    <section className="tp-sub-card" aria-labelledby="tp-renew-title">
      <header className="tp-sub-card-head">
        <Receipt size={18} aria-hidden />
        <h3 id="tp-renew-title">{c.renewalTitle}</h3>
        <PreviewTag availability={availability} c={c} />
      </header>
      <p className="tp-sub-hint">{c.renewalHint}</p>
      {done ? (
        <p className="tp-sub-success" role="status">
          <CircleCheck size={16} aria-hidden />
          {c.renewalDone}
        </p>
      ) : (
        <>
          {renewal ? (
            <p className="m-0 text-body font-semibold">
              {f(c.renewalFor, {
                p: renewal.packageName,
                a: renewal.amount,
                c: renewal.currency,
              })}
            </p>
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
            className="tp-sub-btn justify-self-start"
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
          renewal ? (
            <p className="m-0">
              {f(c.renewalFor, {
                p: renewal.packageName,
                a: renewal.amount,
                c: renewal.currency,
              })}
            </p>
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
          const result = await onRenew().catch(() => FAILED);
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement | null>(null);
  const enabled = availability.state !== 'unavailable';
  return (
    <section className="tp-sub-card" aria-labelledby="tp-access-title">
      <header className="tp-sub-card-head">
        <KeyRound size={18} aria-hidden />
        <h3 id="tp-access-title">{c.accessTitle}</h3>
        <PreviewTag availability={availability} c={c} />
      </header>
      <p className="tp-sub-hint">{c.accessHint}</p>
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
      ) : (
        <button
          type="button"
          className="tp-sub-btn justify-self-start"
          data-variant="secondary"
          disabled={!enabled || busy}
          aria-busy={busy || undefined}
          onClick={async () => {
            setError(null);
            if (!onRecovery) {
              setLink(
                'https://lifter.example/auth/recovery?token_hash=preview-only',
              );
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
          }}
        >
          {busy ? (
            <RotateCcw size={15} aria-hidden className="animate-spin" />
          ) : (
            <KeyRound size={15} aria-hidden />
          )}
          {c.generate}
        </button>
      )}
      {error ? (
        <p className="tp-sub-note" role="alert">
          {error}
        </p>
      ) : null}
      <Unavailable availability={availability} />
    </section>
  );
}
