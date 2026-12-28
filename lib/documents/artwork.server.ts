import 'server-only';

/** The pages of a workspace's own book design, as the database lets this person see them. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ArtworkRole, BookArtwork } from './types';

export const ARTWORK_BUCKET = 'book-artwork';
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const ROLES: readonly string[] = ['cover', 'opening', 'inside', 'last'];

export type StoredPage = {
  role: ArtworkRole;
  area: readonly [number, number, number, number];
  ink: 'dark' | 'light';
  object: string;
  contentType: 'image/webp' | 'image/png';
  bytes: number;
};
export type StoredArtwork = {
  id: string;
  workspaceId: string;
  pages: StoredPage[];
};

const pageOf = (value: unknown): StoredPage | null => {
  const p = value as Record<string, unknown> | null;
  if (
    !p ||
    typeof p !== 'object' ||
    typeof p.role !== 'string' ||
    !ROLES.includes(p.role) ||
    (p.ink !== 'dark' && p.ink !== 'light') ||
    (p.contentType !== 'image/webp' && p.contentType !== 'image/png') ||
    typeof p.object !== 'string' ||
    !Number.isSafeInteger(p.bytes) ||
    !Array.isArray(p.area) ||
    p.area.length !== 4 ||
    !p.area.every((n) => typeof n === 'number' && Number.isFinite(n))
  )
    return null;
  return p as unknown as StoredPage;
};

/** null: not there, not ready, or not for this person. The three are not told apart. */
export async function readStoredArtwork(
  client: SupabaseClient,
  id: string,
): Promise<StoredArtwork | null> {
  if (!UUID.test(id)) return null;
  for (let i = 0; i < 2; i++) {
    const answer = await client
      .rpc('book_artwork_read', { artwork_id: id })
      .then(
        (r) => r,
        () => null,
      );
    if (!answer || answer.error) continue;
    const row = answer.data as Record<string, unknown> | null;
    if (!row || row.id !== id || typeof row.workspaceId !== 'string')
      return null;
    const pages = Array.isArray(row.pages) ? row.pages.map(pageOf) : [];
    if (pages.length < 2 || pages.some((p) => !p)) return null;
    return {
      id,
      workspaceId: row.workspaceId,
      pages: pages as StoredPage[],
    };
  }
  return null;
}

/** Where the browser asks for one page of it. The route asks the database again, for whoever is asking. */
export const artworkSrc = (id: string, page: number) =>
  `/api/book-artwork/${id}/${page}`;

export async function readBookArtwork(
  client: SupabaseClient,
  id: string,
  workspaceId: string,
): Promise<BookArtwork | null> {
  const stored = await readStoredArtwork(client, id);
  if (!stored || stored.workspaceId !== workspaceId) return null;
  return {
    id,
    pages: stored.pages.map(({ role, area, ink }, i) => ({
      role,
      area,
      ink,
      src: artworkSrc(id, i + 1),
    })),
  };
}
