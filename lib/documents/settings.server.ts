import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { DocumentConfig } from './types';
import {
  DEFAULT_DOCUMENT_CONFIG,
  parseDocumentConfigOrDefault,
} from './validation';

export type DocumentStudioData = {
  revision: number;
  config: DocumentConfig;
  published: {
    sequence: number;
    config: DocumentConfig;
    publishedAt: string | null;
  } | null;
};

export type DocumentActionResult =
  | { ok: true; revision: number }
  | { ok: false; code: 'invalid' | 'not_permitted' | 'stale' | 'unavailable' };

export async function platformOwnerDocClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}

/** PO-only read for `/studio/themes?tab=documents`. Falls back gracefully if migration is pending. */
export async function loadDocumentStudio(
  workspaceId: string,
): Promise<DocumentStudioData> {
  const client = await platformOwnerDocClient();
  if (!client) {
    return { revision: 0, config: DEFAULT_DOCUMENT_CONFIG, published: null };
  }
  const { data, error } = await client.rpc('po_document_draft_read', {
    workspace_id: workspaceId,
  });
  if (error || !data || typeof data !== 'object') {
    return { revision: 0, config: DEFAULT_DOCUMENT_CONFIG, published: null };
  }
  const row = data as Record<string, unknown>;
  const pubRaw =
    row.published && typeof row.published === 'object'
      ? (row.published as Record<string, unknown>)
      : null;

  return {
    revision: Number.isSafeInteger(row.revision) ? Number(row.revision) : 0,
    config: parseDocumentConfigOrDefault(row.config),
    published: pubRaw
      ? {
          sequence: Number(pubRaw.sequence) || 0,
          config: parseDocumentConfigOrDefault(pubRaw.config),
          publishedAt:
            typeof pubRaw.publishedAt === 'string' ? pubRaw.publishedAt : null,
        }
      : null,
  };
}

/**
 * Runtime export read — strictly returns the latest PUBLISHED configuration only
 * (Option A historical branding). Drafts are never exposed to exports.
 * Falls back safely to `DEFAULT_DOCUMENT_CONFIG` (`pulse`) if unconfigured or RPC unavailable.
 */
export async function readPublishedDocumentConfig(
  client: SupabaseClient,
  workspaceId: string,
): Promise<DocumentConfig> {
  try {
    const { data, error } = await client.rpc('document_config_current_read', {
      workspace_id: workspaceId,
    });
    if (error || !data) return DEFAULT_DOCUMENT_CONFIG;
    return parseDocumentConfigOrDefault(data);
  } catch {
    return DEFAULT_DOCUMENT_CONFIG;
  }
}

export function docErrorCode(
  error: { code?: string } | null,
): Extract<DocumentActionResult, { ok: false }>['code'] {
  if (error?.code === '42501') return 'not_permitted';
  if (error?.code === '40001') return 'stale';
  if (error?.code === '22023') return 'invalid';
  return 'unavailable';
}
