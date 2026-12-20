import 'server-only';

/**
 * Authorized, RLS-scoped metadata enrichment for Document Engine exports.
 * - Strictly reads latest PUBLISHED workspace document config (Option A).
 * - Never fabricates missing data or exposes cross-workspace records.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildDocumentBrand } from './branding';
import { readPublishedDocumentConfig } from './settings.server';
import { resolveAccentHex, resolveTemplateForKind } from './registry';
import type {
  DocumentBrandInfo,
  DocumentConfig,
  DocumentKind,
  DocumentLocale,
  DocumentTemplateId,
} from './types';

export type ResolvedDocumentContext = {
  templateId: DocumentTemplateId;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover: boolean;
  config: DocumentConfig;
  workspaceName: string;
};

export async function resolveDocumentExportContext(input: {
  client: SupabaseClient;
  workspaceId: string;
  kind: DocumentKind;
  requestedLocale: DocumentLocale;
  fallbackWorkspaceName?: string | null;
}): Promise<ResolvedDocumentContext> {
  const [config, brandingRes, workspaceRes] = await Promise.all([
    readPublishedDocumentConfig(input.client, input.workspaceId),
    input.client
      .rpc('branding_current_read', { workspace_id: input.workspaceId })
      .then(
        (r) => r,
        () => ({ data: null, error: null }),
      ),
    input.client
      .from('workspaces')
      .select('name')
      .eq('id', input.workspaceId)
      .maybeSingle()
      .then(
        (r) => r,
        () => ({ data: null, error: null }),
      ),
  ]);

  const brandingData =
    brandingRes?.data && typeof brandingRes.data === 'object'
      ? (brandingRes.data as Record<string, unknown>)
      : null;

  const workspaceName =
    (typeof brandingData?.name === 'string' && brandingData.name.trim()) ||
    (typeof workspaceRes?.data?.name === 'string' &&
      workspaceRes.data.name.trim()) ||
    input.fallbackWorkspaceName?.trim() ||
    'LIFTER';

  const workspaceBrandHex =
    typeof brandingData?.color === 'string' &&
    /^#[0-9a-f]{6}$/i.test(brandingData.color)
      ? brandingData.color
      : null;

  const { template, slot } = resolveTemplateForKind(config, input.kind);
  const accentHex = resolveAccentHex(slot, template, workspaceBrandHex);

  const effectiveLocale: DocumentLocale =
    config.localeMode === 'en' || config.localeMode === 'ar'
      ? config.localeMode
      : input.requestedLocale;

  const brand = buildDocumentBrand({
    workspaceName,
    accentHex,
    fallbackAccent: template.defaultAccent,
    useWorkspaceLogo: config.useWorkspaceLogo,
  });

  return {
    templateId: template.id,
    brand,
    locale: effectiveLocale,
    showCover: config.showCover,
    config,
    workspaceName,
  };
}

/** RLS-scoped lookup of client display name. Returns null if unauthorized or absent. */
export async function readAuthorizedClientName(
  client: SupabaseClient,
  clientId: string | null | undefined,
  workspaceId: string,
): Promise<string | null> {
  if (!clientId) return null;
  try {
    const { data, error } = await client
      .from('clients')
      .select('name')
      .eq('id', clientId)
      .eq('workspace_id', workspaceId)
      .maybeSingle();
    if (error || typeof data?.name !== 'string') return null;
    const trimmed = data.name.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

/** RLS-scoped lookup of plan metadata for workout exports (client_id + published_at). */
export async function readAuthorizedWorkoutMeta(
  client: SupabaseClient,
  planId: string,
  revisionId: string,
  workspaceId: string,
): Promise<{
  clientName: string | null;
  issuedDate: string | null;
}> {
  try {
    const [planRes, revRes] = await Promise.all([
      client
        .from('plan_roots')
        .select('client_id')
        .eq('id', planId)
        .eq('workspace_id', workspaceId)
        .maybeSingle(),
      client
        .from('plan_revisions')
        .select('published_at')
        .eq('id', revisionId)
        .maybeSingle(),
    ]);
    const clientName = await readAuthorizedClientName(
      client,
      typeof planRes?.data?.client_id === 'string'
        ? planRes.data.client_id
        : null,
      workspaceId,
    );
    const issuedDate =
      typeof revRes?.data?.published_at === 'string'
        ? revRes.data.published_at.slice(0, 10)
        : null;
    return { clientName, issuedDate };
  } catch {
    return { clientName: null, issuedDate: null };
  }
}
