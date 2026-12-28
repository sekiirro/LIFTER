import 'server-only';

/**
 * Authorized, RLS-scoped metadata enrichment for Document Engine exports.
 * - Strictly reads latest PUBLISHED workspace document config (Option A).
 * - Never fabricates missing data or exposes cross-workspace records.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildDocumentBrand } from './branding';
import { readBookArtwork } from './artwork.server';
import {
  DocumentConfigUnavailable,
  readPublishedDocumentConfig,
} from './settings.server';
import { resolveAccentHex, resolveTemplateForKind } from './registry';
import type {
  BookArtwork,
  DocumentBrandInfo,
  DocumentConfig,
  DocumentDesignId,
  DocumentEdition,
  DocumentKind,
  DocumentLocale,
} from './types';

type BookLogo = { object: string; contentType: string; byteSize: number };
type BookBrand = {
  name: string | null;
  color: string | null;
  logo: BookLogo | null;
};
/**
 * Name, colour and logo of a workspace as its own clients may see them. null while the database does not know the
 * question yet, so the older reads below still answer.
 */
export async function readBookBrand(
  client: SupabaseClient,
  workspaceId: string,
): Promise<BookBrand | null> {
  try {
    const { data, error } = await client.rpc('workspace_book_brand_read', {
      workspace_id: workspaceId,
    });
    if (error || !data || typeof data !== 'object') return null;
    const row = data as Record<string, unknown>;
    const logo = row.logo as Record<string, unknown> | null;
    return {
      name: typeof row.name === 'string' ? row.name.trim() || null : null,
      color:
        typeof row.color === 'string' && /^#[0-9a-f]{6}$/i.test(row.color)
          ? row.color
          : null,
      logo:
        logo &&
        typeof logo.object === 'string' &&
        (logo.contentType === 'image/png' ||
          logo.contentType === 'image/webp') &&
        Number.isSafeInteger(logo.byteSize)
          ? {
              object: logo.object,
              contentType: logo.contentType,
              byteSize: Number(logo.byteSize),
            }
          : null,
    };
  } catch {
    return null;
  }
}

/** The logo travels inside the page, so the book needs no second request and prints anywhere. Any doubt: no logo. */
async function readBookLogo(
  client: SupabaseClient,
  workspaceId: string,
  logo: BookLogo,
): Promise<string | null> {
  if (
    logo.byteSize < 1 ||
    logo.byteSize > 4 * 1024 * 1024 ||
    !new RegExp(
      `^${workspaceId}/validated/logo/[0-9a-f]{64}(?:-[0-9a-f-]{36})?\\.(png|webp)$`,
      'i',
    ).test(logo.object)
  )
    return null;
  try {
    const file = await client.storage
      .from('branding-validated')
      .download(logo.object);
    if (!file.data || file.error || file.data.size !== logo.byteSize)
      return null;
    const bytes = Buffer.from(await file.data.arrayBuffer());
    return `data:${logo.contentType};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

export type ResolvedDocumentContext = {
  templateId: DocumentDesignId;
  /** The pages of the workspace's own design. Always there with `templateId: 'own'`. */
  artwork: BookArtwork | null;
  edition: DocumentEdition;
  brand: DocumentBrandInfo;
  locale: DocumentLocale;
  showCover: boolean;
  config: DocumentConfig;
  workspaceName: string;
};

/** The same, or null when the published design cannot be read now: the page then says so instead of printing another. */
export const documentExportContextOrNull = (
  input: Parameters<typeof resolveDocumentExportContext>[0],
): Promise<ResolvedDocumentContext | null> =>
  resolveDocumentExportContext(input).catch((e: unknown) => {
    if (e instanceof DocumentConfigUnavailable) return null;
    throw e;
  });

export async function resolveDocumentExportContext(input: {
  client: SupabaseClient;
  workspaceId: string;
  kind: DocumentKind;
  requestedLocale: DocumentLocale;
  fallbackWorkspaceName?: string | null;
}): Promise<ResolvedDocumentContext> {
  const [config, look, brandingRes, workspaceRes] = await Promise.all([
    readPublishedDocumentConfig(input.client, input.workspaceId),
    readBookBrand(input.client, input.workspaceId),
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
    look?.name ||
    (typeof brandingData?.name === 'string' && brandingData.name.trim()) ||
    (typeof workspaceRes?.data?.name === 'string' &&
      workspaceRes.data.name.trim()) ||
    input.fallbackWorkspaceName?.trim() ||
    'LIFTER';

  const workspaceBrandHex =
    look?.color ??
    (typeof brandingData?.color === 'string' &&
    /^#[0-9a-f]{6}$/i.test(brandingData.color)
      ? brandingData.color
      : null);

  const { template, slot, edition } = resolveTemplateForKind(
    config,
    input.kind,
  );
  const accentHex = resolveAccentHex(slot, template, workspaceBrandHex);

  const effectiveLocale: DocumentLocale =
    config.localeMode === 'en' || config.localeMode === 'ar'
      ? config.localeMode
      : input.requestedLocale;

  /* The published design is an own one: its pages, or no book at all. */
  const artwork =
    slot.templateId === 'own' && slot.artwork
      ? await readBookArtwork(input.client, slot.artwork, input.workspaceId)
      : null;
  if (slot.templateId === 'own' && !artwork)
    throw new DocumentConfigUnavailable();

  /* The first edition has no place for a picture beside its name, and stays exactly as it was published. */
  const logoUrl =
    edition === 2 && !artwork && config.useWorkspaceLogo && look?.logo
      ? await readBookLogo(input.client, input.workspaceId, look.logo)
      : null;
  const brand = buildDocumentBrand({
    workspaceName,
    accentHex,
    logoUrl,
    fallbackAccent: template.defaultAccent,
    useWorkspaceLogo: config.useWorkspaceLogo,
  });

  return {
    templateId: artwork ? 'own' : template.id,
    artwork,
    edition,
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
