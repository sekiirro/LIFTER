import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { parseLook } from './look';
import {
  roleOf,
  shiftMonth,
  type PersonPoints,
  type PointEvent,
  type PayStatus,
  type TeamReading,
} from './people';

type Raw = Record<string, unknown>;
type RawPlace = {
  workspace_id: string;
  since: string;
  until: string | null;
  clients: number | null;
  last_given: string | null;
};
const time = (iso: unknown) =>
  typeof iso === 'string' ? Date.parse(iso) : null;

/** The whole team in one read. Platform owner only; the database asks again. */
export async function readTeam(): Promise<TeamReading> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') return { status: 'denied' };
  const client = await createSessionClient();
  if (!client) return { status: 'failed' };
  const { data, error } = await client.rpc('po_team_read');
  if (error) return { status: error.code === '42501' ? 'denied' : 'failed' };
  const raw = data as {
    status?: string;
    now: string;
    total: number;
    people: Raw[];
    workspaces: { id: string; name: string; open: boolean }[];
    gone: Raw[];
  } | null;
  if (raw?.status !== 'ok') return { status: 'failed' };
  return {
    status: 'ok',
    team: {
      now: Date.parse(raw.now),
      me: actor.userId,
      total: raw.total,
      workspaces: raw.workspaces,
      people: raw.people.map((p) => {
        const places = p.places as RawPlace[];
        const pay = p.pay as {
          amount_minor: string;
          currency: string;
          month: string;
        } | null;
        return {
          id: p.user_id as string,
          name: p.name as string,
          version: p.name_version as number,
          email: (p.email as string | null) ?? '',
          role: roleOf(p.role as string),
          added: p.created_at as string,
          places: places
            .filter((x) => !x.until)
            .map((x) => ({
              ws: x.workspace_id,
              since: x.since,
              clients: x.clients ?? 0,
              last: time(x.last_given),
            })),
          left: places
            .filter((x) => x.until)
            .sort((a, b) => a.until!.localeCompare(b.until!))
            .map((x) => ({
              ws: x.workspace_id,
              since: x.since,
              until: x.until!,
            })),
          invite: p.joined_at
            ? null
            : {
                sentAt: time(p.link_sent_at) ?? 0,
                times: (p.links_sent as number | null) ?? 0,
              },
          joined: p.joined_at as string | null,
          seen: time(p.last_sign_in_at),
          look: parseLook(p.look),
          pay: pay
            ? {
                minor: Number(pay.amount_minor),
                currency: pay.currency,
                month: pay.month.slice(0, 7),
              }
            : null,
        };
      }),
      gone: raw.gone.map((g) => ({
        id: g.user_id as string,
        name: g.name as string,
        role: roleOf(g.role as string),
        added: g.created_at as string,
        removed: g.removed_at as string,
        look: parseLook(g.look),
      })),
    },
  };
}

type RawPay = {
  status: string;
  incentive_minor: string;
  currency: string | null;
  value_minor: string | null;
} | null;
const payStatus = (pay: RawPay): PayStatus =>
  !pay
    ? 'no_value'
    : pay.status === 'ready'
      ? 'in_salary'
      : (pay.status as PayStatus);

/** One person's points over the last six months, and what each month adds to a salary. Null when it cannot be read. */
export async function readPersonPoints(
  id: string,
): Promise<PersonPoints | null> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') return null;
  const client = await createSessionClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_person_points', {
    p_person: id,
    p_months: 6,
  });
  const raw = data as {
    status?: string;
    now: string;
    events: PointEvent[];
    months: {
      month: string;
      salary?: string | null;
      net: number;
      waits: string[];
      closed: boolean;
      closed_at: string | null;
      closed_in: string[];
      pay: RawPay;
      checkins: number;
      plans: number;
    }[];
    values: {
      month: string;
      revision: number;
      amount_minor: string;
      currency: string;
    }[];
    value_from: string | null;
    weights: PersonPoints['weights'];
    currency: string | null;
    held_covers?: {
      id: string;
      ws: string;
      assignment_id: string;
      month: string;
      reason: string | null;
      at: string;
    }[];
  } | null;
  if (error || raw?.status !== 'ok') return null;
  return {
    now: raw.now,
    events: raw.events,
    months: raw.months.map((m) => ({
      month: m.month,
      net: m.net,
      closed: m.closed,
      closedAt: m.closed_at,
      closedIn: m.closed_in,
      waits: m.waits,
      checkins: m.checkins,
      plans: m.plans,
      pay: {
        status: payStatus(m.pay),
        minor: Number(m.pay?.incentive_minor ?? 0),
        currency: m.pay?.currency ?? null,
        value: m.pay?.value_minor ? Number(m.pay.value_minor) : null,
        /* The server names a coach's; a sales month goes with the next salary. */
        salary: m.salary === undefined ? shiftMonth(m.month, 1) : m.salary,
      },
    })),
    values: raw.values.map((v) => ({
      month: v.month,
      revision: v.revision,
      minor: Number(v.amount_minor),
      currency: v.currency,
    })),
    valueFrom: raw.value_from,
    weights: raw.weights,
    currency: raw.currency,
    ...(Array.isArray(raw.held_covers)
      ? {
          heldCovers: raw.held_covers.map((h) => ({
            id: h.id,
            ws: h.ws,
            assignmentId: h.assignment_id,
            month: h.month,
            reason: h.reason,
            at: h.at,
          })),
        }
      : {}),
  };
}
