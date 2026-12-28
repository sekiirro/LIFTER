import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { DocumentConfig } from './types';
import { DEFAULT_DOCUMENT_CONFIG, validateDocumentConfig } from './validation';

export type DocumentActionResult =
  | { ok: true; revision: number }
  | { ok: false; code: 'invalid' | 'not_permitted' | 'stale' | 'unavailable' };

export async function platformOwnerDocClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}

/** The published configuration could not be read. A book in some other design is no answer to that. */
export class DocumentConfigUnavailable extends Error {
  constructor() {
    super('The published book configuration could not be read');
    this.name = 'DocumentConfigUnavailable';
  }
}

/**
 * Runtime export read — strictly returns the latest PUBLISHED configuration only
 * (Option A historical branding). Drafts are never exposed to exports.
 * Nothing published is LIFTER's own book. A question that fails twice, or an answer this code does not understand, throws:
 * a client must never quietly get another design than the published one.
 */
export async function readPublishedDocumentConfig(
  client: SupabaseClient,
  workspaceId: string,
): Promise<DocumentConfig> {
  for (let i = 0; i < 2; i++) {
    const answer = await client
      .rpc('document_config_current_read', { workspace_id: workspaceId })
      .then(
        (r) => r,
        () => null,
      );
    if (!answer || answer.error) continue;
    if (answer.data === null) return DEFAULT_DOCUMENT_CONFIG;
    const config = validateDocumentConfig(answer.data);
    if (config) return config;
    break;
  }
  throw new DocumentConfigUnavailable();
}

export function docErrorCode(
  error: { code?: string } | null,
): Extract<DocumentActionResult, { ok: false }>['code'] {
  if (error?.code === '42501') return 'not_permitted';
  if (error?.code === '40001') return 'stale';
  if (error?.code === '22023') return 'invalid';
  return 'unavailable';
}
