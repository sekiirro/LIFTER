'use server';

import { cookies } from 'next/headers';
import { getActor } from '../../../../lib/auth/actor';
import { sendStaffInvitationEmail } from '../../../../lib/auth/recovery-link';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { parseLook, type Look } from '../../../../lib/platform-owner/look';
import {
  AUTH_ROLE,
  DISPUTE_WHYS,
  ROLES,
  type DisputeWhy,
  type PointsAnswer,
  type Role,
  type Settled,
  type TeamAnswer,
  type TeamReading,
  type Trouble,
} from '../../../../lib/platform-owner/people';
import {
  readPersonPoints,
  readTeam,
} from '../../../../lib/platform-owner/people.server';
import {
  deactivateStaff,
  grantStaffMembership,
  provisionStaff,
  requestStaffDeletion,
  revokeStaffMembership,
} from '../../../../lib/platform-owner/staff.server';
import { isUuid } from '../../../../lib/platform-owner/team';
import { readServerEnv } from '../../../../lib/supabase/env';
import { createSessionClient } from '../../../../lib/supabase/server';
import { getCurrentCairoMonth } from '../../../../lib/workforce/finalize';
import { drainAccountDeletions } from '../../../../workers/cron/src/account-deletion';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Hundredths of a point as the database takes them: "1.50". */
const points = (c: number) => (c / 100).toFixed(2);

/** Every action asks who is there; the database asks once more. */
async function asOwner() {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}
/** Whatever happened, the page gets the team as it is now. */
async function answer(why: Trouble | null): Promise<TeamAnswer> {
  const now = await readTeam();
  const team = now.status === 'ok' ? now.team : undefined;
  if (!why && team) return { ok: true, team };
  return { ok: false, why: why ?? 'failed', team };
}
const TROUBLE: Record<string, Trouble> = {
  not_permitted: 'denied',
  invalid: 'invalid',
  limit_reached: 'no_seat',
  last_owner: 'last_owner',
  not_found: 'gone',
  email_taken: 'email_taken',
  workspace_missing: 'ws_closed',
};
const troubleOf = (code: string): Trouble => TROUBLE[code] ?? 'failed';

export async function readTeamAction(): Promise<TeamReading> {
  return readTeam();
}

/* ------------------------------------------------------------- account */

/** One email, written down before it leaves. If it does not leave, the claim is taken back and the older link stands. */
async function invite(
  client: NonNullable<Awaited<ReturnType<typeof asOwner>>>,
  id: string,
): Promise<Trouble | null> {
  const { data, error } = await client.rpc('po_claim_staff_invitation', {
    p_user_id: id,
  });
  const claim = data as { status?: string; send_id?: string } | null;
  if (error || !claim) return error?.code === '42501' ? 'denied' : 'failed';
  if (claim.status === 'too_soon') return 'too_soon';
  if (claim.status === 'rate_limited') return 'too_many';
  /* Joined a moment ago: there is nothing to send, and the page is about to show it. */
  if (claim.status === 'joined') return null;
  if (claim.status !== 'ok') return troubleOf(claim.status ?? '');
  const sent = await sendStaffInvitationEmail(id);
  if (sent.status === 'ok') return null;
  await client.rpc('po_fail_staff_invitation', { p_send_id: claim.send_id });
  return 'not_sent';
}
export async function sendLinksAction(ids: string[]): Promise<TeamAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 60 ||
    !ids.every(isUuid)
  )
    return { ok: false, why: 'invalid' };
  let why: Trouble | null = null;
  for (const id of ids) why = (await invite(client, id)) ?? why;
  return answer(why);
}

export async function createPersonAction(input: {
  key: string;
  name: string;
  email: string;
  role: Role;
  places: string[];
  market: 'Egypt' | 'International';
  currency: string;
  /** Minor units. Null for owners, who are not on the payroll. */
  pay: number | null;
  look: Look;
}): Promise<TeamAnswer & { id?: string }> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  const look = parseLook(input?.look);
  if (
    !input ||
    !look ||
    !ROLES.includes(input.role) ||
    (input.pay !== null && !Number.isSafeInteger(input.pay))
  )
    return { ok: false, why: 'invalid' };
  const store = await cookies();
  let unsent = false;
  const made = await provisionStaff(
    {
      idempotencyKey: input.key,
      name: input.name,
      email: input.email,
      role: AUTH_ROLE[input.role],
      workspaceIds: input.places,
      locale: parseLocale(store.get(LOCALE_COOKIE)?.value),
      ...(input.role === 'owner' || input.pay === null
        ? {}
        : {
            salary: {
              amountMinor: String(input.pay),
              currency: input.currency,
              market: input.market,
              effectiveMonth: `${getCurrentCairoMonth()}-01`,
            },
          }),
    },
    {
      send: async (id) => {
        const why = await invite(client, id);
        unsent = why !== null && why !== 'too_soon';
        return why === null || why === 'too_soon'
          ? 'ok'
          : why === 'denied'
            ? 'denied'
            : 'unavailable';
      },
    },
  );
  const id = made.userId;
  if (id)
    await client.rpc('po_save_staff_looks', {
      p_looks: { [id]: look },
      p_only_missing: false,
    });
  /* The account can stand while its email, or its pay and its email, are missing. Then it is there, and the page says so. */
  const now = await answer(
    made.ok
      ? null
      : !id
        ? troubleOf(made.code)
        : unsent
          ? 'not_sent'
          : 'half_made',
  );
  return { ...now, id };
}

export async function grantAction(
  id: string,
  ws: string,
  key: string,
): Promise<TeamAnswer> {
  const r = await grantStaffMembership(id, ws, key);
  return answer(r.ok ? null : troubleOf(r.code));
}
export async function revokeAction(
  id: string,
  ws: string,
): Promise<TeamAnswer> {
  const r = await revokeStaffMembership(id, ws);
  return answer(r.ok ? null : troubleOf(r.code));
}

export async function renameAction(
  id: string,
  name: string,
  version: number,
  key: string,
): Promise<TeamAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (!isUuid(id) || !isUuid(key) || typeof name !== 'string')
    return { ok: false, why: 'invalid' };
  /* Somebody removed from another window a moment ago keeps the name they left with. */
  const team = await readTeam();
  if (team.status === 'ok' && !team.team.people.some((p) => p.id === id))
    return answer('gone');
  const { data, error } = await client.rpc('set_staff_display_name', {
    p_target_user_id: id,
    p_display_name: name,
    p_expected_version: version,
    p_request_key: key,
  });
  const status = (data as { status?: string } | null)?.status;
  return answer(
    error
      ? error.code === '42501'
        ? 'denied'
        : error.code === '22023'
          ? 'invalid'
          : 'failed'
      : status === 'conflict'
        ? 'stale'
        : null,
  );
}

/**
 * `keep`: every workspace closes and the account stays. Otherwise the account goes. The removal itself is the scheduled job's
 * work (workers/cron, every minute); the same steps are run here at once, so the hand-over is there when the page answers.
 * If they cannot finish now, the job does it, and `done` says so.
 */
export async function removeAction(
  id: string,
  keep: boolean,
): Promise<TeamAnswer & { done?: boolean; to?: Record<string, number> }> {
  if (keep) {
    const r = await deactivateStaff(id);
    return answer(r.ok ? null : troubleOf(r.code));
  }
  const asked = await requestStaffDeletion(id);
  if (!asked.ok) return answer(troubleOf(asked.code));
  const env = readServerEnv();
  if (env)
    try {
      await drainAccountDeletions(
        {
          SUPABASE_URL: env.url,
          SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
        },
        { limit: 5 },
      );
    } catch {
      // The scheduled job picks it up within a minute.
    }
  const client = await asOwner();
  const { data } = (await client?.rpc('po_staff_handover', {
    p_user_id: id,
  })) ?? { data: null };
  const over = data as {
    done: boolean;
    to: { user_id: string; clients: number }[];
  } | null;
  const to: Record<string, number> = {};
  for (const x of over?.to ?? [])
    to[x.user_id] = (to[x.user_id] ?? 0) + x.clients;
  return { ...(await answer(null)), done: over?.done ?? false, to };
}

/** `missing`: what people without a drawing were first shown as. It never replaces a look that was chosen. */
export async function saveLooksAction(
  looks: Record<string, Look>,
  missing: boolean,
): Promise<boolean> {
  const client = await asOwner();
  if (!client || !looks || typeof looks !== 'object') return false;
  const clean = Object.entries(looks).map(([id, l]) => [id, parseLook(l)]);
  if (!clean.length || clean.some(([, l]) => !l)) return false;
  const { data, error } = await client.rpc('po_save_staff_looks', {
    p_looks: Object.fromEntries(clean),
    p_only_missing: missing === true,
  });
  return !error && (data as { status?: string } | null)?.status === 'ok';
}

/* -------------------------------------------------------------- points */

export async function readPointsAction(id: string): Promise<PointsAnswer> {
  const read = isUuid(id) ? await readPersonPoints(id) : null;
  return read ? { ok: true, points: read } : { ok: false, why: 'failed' };
}
async function pointsAnswer(
  id: string,
  why: Trouble | null,
): Promise<PointsAnswer> {
  const now = (await readPersonPoints(id)) ?? undefined;
  return !why && now
    ? { ok: true, points: now }
    : { ok: false, why: why ?? 'failed', points: now };
}
type Outcome = { code?: string; message?: string } | null;
const refused = (error: Outcome): Trouble =>
  error?.code === '42501'
    ? 'denied'
    : error?.code === '40001'
      ? 'stale'
      : /p7_ledger_immutable|already_moved/.test(error?.message ?? '')
        ? 'closed'
        : 'failed';
const statusOf = (data: unknown) =>
  (data as { status?: string } | null)?.status ?? '';

export async function handPointsAction(input: {
  person: string;
  ws: string;
  c: number;
  month: string;
  why: string;
  key: string;
}): Promise<PointsAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (
    !input ||
    !isUuid(input.person) ||
    !MONTH.test(input.month) ||
    !Number.isSafeInteger(input.c) ||
    !input.c
  )
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc('p7_post_point_adjustment', {
    p_workspace_id: input.ws,
    p_staff_user_id: input.person,
    p_operation: input.c > 0 ? 'add' : 'deduct',
    p_points: points(input.c),
    p_effective_month: `${input.month}-01`,
    p_original_entry_kind: null,
    p_original_entry_id: null,
    p_reason: input.why,
    p_idempotency_key: input.key,
  });
  return pointsAnswer(
    input.person,
    error ? refused(error) : statusOf(data) === 'ok' ? null : 'invalid',
  );
}

/** A month's results in one workspace. Two entries, one for transformations and one for what clients said. */
export async function saveResultsAction(input: {
  person: string;
  ws: string;
  month: string;
  key: string;
  parts: {
    of: 'transformation' | 'feedback';
    good: number;
    bad: number;
    revision: number;
  }[];
}): Promise<PointsAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (
    !input ||
    !isUuid(input.person) ||
    !isUuid(input.key) ||
    !MONTH.test(input.month) ||
    !Array.isArray(input.parts) ||
    input.parts.length > 2
  )
    return { ok: false, why: 'invalid' };
  let why: Trouble | null = null;
  for (const part of input.parts) {
    const { error } = await client.rpc('record_monthly_quality', {
      p_workspace_id: input.ws,
      p_trainer_id: input.person,
      p_month: input.month,
      p_category: part.of,
      p_positive_count: part.good,
      p_negative_count: part.bad,
      p_idempotency_key: `${input.key}:${part.of}`,
      p_expected_revision: part.revision,
    });
    if (error) {
      why = refused(error);
      break;
    }
  }
  return pointsAnswer(input.person, why);
}

export async function reviewCheckinAction(input: {
  person: string;
  ws: string;
  assignment: string;
  why: DisputeWhy;
  key: string;
}): Promise<PointsAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (!input || !isUuid(input.person) || !DISPUTE_WHYS.includes(input.why))
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc('open_workforce_checkin_dispute', {
    p_workspace_id: input.ws,
    p_assignment_id: input.assignment,
    p_reason_code: input.why,
    p_idempotency_key: input.key,
  });
  const status = statusOf(data);
  return pointsAnswer(
    input.person,
    error
      ? refused(error)
      : status === 'ok'
        ? null
        : status === 'duplicate'
          ? 'stale'
          : 'failed',
  );
}
export async function settleCheckinAction(input: {
  person: string;
  ws: string;
  dispute: string;
  how: Settled;
  /** Hundredths to take off on top. Only with `additionalPenalty`, and then with a reason. */
  more: number | null;
  why: string | null;
  key: string;
}): Promise<PointsAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (
    !input ||
    !isUuid(input.person) ||
    !['valid', 'falseFollowUp', 'additionalPenalty'].includes(input.how) ||
    (input.how === 'additionalPenalty') !== !!input.more ||
    (input.how === 'additionalPenalty' && !input.why?.trim())
  )
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc(
    'resolve_workforce_checkin_dispute',
    {
      p_workspace_id: input.ws,
      p_dispute_id: input.dispute,
      p_outcome: input.how,
      p_additional_amount: input.more ? points(input.more) : null,
      p_idempotency_key: input.key,
      p_reason: input.why,
    },
  );
  const status = statusOf(data);
  return pointsAnswer(
    input.person,
    error
      ? refused(error)
      : status === 'ok'
        ? null
        : status === 'already_resolved'
          ? 'stale'
          : 'failed',
  );
}

export async function movePointAction(input: {
  person: string;
  ws: string;
  source: 'earned' | 'adjustment';
  entry: string;
  to: string;
  why: string;
  key: string;
}): Promise<PointsAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (!input || !isUuid(input.person) || !isUuid(input.to))
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc('p7_reattribute_point_entry', {
    p_workspace_id: input.ws,
    p_original_entry_kind: input.source,
    p_original_entry_id: input.entry,
    p_target_staff_user_id: input.to,
    p_reason: input.why,
    p_idempotency_key: input.key,
  });
  return pointsAnswer(
    input.person,
    error ? refused(error) : statusOf(data) === 'ok' ? null : 'invalid',
  );
}

/** What one point is worth from a month of points on. Zero: points are only points again. */
export async function setPointValueAction(input: {
  person: string;
  month: string;
  minor: number;
  currency: string;
  revision: number;
  key: string;
}): Promise<PointsAnswer> {
  const client = await asOwner();
  if (!client) return { ok: false, why: 'denied' };
  if (
    !input ||
    !isUuid(input.person) ||
    !MONTH.test(input.month) ||
    !Number.isSafeInteger(input.minor)
  )
    return { ok: false, why: 'invalid' };
  const { data, error } = await client.rpc('p7_set_point_value', {
    p_employee_id: input.person,
    p_effective_month: `${input.month}-01`,
    p_amount_minor: input.minor,
    p_currency: input.currency,
    p_expected_revision: input.revision,
    p_idempotency_key: input.key,
  });
  const status = statusOf(data);
  return pointsAnswer(
    input.person,
    error
      ? refused(error)
      : status === 'ok'
        ? null
        : status === 'stale'
          ? 'stale'
          : status === 'already_paid'
            ? 'already_paid'
            : status === 'currency_mismatch'
              ? 'currency'
              : 'invalid',
  );
}
