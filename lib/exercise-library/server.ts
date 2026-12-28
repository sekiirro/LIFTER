import 'server-only';
import { randomUUID } from 'node:crypto';
import words from '../exercise-catalog/catalogue.json';
import type { Catalogue } from '../exercise-catalog/types';
import { createSessionClient } from '../supabase/server';
import { shelfOf, type Loaded, type Shelf } from './shelf';

export type Refusal =
  | { status: 'conflict' | 'taken'; id: string | null }
  | { status: 'not_permitted' | 'invalid' | 'unavailable' };
export type Answer<T> = { status: 'ok'; data: T } | Refusal;

/** One call as the person who is signed in. The database decides who may; this only names its answers. */
export async function ask<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<Answer<T>> {
  try {
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const { data, error } = await client.rpc(name, args);
    if (!error) return { status: 'ok', data: data as T };
    if (error.code === '42501' || error.code === 'P0002')
      return { status: 'not_permitted' };
    if (error.code === '40001')
      return { status: 'conflict', id: error.details ?? null };
    if (error.code === '23505' && error.message === 'exercise_library_taken')
      return { status: 'taken', id: error.details ?? null };
    if (
      error.code === '22023' ||
      error.code === '23514' ||
      error.code === '23505'
    )
      return { status: 'invalid' };
    return { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

const WORDS = {
  movements: words.movements,
  traits: words.traits,
} as unknown as Pick<Catalogue, 'movements' | 'traits'>;
export const readable = (shelf: Shelf): Loaded => shelfOf(shelf, WORDS);

/** The shared library when no workspace is named: only the Platform Owner is answered. */
export async function readShelf(
  workspaceId: string | null,
): Promise<Answer<Loaded>> {
  const r = await ask<Shelf>('exercise_library_shelf', {
    p_workspace_id: workspaceId,
  });
  return r.status === 'ok'
    ? { status: 'ok', data: { ...readable(r.data), read: randomUUID() } }
    : r;
}
