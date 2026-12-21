'use client';

import { Lock, Pencil, Plus, X } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import {
  approveExternalPayrollAction,
  createPayrollSnapshotAction,
  postMonetaryPayrollInputAction,
  setBasicSalaryAction,
} from '../../../app/(app)/payroll/actions';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import { toMinor } from '../../../lib/platform-owner/team';
import type {
  EligibleEmployee,
  PayrollAdjustmentCategory,
  PayrollMarket,
  PayrollMonthState,
} from '../../../lib/workforce/payroll';
import type {
  PayrollDashboardRow,
  PayrollPaymentStatus,
} from '../../../lib/workforce/payroll-dashboard';
import { Button } from '../../ds/Button';
import { InfoTooltip } from '../../ds/InfoTooltip';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { TextField } from '../../ds/TextField';
import { useShellCopy } from '../../shell/wo/hooks';
import { AlertNotification } from '../../ui/AlertNotification';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { Sheet } from '../../ui/sheet-c25/Sheet';
import { money } from '../overview/format';
import { initials } from '../team/TeamDirectory';

const CURRENCIES: Record<PayrollMarket, string[]> = {
  Egypt: ['EGP'],
  International: ['EGP', 'USD', 'SAR'],
};
const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;

export type PayrollFeedback = {
  tone: 'success' | 'error';
  text: string;
} | null;

const SHEET_COPY = {
  en: {
    netPay: 'Net pay',
    breakdown: 'Salary breakdown',
    baseSalary: 'Basic salary',
    bonuses: 'Incentives',
    deductions: 'Deductions',
    corrections: 'Corrections',
    adjustments: 'Adjustments',
    addAdjustment: 'Add adjustment',
    noAdjustments: 'No adjustments recorded this month.',
    configureTitle: 'Configure basic salary',
    edit: 'Edit',
    cancel: 'Cancel',
    finalize: 'Finalize month',
    refinalize: 'Re-finalize',
    recordPayment: 'Record external payment',
    recordPaymentHint:
      'Records a payment you already sent outside LIFTER. Nothing is transferred here.',
    paidRecordedNote: 'Recorded as paid outside LIFTER. Month is closed.',
    draftNote: 'Estimated total. Finalize before recording payment.',
    finalizedNote: 'Finalized (v{n}). Ready to record external payment.',
    statuses: {
      no_salary: 'No salary',
      draft: 'Draft',
      frozen: 'Finalized',
      paid: 'Paid & recorded',
    } satisfies Record<PayrollPaymentStatus, string>,
  },
  ar: {
    netPay: 'صافي المستحق',
    breakdown: 'تفاصيل المرتب',
    baseSalary: 'المرتب الأساسي',
    bonuses: 'الحوافز',
    deductions: 'الخصومات',
    corrections: 'التعديلات',
    adjustments: 'التسويات',
    addAdjustment: 'أضف تسوية',
    noAdjustments: 'مفيش تسويات متسجلة الشهر ده.',
    configureTitle: 'حدد المرتب الأساسي',
    edit: 'تعديل',
    cancel: 'إلغاء',
    finalize: 'اعتماد الشهر',
    refinalize: 'إعادة الاعتماد',
    recordPayment: 'تسجيل الدفع الخارجي',
    recordPaymentHint:
      'بيسجّل دفعة اتبعتت برّه LIFTER. مفيش فلوس بتتحول من هنا.',
    paidRecordedNote: 'اتسجّل كمدفوع برّه LIFTER. الشهر مقفول.',
    draftNote: 'إجمالي تقديري. اعتمد الشهر قبل تسجيل الدفع.',
    finalizedNote: 'معتمد (نسخة {n}). جاهز لتسجيل الدفع الخارجي.',
    statuses: {
      no_salary: 'بدون مرتب',
      draft: 'مسودة',
      frozen: 'معتمد',
      paid: 'تم تسجيل الدفع',
    } satisfies Record<PayrollPaymentStatus, string>,
  },
} as const;

export function PayrollEmployeeSheet({
  open,
  onOpenChange,
  row,
  month,
  monthLabel,
  state,
  setState,
  loadFailed,
  preview,
  feedback,
  setFeedback,
  onReload,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: PayrollDashboardRow | null;
  month: string;
  monthLabel: string;
  state: PayrollMonthState;
  setState: (next: PayrollMonthState) => void;
  loadFailed: boolean;
  preview: boolean;
  feedback: PayrollFeedback;
  setFeedback: (next: PayrollFeedback) => void;
  onReload: () => void;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const sc = SHEET_COPY[locale === 'ar' ? 'ar' : 'en'];

  const [pending, start] = useTransition();
  const [confirmApprove, setConfirmApprove] = useState(false);

  const locked = Boolean(state.approval);
  const hasSalary = Boolean(state.salary);
  const hasSnapshot = Boolean(state.snapshot);
  const currency = state.salary?.currency ?? 'EGP';
  const effectiveMonth = `${month}-01`;
  const fmt = (minor: string, cur = currency) => money(minor, cur, locale);

  const fail = (status: string) =>
    setFeedback({
      tone: 'error',
      text:
        status === 'stale'
          ? t.prStale
          : status === 'salary_required'
            ? t.prSalaryRequired
            : status === 'currency_mismatch'
              ? t.prCurrencyMismatch
              : status === 'already_approved'
                ? t.prAlreadyApproved
                : status === 'amount_out_of_range'
                  ? t.prOutOfRange
                  : t.prFailed,
    });
  const ok = () =>
    setFeedback({
      tone: 'success',
      text: preview ? t.tmPreviewDone : t.prSaved,
    });

  const finalize = () => {
    if (!row) return;
    start(async () => {
      if (preview) {
        setState({
          ...state,
          snapshot: {
            id: 'snap',
            version: (state.snapshot?.version ?? 0) + 1,
            amountMinor: previewTotal(state),
            currency,
          },
        });
        ok();
        return;
      }
      const result = await createPayrollSnapshotAction({
        employeeId: row.userId,
        effectiveMonth,
      });
      if (result.status !== 'ok') return fail(result.status);
      ok();
      onReload();
    });
  };

  const recordPayment = () => {
    if (!row || !state.snapshot) return;
    const snapshot = state.snapshot;
    start(async () => {
      setConfirmApprove(false);
      if (preview) {
        setState({
          ...state,
          approval: {
            id: 'a',
            snapshotId: snapshot.id,
            snapshotVersion: snapshot.version,
            amountMinor: snapshot.amountMinor,
            currency: snapshot.currency,
          },
        });
        ok();
        return;
      }
      const result = await approveExternalPayrollAction({
        employeeId: row.userId,
        effectiveMonth,
        snapshotId: snapshot.id,
        snapshotVersion: snapshot.version,
        amountMinor: snapshot.amountMinor,
        currency: snapshot.currency,
        idempotencyKey: crypto.randomUUID(),
      });
      if (result.status !== 'ok') return fail(result.status);
      ok();
      onReload();
    });
  };

  const footer =
    row && !loadFailed && hasSalary ? (
      locked ? (
        <div className="po-pr-paid w-full">
          <Lock size={15} aria-hidden />
          <span className="text-footnote font-medium">
            {sc.paidRecordedNote}
          </span>
        </div>
      ) : (
        <div className="po-pr-sheet-footer">
          {hasSnapshot ? (
            <>
              <InfoTooltip
                label={sc.recordPayment}
                text={sc.recordPaymentHint}
              />
              <div className="po-pr-sheet-actions">
                <Button
                  size="md"
                  variant="gray"
                  disabled={pending}
                  onClick={finalize}
                >
                  {sc.refinalize}
                </Button>
                <Button
                  size="md"
                  disabled={pending}
                  onClick={() => setConfirmApprove(true)}
                >
                  {sc.recordPayment}
                </Button>
              </div>
            </>
          ) : (
            <>
              <InfoTooltip label={sc.finalize} text={t.prFreezeLead} />
              <div className="po-pr-sheet-actions">
                <Button size="md" disabled={pending} onClick={finalize}>
                  {sc.finalize}
                </Button>
              </div>
            </>
          )}
        </div>
      )
    ) : undefined;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side="end"
      size="lg"
      title={row ? row.displayName : t.payroll}
      description={
        row
          ? `${row.role === 'trainer' ? t.stRoleTrainer : t.stRoleSales}${
              row.workspaces.length > 0
                ? ` · ${
                    row.workspaces.length > 1
                      ? `${row.workspaces[0]!.name} +${row.workspaces.length - 1}`
                      : row.workspaces[0]!.name
                  }`
                : ''
            } · ${monthLabel}`
          : undefined
      }
      closeLabel={t.csClose}
      footer={footer}
    >
      {row ? (
        loadFailed ? (
          <div className="grid gap-3 py-4" data-testid="payroll-scope-error">
            <p className="m-0 text-body text-label">{t.prLoadFailed}</p>
            <button type="button" className="po-link-btn" onClick={onReload}>
              {t.ccRetry}
            </button>
          </div>
        ) : (
          <EmployeeMonthBody
            key={`${row.userId}:${month}`}
            employee={{
              userId: row.userId,
              displayName: row.displayName,
              role: row.role,
            }}
            month={month}
            monthLabel={monthLabel}
            state={state}
            setState={setState}
            preview={preview}
            feedback={feedback}
            setFeedback={setFeedback}
            reload={onReload}
          />
        )
      ) : null}

      {row ? (
        <ConfirmDialog
          open={confirmApprove}
          title={fill(t.prConfirmTitle, {
            amount: state.snapshot
              ? fmt(state.snapshot.amountMinor, state.snapshot.currency)
              : '—',
            name: row.displayName,
          })}
          description={t.prConfirmBody}
          confirmLabel={sc.recordPayment}
          cancelLabel={t.csCancel}
          loading={pending}
          onConfirm={recordPayment}
          onCancel={() => setConfirmApprove(false)}
        />
      ) : null}
    </Sheet>
  );
}

function EmployeeMonthBody({
  employee,
  month,
  monthLabel,
  state,
  setState,
  preview,
  feedback,
  setFeedback,
  reload,
}: {
  employee: EligibleEmployee;
  month: string;
  monthLabel: string;
  state: PayrollMonthState;
  setState: (next: PayrollMonthState) => void;
  preview: boolean;
  feedback: PayrollFeedback;
  setFeedback: (next: PayrollFeedback) => void;
  reload: () => void;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const sc = SHEET_COPY[locale === 'ar' ? 'ar' : 'en'];
  const [pending, start] = useTransition();
  const effectiveMonth = `${month}-01`;
  const locked = Boolean(state.approval);
  const currency = state.salary?.currency ?? 'EGP';
  const fmt = (minor: string, cur = currency) => money(minor, cur, locale);

  const [editingSalary, setEditingSalary] = useState(!state.salary);
  const [market, setMarket] = useState<PayrollMarket>(
    state.salary?.market ?? 'Egypt',
  );
  const [salaryCurrency, setSalaryCurrency] = useState(
    state.salary?.currency ?? 'EGP',
  );
  const [salaryAmount, setSalaryAmount] = useState('');
  const [salaryError, setSalaryError] = useState(false);
  const [confirmSalary, setConfirmSalary] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [category, setCategory] =
    useState<PayrollAdjustmentCategory>('incentive');
  const [supersedes, setSupersedes] = useState<string | null>(null);
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustError, setAdjustError] = useState(false);
  const intent = useRef<{
    fingerprint: string;
    key: string;
    reason: string;
  } | null>(null);

  const fail = (status: string) =>
    setFeedback({
      tone: 'error',
      text:
        status === 'stale'
          ? t.prStale
          : status === 'salary_required'
            ? t.prSalaryRequired
            : status === 'currency_mismatch'
              ? t.prCurrencyMismatch
              : status === 'already_approved'
                ? t.prAlreadyApproved
                : status === 'amount_out_of_range'
                  ? t.prOutOfRange
                  : t.prFailed,
    });
  const ok = () =>
    setFeedback({
      tone: 'success',
      text: preview ? t.tmPreviewDone : t.prSaved,
    });

  const saveSalary = () =>
    start(async () => {
      setConfirmSalary(false);
      if (preview) {
        setState({
          ...state,
          salary: {
            id: 's',
            revision: (state.salary?.revision ?? 0) + 1,
            amountMinor: toMinor(salaryAmount),
            currency: salaryCurrency,
            market,
          },
          snapshot: null,
        });
        setEditingSalary(false);
        ok();
        return;
      }
      const result = await setBasicSalaryAction({
        employeeId: employee.userId,
        effectiveMonth,
        market,
        currency: salaryCurrency,
        amount: salaryAmount,
        expectedRevision: state.salary?.revision ?? 0,
      });
      if (result.status !== 'ok') return fail(result.status);
      setEditingSalary(false);
      ok();
      reload();
    });

  const addAdjustment = () => {
    if (!AMOUNT.test(adjustAmount.trim()) || Number(adjustAmount) <= 0) {
      setAdjustError(true);
      return;
    }
    setAdjustError(false);
    const fingerprint = JSON.stringify([
      employee.userId,
      month,
      category,
      toMinor(adjustAmount),
      currency,
      supersedes,
    ]);
    if (!intent.current || intent.current.fingerprint !== fingerprint)
      intent.current = {
        fingerprint,
        key: crypto.randomUUID(),
        reason: crypto.randomUUID(),
      };
    const { key, reason } = intent.current;
    start(async () => {
      if (preview) {
        setState({
          ...state,
          inputs: [
            ...state.inputs,
            { id: key, category, amountMinor: toMinor(adjustAmount), currency },
          ],
          snapshot: null,
        });
        setAdjustAmount('');
        setSupersedes(null);
        setComposerOpen(false);
        intent.current = null;
        ok();
        return;
      }
      const result = await postMonetaryPayrollInputAction({
        employeeId: employee.userId,
        effectiveMonth,
        category,
        amount: adjustAmount,
        currency,
        reasonRef: reason,
        idempotencyKey: key,
        supersedesInputId: category === 'correction' ? supersedes : null,
      });
      if (result.status !== 'ok') return fail(result.status);
      intent.current = null;
      setAdjustAmount('');
      setSupersedes(null);
      setComposerOpen(false);
      ok();
      reload();
    });
  };

  let bonuses = 0n;
  let deductions = 0n;
  let corrections = 0n;
  for (const inp of state.inputs) {
    const amt = BigInt(inp.amountMinor);
    if (inp.category === 'incentive') bonuses += amt;
    else if (inp.category === 'deduction') deductions += amt;
    else corrections += amt;
  }

  const netMinor = state.approval
    ? state.approval.amountMinor
    : state.snapshot
      ? state.snapshot.amountMinor
      : state.salary
        ? previewTotal(state)
        : null;

  const status: PayrollPaymentStatus = state.approval
    ? 'paid'
    : state.snapshot
      ? 'frozen'
      : state.salary
        ? 'draft'
        : 'no_salary';

  const categoryLabel = (c: PayrollAdjustmentCategory) =>
    c === 'incentive'
      ? t.prIncentive
      : c === 'deduction'
        ? t.prDeduction
        : t.prCorrection;
  const salaryValid =
    AMOUNT.test(salaryAmount.trim()) && Number(salaryAmount) > 0;

  return (
    <div className="po-pr-sheet-wrap" data-testid="payroll-sheet-body">
      {feedback ? (
        <AlertNotification
          tone={feedback.tone}
          title={feedback.text}
          dismissLabel={t.csClose}
        />
      ) : null}

      <section
        className="po-pr-net-hero"
        data-status={status}
        data-testid="payroll-net-hero"
      >
        <div className="po-pr-net-top">
          <div className="po-pr-sheet-id">
            <span
              className="po-wd-tile po-tm-avatar"
              data-role={employee.role}
              aria-hidden
            >
              {initials(employee.displayName)}
            </span>
            <span className="text-footnote font-medium text-label-secondary">
              {sc.netPay}
            </span>
          </div>
          <span className="po-pr-badge" data-status={status}>
            {locked ? <Lock size={11} aria-hidden /> : null}
            {sc.statuses[status]}
          </span>
        </div>
        <div className="po-pr-net-amount" dir="ltr">
          {netMinor !== null ? fmt(netMinor, currency) : sc.statuses.no_salary}
        </div>
        <p className="m-0 text-footnote text-label-secondary">
          {status === 'paid'
            ? sc.paidRecordedNote
            : status === 'frozen' && state.snapshot
              ? fill(sc.finalizedNote, { n: state.snapshot.version })
              : status === 'draft'
                ? sc.draftNote
                : t.prNoSalary}
        </p>
      </section>

      {!state.salary || editingSalary ? (
        <section className="po-pr-card" aria-label={sc.configureTitle}>
          <div className="po-pr-card-head">
            <h3 className="po-pr-card-title">
              {sc.configureTitle}
              <InfoTooltip label={sc.configureTitle} text={t.prSalaryLead} />
            </h3>
            {state.salary ? (
              <button
                type="button"
                className="po-link-btn"
                onClick={() => setEditingSalary(false)}
              >
                {sc.cancel}
              </button>
            ) : null}
          </div>
          <div className="po-pr-form">
            <SegmentedControl<PayrollMarket>
              aria-label={t.prMarket}
              size="sm"
              value={market}
              onValueChange={(next) => {
                setMarket(next);
                if (!CURRENCIES[next].includes(salaryCurrency))
                  setSalaryCurrency('EGP');
              }}
              segments={[
                { value: 'Egypt', label: t.csEgypt },
                { value: 'International', label: t.csInternational },
              ]}
            />
            {CURRENCIES[market].length > 1 ? (
              <SegmentedControl<string>
                aria-label={t.csCurrency}
                size="sm"
                value={salaryCurrency}
                onValueChange={setSalaryCurrency}
                segments={CURRENCIES[market].map((c) => ({
                  value: c,
                  label: c,
                }))}
              />
            ) : null}
          </div>
          <div className="po-pr-form">
            <TextField
              label={t.csAmount}
              inputMode="decimal"
              dir="ltr"
              autoComplete="off"
              value={salaryAmount}
              error={salaryError ? t.csInvalidAmount : undefined}
              start={
                <span className="text-subheadline text-label-secondary">
                  {salaryCurrency}
                </span>
              }
              onChange={(e) =>
                setSalaryAmount(e.target.value.replace(/[^\d.]/g, ''))
              }
            />
            <Button
              size="lg"
              disabled={pending}
              onClick={() => {
                setSalaryError(!salaryValid);
                if (salaryValid) setConfirmSalary(true);
              }}
            >
              {state.salary ? t.prSave : t.prSetSalary}
            </Button>
          </div>
        </section>
      ) : (
        <section
          className="po-pr-card"
          aria-label={sc.breakdown}
          data-testid="payroll-breakdown"
        >
          <div className="po-pr-card-head">
            <h3 className="po-pr-card-title">{sc.breakdown}</h3>
            {!locked ? (
              <button
                type="button"
                className="po-link-btn inline-flex items-center gap-1"
                onClick={() => setEditingSalary(true)}
              >
                <Pencil size={12} aria-hidden />
                {sc.edit}
              </button>
            ) : null}
          </div>
          <dl className="po-pr-breakdown">
            <div className="po-pr-bd-row">
              <dt>
                <span>{sc.baseSalary}</span>
                <span className="text-caption-1 text-label-tertiary">
                  ·{' '}
                  {state.salary.market === 'Egypt'
                    ? t.csEgypt
                    : t.csInternational}{' '}
                  · {fill(t.prRevision, { n: state.salary.revision })}
                </span>
              </dt>
              <dd dir="ltr">
                {fmt(state.salary.amountMinor, state.salary.currency)}
              </dd>
            </div>
            {bonuses > 0n ? (
              <div className="po-pr-bd-row">
                <dt>{sc.bonuses}</dt>
                <dd dir="ltr" className="text-[var(--sys-green-text)]">
                  +{fmt(String(bonuses))}
                </dd>
              </div>
            ) : null}
            {deductions > 0n ? (
              <div className="po-pr-bd-row">
                <dt>{sc.deductions}</dt>
                <dd
                  dir="ltr"
                  className="text-[var(--sys-red-text,var(--destructive-fill))]"
                >
                  −{fmt(String(deductions))}
                </dd>
              </div>
            ) : null}
            {corrections !== 0n ? (
              <div className="po-pr-bd-row">
                <dt>{sc.corrections}</dt>
                <dd dir="ltr">{fmt(String(corrections))}</dd>
              </div>
            ) : null}
            {netMinor !== null ? (
              <div className="po-pr-bd-row" data-total="">
                <dt>{sc.netPay}</dt>
                <dd dir="ltr">{fmt(netMinor)}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      )}

      {state.salary && (state.inputs.length > 0 || !locked) ? (
        <section className="po-pr-card" aria-label={sc.adjustments}>
          <div className="po-pr-card-head">
            <h3 className="po-pr-card-title">
              {sc.adjustments}
              <InfoTooltip label={sc.adjustments} text={t.prAdjustLead} />
            </h3>
            {!locked ? (
              <button
                type="button"
                className="po-link-btn inline-flex items-center gap-1"
                onClick={() => {
                  setComposerOpen((v) => !v);
                  setSupersedes(null);
                  setAdjustError(false);
                }}
              >
                {composerOpen ? (
                  <>
                    <X size={13} aria-hidden />
                    {sc.cancel}
                  </>
                ) : (
                  <>
                    <Plus size={13} aria-hidden />
                    {sc.addAdjustment}
                  </>
                )}
              </button>
            ) : null}
          </div>

          {state.inputs.length > 0 ? (
            <ul className="po-pr-inputs">
              {state.inputs.map((input) => (
                <li
                  key={input.id}
                  data-picked={supersedes === input.id || undefined}
                >
                  <span className="po-pr-cat" data-cat={input.category}>
                    {categoryLabel(input.category)}
                  </span>
                  <span
                    className="text-subheadline font-semibold text-label tabular-nums"
                    dir="ltr"
                  >
                    {input.category === 'deduction' ? '−' : ''}
                    {fmt(input.amountMinor, input.currency)}
                  </span>
                  {!locked ? (
                    <button
                      type="button"
                      className="po-link-btn"
                      onClick={() => {
                        setCategory('correction');
                        setSupersedes(input.id);
                        setComposerOpen(true);
                      }}
                    >
                      {supersedes === input.id ? t.prCorrecting : t.prCorrect}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-footnote text-label-secondary">
              {sc.noAdjustments}
            </p>
          )}

          {!locked && composerOpen ? (
            <div className="grid gap-3 pt-1">
              <SegmentedControl<PayrollAdjustmentCategory>
                aria-label={t.prAddAdjust}
                size="sm"
                value={category}
                onValueChange={(next) => {
                  setCategory(next);
                  if (next !== 'correction') setSupersedes(null);
                }}
                segments={[
                  { value: 'incentive', label: t.prIncentive },
                  { value: 'deduction', label: t.prDeduction },
                  { value: 'correction', label: t.prCorrection },
                ]}
              />
              <div className="po-pr-form">
                <TextField
                  label={t.csAmount}
                  inputMode="decimal"
                  dir="ltr"
                  autoComplete="off"
                  value={adjustAmount}
                  error={adjustError ? t.csInvalidAmount : undefined}
                  start={
                    <span className="text-subheadline text-label-secondary">
                      {currency}
                    </span>
                  }
                  onChange={(e) =>
                    setAdjustAmount(e.target.value.replace(/[^\d.]/g, ''))
                  }
                />
                <Button
                  size="lg"
                  variant="tinted"
                  disabled={
                    pending || (category === 'correction' && !supersedes)
                  }
                  onClick={addAdjustment}
                >
                  {t.prAdd}
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <ConfirmDialog
        open={confirmSalary}
        title={fill(t.prSalaryTitle, { name: employee.displayName })}
        description={fill(t.prSalaryBody, {
          amount: salaryValid
            ? money(toMinor(salaryAmount), salaryCurrency, locale)
            : '—',
          month: monthLabel,
        })}
        confirmLabel={t.prSave}
        cancelLabel={t.csCancel}
        loading={pending}
        onConfirm={saveSalary}
        onCancel={() => setConfirmSalary(false)}
      />
    </div>
  );
}

function previewTotal(state: PayrollMonthState) {
  let total = BigInt(state.salary?.amountMinor ?? '0');
  for (const input of state.inputs) {
    if (input.category === 'incentive') total += BigInt(input.amountMinor);
    if (input.category === 'deduction') total -= BigInt(input.amountMinor);
    if (input.category === 'correction') total += BigInt(input.amountMinor);
  }
  return String(total);
}
