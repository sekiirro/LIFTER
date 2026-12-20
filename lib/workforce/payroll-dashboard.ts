import type { EligibleEmployee, PayrollMonthState } from './payroll';

export type PayrollPaymentStatus = 'no_salary' | 'draft' | 'frozen' | 'paid';

export type PayrollDashboardRow = {
  userId: string;
  displayName: string;
  role: 'trainer' | 'sales';
  workspaces: { id: string; name: string }[];
  salaryMinor: string | null;
  salaryCurrency: string | null;
  bonusesMinor: string;
  deductionsMinor: string;
  correctionsMinor: string;
  netMinor: string | null;
  isFrozen: boolean;
  isPaid: boolean;
  paymentStatus: PayrollPaymentStatus;
  monthState: PayrollMonthState;
};

export type PayrollCurrencySummary = {
  currency: string;
  totalSalariesMinor: string;
  paidMinor: string;
  outstandingMinor: string;
};

export type PayrollDashboardData = {
  effectiveMonth: string;
  rows: PayrollDashboardRow[];
  workspaces: { id: string; name: string }[];
  currencies: PayrollCurrencySummary[];
  unconfiguredCount: number;
};

export function buildPayrollDashboardRow(
  employee: EligibleEmployee,
  workspaces: { id: string; name: string }[],
  state: PayrollMonthState,
): PayrollDashboardRow {
  let bonuses = 0n;
  let deductions = 0n;
  let corrections = 0n;

  for (const input of state.inputs) {
    const amt = BigInt(input.amountMinor);
    if (input.category === 'incentive') bonuses += amt;
    else if (input.category === 'deduction') deductions += amt;
    else corrections += amt;
  }

  const salaryMinor = state.salary?.amountMinor ?? null;
  const salaryCurrency = state.salary?.currency ?? null;
  const isPaid = Boolean(state.approval);
  const isFrozen = Boolean(state.snapshot);

  let netMinor: string | null = null;
  if (state.approval) {
    netMinor = state.approval.amountMinor;
  } else if (state.snapshot) {
    netMinor = state.snapshot.amountMinor;
  } else if (salaryMinor !== null) {
    netMinor = String(BigInt(salaryMinor) + bonuses - deductions + corrections);
  }

  const paymentStatus: PayrollPaymentStatus = isPaid
    ? 'paid'
    : isFrozen
      ? 'frozen'
      : salaryMinor !== null
        ? 'draft'
        : 'no_salary';

  return {
    userId: employee.userId,
    displayName: employee.displayName,
    role: employee.role,
    workspaces,
    salaryMinor,
    salaryCurrency,
    bonusesMinor: String(bonuses),
    deductionsMinor: String(deductions),
    correctionsMinor: String(corrections),
    netMinor,
    isFrozen,
    isPaid,
    paymentStatus,
    monthState: state,
  };
}

export function summarizePayrollDashboardRows(
  effectiveMonth: string,
  rows: PayrollDashboardRow[],
  workspaces: { id: string; name: string }[],
): PayrollDashboardData {
  const byCurrency = new Map<
    string,
    { total: bigint; paid: bigint; outstanding: bigint }
  >();
  let unconfiguredCount = 0;

  for (const row of rows) {
    if (row.salaryMinor === null || row.salaryCurrency === null) {
      unconfiguredCount += 1;
      continue;
    }
    const cur = row.salaryCurrency;
    const entry = byCurrency.get(cur) ?? {
      total: 0n,
      paid: 0n,
      outstanding: 0n,
    };
    const net = BigInt(row.netMinor ?? row.salaryMinor);
    entry.total += net;
    if (row.isPaid) {
      entry.paid += net;
    } else {
      entry.outstanding += net;
    }
    byCurrency.set(cur, entry);
  }

  const currencies: PayrollCurrencySummary[] = Array.from(byCurrency.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, totals]) => ({
      currency,
      totalSalariesMinor: String(totals.total),
      paidMinor: String(totals.paid),
      outstandingMinor: String(totals.outstanding),
    }));

  return {
    effectiveMonth,
    rows,
    workspaces,
    currencies,
    unconfiguredCount,
  };
}
