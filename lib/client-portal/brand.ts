import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { parsePublishedTheme } from '../platform-owner/themes';

export type ClientBrand = {
  workspaceId?: string;
  color?: string;
  cornerStyle?: 'compact' | 'standard' | 'rounded';
  backgroundTone?: 'neutral' | 'warm' | 'cool';
};

/**
 * Workspace brand colour for client surfaces, read through the same
 * `branding_current_read` RPC the app layout uses. Any failure falls back to
 * the default LIFTER tint (BrandScope handles `undefined`).
 */
export async function resolveClientBrand(): Promise<ClientBrand> {
  try {
    const actor = await getActor();
    const workspaceId =
      actor && actor.activeWorkspaceIds.length === 1
        ? actor.activeWorkspaceIds[0]
        : null;
    if (!workspaceId) return {};
    const client = await createSessionClient();
    if (!client) return {};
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
        cornerStyle:
          parsed.cornerStyle === 'tight'
            ? 'compact'
            : parsed.cornerStyle === 'soft'
              ? 'rounded'
              : 'standard',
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
    // fall through to default brand
  }
  return {};
}
