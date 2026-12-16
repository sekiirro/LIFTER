import 'server-only';

import type { Actor } from '../auth/authorize';
import { search } from '../catalog/server';
import type { Locale } from '../design/preferences';
import { createSessionClient } from '../supabase/server';
import { FOOD_PAGE_SIZE, toFoodRow, type BasisFilter } from './model';

export async function readFoodPage({
  q,
  basis,
  cursor,
  locale,
  actor,
}: {
  q: string;
  basis: BasisFilter;
  cursor?: string;
  locale: Locale;
  actor: Actor;
}) {
  const result = await search({
    kind: 'food',
    query: q,
    cursor,
    filters: { page_size: FOOD_PAGE_SIZE + 1, ...(basis ? { basis } : {}) },
  });
  if (result.status !== 'ok') return { status: result.status };
  if (!Array.isArray(result.data)) return { status: 'unavailable' } as const;
  const page = result.data.slice(0, FOOD_PAGE_SIZE);
  const session = page.length ? await createSessionClient() : null;
  const servings = session
    ? await session
        .from('catalog_food_serving_units_safe')
        .select('food_id,food_version,unit_key,label_ar,label_en,basis_qty')
        .in(
          'food_id',
          page.map((row) => row.result_id),
        )
    : null;
  if (servings?.error) return { status: 'unavailable' } as const;
  const lifecycle =
    session && actor.role === 'platform_owner'
      ? await session
          .from('food_lifecycle_events')
          .select('food_id,revision')
          .in(
            'food_id',
            page.map((row) => row.result_id),
          )
          .order('revision', { ascending: false })
      : null;
  const rows = await Promise.all(
    page.map(async (row) => {
      const view = toFoodRow(row.result_id, row.result_payload, locale);
      if (!view) return null;
      let canEdit = actor.role === 'platform_owner';
      if (!canEdit && session && row.result_created_by === actor.userId) {
        const permission = await session.rpc('catalog_can_version_food', {
          p_food_id: row.result_id,
        });
        canEdit = permission.data === true;
      }
      return {
        ...view,
        canEdit,
        version: row.result_version,
        removableRevision:
          lifecycle && !lifecycle.error
            ? (lifecycle.data.find((event) => event.food_id === row.result_id)
                ?.revision ?? 0)
            : undefined,
        servings: (servings?.data ?? []).flatMap((serving) =>
          serving.food_id === row.result_id &&
          serving.food_version === row.result_version
            ? [
                {
                  key: serving.unit_key,
                  labelAr: serving.label_ar ?? '',
                  labelEn: serving.label_en ?? '',
                  quantity: Number(serving.basis_qty),
                },
              ]
            : [],
        ),
      };
    }),
  );
  return {
    status: 'ok' as const,
    page: {
      rows: rows.filter((row) => row !== null),
      nextCursor:
        result.data.length > FOOD_PAGE_SIZE
          ? (page.at(-1)?.result_id ?? null)
          : null,
    },
  };
}
