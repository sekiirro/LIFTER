/**
 * What the Workspace Studio shows, in the page's own words, and how the database's answers become it. Nothing here
 * reads anything. An answer that is not exactly as expected is a failed read: a wrong number is worse than a missing one.
 */
import {
  defaultFeatureState,
  FEATURES,
  isFeatureEnabled,
  type FeatureId,
  type FeatureState,
} from './features';
import {
  parsePublishedTheme,
  THEME_ASSET_SLOTS,
  type CornerStyle,
  type LoginStyle,
  type SurfaceTone,
} from './themes';
import type {
  ClientTally,
  WorkspaceChange,
  WorkspaceClientStats,
  WorkspaceHistory,
  WorkspaceSetup,
} from './workspace-studio';

export const SECTIONS = [
  'overview',
  'seats',
  'team',
  'features',
  'appearance',
  'documents',
] as const;
export type Section = (typeof SECTIONS)[number];
/** Addresses written for the page before this one still open the right section. */
export function sectionFrom(value: string | null | undefined): Section {
  if (value === 'capacity') return 'seats';
  if (value === 'people') return 'team';
  return (SECTIONS as readonly string[]).includes(value ?? '')
    ? (value as Section)
    : 'overview';
}

/** `other` is an account without a subscription. */
export const STATUSES = [
  'pending',
  'awaiting',
  'active',
  'ending',
  'frozen',
  'expired',
  'other',
] as const;
export type Status = (typeof STATUSES)[number];
export type Counts = Record<Status, number>;
export type SeatKind = 'clients' | 'trainers' | 'sales';
export type Seat = { used: number; limit: number | null };
export type Limits = Record<SeatKind, number | null>;
export type EndingDay = { day: string; n: number; names: string[] };
export type Look = {
  /** null: LIFTER's own colour. */
  colour: string | null;
  corners: CornerStyle;
  tone: SurfaceTone;
  signin: LoginStyle;
  /** Its own pictures by place. A place that is missing shows LIFTER's. */
  images: Readonly<Record<string, string>>;
  /** As the registration page writes it. Empty: the workspace's own name. */
  names?: Readonly<{ ar: string; en: string }>;
  /** What the banner shows, in words, for people who cannot see it. */
  alt?: Readonly<{ ar: string; en: string }>;
  /** Who published each part last, where it was somebody else. */
  by?: Readonly<Record<string, { name: string; at: string }>>;
  /** The version each part was read at. A newer one on the server means somebody published it since. */
  rev?: Readonly<Record<string, number>>;
};
export type SeenLook = {
  theme: unknown;
  login: string;
  images: Record<string, string>;
};
export const PLAIN_LOOK: Look = {
  colour: null,
  corners: 'standard',
  tone: 'neutral',
  signin: 'smoke',
  images: {},
};
export type Member = {
  id: string;
  name: string;
  role: 'workspace_owner' | 'trainer' | 'sales';
  since: string;
};
export type Month = {
  key: string;
  /** null before the workspace existed. */
  joined: number | null;
  egp: number | null;
  /** Collected in other currencies and still without a rate, so not inside `egp`. */
  apart?: { money: string[]; payments: number; rates: number | null };
};
export type Change = {
  id: string;
  at: string;
  /** null when the record has no name on it. */
  by: string | null;
  what:
    | { on: 'opened' | 'suspended' | 'resumed' | 'archived' | 'restored' }
    | {
        on: 'seats';
        kind: SeatKind;
        from: number | null;
        to: number | null;
        /** Expired accounts deleted to reach the new limit. */
        deleted?: number;
      }
    | { on: 'feature'; id: FeatureId; to: boolean }
    | {
        on: 'look';
        /** Only what changed. Older records have none of this. */
        colour?: { from: string | null; to: string | null };
        corners?: { from: CornerStyle; to: CornerStyle };
        tone?: { from: SurfaceTone; to: SurfaceTone };
        signin?: LoginStyle;
        images?: number;
        /** Everything, or the sign-in page or the pictures, went back to LIFTER's. */
        plain?: boolean;
      }
    | { on: 'papers'; plain: boolean }
    | { on: 'member' | 'left'; name: string | null; role: Member['role'] }
    | { on: 'renamed'; from: string | null; to: string | null };
};
export type Cursor = { at: string; id: number };
export type StudioModel = {
  /** The database's clock when this was read, and the day it was in Cairo. */
  now: number;
  today: string;
  id: string;
  name: string;
  slug: string;
  created: string;
  status: 'live' | 'suspended' | 'archived';
  counts: Counts;
  /** Clients of each coach, and approved clients nobody follows. */
  loads: Record<string, Counts>;
  alone: Counts;
  ends: EndingDay[];
  seats: Record<SeatKind, Seat>;
  members: Member[];
  /** Twelve months, the running one last. */
  months: Month[];
  /** The previous month up to this same moment. null when the workspace was not there yet. */
  same: { joined: number; egp: number } | null;
  /** Newest first. `older` is where the next page starts, while there is one. */
  changes: Change[];
  older: Cursor | null;
  /** How many records there are in all, loaded or not. */
  recorded: number;
  features: FeatureState;
  look: Look;
  /** The published look exactly as it was read, handed back when a new one is published over it. */
  seen: SeenLook;
  setup: WorkspaceSetup;
};

const none = (): Counts => ({
  pending: 0,
  awaiting: 0,
  active: 0,
  ending: 0,
  frozen: 0,
  expired: 0,
  other: 0,
});
export const totalOf = (c: Counts) => STATUSES.reduce((n, s) => n + c[s], 0);
/** On the way in: no seat yet, one each when they start. */
export const comingOf = (c: Counts) => c.pending + c.awaiting;
export const countsFrom = (t: ClientTally): Counts => ({
  pending: t.pending_approval,
  awaiting: t.awaiting_activation,
  active: t.active,
  ending: t.expiring,
  frozen: t.frozen,
  expired: t.expired,
  other: t.other,
});
export function peopleFrom(
  stats: WorkspaceClientStats,
): Pick<StudioModel, 'counts' | 'loads' | 'alone' | 'ends'> {
  return {
    counts: countsFrom(stats.totals),
    loads: Object.fromEntries(
      stats.coaches.map((c) => [c.id, countsFrom(c.counts)]),
    ),
    /* People waiting for approval have no coach by design. */
    alone: { ...countsFrom(stats.withoutCoach), pending: 0 },
    ends: stats.endingDays.map((d) => ({
      day: d.day,
      n: d.clients,
      names: d.names,
    })),
  };
}
export const noCounts = none;

/* ---------------------------------------------------------------- year */

type Json = Record<string, unknown>;
const isJson = (v: unknown): v is Json =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const count = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0;
const whole = (v: unknown): v is string =>
  typeof v === 'string' && /^-?\d{1,15}$/.test(v);
const day = /^\d{4}-\d{2}-\d{2}$/;
const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function yearFrom(
  value: unknown,
): Pick<StudioModel, 'now' | 'today' | 'months' | 'same'> | null {
  if (
    !isJson(value) ||
    value.status !== 'ok' ||
    typeof value.as_of !== 'string' ||
    typeof value.today !== 'string' ||
    !day.test(value.today) ||
    !Array.isArray(value.months) ||
    value.months.length !== 12
  )
    return null;
  const months: Month[] = [];
  for (const m of value.months) {
    if (
      !isJson(m) ||
      typeof m.month !== 'string' ||
      !/^\d{4}-\d{2}$/.test(m.month) ||
      typeof m.open !== 'boolean' ||
      !count(m.joined) ||
      !whole(m.egp_minor) ||
      !Array.isArray(m.apart) ||
      !count(m.payments) ||
      !(m.rates === null || count(m.rates))
    )
      return null;
    const money: string[] = [];
    for (const a of m.apart) {
      if (
        !isJson(a) ||
        typeof a.currency !== 'string' ||
        !whole(a.amount_minor)
      )
        return null;
      money.push(
        `${amount.format(Number(a.amount_minor) / 100)} ${a.currency}`,
      );
    }
    /* A month from before the opening is empty unless something was really recorded in it. */
    const known = m.open || m.joined > 0 || m.egp_minor !== '0';
    months.push({
      key: m.month,
      joined: known ? m.joined : null,
      egp: known ? Number(m.egp_minor) / 100 : null,
      ...(money.length
        ? { apart: { money, payments: m.payments, rates: m.rates } }
        : null),
    });
  }
  const s = value.same_point;
  if (
    s !== null &&
    s !== undefined &&
    !(isJson(s) && count(s.joined) && whole(s.egp_minor))
  )
    return null;
  const now = Date.parse(value.as_of);
  if (Number.isNaN(now)) return null;
  return {
    now,
    today: value.today,
    months,
    same: isJson(s)
      ? { joined: s.joined as number, egp: Number(s.egp_minor) / 100 }
      : null,
  };
}

/* ---------------------------------------------------------------- look */

const CORNERS = {
  tight: 'compact',
  standard: 'standard',
  soft: 'rounded',
} as const satisfies Record<string, CornerStyle>;
export const SAVED_CORNERS = {
  compact: 'tight',
  standard: 'standard',
  rounded: 'soft',
} as const satisfies Record<CornerStyle, string>;
const PLACES = new Set<string>([
  'logo',
  'banner',
  ...THEME_ASSET_SLOTS.map((s) => s.id),
]);
const colourFrom = (v: unknown) =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : null;
const PLAIN_COLOUR = '#0071E3';
const own = (hex: string | null) => (hex === PLAIN_COLOUR ? null : hex);

const pair = (v: unknown) => ({
  ar: isJson(v) && typeof v.ar === 'string' ? v.ar : '',
  en: isJson(v) && typeof v.en === 'string' ? v.en : '',
});
/** Everybody but the reader who published a part, for their names. */
export function publishersOf(value: unknown): string[] {
  if (!isJson(value) || !isJson(value.parts)) return [];
  return [
    ...new Set(
      Object.values(value.parts).flatMap((p) =>
        isJson(p) && typeof p.by === 'string' ? [p.by] : [],
      ),
    ),
  ];
}

/** `nameOf` turns a person's id into the name that is shown. */
export function lookFrom(
  value: unknown,
  picture: (slot: string, stamp: string) => string,
  nameOf: (id: string) => string = () => '',
): Look | null {
  if (!isJson(value) || value.status !== 'ok' || !isJson(value.images))
    return null;
  const images: Record<string, string> = {};
  for (const [slot, v] of Object.entries(value.images))
    if (PLACES.has(slot) && isJson(v) && typeof v.stamp === 'string')
      images[slot] = picture(slot, v.stamp);
  const signin: LoginStyle = value.login === 'coach' ? 'coach' : 'smoke';
  const by: Record<string, { name: string; at: string }> = {};
  const rev: Record<string, number> = {};
  if (isJson(value.parts))
    for (const [part, p] of Object.entries(value.parts)) {
      if (!isJson(p) || !Number.isSafeInteger(p.v)) continue;
      rev[part] = p.v as number;
      if (typeof p.by === 'string' && typeof p.at === 'string')
        by[part] = { name: nameOf(p.by), at: p.at };
    }
  const rest = {
    signin,
    images,
    names: pair(value.names),
    alt: pair(value.alt),
    by,
    rev,
  };
  if (!isJson(value.theme))
    return {
      ...PLAIN_LOOK,
      ...rest,
      colour: own(colourFrom(value.brand_color)),
    };
  const theme = parsePublishedTheme({
    presetId: 'custom',
    color: value.theme.color,
    cornerStyle: value.theme.corner_style,
    backgroundTone: value.theme.background_tone,
  });
  return {
    colour: own(theme.color.toUpperCase()),
    corners: CORNERS[theme.cornerStyle],
    tone: theme.backgroundTone,
    ...rest,
  };
}

export function seenFrom(value: unknown): SeenLook | null {
  if (!isJson(value) || value.status !== 'ok' || !isJson(value.images))
    return null;
  return {
    theme: value.theme ?? null,
    login: String(value.login),
    images: Object.fromEntries(
      Object.entries(value.images).flatMap(([slot, v]) =>
        slot !== 'logo' && slot !== 'banner' && isJson(v)
          ? [[slot, String(v.stamp)]]
          : [],
      ),
    ),
  };
}

/* ------------------------------------------------------------- changes */

const FEATURE_IDS = new Set<string>(FEATURES.map((f) => f.id));
const ROLES = new Set(['workspace_owner', 'trainer', 'sales']);
const SEATS: [SeatKind, string][] = [
  ['clients', 'max_clients'],
  ['trainers', 'max_trainers'],
  ['sales', 'max_sales'],
];
const limitFrom = (v: unknown) => (count(v) ? v : null);
const cornersFrom = (v: unknown) =>
  typeof v === 'string' && v in CORNERS
    ? CORNERS[v as keyof typeof CORNERS]
    : 'standard';
const toneFrom = (v: unknown): SurfaceTone =>
  v === 'warm' || v === 'cool' ? v : 'neutral';

function meaning(row: WorkspaceChange): Change['what'][] {
  const { details: d } = row;
  const before = isJson(d.before) ? d.before : null;
  const after = isJson(d.after) ? d.after : null;
  switch (row.action) {
    case 'workspace.created':
      return [{ on: 'opened' }];
    case 'workspace.suspend':
      return [{ on: 'suspended' }];
    case 'workspace.reactivate':
      return [{ on: 'resumed' }];
    case 'workspace.archive':
      return [{ on: 'archived' }];
    case 'workspace.unarchive':
      return [{ on: 'restored' }];
    case 'workspace.updated': {
      const name =
        isJson(d.changed) && isJson(d.changed.name) ? d.changed.name : null;
      return [
        {
          on: 'renamed',
          from: typeof name?.from === 'string' ? name.from : null,
          to: typeof name?.to === 'string' ? name.to : null,
        },
      ];
    }
    case 'workspace_limits.changed':
    case 'workspace_limits.client_overage_confirmed': {
      const deleted = count(d.deleted_clients) ? d.deleted_clients : 0;
      const out = SEATS.flatMap(([kind, key]): Change['what'][] => {
        const from = limitFrom(before?.[key]);
        const to = limitFrom(after?.[key]);
        return from === to && !(kind === 'clients' && deleted)
          ? []
          : [
              {
                on: 'seats',
                kind,
                from,
                to,
                ...(kind === 'clients' && deleted ? { deleted } : null),
              },
            ];
      });
      return out;
    }
    case 'workspace_features.changed':
      return Object.entries(after ?? {}).flatMap(([id, to]) =>
        FEATURE_IDS.has(id) && typeof to === 'boolean' && before?.[id] !== to
          ? [{ on: 'feature' as const, id: id as FeatureId, to }]
          : [],
      );
    case 'membership.granted':
    case 'membership.revoked': {
      const role = row.subject?.role;
      return role && ROLES.has(role)
        ? [
            {
              on: row.action === 'membership.granted' ? 'member' : 'left',
              name: row.subject?.name ?? null,
              role: role as Member['role'],
            },
          ]
        : [];
    }
    case 'po_theme.published': {
      if (!after) return [{ on: 'look' }];
      const from = own(colourFrom(before?.color ?? PLAIN_COLOUR));
      const to = own(colourFrom(after.color));
      const c = [
        cornersFrom(before?.corner_style),
        cornersFrom(after.corner_style),
      ];
      const t = [
        toneFrom(before?.background_tone),
        toneFrom(after.background_tone),
      ];
      return [
        {
          on: 'look',
          ...(from === to ? null : { colour: { from, to } }),
          ...(c[0] === c[1] ? null : { corners: { from: c[0]!, to: c[1]! } }),
          ...(t[0] === t[1] ? null : { tone: { from: t[0]!, to: t[1]! } }),
        },
      ];
    }
    case 'po_login.published':
      return [{ on: 'look', signin: d.style === 'coach' ? 'coach' : 'smoke' }];
    case 'po_assets.published': {
      const n = ['added', 'replaced', 'removed'].reduce(
        (all, k) => all + (Array.isArray(d[k]) ? d[k].length : 0),
        0,
      );
      return [{ on: 'look', ...(n ? { images: n } : null) }];
    }
    case 'branding.published':
      return [{ on: 'look' }];
    case 'po_theme.reset':
    case 'po_login.reset':
    case 'po_assets.reset':
      return [{ on: 'look', plain: true }];
    case 'po_document.published':
    case 'po_document.reset':
      return [{ on: 'papers', plain: row.action === 'po_document.reset' }];
    default:
      return [];
  }
}

const NEAR = 3 * 60_000;
/** One publish writes several records within moments. They are told as the one change they were. */
export function changesFrom(rows: WorkspaceHistory['rows']): Change[] {
  const out: Change[] = [];
  for (const row of rows) {
    const by = row.actor?.name ?? null;
    meaning(row).forEach((what, i) => {
      const last = out.at(-1);
      if (
        what.on === 'look' &&
        last?.what.on === 'look' &&
        last.by === by &&
        !what.plain === !last.what.plain &&
        Date.parse(last.at) - Date.parse(row.at) < NEAR &&
        /* Two of the same thing are two changes. */
        !Object.keys(what).some(
          (k) => k !== 'on' && k !== 'plain' && k in last.what,
        )
      ) {
        last.what = { ...what, ...last.what };
        return;
      }
      out.push({
        id: i ? `${row.id}-${i}` : String(row.id),
        at: row.at,
        by,
        what,
      });
    });
  }
  return out;
}

export function featuresFrom(value: unknown): FeatureState | null {
  if (!isJson(value) || value.status !== 'ok' || !isJson(value.features))
    return null;
  const saved = value.features;
  const state = defaultFeatureState();
  for (const id of Object.keys(state) as FeatureId[])
    state[id] = saved[id] === true;
  for (const id of Object.keys(state) as FeatureId[])
    state[id] = isFeatureEnabled(state, id);
  return state;
}
