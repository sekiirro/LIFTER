'use client';

import {
  searchIntakeSuggestionsAction,
  type CatalogSuggestion,
} from '../../app/(client)/forms/suggestions.actions';

export type { CatalogSuggestion };

/**
 * Fetches client-safe catalog autocomplete suggestions (id + bilingual names only)
 * via the session-authenticated server action. Never accesses staff library tables.
 */
export async function searchIntakeSuggestions(
  kind: 'exercises' | 'foods',
  query: string,
  limit = 12,
): Promise<CatalogSuggestion[]> {
  return searchIntakeSuggestionsAction(kind, query, limit);
}
