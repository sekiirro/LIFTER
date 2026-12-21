import { notFound } from 'next/navigation';
import { ThemeStudio } from '../../../../../components/po/themes/ThemeStudio';
import { parseThemeTab } from '../../../../../lib/platform-owner/themes';
import { requireActor } from '../../../../../lib/auth/actor';
import { createSupabaseBrandingRepository } from '../../../../../lib/branding/repository';
import { DEFAULT_BRAND } from '../../../../../lib/design/color';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { loadThemeStudio } from '../../../../../lib/platform-owner/themes.server';
import { readThemeAssetDrafts } from '../../../../../lib/platform-owner/assets.server';
import { loadDocumentStudio } from '../../../../../lib/documents/settings.server';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Theme studio (prompt3 P6), Platform Owner only, scoped to one workspace (default: first by name). */
export default async function ThemeStudioPage({
  searchParams,
}: {
  searchParams?: Promise<{
    workspace?: string | string[];
    tab?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const client = await createSessionClient();
  if (!client) notFound();
  const query = (await searchParams) ?? {};
  const requested =
    typeof query.workspace === 'string' ? query.workspace : null;
  const workspace = requested
    ? UUID_RE.test(requested)
      ? await client
          .from('workspaces')
          .select('id,name')
          .eq('id', requested)
          .maybeSingle()
      : { data: null, error: null }
    : await client
        .from('workspaces')
        .select('id,name')
        .order('name')
        .order('id')
        .limit(1)
        .maybeSingle();
  if (workspace.error) throw new Error('theme_studio_read_failed');
  if (!workspace.data) notFound();
  const repository = createSupabaseBrandingRepository(client);
  let draft;
  let current;
  let themeData;
  let entryToken;
  let loginStyle;
  let loginRevision;
  let assets;
  let documentStudio;
  try {
    const loaded = await loadThemeStudio(workspace.data.id);
    if (!loaded) throw new Error('theme_studio_theme_read_failed');
    themeData = loaded.theme;
    entryToken = loaded.entryToken;
    loginStyle = loaded.loginStyle;
    loginRevision = loaded.loginRevision;
    const [loadedAssets, loadedDocs, loadedDraft, loadedCurrent] =
      await Promise.all([
        readThemeAssetDrafts(workspace.data.id),
        loadDocumentStudio(workspace.data.id),
        repository.getDraft(workspace.data.id),
        repository.getCurrentPublication(workspace.data.id),
      ]);
    if (!loadedAssets.ok) throw new Error('theme_studio_assets_read_failed');
    assets = loadedAssets.assets;
    documentStudio = loadedDocs;
    draft = loadedDraft;
    current = loadedCurrent;
  } catch {
    throw new Error('theme_studio_read_failed');
  }
  return (
    <ThemeStudio
      workspace={{ id: workspace.data.id, name: workspace.data.name }}
      tab={parseThemeTab(query.tab)}
      draft={{
        revision: themeData.revision,
        brandingRevision: draft?.revision ?? 0,
        presetId: themeData.presetId,
        nameAr: draft?.fields.names.ar ?? '',
        nameEn: draft?.fields.names.en ?? '',
        color:
          themeData.color ??
          draft?.fields.color ??
          current?.fields.color ??
          DEFAULT_BRAND,
        corners:
          themeData.cornerStyle === 'tight'
            ? 'compact'
            : themeData.cornerStyle === 'soft'
              ? 'rounded'
              : 'standard',
        surface: themeData.backgroundTone,
        bannerAltAr: draft?.fields.bannerAltText?.ar ?? '',
        bannerAltEn: draft?.fields.bannerAltText?.en ?? '',
      }}
      live={
        themeData.published
          ? {
              revision: themeData.published.sequence,
              color: themeData.published.color,
              corners:
                themeData.published.cornerStyle === 'tight'
                  ? 'compact'
                  : themeData.published.cornerStyle === 'soft'
                    ? 'rounded'
                    : 'standard',
              surface: themeData.published.backgroundTone,
            }
          : current
            ? {
                revision: current.sequence,
                color: current.fields.color,
                corners: 'standard',
                surface: 'neutral',
              }
            : null
      }
      entryToken={entryToken}
      loginStyle={loginStyle}
      loginRevision={loginRevision}
      assets={assets}
      documentStudio={documentStudio}
    />
  );
}
