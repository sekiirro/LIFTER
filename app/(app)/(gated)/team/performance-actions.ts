'use server';

/**
 * Everything the Performance view reads and changes. The rules, the amounts and the months are the database's; these ask who
 * is there, hand the decision over, and answer with the workspace and month as they are afterwards.
 */
import { revalidatePath } from 'next/cache';
import { getActor } from '../../../../lib/auth/actor';
import {
  DISPUTE_WHYS,
  type DisputeWhy,
  type Settled,
  type Trouble,
} from '../../../../lib/platform-owner/people';
import {
  WHYS,
  isMonth,
  type Book,
  type BookReading,
  type Why,
} from '../../../../lib/platform-owner/performance';
import {
  readPerformance,
  recordLatePlans,
} from '../../../../lib/platform-owner/performance.server';
import { isUuid } from '../../../../lib/platform-owner/team';
import { createSessionClient } from '../../../../lib/supabase/server';
import {
  confirmCheckinFollowups,
  rejectCheckinFollowup,
} from '../../../../lib/workforce/checkins';
import { labelledAnswers } from '../../../../lib/workforce/checkin-answers';
import {
  finalizeMonthRpc,
  getCurrentCairoMonth,
} from '../../../../lib/workforce/finalize';

/** Where the page is, so the answer is about what is on the screen. */
export type At = { ws: string; month: string };
export type Done =
  { ok: true; book: Book } | { ok: false; why: Trouble; book?: Book };

export async function readBookAction(
  ws: string,
  month: string,
  opening: boolean,
): Promise<BookReading> {
  if (opening) await recordLatePlans(ws);
  return readPerformance(ws, month);
}

async function asOwner(at: At | undefined) {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') return null;
  if (!at || !isUuid(at.ws) || !isMonth(at.month)) return null;
  return createSessionClient();
}
async function answer(at: At, why: Trouble | null): Promise<Done> {
  const now = await readPerformance(at.ws, at.month);
  const book = now.status === 'ok' ? now.book : undefined;
  if (!why && book) return { ok: true, book };
  return { ok: false, why: why ?? 'failed', book };
}
type Outcome = { code?: string; message?: string } | null;
const refused = (error: Outcome): Trouble =>
  error?.code === '42501'
    ? 'denied'
    : error?.code === '40001'
      ? 'stale'
      : /p7_ledger_immutable/.test(error?.message ?? '')
        ? 'closed'
        : /paid/.test(error?.message ?? '')
          ? 'already_paid'
          : 'failed';
const statusOf = (data: unknown) =>
  (data as { status?: string } | null)?.status ?? '';

/* ------------------------------------------------------------ check-ins */

/** Yes: the follow-ups stand. For one that nobody recorded, it is recorded with it. */
export async function agreeAction(at: At, ids: string[]): Promise<Done> {
  if (!(await asOwner(at))) return { ok: false, why: 'denied' };
  if (!Array.isArray(ids) || !ids.length || !ids.every(isUuid))
    return { ok: false, why: 'invalid' };
  let why: Trouble | null = null;
  for (let i = 0; i < ids.length && !why; i += 200) {
    const r = await confirmCheckinFollowups(at.ws, ids.slice(i, i + 200));
    why =
      r.status === 'ok'
        ? null
        : r.status === 'denied' || r.status === 'stale'
          ? r.status
          : 'failed';
  }
  return answer(at, why);
}
export async function refuseAction(
  at: At,
  id: string,
  reason: string,
): Promise<Done & { month?: string; charged?: boolean }> {
  if (!(await asOwner(at))) return { ok: false, why: 'denied' };
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (!isUuid(id) || !text || text.length > 500)
    return { ok: false, why: 'invalid' };
  const r = await rejectCheckinFollowup(at.ws, id, text);
  if (r.status === 'ok')
    return {
      ...(await answer(at, null)),
      charged: r.deduction === 'deducted',
      ...(r.month ? { month: r.month.slice(0, 7) } : {}),
    };
  return answer(
    at,
    r.status === 'denied' || r.status === 'stale'
      ? r.status
      : r.status === 'invalid_input'
        ? 'invalid'
        : r.status === 'too_early'
          ? 'too_soon'
          : 'failed',
  );
}
export async function doubtAction(
  at: At,
  id: string,
  why: DisputeWhy,
  key: string,
): Promise<Done> {
  const client = await asOwner(at);
  if (!client) return { ok: false, why: 'denied' };
  if (!isUuid(id) || !isUuid(key) || !DISPUTE_WHYS.includes(why))
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc('open_workforce_checkin_dispute', {
    p_workspace_id: at.ws,
    p_assignment_id: id,
    p_reason_code: why,
    p_idempotency_key: key,
  });
  const status = statusOf(data);
  return answer(
    at,
    error
      ? refused(error)
      : status === 'ok'
        ? null
        : status === 'duplicate'
          ? 'stale'
          : 'failed',
  );
}
export async function settleAction(
  at: At,
  dispute: string,
  how: Settled,
  /** Hundredths to take off on top. */
  more: number | null,
  reason: string | null,
  key: string,
): Promise<Done> {
  const client = await asOwner(at);
  if (!client) return { ok: false, why: 'denied' };
  const extra = how === 'additionalPenalty';
  if (
    !isUuid(dispute) ||
    !isUuid(key) ||
    !['valid', 'falseFollowUp', 'additionalPenalty'].includes(how) ||
    extra !== (more !== null) ||
    (extra && (!Number.isSafeInteger(more) || more! <= 0 || !reason?.trim()))
  )
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc(
    'resolve_workforce_checkin_dispute',
    {
      p_workspace_id: at.ws,
      p_dispute_id: dispute,
      p_outcome: how,
      p_additional_amount: extra ? (more! / 100).toFixed(2) : null,
      p_idempotency_key: key,
      p_reason: extra ? reason!.trim() : null,
    },
  );
  const status = statusOf(data);
  return answer(
    at,
    error
      ? refused(error)
      : status === 'ok'
        ? null
        : status === 'already_resolved'
          ? 'stale'
          : status === 'invalid_input'
            ? 'invalid'
            : 'failed',
  );
}

export type Said =
  | { status: 'ok'; answers: { label: string; value: string }[] }
  | { status: 'failed' };
/** What the client wrote, in the order and words of the form they answered. */
export async function readSaidAction(
  ws: string,
  clientId: string,
  id: string,
  locale: 'ar' | 'en',
): Promise<Said> {
  const actor = await getActor();
  if (actor?.role !== 'platform_owner') return { status: 'failed' };
  if (![ws, clientId, id].every(isUuid)) return { status: 'failed' };
  const client = await createSessionClient();
  if (!client) return { status: 'failed' };
  const [said, forms] = await Promise.all([
    client.rpc('read_form_answer', {
      p_workspace_id: ws,
      p_assignment_id: id,
    }),
    client.rpc('list_client_form_submissions', {
      p_workspace_id: ws,
      p_client_id: clientId,
    }),
  ]);
  if (said.error || forms.error || !said.data) return { status: 'failed' };
  const snapshot = (
    (forms.data ?? []) as { assignment_id: string; version_snapshot: unknown }[]
  ).find((row) => row.assignment_id === id)?.version_snapshot;
  return {
    status: 'ok',
    answers: labelledAnswers(
      said.data as Record<string, unknown>,
      snapshot,
      locale === 'ar' ? 'ar' : 'en',
    ).filter((x) => x.value),
  };
}

/* -------------------------------------------------------------- results */

export type ResultPart = {
  of: 'transformation' | 'feedback';
  good: number;
  bad: number;
  /** Hundredths each. */
  plus: number;
  minus: number;
  /** The revision this one follows. */
  after: number;
};
const COUNT = 2_147_483_647;
/** One entry for transformations and one for what clients said. Only the part that changed is sent. */
export async function writeResultsAction(
  at: At,
  coach: string,
  parts: ResultPart[],
  key: string,
): Promise<Done> {
  const client = await asOwner(at);
  if (!client) return { ok: false, why: 'denied' };
  const whole = (n: number, most: number) =>
    Number.isSafeInteger(n) && Math.abs(n) <= most;
  if (
    !isUuid(coach) ||
    !isUuid(key) ||
    !Array.isArray(parts) ||
    !parts.length ||
    parts.length > 2 ||
    new Set(parts.map((x) => x.of)).size !== parts.length ||
    parts.some(
      (x) =>
        (x.of !== 'transformation' && x.of !== 'feedback') ||
        !whole(x.good, COUNT) ||
        x.good < 0 ||
        !whole(x.bad, COUNT) ||
        x.bad < 0 ||
        (x.of === 'transformation' && x.bad !== 0) ||
        !whole(x.plus, 9_999_999_999) ||
        !whole(x.minus, 9_999_999_999) ||
        !whole(x.after, COUNT) ||
        x.after < 0,
    )
  )
    return { ok: false, why: 'invalid' };
  let why: Trouble | null = null;
  for (const x of parts) {
    const { error } = await client.rpc('record_monthly_quality', {
      p_workspace_id: at.ws,
      p_trainer_id: coach,
      p_month: at.month,
      p_category: x.of,
      p_positive_count: x.good,
      p_negative_count: x.bad,
      p_positive_weight: (x.plus / 100).toFixed(2),
      p_negative_weight:
        x.of === 'transformation' ? null : (x.minus / 100).toFixed(2),
      p_idempotency_key: `${key}:${x.of}`,
      p_expected_revision: x.after,
    });
    if (error) {
      why = refused(error);
      break;
    }
  }
  return answer(at, why);
}

/* ----------------------------------------------------- late first plans */

export async function strikeAction(
  at: At,
  id: string,
  did: 'void' | 'reinstate' | 'reattribute',
  why: Why,
  to: string | null,
  key: string,
): Promise<Done> {
  const client = await asOwner(at);
  if (!client) return { ok: false, why: 'denied' };
  if (
    !isUuid(id) ||
    !isUuid(key) ||
    !['void', 'reinstate', 'reattribute'].includes(did) ||
    !WHYS.includes(why) ||
    (did === 'reattribute') !== (to !== null) ||
    (to !== null && !isUuid(to))
  )
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc('correct_workforce_strike', {
    p_workspace_id: at.ws,
    p_strike_id: id,
    p_operation: did,
    p_target_trainer_user_id: to,
    p_reason_code: why,
    p_idempotency_key: key,
  });
  const status = statusOf(data);
  return answer(
    at,
    error
      ? refused(error)
      : status === 'ok'
        ? null
        : status === 'invalid_correction' || status === 'invalid_target'
          ? 'stale'
          : 'failed',
  );
}

/* ------------------------------------------------------------- refunds */

export async function refundAction(
  at: At,
  id: string,
  /** Hundredths to take from each. Nobody: it was no one's fault. */
  off: { person: string; c: number }[],
  key: string,
): Promise<Done> {
  const client = await asOwner(at);
  if (!client) return { ok: false, why: 'denied' };
  if (
    !isUuid(id) ||
    !isUuid(key) ||
    !Array.isArray(off) ||
    off.some(
      (x) =>
        !isUuid(x.person) ||
        !Number.isSafeInteger(x.c) ||
        x.c <= 0 ||
        x.c > 9_999_999_999,
    ) ||
    new Set(off.map((x) => x.person)).size !== off.length
  )
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc('p7_resolve_refund_fault_review', {
    request: {
      workspace_id: at.ws,
      review_id: id,
      request_key: key,
      expected_revision: 0,
      staff_fault: off.length > 0,
      staff_deductions: off.map((x) => ({
        staff_user_id: x.person,
        points: `-${(x.c / 100).toFixed(2)}`,
      })),
    },
  });
  const status = statusOf(data);
  return answer(
    at,
    error
      ? refused(error)
      : status === 'ok'
        ? null
        : status === 'not_permitted'
          ? 'denied'
          : status === 'invalid_input'
            ? 'invalid'
            : 'stale',
  );
}

/* -------------------------------------------------------- closing a month */

/** Fixes the month's points. It pays nobody: salaries stay in Salaries, and are still paid one by one. */
export async function closeMonthAction(
  at: At,
): Promise<Done & { waiting?: number; unsettled?: number }> {
  if (!(await asOwner(at))) return { ok: false, why: 'denied' };
  if (at.month >= getCurrentCairoMonth()) return { ok: false, why: 'invalid' };
  const r = await finalizeMonthRpc(at.ws, at.month);
  if (r.status !== 'finalized')
    return answer(at, r.status === 'not_permitted' ? 'denied' : 'failed');
  for (const path of ['/reports', '/payroll', '/workforce/sales-projection'])
    revalidatePath(path);
  return {
    ...(await answer(at, null)),
    waiting: r.waiting ?? 0,
    unsettled: r.unsettled ?? 0,
  };
}
