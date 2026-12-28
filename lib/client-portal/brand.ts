import 'server-only';
import { cache } from 'react';
import { createSessionClient } from '../supabase/server';
import {
  DEFAULT_PUBLISHED_THEME,
  parsePublishedTheme,
} from '../platform-owner/themes';
import type { WorkspaceNames } from './workspace-name';

export type ClientBrand = {
  workspaceId?: string;
  /** The app's pictures this workspace has of its own. */
  slots?: string[];
  color?: string;
  cornerStyle?: 'compact' | 'standard' | 'rounded';
  backgroundTone?: 'neutral' | 'warm' | 'cool';
};

const CORNERS = {
  tight: 'compact',
  standard: 'standard',
  soft: 'rounded',
} as const;

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

/** The look one workspace has for its clients, readable by its clients and by its team. Any failure is the default look. */
export async function readWorkspaceBrand(
  client: Session,
  workspaceId: string,
): Promise<ClientBrand> {
  try {
    const [
      { data: brand, error: brandError },
      { data: theme, error: themeError },
    ] = await Promise.all([
      client.rpc('branding_current_read', { workspace_id: workspaceId }),
      client.rpc('workspace_theme_current_read', { workspace_id: workspaceId }),
    ]);
    const themeRow =
      !themeError && theme && typeof theme === 'object'
        ? (theme as Record<string, unknown>)
        : null;
    if (themeRow?.published === true) {
      const parsed = parsePublishedTheme({
        presetId: themeRow.presetId,
        color: themeRow.color,
        cornerStyle: themeRow.cornerStyle,
        backgroundTone: themeRow.backgroundTone,
      });
      return {
        workspaceId,
        color: parsed.color,
        cornerStyle: CORNERS[parsed.cornerStyle],
        backgroundTone: parsed.backgroundTone,
      };
    }
    if (
      !brandError &&
      brand &&
      typeof brand === 'object' &&
      'color' in brand &&
      typeof brand.color === 'string'
    )
      return {
        workspaceId,
        color: brand.color,
        cornerStyle: 'standard',
        backgroundTone: 'neutral',
      };
    return { workspaceId, cornerStyle: 'standard', backgroundTone: 'neutral' };
  } catch {
    return {};
  }
}

/**
 * The published look of the signed-in client's workspace: colour, corners and background. A client is not a member of the
 * team, so the workspace comes from their own client record, in the database. Asked once per page however many parts want
 * it. Any failure, and a person without a workspace, is LIFTER's own look.
 */
export const resolveClientBrand = cache(async (): Promise<ClientBrand> => {
  try {
    const client = await createSessionClient();
    if (!client) return {};
    const { data, error } = await client.rpc('client_workspace_look_read');
    const row =
      !error && data && typeof data === 'object'
        ? (data as Record<string, unknown>)
        : null;
    if (row?.status !== 'ok' || typeof row.workspaceId !== 'string') return {};
    const theme = parsePublishedTheme({
      presetId: 'custom',
      color: row.color ?? DEFAULT_PUBLISHED_THEME.color,
      cornerStyle: row.cornerStyle,
      backgroundTone: row.backgroundTone,
    });
    return {
      workspaceId: row.workspaceId,
      slots: Array.isArray(row.slots)
        ? row.slots.filter((s) => typeof s === 'string')
        : [],
      ...(row.color ? { color: theme.color } : {}),
      cornerStyle: CORNERS[theme.cornerStyle],
      backgroundTone: theme.backgroundTone,
    };
  } catch {
    return {};
  }
});

/** What the signed-in client's workspace calls itself. Null when there is none or it could not be read. */
export async function readClientWorkspaceNames(): Promise<WorkspaceNames | null> {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.rpc('client_workspace_name_read');
    const row =
      !error && data && typeof data === 'object'
        ? (data as Record<string, unknown>)
        : null;
    if (row?.status !== 'ok') return null;
    const said = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    return { en: said(row.en), ar: said(row.ar), name: said(row.name) };
  } catch {
    return null;
  }
}
