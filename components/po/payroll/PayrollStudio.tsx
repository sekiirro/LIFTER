'use client';

/*
 * Payroll studio (P9-4). Designed from scratch (W9) over the existing F27 engine
 * (setBasicSalary, postMonetaryPayrollInput, createPayrollSnapshot, approveExternalPayroll,
 * getPayrollMonth). One employee-month reads as four steps: salary → adjustments → freeze →
 * mark as paid. The UI never adds money up itself: the frozen snapshot is the only total shown.
 * Approval states plainly that payment already happened outside LIFTER.
 */
import { Check, ChevronLeft, ChevronRight, Lock, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import {
  approveExternalPayrollAction,
  createPayrollSnapshotAction,
  getPayrollMonthAction,
  postMonetaryPayrollInputAction,
  setBasicSalaryAction,
} from '../../../app/(app)/payroll/actions';
import { searchPayrollEmployeesAction } from '../../../app/(app)/payroll/search-actions';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import { toMinor } from '../../../lib/platform-owner/team';
import type {
  EligibleEmployee,
  PayrollAdjustmentCategory,
  PayrollMarket,
  PayrollMonthState,
} from '../../../lib/workforce/payroll';
import { Button } from '../../ds/Button';
import { SegmentedControl } from '../../ds/SegmentedControl';
import { TextField } from '../../ds/TextField';
import { useShellCopy } from '../../shell/wo/hooks';
import { AlertNotification } from '../../ui/AlertNotification';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { money } from '../overview/format';
import { initials } from '../team/TeamDirectory';
import '../workspaces/workspaces.css';
import '../team/team.css';
import './payroll.css';

const EMPTY: PayrollMonthState = {
  salary: null,
  inputs: [],
  snapshot: null,
  approval: null,
};
const CURRENCIES: Record<PayrollMarket, string[]> = {
  Egypt: ['EGP'],
  International: ['EGP', 'USD', 'SAR'],
};
const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;

function shift(month: string, by: number) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

type Feedback = { tone: 'success' | 'error'; text: string } | null;

export function PayrollStudio({
  employees,
  nextEmployeeCursor: initialNextEmployeeCursor = null,
  initialMonth,
  initialState,
  preview = false,
}: {
  employees: EligibleEmployee[];
  nextEmployeeCursor?: string | null;
  initialMonth: string;
  initialState: PayrollMonthState | null;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const [query, setQuery] = useState('');
  const [employeeRows, setEmployeeRows] = useState(employees);
  const [nextEmployeeCursor, setNextEmployeeCursor] = useState(
    initialNextEmployeeCursor,
  );
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<EligibleEmployee | null>(
    employees[0] ?? null,
  );
  const [month, setMonth] = useState(initialMonth);
  const [state, setState] = useState<PayrollMonthState>(initialState ?? EMPTY);
  const [loadFailed, setLoadFailed] = useState(
    initialState === null && employees.length > 0,
  );
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [pending, start] = useTransition();
  const request = useRef(0);
  const searchRequest = useRef(0);
  const searchBusy = useRef(false);

  useEffect(() => {
    const requestId = ++searchRequest.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      searchBusy.current = true;
      const result = await searchPayrollEmployeesAction({
        text: query,
        cursor: null,
      });
      if (requestId === searchRequest.current) {
        setEmployeeRows(result.ok ? result.items : []);
        setNextEmployeeCursor(result.ok ? result.next : null);
        setSearching(false);
      }
      searchBusy.current = false;
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const loadNextEmployeePage = useCallback(async () => {
    if (
      nextEmployeeCursor &&
      !searchBusy.current &&
      !searching &&
      !loadingMore
    ) {
      const requestId = searchRequest.current;
      const cursor = nextEmployeeCursor;
      searchBusy.current = true;
      setLoadingMore(true);
      const result = await searchPayrollEmployeesAction({
        text: query,
        cursor,
      });
      if (requestId === searchRequest.current) {
        if (result.ok) {
          setEmployeeRows((current) => [...current, ...result.items]);
          setNextEmployeeCursor(result.next);
        } else {
          setNextEmployeeCursor(null);
        }
        setLoadingMore(false);
      }
      searchBusy.current = false;
    }
  }, [loadingMore, nextEmployeeCursor, query, searching]);

  useEffect(() => {
    const handleScroll = () => {
      const list = document.querySelector<HTMLElement>(
        '[data-payroll-employee-list]',
      );
      if (!list || window.scrollY === 0) return;
      if (list.getBoundingClientRect().bottom <= window.innerHeight + 48) {
        void loadNextEmployeePage();
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [loadNextEmployeePage]);

  const load = (employee: EligibleEmployee | null, nextMonth: string) => {
    setSelected(employee);
    setMonth(nextMonth);
    setFeedback(null);
    if (!employee) return;
    const id = ++request.current;
    if (preview) {
      setState(EMPTY);
      setLoadFailed(false);
      return;
    }
    start(async () => {
      const result = await getPayrollMonthAction({
        employeeId: employee.userId,
        effectiveMonth: `${nextMonth}-01`,
      });
      if (id !== request.current) return;
      setLoadFailed(result.status !== 'ok');
      setState(result.status === 'ok' ? result.data : EMPTY);
    });
  };
  const reload = () => load(selected, month);

  const monthLabel = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    },
  ).format(new Date(`${month}-01T00:00:00Z`));

  return (
    <main
      className="po-wd po-pr"
      dir={dir}
      data-payroll-page=""
      data-testid="payroll-studio"
    >
      <header className="po-wd-head">
        <div className="grid min-w-0 gap-1">
          <h1 className="m-0 text-large-title text-label">{t.payroll}</h1>
          <p className="m-0 text-subheadline text-label-secondary">
            {t.prLead}
          </p>
        </div>
        <nav className="po-pr-month" aria-label={monthLabel}>
          <button
            type="button"
            className="po-wd-page-btn"
            aria-label={t.prPrevMonth}
            onClick={() => load(selected, shift(month, -1))}
          >
            <ChevronLeft size={18} aria-hidden className="po-flip" />
          </button>
          <span className="text-headline text-label tabular-nums">
            {monthLabel}
          </span>
          <button
            type="button"
            className="po-wd-page-btn"
            aria-label={t.prNextMonth}
            onClick={() => load(selected, shift(month, 1))}
          >
            <ChevronRight size={18} aria-hidden className="po-flip" />
          </button>
        </nav>
      </header>

      {employeeRows.length === 0 && !searching ? (
        <div className="po-wd-empty">
          <p className="m-0 text-body text-label">
            {query.trim()
              ? fill(t.prNoMatch, { q: query.trim() })
              : t.prNoEmployees}
          </p>
        </div>
      ) : (
        <div className="po-pr-layout">
          <aside
            className="po-pr-people"
            aria-busy={searching || loadingMore || undefined}
          >
            <div className="po-wd-search">
              <Search size={16} aria-hidden className="po-wd-search-icon" />
              <input
                type="search"
                value={query}
                aria-label={t.prFind}
                placeholder={t.prFind}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {employeeRows.length === 0 && !searching ? (
              <p className="m-0 text-footnote text-label-secondary">
                {fill(t.prNoMatch, { q: query.trim() })}
              </p>
            ) : (
              <ul
                className="po-pr-list"
                data-payroll-employee-list=""
                onScroll={(event) => {
                  const list = event.currentTarget;
                  if (
                    list.scrollHeight - list.scrollTop - list.clientHeight <
                    48
                  )
                    void loadNextEmployeePage();
                }}
              >
                {employeeRows.map((employee) => (
                  <li key={employee.userId}>
                    <button
                      type="button"
                      className="po-pr-person"
                      aria-current={
                        selected?.userId === employee.userId || undefined
                      }
                      onClick={() => load(employee, month)}
                    >
                      <span
                        className="po-wd-tile po-tm-avatar"
                        data-role={employee.role}
                        aria-hidden
                      >
                        {initials(employee.displayName)}
                      </span>
                      <span className="grid min-w-0">
                        <bdi className="truncate text-subheadline font-semibold text-label">
                          {employee.displayName}
                        </bdi>
                        <span className="text-footnote text-label-secondary">
                          {employee.role === 'trainer'
                            ? t.stRoleTrainer
                            : t.stRoleSales}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section
            className="po-pr-month-card"
            aria-busy={pending || undefined}
          >
            {!selected ? (
              <p className="m-0 text-body text-label-secondary">{t.prSelect}</p>
            ) : loadFailed ? (
              <div
                className="grid gap-2 justify-items-start"
                data-testid="payroll-scope-error"
              >
                <p className="m-0 text-body text-label">{t.prLoadFailed}</p>
                <button type="button" className="po-link-btn" onClick={reload}>
                  {t.ccRetry}
                </button>
              </div>
            ) : (
              <EmployeeMonth
                key={`${selected.userId}:${month}`}
                employee={selected}
                month={month}
                monthLabel={monthLabel}
                state={state}
                setState={setState}
                preview={preview}
                feedback={feedback}
                setFeedback={setFeedback}
                reload={reload}
              />
            )}
          </section>
        </div>
      )}
    </main>
  );
}

function EmployeeMonth({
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
  feedback: Feedback;
  setFeedback: (next: Feedback) => void;
  reload: () => void;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  const [pending, start] = useTransition();
  const effectiveMonth = `${month}-01`;
  const locked = Boolean(state.approval);
  const currency = state.salary?.currency ?? 'EGP';
  const fmt = (minor: string, cur = currency) => money(minor, cur, locale);

  const [editing, setEditing] = useState(!state.salary);
  const [market, setMarket] = useState<PayrollMarket>(
    state.salary?.market ?? 'Egypt',
  );
  const [salaryCurrency, setSalaryCurrency] = useState(
    state.salary?.currency ?? 'EGP',
  );
  const [salaryAmount, setSalaryAmount] = useState('');
  const [salaryError, setSalaryError] = useState(false);
  const [confirmSalary, setConfirmSalary] = useState(false);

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
  const [confirmApprove, setConfirmApprove] = useState(false);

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
            afterApproval: false,
          },
          snapshot: null,
        });
        setEditing(false);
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
      setEditing(false);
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
            {
              id: key,
              category,
              amountMinor: toMinor(adjustAmount),
              currency,
              afterApproval: false,
            },
          ],
          snapshot: null,
        });
        setAdjustAmount('');
        setSupersedes(null);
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
      ok();
      reload();
    });
  };

  const freeze = () =>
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
        employeeId: employee.userId,
        effectiveMonth,
      });
      if (result.status !== 'ok') return fail(result.status);
      ok();
      reload();
    });

  const approve = () =>
    start(async () => {
      setConfirmApprove(false);
      const snapshot = state.snapshot;
      if (!snapshot) return;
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
        employeeId: employee.userId,
        effectiveMonth,
        snapshotId: snapshot.id,
        snapshotVersion: snapshot.version,
        amountMinor: snapshot.amountMinor,
        currency: snapshot.currency,
        idempotencyKey: crypto.randomUUID(),
      });
      if (result.status !== 'ok') return fail(result.status);
      ok();
      reload();
    });

  const categoryLabel = (c: PayrollAdjustmentCategory) =>
    c === 'incentive'
      ? t.prIncentive
      : c === 'deduction'
        ? t.prDeduction
        : t.prCorrection;
  const salaryValid =
    AMOUNT.test(salaryAmount.trim()) && Number(salaryAmount) > 0;

  return (
    <div className="grid gap-5">
      <header className="po-pr-who">
        <span
          className="po-wd-tile po-tm-avatar"
          data-role={employee.role}
          aria-hidden
        >
          {initials(employee.displayName)}
        </span>
        <div className="grid min-w-0">
          <h2 className="m-0 text-title-2 text-label">
            <bdi>{employee.displayName}</bdi>
          </h2>
          <span className="text-footnote text-label-secondary">
            {employee.role === 'trainer' ? t.stRoleTrainer : t.stRoleSales} ·{' '}
            {monthLabel}
          </span>
        </div>
        {locked ? (
          <span className="po-pr-locked">
            <Lock size={12} aria-hidden /> {t.prLocked}
          </span>
        ) : null}
      </header>

      {feedback ? (
        <AlertNotification
          tone={feedback.tone}
          title={feedback.text}
          dismissLabel={t.csClose}
        />
      ) : null}

      <ol className="po-pr-steps" data-testid="payroll-steps">
        <li data-done={state.salary ? '' : undefined}>
          <StepHead n={1} title={t.prStepSalary} done={Boolean(state.salary)} />
          <p className="m-0 text-footnote text-label-secondary">
            {t.prSalaryLead}
          </p>
          {state.salary && !editing ? (
            <div className="po-pr-line">
              <span className="text-title-3 font-semibold text-label tabular-nums">
                {fmt(state.salary.amountMinor, state.salary.currency)}
              </span>
              <span className="text-footnote text-label-secondary">
                {state.salary.market === 'Egypt'
                  ? t.csEgypt
                  : t.csInternational}{' '}
                · {fill(t.prRevision, { n: state.salary.revision })}
              </span>
              {!locked ? (
                <button
                  type="button"
                  className="po-link-btn"
                  onClick={() => setEditing(true)}
                >
                  {t.prChangeSalary}
                </button>
              ) : null}
            </div>
          ) : !locked ? (
            <div className="grid gap-3">
              {!state.salary ? (
                <p className="m-0 text-subheadline text-label">
                  {t.prNoSalary}
                </p>
              ) : null}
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
            </div>
          ) : null}
        </li>

        <li data-done={state.inputs.length ? '' : undefined}>
          <StepHead n={2} title={t.prStepAdjust} done={false} />
          <p className="m-0 text-footnote text-label-secondary">
            {t.prAdjustLead}
          </p>
          {state.inputs.length === 0 ? (
            <p className="m-0 text-subheadline text-label-secondary">
              {t.prNoAdjust}
            </p>
          ) : (
            <ul className="po-pr-inputs">
              {state.inputs.map((input) => (
                <li
                  key={input.id}
                  data-picked={supersedes === input.id || undefined}
                >
                  <span className="po-pr-cat" data-cat={input.category}>
                    {categoryLabel(input.category)}
                  </span>
                  <span className="text-body font-semibold text-label tabular-nums">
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
                      }}
                    >
                      {supersedes === input.id ? t.prCorrecting : t.prCorrect}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {!locked && state.salary ? (
            <div className="grid gap-3">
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
        </li>

        <li data-done={state.snapshot ? '' : undefined}>
          <StepHead
            n={3}
            title={t.prStepFreeze}
            done={Boolean(state.snapshot)}
          />
          <p className="m-0 text-footnote text-label-secondary">
            {t.prFreezeLead}
          </p>
          {state.snapshot ? (
            <div className="po-pr-line">
              <span className="text-footnote text-label-secondary">
                {fill(t.prFrozen, { n: state.snapshot.version })}
              </span>
              <span className="text-title-2 font-semibold text-label tabular-nums">
                {fmt(state.snapshot.amountMinor, state.snapshot.currency)}
              </span>
            </div>
          ) : (
            <p className="m-0 text-subheadline text-label-secondary">
              {t.prNotFrozen}
            </p>
          )}
          {!locked && state.salary ? (
            <Button
              size="lg"
              variant="gray"
              className="justify-self-start"
              disabled={pending}
              onClick={freeze}
            >
              {state.snapshot ? t.prRefreeze : t.prFreeze}
            </Button>
          ) : null}
        </li>

        <li data-done={locked ? '' : undefined}>
          <StepHead n={4} title={t.prStepApprove} done={locked} />
          {state.approval ? (
            <div className="po-pr-paid">
              <Check size={18} aria-hidden />
              <div className="grid">
                <span className="text-headline text-label">{t.prApproved}</span>
                <span className="text-footnote text-label-secondary">
                  {fill(t.prApprovedBody, {
                    amount: fmt(
                      state.approval.amountMinor,
                      state.approval.currency,
                    ),
                    name: employee.displayName,
                  })}
                </span>
              </div>
            </div>
          ) : (
            <>
              <p className="m-0 text-footnote text-label-secondary">
                {t.prApproveLead}
              </p>
              <Button
                size="lg"
                className="justify-self-start"
                disabled={pending || !state.snapshot}
                onClick={() => setConfirmApprove(true)}
              >
                {t.prApprove}
              </Button>
            </>
          )}
        </li>
      </ol>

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
      <ConfirmDialog
        open={confirmApprove}
        title={fill(t.prConfirmTitle, {
          amount: state.snapshot
            ? fmt(state.snapshot.amountMinor, state.snapshot.currency)
            : '—',
          name: employee.displayName,
        })}
        description={t.prConfirmBody}
        confirmLabel={t.prConfirm}
        cancelLabel={t.csCancel}
        loading={pending}
        onConfirm={approve}
        onCancel={() => setConfirmApprove(false)}
      />
    </div>
  );
}

/** Preview only: stands in for the server snapshot (the real total always comes from the engine). */
function previewTotal(state: PayrollMonthState) {
  let total = BigInt(state.salary?.amountMinor ?? '0');
  for (const input of state.inputs) {
    if (input.category === 'incentive') total += BigInt(input.amountMinor);
    if (input.category === 'deduction') total -= BigInt(input.amountMinor);
  }
  return String(total);
}

function StepHead({
  n,
  title,
  done,
}: {
  n: number;
  title: string;
  done: boolean;
}) {
  return (
    <div className="po-pr-step-head">
      <span className="po-pr-step-n" data-done={done || undefined} aria-hidden>
        {done ? <Check size={14} /> : n}
      </span>
      <h3 className="m-0 text-headline text-label">{title}</h3>
    </div>
  );
}
