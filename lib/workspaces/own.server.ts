import 'server-only';
import { FINISHES, type DeckWorkspace } from '../../components/po/deck/core';
import type { DeckFacts } from '../../components/po/deck/port';
import type { Actor } from '../auth/authorize';
import { readTallies } from '../priorities/tally.server';
import { createSessionClient } from '../supabase/server';
import { loadWorkspaceBrand } from './look.server';
import { escapeIlikePattern, formatWorkspaceLabel } from './switcher';

/**
 * The workspaces of the person's own Deck: a Workspace Owner's own gyms, and a coach's gyms (T02-C-frame, W01's yes
 * 2026-12-30). Only memberships that are live now are ever asked for, and the database checks the same again. Somebody
 * else's id, a left workspace, one that never existed and a deleted account all give nothing. The counts of a gym
 * (`loadOwnFacts`) stay with owners only: a coach's cards show the coach's own numbers, never the gym's.
 */

/** Sent with the first page, each with its look. More are found by search. */
const FIRST = 12;
const COLUMNS = 'id,name,created_at';
type Row = { id: string; name: string; created_at: string | null };

const owns = (actor: Actor) =>
  actor.role === 'workspace_owner' && !actor.deleted
    ? actor.activeWorkspaceIds
    : [];
/** Owner or coach, for the list, search and address of the Deck only. Never widen `owns`. */
const belongs = (actor: Actor) =>
  (actor.role === 'workspace_owner' || actor.role === 'trainer') &&
  !actor.deleted
    ? actor.activeWorkspaceIds
    : [];

/** The colour is part of the workspace: a card without it would show another one's. */
const dress = (rows: readonly Row[], ironGym: string) =>
  Promise.all(
    rows.map(async (row, i): Promise<DeckWorkspace> => {
      const year = row.created_at
        ? new Date(row.created_at).getUTCFullYear()
        : NaN;
      return {
        id: row.id,
        label: formatWorkspaceLabel(row.name, ironGym),
        finish: i % FINISHES,
        clients: null,
        since: Number.isFinite(year) ? year : null,
        look: await loadWorkspaceBrand(row.id),
      };
    }),
  );

/** `also` are ids that must be there even past the first page: the address and the cards. */
export async function loadOwnWorkspaces(
  actor: Actor,
  also: readonly string[],
  ironGym: string,
): Promise<{ items: DeckWorkspace[]; total: number; home?: string } | null> {
  const mine = belongs(actor);
  if (!mine.length) return { items: [], total: 0 };
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client
      .from('workspaces')
      .select(COLUMNS)
      .in('id', [...mine])
      .is('archived_at', null)
      .order('name')
      .order('id');
    if (error || !data) return null;
    const rows = data as Row[];
    const first = rows.slice(0, FIRST);
    const named = rows.slice(FIRST).filter((row) => also.includes(row.id));
    return {
      items: await dress([...first, ...named.slice(0, FIRST)], ironGym),
      total: rows.length,
      home: rows[0]?.id,
    };
  } catch {
    return null;
  }
}

export async function findOwnWorkspaces(
  actor: Actor,
  term: string,
  ironGym: string,
): Promise<DeckWorkspace[] | null> {
  const mine = belongs(actor);
  const text = term.trim().slice(0, 100);
  if (!text || !mine.length) return [];
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client
      .from('workspaces')
      .select(COLUMNS)
      .in('id', [...mine])
      .is('archived_at', null)
      .ilike('name', `%${escapeIlikePattern(text)}%`)
      .order('name')
      .order('id')
      .limit(12);
    return error || !data ? null : await dress(data as Row[], ironGym);
  } catch {
    return null;
  }
}

/** null means the question could not be answered, which is not the same as the workspace not being one's own. */
export async function resolveOwnWorkspace(
  actor: Actor,
  id: string,
  ironGym: string,
): Promise<DeckWorkspace | 'missing' | null> {
  if (!belongs(actor).includes(id)) return 'missing';
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client
      .from('workspaces')
      .select(COLUMNS)
      .eq('id', id)
      .is('archived_at', null)
      .maybeSingle();
    if (error) return null;
    return data ? (await dress([data as Row], ironGym))[0]! : 'missing';
  } catch {
    return null;
  }
}

/** Never rejects: a frame without its counts is still a frame. The workspace in use counts from its own feed. */
export async function loadOwnFacts(
  actor: Actor,
  workspaces: readonly { id: string }[],
): Promise<DeckFacts> {
  const mine = owns(actor);
  const ids = workspaces.map((w) => w.id).filter((id) => mine.includes(id));
  return {
    decisions: null,
    clients: null,
    /* One workspace has nothing to compare with. */
    tally: ids.length > 1 ? await readTallies(ids).catch(() => ({})) : {},
  };
}
