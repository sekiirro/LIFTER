'use server';

/**
 * What the platform owner can change on Money, Payments and Salaries. Every change is one transaction in the database and is
 * made by the same functions as before; the page shows it only after the database has said yes.
 */
import type {
  Answer,
  BaseRow,
  MonthLinesPage,
  OpenDuesPage,
  PayRow,
  Found,
  PriceRow,
  RefundRow,
  Slice,
  UpgradeRow,
  Why,
} from '../../components/po/finance/port';
import type {
  Cur,
  Due,
  Payment,
  Purchase,
} from '../../components/po/finance/model';
import {
  cairoDay,
  clientsFrom,
  duesFrom,
  foundFrom,
  linesFrom,
  plansFrom,
  purchaseFrom,
} from '../../lib/platform-owner/finance';
import {
  financeOwner,
  readFinance,
  readFinanceMonthLines,
  readFinanceMonthSummary,
  readFinanceOpenDues,
} from '../../lib/platform-owner/finance.server';
import { executeRegistrationApprovalAction } from '../../lib/registration-approval/service';
import { isUuid } from '../../lib/registration-links/validation';
import { finalizeMonthRpc } from '../../lib/workforce/finalize';

const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CURS: readonly Cur[] = ['EGP', 'USD', 'SAR'];
const isMoney = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) > 0 && (v as number) < 1e12;
const no = (why: Why): { ok: false; why: Why } => ({ ok: false, why });
const REFUSED = no('refused');

export async function readFinanceAction(
  months: string[],
  all: boolean,
): Promise<Slice | null> {
  const client = await financeOwner();
  if (!client || !Array.isArray(months)) return null;
  return readFinance(client, months, all === true);
}

/** Bounded PO Finance month summary (<15 KiB even at 10,000 clients). */
export async function readFinanceMonthSummaryAction(
  month: string,
  workspaceId?: string | null,
): Promise<Record<string, unknown> | null> {
  const client = await financeOwner();
  if (!client || !MONTH.test(month)) return null;
  if (workspaceId && !isUuid(workspaceId)) return null;
  return readFinanceMonthSummary(client, month, workspaceId ?? null);
}

/** Bounded PO Finance on-demand line page (<45 KiB even at 10,000 clients), hydrated to client model types. */
export async function readFinanceMonthLinesAction(input: {
  month: string;
  workspaceId?: string | null;
  kind?: 'in' | 'back' | 'undo' | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
}): Promise<MonthLinesPage | null> {
  const client = await financeOwner();
  if (!client || !MONTH.test(input.month)) return null;
  if (input.workspaceId && !isUuid(input.workspaceId)) return null;
  const pageSize = Math.min(100, Math.max(1, Number(input.pageSize ?? 100)));
  const raw = await readFinanceMonthLines(client, { ...input, pageSize });
  if (!raw || raw.status !== 'ok') return null;
  const { payments, refunds } = linesFrom(raw.lines);
  return {
    month: String(raw.month ?? input.month),
    page: Number(raw.page ?? input.page ?? 1),
    pageSize: Number(raw.page_size ?? pageSize),
    totalMatched: Number(raw.total_matched ?? 0),
    totalPages: Number(raw.total_pages ?? 1),
    payments,
    refunds,
    clients: clientsFrom(raw.clients),
    plans: plansFrom(raw.plans),
  };
}

/** Bounded PO Finance on-demand open dues page (<45 KiB @ 50 rows even at 10,000 clients), hydrated to client model types. */
export async function readFinanceOpenDuesAction(input: {
  workspaceId?: string | null;
  search?: string | null;
  page?: number;
  pageSize?: number;
}): Promise<OpenDuesPage | null> {
  const client = await financeOwner();
  if (!client) return null;
  if (input.workspaceId && !isUuid(input.workspaceId)) return null;
  const pageSize = Math.min(100, Math.max(1, Number(input.pageSize ?? 50)));
  const raw = await readFinanceOpenDues(client, { ...input, pageSize });
  if (!raw || raw.status !== 'ok') return null;
  return {
    page: Number(raw.page ?? input.page ?? 1),
    pageSize: Number(raw.page_size ?? pageSize),
    totalMatched: Number(raw.total_matched ?? 0),
    totalPages: Number(raw.total_pages ?? 1),
    dues: duesFrom(raw.dues),
    clients: clientsFrom(raw.clients),
    plans: plansFrom(raw.plans),
  };
}

/* --------------------------------------------------------- payments */

type Moved = Answer<{ day: string; rev: number; event: string }>;
function moved(r: Record<string, unknown>): Moved {
  const receipt = r.receipt as Record<string, unknown> | undefined;
  if (r.status === 'ok' && receipt)
    return {
      ok: true,
      day: cairoDay(String(receipt.recorded_at)),
      rev: Number(receipt.revision),
      event: String(receipt.event_id),
    };
  if (r.status === 'stale_state') return no('changed');
  if (r.status === 'not_permitted') return no('denied');
  if (r.status === 'invalid_input' || r.status === 'key_conflict')
    return REFUSED;
  return no('failed');
}
/** A client paid the workspace. The server checks that it is still the same instalment, for the same amount. */
export async function recordPaymentAction(
  due: Due,
  on: string,
  key: string,
): Promise<Moved> {
  if (!due?.ref || !DAY.test(on) || !isUuid(key) || !isMoney(due.minor))
    return REFUSED;
  if (!(await financeOwner())) return no('denied');
  return moved(
    (await executeRegistrationApprovalAction('collect', {
      workspaceId: due.ws,
      clientId: due.client,
      subscriptionId: due.ref.sub,
      obligationId: due.ref.ob,
      requestKey: key,
      expectedInstallmentSeq: due.ref.raw,
      expectedRevision: due.ref.rev,
      expectedPreviousEventId: due.ref.tail,
      expectedAmountMinor: String(due.minor),
      currency: due.cur,
      collectedOn: on,
      paymentConfirmed: true,
    })) as Record<string, unknown>,
  );
}
/** Recorded by mistake. The record stays, and its opposite is written beside it. */
export async function takeBackAction(
  pay: Payment,
  key: string,
): Promise<Moved> {
  if (!pay?.ref?.tail || !isUuid(key)) return REFUSED;
  if (!(await financeOwner())) return no('denied');
  return moved(
    (await executeRegistrationApprovalAction('correct', {
      workspaceId: pay.ws,
      clientId: pay.client,
      subscriptionId: pay.ref.sub,
      obligationId: pay.ref.ob,
      originalEventId: pay.ref.tail,
      requestKey: key,
      expectedInstallmentSeq: pay.ref.raw,
      expectedRevision: pay.ref.rev,
      expectedPreviousEventId: pay.ref.tail,
      correctionConfirmed: true,
    })) as Record<string, unknown>,
  );
}

/** The bank gave no rate for this day, so the owner types one. The server refuses while the bank still can, and marks it as typed. */
export async function setRateAction(
  cur: Cur,
  day: string,
  rate: number,
): Promise<Answer> {
  if ((cur !== 'USD' && cur !== 'SAR') || !DAY.test(day) || !isMoney(rate))
    return REFUSED;
  const client = await financeOwner();
  if (!client) return no('denied');
  const { data, error } = await client.rpc('po_finance_rate', {
    p_currency: cur,
    p_day: day,
    p_rate: (rate / 10_000).toFixed(4),
  });
  if (error) return no(whyOf(error));
  const status = (data as { status?: string } | null)?.status;
  return status === 'ok'
    ? { ok: true }
    : status === 'changed'
      ? no('changed')
      : REFUSED;
}

/* ---------------------------------------------- money back, and upgrades */

/** What can still be given back on a purchase, and which bigger packages it can move to, for how much. Nothing is saved. */
export async function readPurchaseAction(
  sub: string,
): Promise<Purchase | null> {
  if (!isUuid(sub)) return null;
  const client = await financeOwner();
  if (!client) return null;
  const { data, error } = await client.rpc('po_finance_purchase', {
    p_subscription: sub,
  });
  const got = data as Record<string, unknown> | null;
  if (error || got?.status !== 'ok') return null;
  return purchaseFrom(got);
}
/** What the database answered to a refund or an upgrade, as one of the reasons the page has words for. */
function settled(data: unknown): { ok: true } | { ok: false; why: Why } {
  switch ((data as { status?: string } | null)?.status) {
    case 'ok':
      return { ok: true };
    case 'changed':
    case 'too_much':
    case 'key_conflict':
    case 'conflict':
      return no('changed');
    case 'not_permitted':
      return no('denied');
    case 'invalid_input':
      return REFUSED;
    default:
      return no('failed');
  }
}
/** The workspace has already sent the money back. The server caps it, and refuses when anything on the purchase changed since. */
export async function recordRefundAction(
  row: RefundRow,
  key: string,
): Promise<Answer<{ day: string }>> {
  const reason = typeof row?.reason === 'string' ? row.reason.trim() : '';
  if (
    ![row?.ws, row?.client, row?.sub, key].every(isUuid) ||
    !isMoney(row.minor) ||
    !CURS.includes(row.cur) ||
    !Number.isSafeInteger(row.rev) ||
    !Number.isSafeInteger(row.back) ||
    typeof row.whole !== 'boolean' ||
    (row.about === 'coach'
      ? !isUuid(row.coach) || !isMoney(row.points) || row.points >= 1e10
      : row.about !== 'other' || !reason) ||
    (reason && ([...reason].length < 3 || [...reason].length > 500))
  )
    return REFUSED;
  const client = await financeOwner();
  if (!client) return no('denied');
  const { data, error } = await client.rpc('po_finance_refund', {
    p_refund: {
      ws: row.ws,
      client: row.client,
      sub: row.sub,
      minor: row.minor,
      cur: row.cur,
      whole: row.whole,
      about: row.about,
      reason,
      ...(row.about === 'coach'
        ? { coach: row.coach, points: (row.points / 100).toFixed(2) }
        : {}),
      rev: row.rev,
      back: row.back,
      key,
    },
  });
  if (error) return no(whyOf(error));
  const r = settled(data);
  return r.ok ? { ok: true, day: String((data as { on: string }).on) } : r;
}
/** The client has already paid the difference. The price is the server's; if it is not the one on screen, nothing is saved. */
export async function recordUpgradeAction(
  row: UpgradeRow,
  key: string,
): Promise<Answer<{ day: string; id: string }>> {
  if (
    ![row?.ws, row?.client, row?.sub, row?.offer, key].every(isUuid) ||
    !Number.isSafeInteger(row.add) ||
    row.add < 0 ||
    !CURS.includes(row.cur) ||
    !Number.isSafeInteger(row.rev)
  )
    return REFUSED;
  const client = await financeOwner();
  if (!client) return no('denied');
  const { data, error } = await client.rpc('po_finance_upgrade', {
    p_upgrade: {
      ws: row.ws,
      client: row.client,
      sub: row.sub,
      offer: row.offer,
      add: String(row.add),
      cur: row.cur,
      rev: String(row.rev),
      key,
    },
  });
  if (error) return no(whyOf(error));
  const r = settled(data);
  return r.ok
    ? {
        ok: true,
        day: String((data as { on: string }).on),
        id: String((data as { id: string }).id),
      }
    : r;
}
/** Clients by name, with the last time they paid, whatever month that was. */
export async function findPaymentAction(term: string): Promise<Found[] | null> {
  const q = typeof term === 'string' ? term.trim().slice(0, 80) : '';
  if (q.length < 2) return [];
  const client = await financeOwner();
  if (!client) return null;
  const { data, error } = await client.rpc('po_finance_find', { p_term: q });
  const got = data as { status?: string; found?: unknown } | null;
  return error || got?.status !== 'ok' ? null : foundFrom(got.found);
}

/* --------------------------------------------------------- salaries */

type RpcError = { code?: string; message?: string; details?: string | null };
/** Why the database said no. Only what the owner can do something about has a word of its own. */
function whyOf(e: RpcError): Why {
  const m = e.message ?? '';
  if (e.code === '42501' || m.includes('p7_platform_owner_required'))
    return 'denied';
  if (m.includes('points_month_open')) return 'blocked';
  if (
    /salary_changed|upgrade_price_changed|stale_|already_approved|salary_required/.test(
      m,
    ) ||
    (m.includes('point_value_refused') &&
      /"(stale|already_paid)"/.test(e.details ?? ''))
  )
    return 'changed';
  /* 22: a value it does not take. 23: a rule it breaks. P0001: refused by name. */
  if (/^(22|23)/.test(e.code ?? '') || e.code === 'P0001') return 'refused';
  return 'failed';
}
const good = (
  rows: unknown,
): rows is { id: string; minor: number; cur: Cur; key: string }[] =>
  Array.isArray(rows) &&
  rows.length > 0 &&
  rows.length <= 500 &&
  rows.every(
    (r) =>
      isUuid(r?.id) &&
      isUuid(r?.key) &&
      isMoney(r?.minor) &&
      CURS.includes(r?.cur),
  );
async function change<T extends object>(
  name: string,
  args: Record<string, unknown>,
  give: (data: Record<string, unknown>) => T,
): Promise<Answer<T>> {
  const client = await financeOwner();
  if (!client) return no('denied');
  const { data, error } = await client.rpc(name, args);
  if (error) return no(whyOf(error));
  if ((data as { status?: string } | null)?.status !== 'ok') return REFUSED;
  return { ok: true, ...give(data as Record<string, unknown>) };
}

export async function setBasesAction(
  month: string,
  rows: BaseRow[],
): Promise<Answer<{ revs: Record<string, number> }>> {
  if (!MONTH.test(month) || !good(rows)) return REFUSED;
  return change(
    'po_finance_salaries',
    {
      p_month: `${month}-01`,
      p_people: rows.map(({ id, minor, cur, market, rev, key }) => ({
        id,
        minor,
        cur,
        market,
        rev,
        key,
      })),
    },
    (d) => ({
      revs: Object.fromEntries(
        (d.done as { person: string; revision: number }[]).map((q) => [
          q.person,
          q.revision,
        ]),
      ),
    }),
  );
}
/** Exactly these people, for exactly these amounts. If one of them is not what the page showed, nobody is marked as paid. */
export async function paySalariesAction(
  month: string,
  rows: PayRow[],
): Promise<Answer<{ day: string }>> {
  if (!MONTH.test(month) || !good(rows)) return REFUSED;
  return change(
    'po_finance_pay',
    {
      p_month: `${month}-01`,
      p_people: rows.map(({ id, minor, cur, key }) => ({
        id,
        minor,
        cur,
        key,
      })),
    },
    (d) => ({ day: (d.paid as { paid: string }[])[0]?.paid ?? cairoDay() }),
  );
}
export async function addLineAction(row: {
  id: string;
  month: string;
  kind: 'extra' | 'cut';
  minor: number;
  cur: Cur;
  why: string;
  key: string;
}): Promise<Answer<{ line: string }>> {
  if (
    !row ||
    !isUuid(row.id) ||
    !isUuid(row.key) ||
    !MONTH.test(row.month) ||
    !isMoney(row.minor) ||
    !CURS.includes(row.cur) ||
    typeof row.why !== 'string' ||
    row.why.trim().length < 3
  )
    return REFUSED;
  const client = await financeOwner();
  if (!client) return no('denied');
  const { data, error } = await client.rpc('p7_post_monetary_payroll_input', {
    p_employee_id: row.id,
    p_effective_month: `${row.month}-01`,
    p_category: row.kind === 'cut' ? 'deduction' : 'incentive',
    p_amount_minor: row.minor,
    p_currency: row.cur,
    p_reason_ref: row.key,
    p_supersedes_input_id: null,
    p_idempotency_key: row.key,
    p_reason: row.why.trim().slice(0, 500),
  });
  if (error) return no(whyOf(error));
  return { ok: true, line: String(data) };
}
export async function setValuesAction(rows: PriceRow[]): Promise<Answer> {
  if (
    !good(rows?.map?.((r) => ({ ...r, id: r.person }))) ||
    !rows.every((r) => MONTH.test(r.from) && Number.isSafeInteger(r.rev))
  )
    return REFUSED;
  return change(
    'po_finance_values',
    {
      p_people: rows.map((r) => ({
        id: r.person,
        from: `${r.from}-01`,
        minor: r.minor,
        cur: r.cur,
        rev: r.rev,
        key: r.key,
      })),
    },
    () => ({}),
  );
}
export async function closeMonthAction(
  month: string,
  ws: string,
): Promise<Answer<{ unsettled: number; waiting: number }>> {
  if (!MONTH.test(month) || !isUuid(ws) || month >= cairoDay().slice(0, 7))
    return REFUSED;
  if (!(await financeOwner())) return no('denied');
  const r = await finalizeMonthRpc(ws, month);
  if (r.status === 'finalized')
    return { ok: true, unsettled: r.unsettled ?? 0, waiting: r.waiting ?? 0 };
  return no(
    r.status === 'not_permitted'
      ? 'denied'
      : r.status === 'invalid_period'
        ? 'refused'
        : 'failed',
  );
}
