import 'server-only';

import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import {
  DEFAULT_PUBLISHED_THEME,
  parsePublishedTheme,
  type PublishedTheme,
} from './themes';

export type ThemeStudioData = {
  revision: number;
  presetId: string;
  color: string;
  cornerStyle: 'tight' | 'standard' | 'soft';
  backgroundTone: 'neutral' | 'warm' | 'cool';
  published: (PublishedTheme & { sequence: number }) | null;
};

export type ThemeActionResult =
  | { ok: true; revision: number }
  | { ok: false; code: 'invalid' | 'not_permitted' | 'stale' | 'unavailable' };

export async function platformOwnerClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}

export async function loadThemeStudio(workspaceId: string): Promise<{
  theme: ThemeStudioData;
  entryToken: string;
  loginStyle: 'smoke' | 'coach';
  loginRevision: number;
} | null> {
  const client = await platformOwnerClient();
  if (!client) return null;
  const [{ data, error }, { data: login, error: loginError }] =
    await Promise.all([
      client.rpc('po_theme_draft_read', { workspace_id: workspaceId }),
      client.rpc('po_login_draft_read', { workspace_id: workspaceId }),
    ]);
  if (error || loginError || !data || !login) return null;
  const row = data as Record<string, unknown>;
  const parsed = parsePublishedTheme({
    presetId: row.presetId,
    color: row.color,
    cornerStyle: row.cornerStyle,
    backgroundTone: row.backgroundTone,
  });
  const publication = row.published;
  const publishedRow =
    publication && typeof publication === 'object'
      ? (publication as Record<string, unknown>)
      : null;
  const publishedTheme = publishedRow
    ? parsePublishedTheme({
        presetId: publishedRow.presetId,
        color: publishedRow.color,
        cornerStyle: publishedRow.cornerStyle,
        backgroundTone: publishedRow.backgroundTone,
      })
    : DEFAULT_PUBLISHED_THEME;
  const loginRow = login as Record<string, unknown>;
  if (typeof loginRow.entryToken !== 'string') return null;
  const loginStyle = loginRow.style === 'coach' ? 'coach' : 'smoke';
  return {
    entryToken: loginRow.entryToken,
    loginStyle,
    loginRevision: Number.isSafeInteger(loginRow.revision)
      ? Number(loginRow.revision)
      : 0,
    theme: {
      revision: Number.isSafeInteger(row.revision) ? Number(row.revision) : 0,
      ...parsed,
      published: publishedRow
        ? { ...publishedTheme, sequence: Number(publishedRow.sequence) || 0 }
        : null,
    },
  };
}

export function themeErrorCode(
  error: { code?: string } | null,
): Extract<ThemeActionResult, { ok: false }>['code'] {
  if (error?.code === '42501') return 'not_permitted';
  if (error?.code === '40001') return 'stale';
  if (error?.code === '22023') return 'invalid';
  return 'unavailable';
}

export type LoginPublicProjection = {
  workspaceName: string | null;
  color: string;
  style: 'smoke' | 'coach';
  art: string | null;
};

const DEFAULT_LOGIN_PROJECTION: LoginPublicProjection = {
  workspaceName: null,
  color: '#0071E3',
  style: 'smoke',
  art: null,
};

export async function readLoginPublicProjection(
  token: string,
): Promise<LoginPublicProjection> {
  try {
    const client = await createSessionClient();
    if (!client) return DEFAULT_LOGIN_PROJECTION;
    const { data, error } = await client.rpc('po_login_entry_read', { token });
    if (error || !data || typeof data !== 'object')
      return DEFAULT_LOGIN_PROJECTION;
    const row = data as Record<string, unknown>;
    const artRow =
      row.art && typeof row.art === 'object'
        ? (row.art as Record<string, unknown>)
        : null;
    const color =
      typeof row.color === 'string' && /^#[0-9a-f]{6}$/i.test(row.color)
        ? row.color.toUpperCase()
        : DEFAULT_LOGIN_PROJECTION.color;
    const art =
      artRow &&
      typeof artRow.object === 'string' &&
      /^[0-9a-f-]{36}\/validated\/banner\/[0-9a-f]{64}-[0-9a-f-]{36}\.(png|webp)$/i.test(
        artRow.object,
      )
        ? artRow.object
        : null;
    return {
      workspaceName:
        typeof row.workspaceName === 'string' ? row.workspaceName : null,
      color,
      style: art ? 'coach' : 'smoke',
      art,
    };
  } catch {
    return DEFAULT_LOGIN_PROJECTION;
  }
}
