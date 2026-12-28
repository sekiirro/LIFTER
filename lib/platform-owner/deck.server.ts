import 'server-only';
import { cache } from 'react';
import {
  FINISHES,
  finishOf,
  type DeckWorkspace,
} from '../../components/po/deck/core';
import type { DeckDecisions, DeckFacts } from '../../components/po/deck/port';
import { getActor } from '../auth/actor';
import type { BackendAggregateResponse } from '../packages/reporting';
import { createSessionClient } from '../supabase/server';
import {
  escapeIlikePattern,
  formatWorkspaceLabel,
} from '../workspaces/switcher';
import { readPoPriorities } from './priorities.server';
import { isUuid } from './team';

/** Workspaces sent with the first page. The rest are found by search, or by id when an address names one. */
const FIRST = 200;
/** Stops a runaway feed; 1,000 open decisions are far past what one person can act on. */
const DECISION_PAGES = 10;
const COLUMNS = 'id,name,created_at,archived_at,suspended_at';

type Row = {
  id: string;
  name: string;
  created_at: string | null;
  archived_at: string | null;
  suspended_at: string | null;
};

async function platformClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}

type Client = NonNullable<Awaited<ReturnType<typeof platformClient>>>;
/**
 * Card finishes in the order workspaces were created, archived ones included, so a card never changes and the first
 * eight are always different. Past the first thousand, or if this cannot be read, the id decides alone.
 */
export const readFinishes = cache(async (client: Client) => {
  const { data } = await client
    .from('workspaces')
    .select('id')
    .order('created_at')
    .order('id')
    .limit(1000);
  return new Map(
    ((data ?? []) as { id: string }[]).map((w, i) => [w.id, i % FINISHES]),
  );
});

const toDeck = (
  row: Row,
  ironGym: string,
  finishes: ReadonlyMap<string, number>,
): DeckWorkspace => {
  const year = row.created_at ? new Date(row.created_at).getUTCFullYear() : NaN;
  return {
    id: row.id,
    label: formatWorkspaceLabel(row.name, ironGym),
    finish: finishes.get(row.id) ?? finishOf(row.id),
    clients: null,
    since: Number.isFinite(year) ? year : null,
    status: row.archived_at
      ? 'archived'
      : row.suspended_at
        ? 'suspended'
        : undefined,
  };
};

/**
 * The first page of workspaces by name with the exact total, plus any of `also` (pins, cards, the address) that lies
 * past it. Ids that no longer exist simply do not come back.
 */
export async function loadDeckWorkspaces(
  also: readonly string[],
  ironGym: string,
): Promise<{ items: DeckWorkspace[]; total: number } | null> {
  try {
    const client = await platformClient();
    if (!client) return null;
    const extra = [...new Set(also)].filter(isUuid).slice(0, 12);
    const [finishes, first, named] = await Promise.all([
      readFinishes(client),
      client
        .from('workspaces')
        .select(COLUMNS, { count: 'exact' })
        .is('archived_at', null)
        .order('name')
        .order('id')
        .range(0, FIRST - 1),
      extra.length
        ? client.from('workspaces').select(COLUMNS).in('id', extra)
        : null,
    ]);
    if (first.error || !first.data) return null;
    const rows = first.data as Row[];
    const had = new Set(rows.map((r) => r.id));
    const more = ((named?.data ?? []) as Row[]).filter((r) => !had.has(r.id));
    return {
      items: [...rows, ...more].map((row) => toDeck(row, ironGym, finishes)),
      total: first.count ?? rows.length,
    };
  } catch {
    return null;
  }
}

export async function findDeckWorkspaces(
  term: string,
  ironGym: string,
): Promise<DeckWorkspace[] | null> {
  const text = String(term ?? '')
    .trim()
    .slice(0, 100);
  if (!text) return [];
  try {
    const client = await platformClient();
    if (!client) return null;
    const [finishes, { data, error }] = await Promise.all([
      readFinishes(client),
      client
        .from('workspaces')
        .select(COLUMNS)
        .is('archived_at', null)
        .ilike('name', `%${escapeIlikePattern(text)}%`)
        .order('name')
        .order('id')
        .limit(12),
    ]);
    if (error || !data) return null;
    return (data as Row[]).map((row) => toDeck(row, ironGym, finishes));
  } catch {
    return null;
  }
}

/** null means the question could not be answered, which is not the same as the workspace being gone. */
export async function resolveDeckWorkspace(
  id: string,
  ironGym: string,
): Promise<DeckWorkspace | 'missing' | null> {
  if (!isUuid(id)) return 'missing';
  try {
    const client = await platformClient();
    if (!client) return null;
    const [finishes, { data, error }] = await Promise.all([
      readFinishes(client),
      client.from('workspaces').select(COLUMNS).eq('id', id).maybeSingle(),
    ]);
    if (error) return null;
    return data ? toDeck(data as Row, ironGym, finishes) : 'missing';
  } catch {
    return null;
  }
}

/** Every open decision, so the counts on cards and in the navigation are whole. */
export async function loadDeckDecisions(): Promise<DeckDecisions | null> {
  const items: DeckDecisions['items'] = [];
  let unread = 0;
  let asOf: string | undefined;
  let cursor: string | null = null;
  for (let page = 0; page < DECISION_PAGES; page++) {
    const result = await readPoPriorities({ limit: 100, cursor });
    if (!result.ok) return null;
    items.push(...result.data.items);
    unread = result.data.unreadCount;
    asOf ??= result.data.asOf;
    cursor = result.data.nextCursor;
    if (!cursor) break;
  }
  return { items, unread, ...(asOf ? { asOf } : {}) };
}

/** The same count each workspace's own overview shows. */
async function loadClientCounts(): Promise<Record<string, number> | null> {
  try {
    const client = await platformClient();
    if (!client) return null;
    const { data, error } = await client.rpc('po_reporting_aggregate', {
      p_workspace_id: null,
      p_month_start: null,
      p_package_id: null,
    });
    const payload = error ? null : (data as BackendAggregateResponse | null);
    if (payload?.status !== 'ok') return null;
    return Object.fromEntries(
      (payload.workspace_counts ?? []).map((row) => [
        row.workspace_id,
        Number(row.distinct_clients ?? 0),
      ]),
    );
  } catch {
    return null;
  }
}

/** Never rejects: a shell without its counts is still a shell. */
export async function loadDeckFacts(): Promise<DeckFacts> {
  const [decisions, clients] = await Promise.all([
    loadDeckDecisions().catch(() => null),
    loadClientCounts(),
  ]);
  return { decisions, clients };
}
