import 'server-only';
import { cache } from 'react';
import { parsePublishedTheme } from '../platform-owner/themes';
import { createSessionClient } from '../supabase/server';

export type WorkspaceBrand = {
  color: string | undefined;
  cornerStyle: 'compact' | 'standard' | 'rounded';
  backgroundTone: 'neutral' | 'warm' | 'cool';
};

/** Published workspace branding + theme (spec 014 FR-008) for one workspace; defaults when unpublished. */
export const loadWorkspaceBrand = cache(async function loadWorkspaceBrand(
  workspaceId: string | null,
): Promise<WorkspaceBrand> {
  let color: string | undefined;
  let cornerStyle: WorkspaceBrand['cornerStyle'] = 'standard';
  let backgroundTone: WorkspaceBrand['backgroundTone'] = 'neutral';
  if (workspaceId) {
    const client = await createSessionClient();
    if (client) {
      const [{ data, error }, { data: themeData, error: themeError }] =
        await Promise.all([
          client.rpc('branding_current_read', { workspace_id: workspaceId }),
          client.rpc('workspace_theme_current_read', {
            workspace_id: workspaceId,
          }),
        ]);
      if (
        !error &&
        data &&
        typeof data === 'object' &&
        'color' in data &&
        typeof data.color === 'string'
      ) {
        color = data.color;
      }
      if (
        !themeError &&
        themeData &&
        typeof themeData === 'object' &&
        'published' in themeData &&
        themeData.published === true
      ) {
        const theme = parsePublishedTheme({
          presetId: themeData.presetId,
          color: themeData.color,
          cornerStyle: themeData.cornerStyle,
          backgroundTone: themeData.backgroundTone,
        });
        color = theme.color;
        cornerStyle =
          theme.cornerStyle === 'tight'
            ? 'compact'
            : theme.cornerStyle === 'soft'
              ? 'rounded'
              : 'standard';
        backgroundTone = theme.backgroundTone;
      }
    }
  }
  return { color, cornerStyle, backgroundTone };
});
