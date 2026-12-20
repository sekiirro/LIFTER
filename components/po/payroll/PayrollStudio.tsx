'use client';

/*
 * Payroll dashboard (P9-4 redesign): PageHeader (Priorities pattern) + currency-separated
 * monthly KPI summary cards + Clients-style Data Table + Side Sheet inspector over the
 * existing F27 payroll engine.
 */
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListFilter,
  Lock,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useCallback, useMemo, useRef, useState, useTransition } from 'react';
import {
  getPayrollDashboardAction,
  getPayrollMonthAction,
} from '../../../app/(app)/payroll/actions';
import { clientsTableCopy } from '../../../lib/client-directory/table-copy';
import type { Locale } from '../../../lib/design/preferences';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type {
  EligibleEmployee,
  PayrollMonthState,
} from '../../../lib/workforce/payroll';
import {
  buildPayrollDashboardRow,
  summarizePayrollDashboardRows,
  type PayrollDashboardData,
  type PayrollDashboardRow,
  type PayrollPaymentStatus,
} from '../../../lib/workforce/payroll-dashboard';
import { ColumnsControl } from '../../clients-table/ColumnsControl';
import NestedMenu, {
  type NestedMenuItem,
} from '../../clients-table/NestedMenu';
import '../../clients-table/clients-table.css';
import { InfoTooltip } from '../../ds/InfoTooltip';
import { PageHeader } from '../../ds/PageHeader';
import MorphingPageDots from '../../ui/MorphingPageDots';
import { useShellCopy } from '../../shell/wo/hooks';
import { integer, money } from '../overview/format';
import { initials } from '../team/TeamDirectory';
import '../team/team.css';
import '../workspaces/workspaces.css';
import {
  PayrollEmployeeSheet,
  type PayrollFeedback,
} from './PayrollEmployeeSheet';
import { PayrollTableSkeleton } from './PayrollSkeleton';
import './payroll.css';

const PAGE_SIZE = 25;

const EMPTY_MONTH: PayrollMonthState = {
  salary: null,
  inputs: [],
  snapshot: null,
  approval: null,
};

type PayrollColumnId =
  | 'employee'
  | 'workspace'
  | 'role'
  | 'baseSalary'
  | 'bonuses'
  | 'deductions'
  | 'netSalary'
  | 'status';

const ALL_COLUMNS: readonly PayrollColumnId[] = [
  'employee',
  'workspace',
  'role',
  'baseSalary',
  'bonuses',
  'deductions',
  'netSalary',
  'status',
];

const COL_WIDTHS: Record<PayrollColumnId, string> = {
  employee: 'minmax(168px, 1.4fr)',
  workspace: 'minmax(124px, 1fr)',
  role: 'minmax(76px, 0.6fr)',
  baseSalary: 'minmax(98px, 0.8fr)',
  bonuses: 'minmax(86px, 0.68fr)',
  deductions: 'minmax(88px, 0.68fr)',
  netSalary: 'minmax(102px, 0.82fr)',
  status: 'minmax(112px, 0.88fr)',
};

const NUMERIC_COLS = new Set<PayrollColumnId>([
  'baseSalary',
  'bonuses',
  'deductions',
  'netSalary',
]);

type SortKey = PayrollColumnId;
type SortDir = 'asc' | 'desc';

type PayrollFilterKey = 'workspace' | 'role' | 'status' | 'currency';
type PayrollFilters = Record<PayrollFilterKey, string[]>;

const EMPTY_FILTERS: PayrollFilters = {
  workspace: [],
  role: [],
  status: [],
  currency: [],
};

function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const DASH_COPY = {
  en: {
    today: 'Current month',
    kpiTotal: 'Total salaries',
    kpiPaid: 'Paid',
    kpiOutstanding: 'Outstanding',
    kpiUnconfigured: 'Without salary',
    staffCount: '{n} staff',
    allConfigured: 'All salaries set',
    clickToFilter: 'Click to filter',
    searchPlaceholder: 'Search by employee or workspace…',
    clearSearch: 'Clear search',
    filterBtn: 'Filter',
    clearFilters: 'Clear all',
    filters: {
      workspace: 'Workspace',
      role: 'Role',
      status: 'Status',
      currency: 'Currency',
    },
    statuses: {
      no_salary: 'No salary',
      draft: 'Draft',
      frozen: 'Frozen',
      paid: 'Paid & approved',
    } satisfies Record<PayrollPaymentStatus, string>,
    columns: {
      employee: 'Employee',
      workspace: 'Workspace',
      role: 'Role',
      baseSalary: 'Base salary',
      bonuses: 'Bonuses',
      deductions: 'Deductions',
      netSalary: 'Net salary',
      status: 'Status',
    } satisfies Record<PayrollColumnId, string>,
    notConfigured: 'Not set',
    projected: 'Est.',
    noRowsTitle: 'No matching employees',
    noRowsHint: 'Try adjusting your search or clearing active filters.',
    loadErr: 'Could not load payroll for this month.',
    showingCount: 'Showing {shown} of {total} employees',
  },
  ar: {
    today: 'الشهر الحالي',
    kpiTotal: 'إجمالي المرتبات',
    kpiPaid: 'المدفوع',
    kpiOutstanding: 'المتبقي',
    kpiUnconfigured: 'بدون مرتب',
    staffCount: '{n} موظف',
    allConfigured: 'كل المرتبات متسجلة',
    clickToFilter: 'اضغط للفلترة',
    searchPlaceholder: 'دوّر بالاسم أو مساحة العمل…',
    clearSearch: 'امسح البحث',
    filterBtn: 'فلتر',
    clearFilters: 'مسح الكل',
    filters: {
      workspace: 'مساحة العمل',
      role: 'الدور',
      status: 'الحالة',
      currency: 'العملة',
    },
    statuses: {
      no_salary: 'بدون مرتب',
      draft: 'مسودة',
      frozen: 'مجمّد',
      paid: 'مدفوع ومعتمد',
    } satisfies Record<PayrollPaymentStatus, string>,
    columns: {
      employee: 'الموظف',
      workspace: 'مساحة العمل',
      role: 'الدور',
      baseSalary: 'المرتب الأساسي',
      bonuses: 'الحوافز',
      deductions: 'الخصومات',
      netSalary: 'الصافي',
      status: 'الحالة',
    } satisfies Record<PayrollColumnId, string>,
    notConfigured: 'مش متحدد',
    projected: 'تقديري',
    noRowsTitle: 'مفيش موظفين مطابقين',
    noRowsHint: 'جرّب تغيّر البحث أو تمسح الفلاتر.',
    loadErr: 'تعذّر تحميل مرتبات الشهر ده.',
    showingCount: 'عرض {shown} من {total} موظف',
  },
} as const;

function fallbackDashboard(
  employees: EligibleEmployee[],
  month: string,
  initialState: PayrollMonthState | null,
): PayrollDashboardData {
  const rows = employees.map((emp, idx) =>
    buildPayrollDashboardRow(
      emp,
      [],
      idx === 0 && initialState ? initialState : EMPTY_MONTH,
    ),
  );
  return summarizePayrollDashboardRows(`${month}-01`, rows, []);
}

export function PayrollStudio({
  employees,
  initialMonth,
  initialState,
  initialDashboard,
  preview = false,
}: {
  employees: EligibleEmployee[];
  nextEmployeeCursor?: string | null;
  initialMonth: string;
  initialState: PayrollMonthState | null;
  initialDashboard?: PayrollDashboardData | null;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const lang: Locale = locale === 'ar' ? 'ar' : 'en';
  const t = poCopy(locale);
  const dc = DASH_COPY[lang];
  const ctCopy = useMemo(() => clientsTableCopy(lang), [lang]);
  const reducedMotion = useReducedMotion() === true;

  const [month, setMonth] = useState(initialMonth);
  const [dashboard, setDashboard] = useState<PayrollDashboardData>(
    () =>
      initialDashboard ??
      fallbackDashboard(employees, initialMonth, initialState),
  );
  const [monthLoading, setMonthLoading] = useState(false);
  const [monthError, setMonthError] = useState(false);

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<PayrollFilters>(EMPTY_FILTERS);
  const [visibleCols, setVisibleCols] = useState<Set<PayrollColumnId>>(
    () => new Set(ALL_COLUMNS),
  );
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: 'status',
    dir: 'desc',
  });
  const [page, setPage] = useState(1);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(
    employees[0]?.userId ?? null,
  );
  const [sheetState, setSheetState] = useState<PayrollMonthState>(
    initialState ?? EMPTY_MONTH,
  );
  const [sheetLoadFailed, setSheetLoadFailed] = useState(
    initialState === null && employees.length > 0 && !initialDashboard,
  );
  const [feedback, setFeedback] = useState<PayrollFeedback>(null);
  const [, startTransition] = useTransition();
  const monthReq = useRef(0);
  const sheetReq = useRef(0);

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${month}-01T00:00:00Z`)),
    [locale, month],
  );

  const refreshMonth = useCallback(
    async (targetMonth: string) => {
      if (preview) {
        setMonth(targetMonth);
        setDashboard((prev) =>
          summarizePayrollDashboardRows(
            `${targetMonth}-01`,
            prev.rows,
            prev.workspaces,
          ),
        );
        return;
      }
      const reqId = ++monthReq.current;
      setMonth(targetMonth);
      setMonthLoading(true);
      setMonthError(false);
      const res = await getPayrollDashboardAction(`${targetMonth}-01`);
      if (reqId !== monthReq.current) return;
      setMonthLoading(false);
      if (res.status === 'ok') {
        setDashboard(res.data);
      } else {
        setMonthError(true);
      }
    },
    [preview],
  );

  const openEmployeeSheet = useCallback(
    (row: PayrollDashboardRow) => {
      setSelectedId(row.userId);
      setFeedback(null);
      setSheetState(row.monthState);
      setSheetLoadFailed(false);
      setSheetOpen(true);
      if (preview) return;
      const reqId = ++sheetReq.current;
      startTransition(async () => {
        const res = await getPayrollMonthAction({
          employeeId: row.userId,
          effectiveMonth: `${month}-01`,
        });
        if (reqId !== sheetReq.current) return;
        if (res.status === 'ok') {
          setSheetState(res.data);
          setSheetLoadFailed(false);
        } else {
          setSheetLoadFailed(true);
        }
      });
    },
    [month, preview],
  );

  const selectedRow = useMemo(
    () => dashboard.rows.find((r) => r.userId === selectedId) ?? null,
    [dashboard.rows, selectedId],
  );

  const handleSheetStateUpdate = useCallback(
    (nextState: PayrollMonthState) => {
      setSheetState(nextState);
      if (!selectedId) return;
      setDashboard((prev) => {
        const nextRows = prev.rows.map((r) =>
          r.userId === selectedId
            ? buildPayrollDashboardRow(
                {
                  userId: r.userId,
                  displayName: r.displayName,
                  role: r.role,
                },
                r.workspaces,
                nextState,
              )
            : r,
        );
        return summarizePayrollDashboardRows(
          prev.effectiveMonth,
          nextRows,
          prev.workspaces,
        );
      });
    },
    [selectedId],
  );

  const reloadSelectedAndDashboard = useCallback(() => {
    if (!selectedRow) return;
    openEmployeeSheet(selectedRow);
    void refreshMonth(month);
  }, [month, openEmployeeSheet, refreshMonth, selectedRow]);

  const toggleFilter = useCallback((cat: PayrollFilterKey, val: string) => {
    setPage(1);
    setFilters((prev) => {
      const list = prev[cat];
      const next = list.includes(val)
        ? list.filter((v) => v !== val)
        : [...list, val];
      return { ...prev, [cat]: next };
    });
  }, []);

  const activeFilterCount =
    filters.workspace.length +
    filters.role.length +
    filters.status.length +
    filters.currency.length;

  const filterMenuItems = useMemo<NestedMenuItem[]>(() => {
    const leaf = (
      cat: PayrollFilterKey,
      val: string,
      label: string,
    ): NestedMenuItem => ({
      id: `${cat}:${val}`,
      label,
      checked: filters[cat].includes(val),
      keepOpen: true,
    });
    const out: NestedMenuItem[] = [];
    if (dashboard.workspaces.length > 0) {
      out.push({
        id: 'cat:workspace',
        label: dc.filters.workspace,
        items: dashboard.workspaces.map((ws) =>
          leaf('workspace', ws.id, ws.name),
        ),
      });
    }
    out.push({
      id: 'cat:role',
      label: dc.filters.role,
      items: [
        leaf('role', 'trainer', t.stRoleTrainer),
        leaf('role', 'sales', t.stRoleSales),
      ],
    });
    out.push({
      id: 'cat:status',
      label: dc.filters.status,
      items: (['no_salary', 'draft', 'frozen', 'paid'] as const).map((st) =>
        leaf('status', st, dc.statuses[st]),
      ),
    });
    out.push({
      id: 'cat:currency',
      label: dc.filters.currency,
      items: ['EGP', 'USD', 'SAR'].map((cur) => leaf('currency', cur, cur)),
    });
    return out;
  }, [dashboard.workspaces, dc, filters, t.stRoleSales, t.stRoleTrainer]);

  const filteredAndSortedRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = dashboard.rows.filter((row) => {
      if (q) {
        const nameMatch = row.displayName.toLowerCase().includes(q);
        const wsMatch = row.workspaces.some((w) =>
          w.name.toLowerCase().includes(q),
        );
        if (!nameMatch && !wsMatch) return false;
      }
      if (
        filters.workspace.length > 0 &&
        !row.workspaces.some((w) => filters.workspace.includes(w.id))
      ) {
        return false;
      }
      if (filters.role.length > 0 && !filters.role.includes(row.role)) {
        return false;
      }
      if (
        filters.status.length > 0 &&
        !filters.status.includes(row.paymentStatus)
      ) {
        return false;
      }
      if (
        filters.currency.length > 0 &&
        (!row.salaryCurrency || !filters.currency.includes(row.salaryCurrency))
      ) {
        return false;
      }
      return true;
    });

    const mult = sort.dir === 'asc' ? 1 : -1;
    const statusOrder: Record<PayrollPaymentStatus, number> = {
      no_salary: 0,
      draft: 1,
      frozen: 2,
      paid: 3,
    };
    const bigVal = (v: string | null) => (v === null ? -1n : BigInt(v));

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sort.key) {
        case 'employee':
          cmp = a.displayName.localeCompare(b.displayName);
          break;
        case 'workspace':
          cmp = (a.workspaces[0]?.name ?? '').localeCompare(
            b.workspaces[0]?.name ?? '',
          );
          break;
        case 'role':
          cmp = a.role.localeCompare(b.role);
          break;
        case 'baseSalary': {
          const av = bigVal(a.salaryMinor);
          const bv = bigVal(b.salaryMinor);
          cmp = av < bv ? -1 : av > bv ? 1 : 0;
          break;
        }
        case 'bonuses': {
          const av = BigInt(a.bonusesMinor);
          const bv = BigInt(b.bonusesMinor);
          cmp = av < bv ? -1 : av > bv ? 1 : 0;
          break;
        }
        case 'deductions': {
          const av = BigInt(a.deductionsMinor);
          const bv = BigInt(b.deductionsMinor);
          cmp = av < bv ? -1 : av > bv ? 1 : 0;
          break;
        }
        case 'netSalary': {
          const av = bigVal(a.netMinor);
          const bv = bigVal(b.netMinor);
          cmp = av < bv ? -1 : av > bv ? 1 : 0;
          break;
        }
        case 'status':
          cmp = statusOrder[a.paymentStatus] - statusOrder[b.paymentStatus];
          break;
      }
      if (cmp === 0) cmp = a.displayName.localeCompare(b.displayName);
      return cmp * mult;
    });
  }, [dashboard.rows, filters, query, sort]);

  const activeCols = useMemo(
    () => ALL_COLUMNS.filter((c) => visibleCols.has(c)),
    [visibleCols],
  );
  const gridColsCss = useMemo(
    () => activeCols.map((c) => COL_WIDTHS[c]).join(' '),
    [activeCols],
  );

  const toggleSort = (key: SortKey) => {
    setPage(1);
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    );
  };

  const totalPages = Math.max(
    1,
    Math.ceil(filteredAndSortedRows.length / PAGE_SIZE),
  );
  const safePage = Math.min(page, totalPages);
  const rangeStart =
    filteredAndSortedRows.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(filteredAndSortedRows.length, safePage * PAGE_SIZE);
  const fmt = useCallback((n: number) => integer(n, locale), [locale]);
  const pagedRows = useMemo(() => {
    const startIdx = (safePage - 1) * PAGE_SIZE;
    return filteredAndSortedRows.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredAndSortedRows, safePage]);

  const paidCount = useMemo(
    () => dashboard.rows.filter((r) => r.isPaid).length,
    [dashboard.rows],
  );
  const outstandingCount = useMemo(
    () =>
      dashboard.rows.filter((r) => r.salaryMinor !== null && !r.isPaid).length,
    [dashboard.rows],
  );

  const filterChips = useMemo(() => {
    const chips: { cat: PayrollFilterKey; val: string; label: string }[] = [];
    for (const id of filters.workspace) {
      const ws = dashboard.workspaces.find((w) => w.id === id);
      chips.push({
        cat: 'workspace',
        val: id,
        label: `${dc.filters.workspace}: ${ws?.name ?? id}`,
      });
    }
    for (const r of filters.role) {
      chips.push({
        cat: 'role',
        val: r,
        label: `${dc.filters.role}: ${r === 'trainer' ? t.stRoleTrainer : t.stRoleSales}`,
      });
    }
    for (const s of filters.status) {
      chips.push({
        cat: 'status',
        val: s,
        label: `${dc.filters.status}: ${dc.statuses[s as PayrollPaymentStatus] ?? s}`,
      });
    }
    for (const cur of filters.currency) {
      chips.push({
        cat: 'currency',
        val: cur,
        label: `${dc.filters.currency}: ${cur}`,
      });
    }
    return chips;
  }, [dashboard.workspaces, dc, filters, t.stRoleSales, t.stRoleTrainer]);

  const unconfiguredFilterActive =
    filters.status.length === 1 && filters.status[0] === 'no_salary';

  const enterMotion = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 6 },
        animate: { opacity: 1, y: 0 },
        transition: {
          duration: 0.2,
          ease: [0.22, 1, 0.36, 1] as const,
        },
      };

  return (
    <motion.main
      className="po-pr-page"
      dir={dir}
      data-payroll-page=""
      data-testid="payroll-studio"
      {...enterMotion}
    >
      <PageHeader
        icon={<Wallet size={18} />}
        title={t.payroll}
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <span>{monthLabel}</span>
            <InfoTooltip label={t.payroll} text={t.prLead} />
          </span>
        }
        actions={
          <div className="po-pr-head-actions">
            {month !== initialMonth ? (
              <button
                type="button"
                className="po-pr-today-btn"
                onClick={() => void refreshMonth(initialMonth)}
              >
                {dc.today}
              </button>
            ) : null}
            <nav className="po-pr-month" aria-label={monthLabel}>
              <button
                type="button"
                className="po-pr-month-btn"
                aria-label={t.prPrevMonth}
                disabled={monthLoading}
                onClick={() => void refreshMonth(shiftMonth(month, -1))}
              >
                <ChevronLeft size={16} aria-hidden className="po-flip" />
              </button>
              <span className="po-pr-month-label">{monthLabel}</span>
              <button
                type="button"
                className="po-pr-month-btn"
                aria-label={t.prNextMonth}
                disabled={monthLoading}
                onClick={() => void refreshMonth(shiftMonth(month, 1))}
              >
                <ChevronRight size={16} aria-hidden className="po-flip" />
              </button>
            </nav>
          </div>
        }
      />

      <section
        className="po-pr-kpis"
        aria-label={t.payroll}
        data-testid="payroll-kpis"
      >
        <div className="po-pr-kpi">
          <div className="po-pr-kpi-top">
            <span className="po-pr-kpi-label">{dc.kpiTotal}</span>
            <span className="po-pr-kpi-icon" data-tone="blue" aria-hidden>
              <Wallet size={15} />
            </span>
          </div>
          <div className="po-pr-kpi-values">
            {dashboard.currencies.length === 0 ? (
              <span className="po-pr-kpi-val">—</span>
            ) : (
              dashboard.currencies.map((c, idx) => (
                <motion.span
                  key={`${month}:${c.currency}`}
                  initial={reducedMotion ? false : { opacity: 0.6, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className={idx === 0 ? 'po-pr-kpi-val' : 'po-pr-kpi-val-sub'}
                >
                  <bdi dir="ltr">
                    {money(c.totalSalariesMinor, c.currency, locale)}
                  </bdi>
                </motion.span>
              ))
            )}
          </div>
          <span className="po-pr-kpi-meta">
            {fill(dc.staffCount, { n: fmt(dashboard.rows.length) })}
          </span>
        </div>

        <div className="po-pr-kpi">
          <div className="po-pr-kpi-top">
            <span className="po-pr-kpi-label">{dc.kpiPaid}</span>
            <span className="po-pr-kpi-icon" data-tone="green" aria-hidden>
              <CheckCircle2 size={15} />
            </span>
          </div>
          <div className="po-pr-kpi-values">
            {dashboard.currencies.length === 0 ? (
              <span className="po-pr-kpi-val">—</span>
            ) : (
              dashboard.currencies.map((c, idx) => (
                <motion.span
                  key={`${month}:${c.currency}`}
                  initial={reducedMotion ? false : { opacity: 0.6, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className={idx === 0 ? 'po-pr-kpi-val' : 'po-pr-kpi-val-sub'}
                >
                  <bdi dir="ltr">{money(c.paidMinor, c.currency, locale)}</bdi>
                </motion.span>
              ))
            )}
          </div>
          <span className="po-pr-kpi-meta">
            {fill(dc.staffCount, { n: fmt(paidCount) })}
          </span>
        </div>

        <div className="po-pr-kpi">
          <div className="po-pr-kpi-top">
            <span className="po-pr-kpi-label">{dc.kpiOutstanding}</span>
            <span className="po-pr-kpi-icon" data-tone="orange" aria-hidden>
              <Clock size={15} />
            </span>
          </div>
          <div className="po-pr-kpi-values">
            {dashboard.currencies.length === 0 ? (
              <span className="po-pr-kpi-val">—</span>
            ) : (
              dashboard.currencies.map((c, idx) => (
                <motion.span
                  key={`${month}:${c.currency}`}
                  initial={reducedMotion ? false : { opacity: 0.6, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className={idx === 0 ? 'po-pr-kpi-val' : 'po-pr-kpi-val-sub'}
                >
                  <bdi dir="ltr">
                    {money(c.outstandingMinor, c.currency, locale)}
                  </bdi>
                </motion.span>
              ))
            )}
          </div>
          <span className="po-pr-kpi-meta">
            {fill(dc.staffCount, { n: fmt(outstandingCount) })}
          </span>
        </div>

        <button
          type="button"
          className="po-pr-kpi"
          data-interactive=""
          data-active={unconfiguredFilterActive || undefined}
          onClick={() => {
            setPage(1);
            setFilters((prev) => ({
              ...prev,
              status: unconfiguredFilterActive ? [] : ['no_salary'],
            }));
          }}
        >
          <div className="po-pr-kpi-top">
            <span className="po-pr-kpi-label">{dc.kpiUnconfigured}</span>
            <span className="po-pr-kpi-icon" aria-hidden>
              <AlertCircle size={15} />
            </span>
          </div>
          <div className="po-pr-kpi-values">
            <motion.span
              key={`${month}:${dashboard.unconfiguredCount}`}
              initial={reducedMotion ? false : { opacity: 0.6, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="po-pr-kpi-val"
            >
              {fmt(dashboard.unconfiguredCount)}
            </motion.span>
          </div>
          <span className="po-pr-kpi-meta">
            {dashboard.unconfiguredCount === 0
              ? dc.allConfigured
              : dc.clickToFilter}
          </span>
        </button>
      </section>

      <section className="ct-shell" aria-label={t.payroll}>
        <div className="ct-toolbar">
          <div className="po-pr-toolbar-row">
            <div className="po-pr-search-wrap">
              <div className="po-pr-search-box">
                <Search
                  size={16}
                  aria-hidden
                  className="text-label-tertiary shrink-0"
                />
                <input
                  type="search"
                  value={query}
                  aria-label={dc.searchPlaceholder}
                  placeholder={dc.searchPlaceholder}
                  onChange={(e) => {
                    setPage(1);
                    setQuery(e.target.value);
                  }}
                />
                {query ? (
                  <button
                    type="button"
                    className="po-pr-search-clear"
                    aria-label={dc.clearSearch}
                    onClick={() => {
                      setPage(1);
                      setQuery('');
                    }}
                  >
                    <X size={12} aria-hidden />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="po-pr-toolbar-actions">
              <NestedMenu
                items={filterMenuItems}
                rootTitle={ctCopy.toolbar.filterTitle}
                triggerLabel={dc.filterBtn}
                triggerIcon={<ListFilter size={16} aria-hidden="true" />}
                triggerBadge={
                  activeFilterCount > 0 ? (
                    <span
                      className="ct-count"
                      data-testid="payroll-filter-count"
                    >
                      {activeFilterCount}
                    </span>
                  ) : null
                }
                align="start"
                dir={dir}
                backLabel={ctCopy.toolbar.back}
                emptyLabel={ctCopy.toolbar.nothingHere}
                onSelect={(item) => {
                  if (!item.id) return;
                  const [cat, val] = item.id.split(':') as [
                    PayrollFilterKey,
                    string,
                  ];
                  if (cat && val) toggleFilter(cat, val);
                }}
              />
              <ColumnsControl<PayrollColumnId>
                columns={ALL_COLUMNS}
                pinnedColumn="employee"
                columnLabels={dc.columns}
                isVisible={(id) => visibleCols.has(id)}
                onToggle={(id, visible) => {
                  if (id === 'employee') return;
                  setVisibleCols((prev) => {
                    const next = new Set(prev);
                    if (visible) next.add(id);
                    else next.delete(id);
                    return next;
                  });
                }}
                onReset={() => setVisibleCols(new Set(ALL_COLUMNS))}
                resetDisabled={visibleCols.size === ALL_COLUMNS.length}
                copy={ctCopy}
                dir={dir}
              />
            </div>
          </div>

          {filterChips.length > 0 ? (
            <div className="ct-chips">
              {filterChips.map((chip) => (
                <span key={`${chip.cat}:${chip.val}`} className="ct-chip">
                  <span>{chip.label}</span>
                  <button
                    type="button"
                    aria-label={`${dc.clearFilters} ${chip.label}`}
                    onClick={() => toggleFilter(chip.cat, chip.val)}
                  >
                    <X aria-hidden="true" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                className="ct-clear"
                onClick={() => setFilters(EMPTY_FILTERS)}
              >
                {dc.clearFilters}
              </button>
            </div>
          ) : null}
        </div>

        {monthError ? (
          <div className="po-pr-state" data-testid="payroll-month-error">
            <p className="po-pr-state-title">{dc.loadErr}</p>
            <button
              type="button"
              className="ct-tool"
              onClick={() => void refreshMonth(month)}
            >
              {t.ccRetry}
            </button>
          </div>
        ) : monthLoading ? (
          <PayrollTableSkeleton
            colWidthsCss={gridColsCss}
            colKeys={activeCols}
          />
        ) : filteredAndSortedRows.length === 0 ? (
          <div className="po-pr-state" data-testid="payroll-empty">
            <p className="po-pr-state-title">
              {dashboard.rows.length === 0 ? t.prNoEmployees : dc.noRowsTitle}
            </p>
            <p className="po-pr-state-body">
              {dashboard.rows.length === 0 ? '' : dc.noRowsHint}
            </p>
            {activeFilterCount > 0 || query ? (
              <button
                type="button"
                className="ct-tool"
                onClick={() => {
                  setQuery('');
                  setFilters(EMPTY_FILTERS);
                }}
              >
                {dc.clearFilters}
              </button>
            ) : null}
          </div>
        ) : (
          <div className="po-pr-surface">
            <div className="po-pr-scroll">
              <div
                className="po-pr-table"
                data-loc={lang}
                style={
                  {
                    '--po-pr-cols': gridColsCss,
                    '--po-pr-min': `${Math.max(620, activeCols.length * 108)}px`,
                  } as React.CSSProperties
                }
              >
                <div className="po-pr-row po-pr-head" role="row">
                  {activeCols.map((col) => {
                    const isSorted = sort.key === col;
                    const isNum = NUMERIC_COLS.has(col);
                    return (
                      <div
                        key={col}
                        className={`po-pr-cell ${isNum ? 'po-pr-col-num' : ''} ${
                          col === 'status' ? 'po-pr-status-cell' : ''
                        }`}
                      >
                        <button
                          type="button"
                          className="po-pr-th"
                          data-sorted={isSorted ? 'true' : undefined}
                          onClick={() => toggleSort(col)}
                        >
                          <span className="ct-th-label">{dc.columns[col]}</span>
                          {isSorted ? (
                            sort.dir === 'asc' ? (
                              <ArrowUp size={13} aria-hidden />
                            ) : (
                              <ArrowDown size={13} aria-hidden />
                            )
                          ) : (
                            <ArrowUpDown
                              size={13}
                              className="opacity-50"
                              aria-hidden
                            />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="po-pr-body" data-payroll-employee-list="">
                  {pagedRows.map((row) => {
                    const cur = row.salaryCurrency ?? 'EGP';
                    const hasBonuses = BigInt(row.bonusesMinor) > 0n;
                    const hasDeductions = BigInt(row.deductionsMinor) > 0n;
                    const primaryWs = row.workspaces[0];
                    const extraWs = Math.max(0, row.workspaces.length - 1);
                    return (
                      <button
                        key={row.userId}
                        type="button"
                        className="po-pr-row po-pr-row-btn"
                        data-selected={
                          sheetOpen && selectedId === row.userId
                            ? 'true'
                            : undefined
                        }
                        onClick={() => openEmployeeSheet(row)}
                      >
                        {activeCols.map((col) => {
                          switch (col) {
                            case 'employee':
                              return (
                                <div key={col} className="po-pr-cell">
                                  <div className="po-pr-emp">
                                    <span
                                      className="po-pr-avatar shrink-0"
                                      data-role={row.role}
                                      aria-hidden
                                    >
                                      {initials(row.displayName)}
                                    </span>
                                    <div className="grid min-w-0">
                                      <span className="truncate font-medium text-label">
                                        <bdi>{row.displayName}</bdi>
                                      </span>
                                      <span className="po-pr-emp-meta truncate">
                                        {row.role === 'trainer'
                                          ? t.stRoleTrainer
                                          : t.stRoleSales}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            case 'workspace':
                              return (
                                <div key={col} className="po-pr-cell">
                                  {primaryWs ? (
                                    <span className="po-pr-ws-wrap">
                                      <span className="po-pr-ws-pill">
                                        <bdi>{primaryWs.name}</bdi>
                                      </span>
                                      {extraWs > 0 ? (
                                        <span className="po-pr-ws-more">
                                          +{fmt(extraWs)}
                                        </span>
                                      ) : null}
                                    </span>
                                  ) : (
                                    <span className="po-pr-money" data-muted="">
                                      —
                                    </span>
                                  )}
                                </div>
                              );
                            case 'role':
                              return (
                                <div key={col} className="po-pr-cell">
                                  <span
                                    className="po-pr-role-badge"
                                    data-role={row.role}
                                  >
                                    {row.role === 'trainer'
                                      ? t.stRoleTrainer
                                      : t.stRoleSales}
                                  </span>
                                </div>
                              );
                            case 'baseSalary':
                              return (
                                <div
                                  key={col}
                                  className="po-pr-cell po-pr-col-num"
                                >
                                  {row.salaryMinor !== null ? (
                                    <bdi dir="ltr" className="po-pr-money">
                                      {money(row.salaryMinor, cur, locale)}
                                    </bdi>
                                  ) : (
                                    <span className="po-pr-not-set">
                                      {dc.notConfigured}
                                    </span>
                                  )}
                                </div>
                              );
                            case 'bonuses':
                              return (
                                <div
                                  key={col}
                                  className="po-pr-cell po-pr-col-num"
                                >
                                  {hasBonuses ? (
                                    <bdi
                                      dir="ltr"
                                      className="po-pr-money"
                                      data-tone="positive"
                                    >
                                      +{money(row.bonusesMinor, cur, locale)}
                                    </bdi>
                                  ) : (
                                    <span className="po-pr-money" data-muted="">
                                      —
                                    </span>
                                  )}
                                </div>
                              );
                            case 'deductions':
                              return (
                                <div
                                  key={col}
                                  className="po-pr-cell po-pr-col-num"
                                >
                                  {hasDeductions ? (
                                    <bdi
                                      dir="ltr"
                                      className="po-pr-money"
                                      data-tone="negative"
                                    >
                                      −{money(row.deductionsMinor, cur, locale)}
                                    </bdi>
                                  ) : (
                                    <span className="po-pr-money" data-muted="">
                                      —
                                    </span>
                                  )}
                                </div>
                              );
                            case 'netSalary':
                              return (
                                <div
                                  key={col}
                                  className="po-pr-cell po-pr-col-num"
                                >
                                  {row.netMinor !== null ? (
                                    <bdi
                                      dir="ltr"
                                      className="po-pr-money font-semibold"
                                    >
                                      {money(row.netMinor, cur, locale)}
                                    </bdi>
                                  ) : (
                                    <span className="po-pr-money" data-muted="">
                                      —
                                    </span>
                                  )}
                                </div>
                              );
                            case 'status':
                              return (
                                <div
                                  key={col}
                                  className="po-pr-cell po-pr-status-cell"
                                >
                                  <span
                                    className="po-pr-badge"
                                    data-status={row.paymentStatus}
                                  >
                                    {row.isPaid ? (
                                      <Lock size={11} aria-hidden />
                                    ) : null}
                                    {dc.statuses[row.paymentStatus]}
                                  </span>
                                </div>
                              );
                          }
                        })}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {!monthError && filteredAndSortedRows.length > 0 ? (
          <div className="ct-footer" data-testid="table-footer">
            <span className="ct-footer-meta ct-num" aria-live="polite">
              {fill(ctCopy.pagination.rangeOf, {
                start: fmt(rangeStart),
                end: fmt(rangeEnd),
                total: fmt(filteredAndSortedRows.length),
              })}
            </span>
            {totalPages > 1 ? (
              <MorphingPageDots
                total={totalPages}
                page={safePage - 1}
                onPageChange={(nextPage) => setPage(nextPage + 1)}
                label={ctCopy.pagination.navLabel}
                previousLabel={ctCopy.pagination.previous}
                nextLabel={ctCopy.pagination.next}
                pageLabel={(n, total) =>
                  fill(ctCopy.pagination.pageOf, {
                    n: fmt(n),
                    total: fmt(total),
                  })
                }
                dir={dir}
                disabled={monthLoading}
              />
            ) : null}
          </div>
        ) : null}
      </section>

      <PayrollEmployeeSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        row={selectedRow}
        month={month}
        monthLabel={monthLabel}
        state={sheetState}
        setState={handleSheetStateUpdate}
        loadFailed={sheetLoadFailed}
        preview={preview}
        feedback={feedback}
        setFeedback={setFeedback}
        onReload={reloadSelectedAndDashboard}
      />
    </motion.main>
  );
}
