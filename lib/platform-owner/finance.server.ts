import 'server-only';
import type { Month, Slice } from '../../components/po/finance/port';
import {
  pointsMonthOf,
  type BoundedMonthSummary,
  type BoundedOpenSummary,
  type Cur,
} from '../../components/po/finance/model';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import {
  cairoDay,
  clientsFrom,
  duesFrom,
  linesFrom,
  peopleFrom,
  plansFrom,
  pricesFrom,
  ratesFrom,
  salariesFrom,
  workspacesFrom,
  yearFrom,
} from './finance';

type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
type Raw = Record<string, unknown>;
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
/** More than this at once is nobody's page. */
const MANY = 8;

/** The signed-in Platform Owner's own database session, or null. The database asks once more. */
export async function financeOwner(): Promise<Client | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}

/** Above this line count per month, use bounded `po_finance_month_summary` + paged `po_finance_month_lines` instead of downloading >2 MiB. */
const BOUNDED_LINE_THRESHOLD = 2000;
/** Must stay within `po_finance_month_lines` SQL constraint (`p_page_size between 1 and 100`). */
const BOUNDED_INITIAL_PAGE_SIZE = 50;
/** Above this open-dues count, use bounded `po_finance_open_summary` + paged `po_finance_open_dues` (<50 KiB initial payload). */
const BOUNDED_OPEN_DUES_THRESHOLD = 1000;
const BOUNDED_OPEN_INITIAL_PAGE_SIZE = 50;

/** Some months, and with `all` everything that is open and the year. All of it, or null. */
export async function readFinance(
  client: Client,
  months: readonly string[],
  all: boolean,
): Promise<Slice | null> {
  const today = cairoDay();
  const wanted = [...new Set(months)].filter(
    (m) => MONTH.test(m) && m <= today.slice(0, 7),
  );
  if (!wanted.length || wanted.length > MANY) return null;
  const ask = async (name: string, args: Raw = {}): Promise<Raw> => {
    const { data, error } = await client.rpc(name, args);
    if (error || (data as Raw | null)?.status !== 'ok')
      throw new Error(`${name}: ${error?.code ?? 'no answer'}`);
    return data as Raw;
  };
  /* A large platform answers with sums and a first page, a small one with everything. Which of the two it is stands in the sums, so the
     first page is asked beside them, not after them: at 10,000 clients that wait was half of the page. */
  const beside = async (name: string, args: Raw) => {
    const [answer] = await Promise.allSettled([ask(name, args)]);
    return () => {
      if (answer!.status === 'rejected') throw answer!.reason;
      return answer!.value;
    };
  };
  const readMonthMoney = async (m: string): Promise<Raw> => {
    const [summary, first] = await Promise.all([
      ask('po_finance_month_summary', {
        p_month: `${m}-01`,
        p_workspace_id: null,
      }),
      beside('po_finance_month_lines', {
        p_month: `${m}-01`,
        p_workspace_id: null,
        p_kind: null,
        p_search: null,
        p_page: 1,
        p_page_size: BOUNDED_INITIAL_PAGE_SIZE,
      }),
    ]);
    const totals = (summary.totals ?? {}) as { line_count?: unknown };
    const lineCount = Number(totals.line_count ?? 0);
    if (lineCount > BOUNDED_LINE_THRESHOLD) {
      const page = first();
      return {
        ...page,
        rates: summary.rates ?? {},
        clients: page.clients ?? {},
        plans: page.plans ?? {},
        bounded_summary: summary,
      };
    }
    return ask('po_finance_month', { p_month: `${m}-01` });
  };
  const readOpen = async (): Promise<Raw> => {
    const [summary, first] = await Promise.all([
      ask('po_finance_open_summary'),
      beside('po_finance_open_dues', {
        p_workspace_id: null,
        p_search: null,
        p_page: 1,
        p_page_size: BOUNDED_OPEN_INITIAL_PAGE_SIZE,
      }),
    ]);
    const rawTotal = summary.total_dues;
    if (
      rawTotal === undefined ||
      rawTotal === null ||
      !Number.isFinite(Number(rawTotal))
    ) {
      throw new Error('bounded_open_summary_missing:total_dues');
    }
    const totalDues = Math.round(Number(rawTotal));
    if (totalDues > BOUNDED_OPEN_DUES_THRESHOLD)
      return {
        ...first(),
        workspaces: summary.workspaces,
        bounded_open_summary: summary,
      };
    return ask('po_finance_open');
  };
  try {
    const [open, year, ...read] = await Promise.all([
      all ? readOpen() : null,
      all
        ? ask('po_finance_year', { p_month: `${today.slice(0, 7)}-01` })
        : null,
      ...wanted.map((m) =>
        Promise.all([
          readMonthMoney(m),
          ask('po_payroll_month', { p_month: `${m}-01`, p_employee_ids: null }),
          ask('po_points_pay', {
            p_points_month: `${pointsMonthOf(m)}-01`,
            p_employee_ids: null,
            p_trial_minor: null,
          }),
          ask('po_finance_people', { p_month: `${m}-01` }),
        ]).then(async ([money, payroll, points, people]) => {
          /* A coach whose salary takes its own month's points is asked about in that month. */
          const same = Object.entries(
            (people.coach ?? {}) as Record<string, { points_month: string }>,
          )
            .filter(([, c]) => c.points_month === m)
            .map(([id]) => id);
          if (!same.length) return [money, payroll, points, people] as const;
          const own = await ask('po_points_pay', {
            p_points_month: `${m}-01`,
            p_employee_ids: same,
            p_trial_minor: null,
          });
          const rows = [
            ...((points.rows ?? []) as { user_id: string }[]).filter(
              (r) => !same.includes(r.user_id),
            ),
            ...((own.rows ?? []) as { user_id: string }[]),
          ];
          return [money, payroll, { ...points, rows }, people] as const;
        }),
      ),
    ]);
    const reqNum = (obj: Record<string, unknown>, field: string): number => {
      const v = obj[field];
      if (v === undefined || v === null || v === '')
        throw new Error(`bounded_summary_missing:${field}`);
      const n = Number(v);
      if (!Number.isFinite(n))
        throw new Error(`bounded_summary_invalid:${field}`);
      return n;
    };
    const parseBoundedSummary = (
      raw: unknown,
    ): BoundedMonthSummary | undefined => {
      if (raw === undefined) return undefined;
      if (!raw || typeof raw !== 'object')
        throw new Error('bounded_summary_invalid_root');
      const s = raw as {
        totals?: Record<string, unknown>;
        by_workspace?: unknown;
        by_day?: unknown;
        waiting_fx?: unknown;
      };
      if (!s.totals || typeof s.totals !== 'object')
        throw new Error('bounded_summary_missing:totals');
      if (!Array.isArray(s.by_workspace) || !Array.isArray(s.by_day))
        throw new Error('bounded_summary_missing:breakdowns');
      const t = s.totals;
      const totals = {
        gross: Math.round(reqNum(t, 'received_egp')),
        back: Math.round(
          Math.abs(reqNum(t, 'refunded_egp')) +
            Math.abs(reqNum(t, 'reversed_egp')),
        ),
        net: Math.round(reqNum(t, 'net_egp')),
        share: Math.round(reqNum(t, 'commission_egp')),
        count: Math.round(reqNum(t, 'in_count')),
      };
      const byWorkspace: BoundedMonthSummary['byWorkspace'] = {};
      for (const row of s.by_workspace as Record<string, unknown>[]) {
        const id = typeof row.ws === 'string' ? row.ws : '';
        if (!id) throw new Error('bounded_summary_missing:by_workspace.ws');
        byWorkspace[id] = {
          gross: Math.round(reqNum(row, 'received_egp')),
          back: Math.round(
            Math.abs(reqNum(row, 'refunded_egp')) +
              Math.abs(reqNum(row, 'reversed_egp')),
          ),
          net: Math.round(reqNum(row, 'net_egp')),
          share: Math.round(reqNum(row, 'commission_egp')),
          count: Math.round(reqNum(row, 'in_count')),
        };
      }
      const byDay: BoundedMonthSummary['byDay'] = (
        s.by_day as Record<string, unknown>[]
      ).map((row) => {
        const ws = typeof row.ws === 'string' ? row.ws : '';
        const day = typeof row.day === 'string' ? row.day : '';
        if (!ws || !day)
          throw new Error('bounded_summary_missing:by_day.ws_or_day');
        return {
          ws,
          day,
          gross: Math.round(reqNum(row, 'received_egp')),
          back: Math.round(
            Math.abs(reqNum(row, 'refunded_egp')) +
              Math.abs(reqNum(row, 'reversed_egp')),
          ),
          net: Math.round(reqNum(row, 'net_egp')),
          share: Math.round(reqNum(row, 'commission_egp')),
          count: Math.round(reqNum(row, 'in_count')),
        };
      });
      const waitingFx: BoundedMonthSummary['waitingFx'] = Array.isArray(
        s.waiting_fx,
      )
        ? (s.waiting_fx as Record<string, unknown>[]).map((row) => ({
            ws: String(row.ws ?? ''),
            cur: row.cur === 'SAR' ? 'SAR' : 'USD',
            day: String(row.day ?? ''),
            minor: Math.round(reqNum(row, 'minor')),
            share: Math.round(reqNum(row, 'share')),
            bankMay: Boolean(row.bank_may),
            count: Math.round(reqNum(row, 'count')),
          }))
        : [];
      return {
        totalLines: Math.round(reqNum(t, 'line_count')),
        totals,
        byWorkspace,
        byDay,
        waitingFx,
      };
    };
    const parts: Record<string, Month> = {};
    wanted.forEach((m, i) => {
      const [money, payroll, points, people] = read[i]!;
      const summary = parseBoundedSummary(money.bounded_summary);
      parts[m] = {
        ...linesFrom(money.lines),
        ...salariesFrom(m, payroll, points, people, today),
        ...(summary ? { summary } : {}),
      };
    });
    const people = read[read.length - 1]![3];
    const sources = [...read.map((r) => r[0]), ...(open ? [open] : [])];
    const parseBoundedOpenSummary = (
      raw: unknown,
    ): BoundedOpenSummary | undefined => {
      if (raw === undefined) return undefined;
      if (!raw || typeof raw !== 'object')
        throw new Error('bounded_open_summary_invalid_root');
      const s = raw as {
        total_dues?: unknown;
        workspaces?: unknown;
        late_by_workspace?: unknown;
        due_by_day?: unknown;
      };
      if (
        !Array.isArray(s.workspaces) ||
        !Array.isArray(s.late_by_workspace) ||
        !Array.isArray(s.due_by_day)
      ) {
        throw new Error('bounded_open_summary_missing:arrays');
      }
      const totalDues = Math.round(
        reqNum(s as Record<string, unknown>, 'total_dues'),
      );
      const lateByWorkspace: BoundedOpenSummary['lateByWorkspace'] = {};
      for (const row of s.late_by_workspace as Record<string, unknown>[]) {
        const ws = typeof row.ws === 'string' ? row.ws : '';
        if (!ws || !Array.isArray(row.by_currency))
          throw new Error('bounded_open_summary_missing:late_by_workspace');
        lateByWorkspace[ws] = {
          count: Math.round(reqNum(row, 'count')),
          oldestId: typeof row.oldest_id === 'string' ? row.oldest_id : null,
          byCurrency: (row.by_currency as Record<string, unknown>[]).map(
            (c) => ({
              cur: (c.cur === 'USD' || c.cur === 'SAR' ? c.cur : 'EGP') as Cur,
              share: Math.round(reqNum(c, 'share_minor')),
            }),
          ),
        };
      }
      const dueByDay = (s.due_by_day as Record<string, unknown>[]).map(
        (row) => {
          const ws = typeof row.ws === 'string' ? row.ws : '';
          const day = typeof row.day === 'string' ? row.day : '';
          if (!ws || !day)
            throw new Error('bounded_open_summary_missing:due_by_day');
          return { ws, day, count: Math.round(reqNum(row, 'count')) };
        },
      );
      return { totalDues, lateByWorkspace, dueByDay };
    };
    const openSummary = open
      ? parseBoundedOpenSummary(open.bounded_open_summary)
      : undefined;
    return {
      today,
      clients: Object.assign({}, ...sources.map((s) => clientsFrom(s.clients))),
      plans: Object.assign({}, ...sources.map((s) => plansFrom(s.plans))),
      months: parts,
      people: peopleFrom(people, parts),
      prices: pricesFrom(people.values),
      rates: ratesFrom(read[read.length - 1]![0].rates),
      ...(open
        ? {
            open: {
              workspaces: workspacesFrom(open.workspaces),
              dues: duesFrom(open.dues),
              ...(openSummary ? { summary: openSummary } : {}),
            },
          }
        : {}),
      ...(year ? { year: yearFrom(year) } : {}),
    };
  } catch (e) {
    console.error('finance_read_failed', e instanceof Error ? e.message : e);
    return null;
  }
}

/** Bounded PO Finance month summary (<15 KiB even at 10,000 clients, exact monetary parity). */
export async function readFinanceMonthSummary(
  client: Client,
  month: string,
  workspaceId?: string | null,
): Promise<Raw | null> {
  if (!MONTH.test(month)) return null;
  const { data, error } = await client.rpc('po_finance_month_summary', {
    p_month: `${month}-01`,
    p_workspace_id: workspaceId ?? null,
  });
  if (error || (data as Raw | null)?.status !== 'ok') return null;
  return data as Raw;
}

/** Bounded PO Finance on-demand line page (<45 KiB even at 10,000 clients). */
export async function readFinanceMonthLines(
  client: Client,
  input: {
    month: string;
    workspaceId?: string | null;
    kind?: 'in' | 'back' | 'undo' | null;
    search?: string | null;
    page?: number;
    pageSize?: number;
  },
): Promise<Raw | null> {
  if (!MONTH.test(input.month)) return null;
  const { data, error } = await client.rpc('po_finance_month_lines', {
    p_month: `${input.month}-01`,
    p_workspace_id: input.workspaceId ?? null,
    p_kind: input.kind ?? null,
    p_search: input.search ?? null,
    p_page: input.page ?? 1,
    p_page_size: input.pageSize ?? 50,
  });
  if (error || (data as Raw | null)?.status !== 'ok') return null;
  return data as Raw;
}

/** Bounded PO Finance on-demand open dues page (<45 KiB @ 50 rows even at 10,000 clients). */
export async function readFinanceOpenDues(
  client: Client,
  input: {
    workspaceId?: string | null;
    search?: string | null;
    page?: number;
    pageSize?: number;
  },
): Promise<Raw | null> {
  const { data, error } = await client.rpc('po_finance_open_dues', {
    p_workspace_id: input.workspaceId ?? null,
    p_search: input.search ?? null,
    p_page: input.page ?? 1,
    p_page_size: input.pageSize ?? 50,
  });
  if (error || (data as Raw | null)?.status !== 'ok') return null;
  return data as Raw;
}
