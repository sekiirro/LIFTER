/**
 * The Team page's own model, shared by server and browser. One person is one account with one role; what the page says about
 * leaving, links and hand-overs follows the database's rules (po_team_read, deletion_execute_step_b).
 */
import {
  roleHasCapability,
  type Capability,
  type Role as Auth,
} from '../auth/capabilities';
import type { Look } from './look';

export type Role = 'owner' | 'coach' | 'sales';
export const ROLES: readonly Role[] = ['owner', 'coach', 'sales'];
export const AUTH_ROLE: Record<Role, 'workspace_owner' | 'trainer' | 'sales'> =
  { owner: 'workspace_owner', coach: 'trainer', sales: 'sales' };
export const roleOf = (role: string): Role =>
  role === 'workspace_owner' ? 'owner' : role === 'sales' ? 'sales' : 'coach';

export type Place = {
  ws: string;
  since: string;
  clients: number;
  /** When they were last given a client here. Decides between two coaches with the same number. */
  last: number | null;
};
export type Left = { ws: string; since: string; until: string };
export type Person = {
  id: string;
  name: string;
  /** Goes up with every change of the name, so two people never overwrite each other's. */
  version: number;
  email: string;
  role: Role;
  added: string;
  places: Place[];
  left: Left[];
  /** Null once they have opened their link. `sentAt` 0: the first email never went out. */
  invite: { sentAt: number; times: number } | null;
  joined: string | null;
  seen: number | null;
  look: Look | null;
  pay: { minor: number; currency: string; month: string } | null;
};
export type Gone = {
  id: string;
  name: string;
  role: Role;
  added: string;
  removed: string;
  look: Look | null;
};
export type Workspace = {
  id: string;
  name: string;
  /** Not suspended or archived: somebody can be added. */
  open: boolean;
};
export type TeamModel = {
  /** The server's clock when this was read. */
  now: number;
  /** Who is looking. */
  me: string;
  total: number;
  people: Person[];
  workspaces: Workspace[];
  gone: Gone[];
};
export type TeamReading =
  { status: 'ok'; team: TeamModel } | { status: 'denied' | 'failed' };

/** How long a link works: `otp_expiry = 3600` in supabase/config.toml. */
export const LINK_MINUTES = 60;
/** The shortest time between two emails to one person, kept by po_claim_staff_invitation. */
export const PAUSE_SECONDS = 60;

export type Standing = 'in' | 'waiting' | 'ended' | 'nowhere';
export const standing = (p: Person, now: number): Standing =>
  p.invite
    ? now - p.invite.sentAt < LINK_MINUTES * 60_000
      ? 'waiting'
      : 'ended'
    : p.places.length
      ? 'in'
      : 'nowhere';
export const clientsOf = (p: Person) =>
  p.places.reduce((n, x) => n + x.clients, 0);

/* ------------------------------------------------------ what a role may do */

export const ABILITIES = [
  'coaching_work',
  'read_form_answers',
  'author_forms',
  'generate_registration_link',
  'approve_registration',
  'record_payment',
  'configure_installment_schedule',
  'confirm_renewal_payment',
  'manage_freeze',
  'generate_recovery_link',
  'manage_branding',
] as const satisfies readonly Capability[];
export type Ability = (typeof ABILITIES)[number];
export const can = (role: Role, a: Ability) =>
  roleHasCapability(AUTH_ROLE[role] satisfies Auth, a);

/* ------------------------------------------------------------- leaving */

export type Moves = {
  ws: string;
  from: number;
  to: { id: string; n: number }[];
  alone: boolean;
}[];
/**
 * Where the clients go if this account is removed now. Same order as deletion_execute_step_b: the fewest clients, then
 * whoever was given one longest ago (never comes first), then the id.
 */
export function movesFor(gone: Person, people: readonly Person[]): Moves {
  if (gone.role !== 'coach') return [];
  return gone.places
    .filter((x) => x.clients)
    .map(({ ws, clients }) => {
      const load = people
        .filter((p) => p.id !== gone.id && p.role === 'coach')
        .flatMap((p) =>
          p.places
            .filter((x) => x.ws === ws)
            .map((x) => ({
              id: p.id,
              n: x.clients,
              last: x.last ?? -Infinity,
              got: 0,
            })),
        );
      for (let i = 0; i < clients && load.length; i++) {
        load.sort(
          (a, b) =>
            a.n - b.n ||
            (a.last === b.last ? 0 : a.last - b.last) ||
            (a.id < b.id ? -1 : 1),
        );
        load[0]!.n++;
        load[0]!.got++;
        load[0]!.last = Infinity;
      }
      return {
        ws,
        from: clients,
        to: load.filter((x) => x.got).map((x) => ({ id: x.id, n: x.got })),
        alone: !load.length,
      };
    });
}
/** Workspaces that would be left with no owner. */
export const onlyOwnerOf = (p: Person, people: readonly Person[]) =>
  p.role !== 'owner'
    ? []
    : p.places
        .filter(
          ({ ws }) =>
            !people.some(
              (o) =>
                o.id !== p.id &&
                o.role === 'owner' &&
                o.places.some((x) => x.ws === ws),
            ),
        )
        .map((x) => x.ws);

/* ------------------------------------------------------------- points */

export type PointKind =
  | 'activation'
  | 'plan_nutrition'
  | 'plan_workout'
  | 'checkin_coverage'
  | 'coverage_clawback'
  | 'coverage_restore'
  | 'acquisition'
  | 'results'
  | 'manual'
  | 'plan_delay'
  | 'checkin_delay'
  | 'refund'
  | 'dispute';
export const DISPUTE_WHYS = [
  'follow_up_not_recorded',
  'recorded_time_incorrect',
  'client_unreachable',
  'wrong_trainer_attributed',
  'system_or_technical_issue',
] as const;
export type DisputeWhy = (typeof DISPUTE_WHYS)[number];
export type Settled = 'valid' | 'falseFollowUp' | 'additionalPenalty';
export type PointEvent = {
  id: string;
  source: 'earned' | 'adjustment' | 'quality';
  ws: string;
  kind: PointKind;
  /** Signed hundredths of a point. */
  c: number;
  at: string;
  /** The month it counts in. */
  month: string;
  /** The month it belongs to, when that is another one. */
  original?: string;
  op?: 'add' | 'deduct' | 'correct' | 'reattribute';
  reason?: string;
  by?: string;
  by_name?: string;
  /** The point this one corrects, moves or gives back. */
  of?: string;
  /** The other side of a point that changed hands. `away`: it left this person. */
  other?: string;
  away?: true;
  /** It has been moved to somebody else already. */
  moved?: true;
  dispute?: {
    id: string;
    why: DisputeWhy;
    state: 'open' | Settled;
    /** The month the give-back counts in. */
    back?: string;
  };
  /** The check-in a late one is about. */
  assignment?: string;
  results?: {
    of: 'transformation' | 'feedback';
    good: number;
    bad: number;
    plus: number;
    minus: number;
    revision: number;
  };
};
export type PayStatus = 'no_value' | 'open' | 'waiting' | 'in_salary' | 'paid';
export type PointMonth = {
  month: string;
  /** Hundredths. */
  net: number;
  closed: boolean;
  closedAt: string | null;
  /** Workspaces already closed, and those that still have to be. */
  closedIn: string[];
  waits: string[];
  pay: {
    status: PayStatus;
    /** What the points add to the salary, in minor units. Worked out by the database only. */
    minor: number;
    currency: string | null;
    value: number | null;
    /** The month of the salary they go with. */
    /** The salary these points are in; null: none takes them by itself. */
    salary: string | null;
  };
  checkins: number;
  plans: number;
};
export type PointValue = {
  /** The first month of points it is for. */
  month: string;
  revision: number;
  minor: number;
  currency: string;
};
export type HeldCover = {
  id: string;
  ws: string;
  assignmentId: string;
  month: string;
  reason: string | null;
  at: string;
};
export type PersonPoints = {
  now: string;
  events: PointEvent[];
  months: PointMonth[];
  values: PointValue[];
  /** The months before this one are in a paid salary, so their value stands. */
  valueFrom: string | null;
  weights: {
    ws: string;
    of: 'transformation' | 'feedback';
    plus: number;
    minus: number;
  }[];
  currency: string | null;
  heldCovers?: HeldCover[];
};
export const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
/** The value in force for the points of a month: the newest that starts in it or before it. Zero counts as none. */
export const valueIn = (values: readonly PointValue[], month: string) => {
  const v = values
    .filter((x) => x.month <= month)
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  return v?.minor ? v : null;
};

/* ------------------------------------------------------------- answers */

/** What can go wrong with a change, as the page has to say it. */
export type Trouble =
  | 'denied'
  | 'failed'
  | 'invalid'
  | 'stale'
  | 'email_taken'
  | 'no_seat'
  | 'last_owner'
  | 'gone'
  | 'too_soon'
  | 'too_many'
  | 'not_sent'
  | 'half_made'
  | 'closed'
  | 'ws_closed'
  | 'already_paid'
  | 'currency';
export type TeamAnswer =
  { ok: true; team: TeamModel } | { ok: false; why: Trouble; team?: TeamModel };
export type PointsAnswer =
  | { ok: true; points: PersonPoints }
  | { ok: false; why: Trouble; points?: PersonPoints };

/* ------------------------------------------------------------- names */

/** A name as it is kept: one form for every letter, straight apostrophes and hyphens, single spaces, nothing invisible. */
export const cleanName = (raw: string) =>
  raw
    .normalize('NFC')
    .replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
/** The database's rule (staff_display_name_is_valid): letters of any script, spaces, dots, hyphens and apostrophes. */
export const isNameAllowed = (name: string) =>
  /^[\p{L}\p{M} '.-]+$/u.test(name);
