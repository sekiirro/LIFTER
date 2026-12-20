'use server';

import { createSessionClient } from '../../../lib/supabase/server';

export type CatalogSuggestion = {
  id: string;
  name_en: string;
  name_ar: string;
};

/**
 * Client-safe autocomplete server action backed by the narrow security-definer
 * RPC `search_client_intake_suggestions` (returns id + bilingual names only).
 */
export async function searchIntakeSuggestionsAction(
  kind: 'exercises' | 'foods',
  query: string,
  limit = 12,
): Promise<CatalogSuggestion[]> {
  if (kind !== 'exercises' && kind !== 'foods') return [];
  try {
    const client = await createSessionClient();
    if (!client) return [];
    const { data, error } = await client.rpc(
      'search_client_intake_suggestions',
      {
        p_kind: kind,
        p_query: query.trim().slice(0, 80),
        p_limit: Math.max(1, Math.min(25, Math.floor(limit))),
      },
    );
    if (error || !Array.isArray(data)) return [];
    return data.filter(
      (item): item is CatalogSuggestion =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as CatalogSuggestion).id === 'string' &&
        typeof (item as CatalogSuggestion).name_en === 'string',
    );
  } catch {
    return [];
  }
}
