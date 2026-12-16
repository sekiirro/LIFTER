import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authorize, type Actor } from '../auth/authorize';
import type { Role } from '../auth/capabilities';
import { createSessionClient } from '../supabase/server';
import { ensureRequestedWorkspace } from '../workspaces/switcher';
import { isUuidV4 } from './uuid';
import { MAX_CATALOG_NOTE_LENGTH } from './schemas';

type RpcError = { code?: string; message?: string };
type RpcResult<T = unknown> = { data: T | null; error: RpcError | null };
type SessionClient = SupabaseClient;
type CatalogStatus =
  'not_permitted' | 'conflict' | 'invalid' | 'limit' | 'unavailable';
export type CatalogResult<T = unknown> =
  { status: 'ok'; data: T } | { status: CatalogStatus };
export type CatalogSearchInput = {
  kind: string;
  query: string;
  filters?: Record<string, unknown> & {
    primary_muscle_code?: string;
    equipment_codes?: string[];
  };
  cursor?: string | null;
  workspaceId?: string | null;
  limit?: number;
};
export type WorkspaceLibraryInput = Omit<CatalogSearchInput, 'kind'>;
export type CatalogMutation = {
  operationKey: string;
  workspaceId?: string;
  id?: string;
  targetId?: string;
  expectedVersion?: number | null;
  transition?: 'remove' | 'restore';
  request?: Record<string, unknown>;
};
export type FoodDuplicateQuery = {
  name: string;
  language: 'ar' | 'en';
  basis: 'g' | 'ml';
  productIdentity: string;
  preparationIdentity: string;
  weighingState: 'raw' | 'cooked' | 'not_applicable';
  kcal: number;
};
export type CatalogWorkspaceOption = { id: string; name: string };
export type CatalogExerciseOption = {
  id: string;
  kind: 'global' | 'private';
  names: Partial<Record<'ar' | 'en', string>>;
};
export type CatalogExerciseDetailRow = {
  exercise_id: string;
  version: number;
  payload: Record<string, unknown>;
  created_at: string;
  created_by: string | null;
  origin_workspace_id: string | null;
  name_ar: string;
  name_en: string;
  requested_id: string;
  survivor_id: string;
  lifecycle_state: 'active' | 'removed';
  lifecycle_revision: number;
  override_version: number | null;
  variation: { workspace_id: string; video_url: string } | null;
};
export type CatalogAlternativeInput = {
  foodId: string;
  version: number;
  sourcePortion: number;
  alternativePortion: number;
};
export type CatalogFoodMutation = CatalogMutation & {
  alternatives?: CatalogAlternativeInput[];
};
export type CatalogDependencies = {
  session: () => Promise<SessionClient | null>;
  actor: (client: SessionClient) => Promise<Actor | null>;
};

const ROLE_BY_DB: Record<string, Role> = {
  platform_owner: 'platform_owner',
  workspace_owner: 'workspace_owner',
  trainer: 'trainer',
  sales: 'sales',
};
const operationNames = {
  createExercise: 'catalog_create_exercise',
  versionExercise: 'catalog_version_exercise',
  transitionExercise: 'catalog_transition_exercise',
  removeWorkspaceExercise: 'catalog_remove_workspace_exercise',
  mergeExercise: 'catalog_merge_exercise',
  writeWorkspaceExercise: 'catalog_write_workspace_exercise',
  writeVariation: 'catalog_write_exercise_override',
  transitionVariation: 'catalog_write_exercise_override',
  createFood: 'catalog_create_food',
  versionFood: 'catalog_version_food',
  transitionFood: 'catalog_transition_food',
  mergeFood: 'catalog_merge_food',
} as const;

function mapError(error: RpcError): CatalogStatus {
  if (error.code === '42501' || error.code === 'P0002') return 'not_permitted';
  if (
    ['23514', 'P0001'].includes(error.code ?? '') &&
    [
      'catalog_food_creator_limit',
      'catalog_food_platform_limit',
      'catalog_food_active_limit',
    ].includes(error.message ?? '')
  )
    return 'limit';
  if (
    error.code === '40001' ||
    error.code === '23505' ||
    error.code === '23514'
  )
    return 'conflict';
  if (error.code === '22023') return 'invalid';
  return 'unavailable';
}

async function loadSessionActor(client: SessionClient): Promise<Actor | null> {
  const auth = await client.auth.getUser();
  if (auth.error || !auth.data.user) return null;
  const userId = auth.data.user.id;
  const [staff, memberships] = await Promise.all([
    client
      .from('staff_profiles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle(),
    client
      .from('workspace_memberships')
      .select('workspace_id, revoked_at')
      .eq('user_id', userId),
  ]);
  if (staff.error || memberships.error) return null;
  const role = staff.data?.role ? (ROLE_BY_DB[staff.data.role] ?? null) : null;
  return {
    userId,
    role,
    activeWorkspaceIds: (memberships.data ?? [])
      .filter((m: { revoked_at: string | null }) => m.revoked_at === null)
      .map((m: { workspace_id: string }) => m.workspace_id),
  };
}

export function createCatalogServer(deps: CatalogDependencies) {
  async function prepare(required: (actor: Actor) => boolean) {
    const client = await deps.session();
    if (!client)
      return {
        result: { status: 'unavailable' } as CatalogResult,
        client: null,
        actor: null,
      };
    const actor = await deps.actor(client);
    if (!actor || !required(actor))
      return {
        result: { status: 'not_permitted' } as CatalogResult,
        client: null,
        actor: null,
      };
    return { result: null, client, actor };
  }
  async function rpc<T>(
    client: SessionClient,
    name: string,
    args: Record<string, unknown>,
  ): Promise<CatalogResult<T>> {
    try {
      const response = (await client.rpc(name, args)) as RpcResult<T>;
      return response.error
        ? { status: mapError(response.error) }
        : { status: 'ok', data: response.data as T };
    } catch {
      return { status: 'unavailable' };
    }
  }
  const isPO = (a: Actor) => a.role === 'platform_owner';
  const coachingSomewhere = (a: Actor) =>
    isPO(a) ||
    (a.role !== null && a.role !== 'sales' && a.activeWorkspaceIds.length > 0);
  const scoped = (a: Actor, workspaceId?: string) =>
    !!workspaceId && !!a.role && authorize(a, 'coaching_work', workspaceId);
  const keyValid = (key: string) => isUuidV4(key);
  async function mutate(
    input: CatalogMutation,
    name: string,
    allowed: (a: Actor) => boolean,
    args: (i: CatalogMutation) => Record<string, unknown>,
  ): Promise<CatalogResult> {
    const ready = await prepare(allowed);
    if (ready.result) return ready.result;
    if (!keyValid(input.operationKey)) return { status: 'invalid' };
    if (input.workspaceId != null && !isUuidV4(input.workspaceId))
      return { status: 'invalid' };
    if (input.id != null && !isUuidV4(input.id)) return { status: 'invalid' };
    if (input.targetId != null && !isUuidV4(input.targetId))
      return { status: 'invalid' };
    return rpc(ready.client!, name, args(input));
  }
  async function writeOverride(input: CatalogMutation, variationOnly: boolean) {
    const ready = await prepare(
      (a) =>
        typeof input.workspaceId === 'string' &&
        input.workspaceId.trim().length > 0 &&
        (isPO(a) || scoped(a, input.workspaceId)),
    );
    if (ready.result) return ready.result;
    if (!keyValid(input.operationKey)) return { status: 'invalid' } as const;
    if (!isUuidV4(input.workspaceId!) || !isUuidV4(input.id ?? ''))
      return { status: 'invalid' } as const;
    const request = {
      ...(variationOnly
        ? {
            ...(typeof input.request?.video_url === 'string' ||
            input.request?.video_url === null
              ? { video_url: input.request.video_url }
              : {}),
            ...(typeof input.request?.note === 'string' ||
            input.request?.note === null
              ? { notes: input.request.note }
              : {}),
          }
        : (input.request ?? {})),
    };
    for (const field of ['notes', 'video_url'] as const) {
      const text = request[field];
      if (typeof text === 'string') {
        const normalized = text.trim();
        if (Array.from(normalized).length > MAX_CATALOG_NOTE_LENGTH)
          return { status: 'invalid' } as const;
        request[field] = normalized || null;
      }
    }
    return rpc(ready.client!, operationNames.writeVariation, {
      p_workspace_id: input.workspaceId,
      p_exercise_id: input.id,
      p_expected_version: input.expectedVersion ?? null,
      p_operation_key: input.operationKey,
      p_request: request,
    });
  }
  return {
    authoringWorkspaces(requestedWorkspace?: string | string[]) {
      return (async (): Promise<CatalogResult<CatalogWorkspaceOption[]>> => {
        const ready = await prepare((a) => isPO(a) || coachingSomewhere(a));
        if (ready.result)
          return { status: ready.result.status } as CatalogResult<
            CatalogWorkspaceOption[]
          >;
        try {
          const response = await ready
            .client!.from('workspaces')
            .select('id,name')
            .order('name');
          if (response.error || !response.data)
            return { status: 'unavailable' };
          const withRequested = await ensureRequestedWorkspace(
            ready.client!,
            ready.actor!,
            response.data as CatalogWorkspaceOption[],
            requestedWorkspace,
          );
          const workspaces = withRequested.filter(
            (workspace: { id: string }) =>
              isPO(ready.actor!) || scoped(ready.actor!, workspace.id),
          );
          return {
            status: 'ok',
            data: workspaces.map((workspace: { id: string; name: string }) => ({
              id: workspace.id,
              name: workspace.name,
            })),
          };
        } catch {
          return { status: 'unavailable' };
        }
      })();
    },
    foodDuplicateCandidates(input: FoodDuplicateQuery) {
      return (async (): Promise<CatalogResult> => {
        const ready = await prepare(coachingSomewhere);
        if (ready.result) return ready.result;
        return rpc(ready.client!, 'catalog_food_duplicate_candidates', {
          p_name: input.name,
          p_language: input.language,
          p_basis: input.basis,
          p_product_identity: input.productIdentity,
          p_preparation_identity: input.preparationIdentity,
          p_weighing_state: input.weighingState,
          p_kcal: input.kcal,
        });
      })();
    },
    workspaceLibrary(input: WorkspaceLibraryInput) {
      return (async (): Promise<CatalogResult> => {
        const workspaceId = input.workspaceId ?? null;
        const ready = await prepare(() => true);
        if (ready.result) return ready.result;
        if (!workspaceId) return { status: 'invalid' };
        return rpc(ready.client!, 'catalog_workspace_library', {
          p_workspace_id: workspaceId,
          p_query: input.query || null,
          p_filters: input.filters ?? {},
          p_cursor: input.cursor ?? null,
          p_page_size: input.limit,
        });
      })();
    },
    search(input: CatalogSearchInput) {
      return (async (): Promise<CatalogResult> => {
        const ready = await prepare(
          (a) =>
            coachingSomewhere(a) &&
            (!input.workspaceId || scoped(a, input.workspaceId)),
        );
        if (ready.result) return ready.result;
        return rpc(ready.client!, 'catalog_search', {
          kind: input.kind,
          query: input.query,
          filters: input.filters ?? {},
          cursor: input.cursor ?? null,
          workspace_id: input.workspaceId ?? null,
        });
      })();
    },
    exerciseDetail(input: {
      exerciseId: string;
      scope?: 'global' | 'workspace';
      workspaceId?: string | null;
    }) {
      return (async (): Promise<CatalogResult<CatalogExerciseDetailRow[]>> => {
        const workspaceScope = input.scope === 'workspace';
        const ready = await prepare((actor) =>
          workspaceScope
            ? !!input.workspaceId &&
              (isPO(actor) || scoped(actor, input.workspaceId))
            : coachingSomewhere(actor) &&
              (!input.workspaceId ||
                isPO(actor) ||
                scoped(actor, input.workspaceId)),
        );
        if (ready.result)
          return { status: ready.result.status } as CatalogResult<
            CatalogExerciseDetailRow[]
          >;
        return rpc<CatalogExerciseDetailRow[]>(
          ready.client!,
          workspaceScope
            ? 'catalog_workspace_exercise_detail'
            : 'catalog_exercise_detail',
          workspaceScope
            ? {
                p_exercise_id: input.exerciseId,
                p_workspace_id: input.workspaceId,
              }
            : {
                p_exercise_id: input.exerciseId,
                p_workspace_id: input.workspaceId ?? null,
              },
        );
      })();
    },
    createExercise: (i: CatalogMutation) =>
      mutate(i, operationNames.createExercise, isPO, (x) => ({
        p_operation_key: x.operationKey,
        p_request: x.request,
      })),
    versionExercise: (i: CatalogMutation) =>
      mutate(i, operationNames.versionExercise, isPO, (x) => ({
        p_exercise_id: x.id,
        p_expected_version: x.expectedVersion,
        p_operation_key: x.operationKey,
        p_request: x.request,
      })),
    transitionExercise: (i: CatalogMutation) =>
      mutate(i, operationNames.transitionExercise, isPO, (x) => ({
        p_exercise_id: x.id,
        p_expected_revision: x.expectedVersion,
        p_transition: x.transition,
        p_operation_key: x.operationKey,
      })),
    removeWorkspaceExercise: (i: CatalogMutation) =>
      mutate(
        i,
        operationNames.removeWorkspaceExercise,
        (a) => !!i.workspaceId?.trim() && (isPO(a) || scoped(a, i.workspaceId)),
        (x) => ({
          p_workspace_id: x.workspaceId,
          p_exercise_id: x.id,
          p_expected_revision: x.expectedVersion,
          p_operation_key: x.operationKey,
        }),
      ),
    mergeExercise: (i: CatalogMutation) =>
      mutate(i, operationNames.mergeExercise, isPO, (x) => ({
        p_source_id: x.id,
        p_target_id: x.targetId,
        p_expected_source_revision: x.expectedVersion,
        p_operation_key: x.operationKey,
      })),
    writeWorkspaceExercise: (i: CatalogMutation) =>
      mutate(
        i,
        operationNames.writeWorkspaceExercise,
        (a) => scoped(a, i.workspaceId),
        (x) => ({
          p_workspace_id: x.workspaceId,
          p_exercise_id: x.id ?? null,
          p_expected_version: x.expectedVersion ?? null,
          p_operation_key: x.operationKey,
          p_request: x.request,
        }),
      ),
    writeVariation: (i: CatalogMutation) => writeOverride(i, true),
    transitionVariation: (i: CatalogMutation) =>
      mutate(
        i,
        operationNames.transitionVariation,
        (a) => scoped(a, i.workspaceId) && i.transition === 'remove',
        (x) => ({
          p_workspace_id: x.workspaceId,
          p_exercise_id: x.id,
          p_expected_version: x.expectedVersion,
          p_operation_key: x.operationKey,
          p_request: { video_url: null, notes: null },
        }),
      ),
    writeExerciseOverride: (i: CatalogMutation) => writeOverride(i, false),
    exerciseOverrideVersion(input: {
      workspaceId: string;
      exerciseId: string;
    }) {
      return (async (): Promise<CatalogResult<{ version: number }>> => {
        const ready = await prepare(
          (a) => isPO(a) || scoped(a, input.workspaceId),
        );
        if (ready.result)
          return { status: ready.result.status } as CatalogResult<{
            version: number;
          }>;
        try {
          const response = await ready
            .client!.from('exercise_overrides')
            .select('current_version')
            .eq('workspace_id', input.workspaceId)
            .eq('exercise_id', input.exerciseId)
            .maybeSingle();
          if (response.error) return { status: mapError(response.error) };
          const version = response.data?.current_version;
          return {
            status: 'ok',
            data: {
              version: typeof version === 'number' ? version : 0,
            },
          };
        } catch {
          return { status: 'unavailable' };
        }
      })();
    },
    exerciseVariationEditorState(input: {
      workspaceId: string;
      exerciseId: string;
    }) {
      return (async (): Promise<
        CatalogResult<{ version: number; videoUrl: string; note: string }>
      > => {
        const ready = await prepare(
          (actor) => isPO(actor) || scoped(actor, input.workspaceId),
        );
        if (ready.result)
          return { status: ready.result.status } as CatalogResult<{
            version: number;
            videoUrl: string;
            note: string;
          }>;
        if (!isUuidV4(input.workspaceId) || !isUuidV4(input.exerciseId))
          return { status: 'invalid' };
        const result = await rpc<
          {
            version?: unknown;
            video_url?: unknown;
            notes?: unknown;
          }[]
        >(ready.client!, 'catalog_workspace_variation_editor_state', {
          p_workspace_id: input.workspaceId,
          p_exercise_id: input.exerciseId,
        });
        if (result.status !== 'ok') return result;
        const row = result.data[0];
        if (
          !row ||
          typeof row.version !== 'number' ||
          !Number.isInteger(row.version) ||
          (row.video_url !== null && typeof row.video_url !== 'string') ||
          (row.notes !== null && typeof row.notes !== 'string')
        )
          return { status: 'unavailable' };
        return {
          status: 'ok',
          data: {
            version: row.version,
            videoUrl: row.video_url ?? '',
            note: row.notes ?? '',
          },
        };
      })();
    },
    alternativePickerOptions(input: {
      workspaceId?: string | null;
      query?: string;
      cursor?: string | null;
      selectedIds?: readonly string[];
      excludeId?: string | null;
    }) {
      return (async (): Promise<
        CatalogResult<{
          options: CatalogExerciseOption[];
          nextCursor: string | null;
        }>
      > => {
        const workspaceId = input.workspaceId ?? null;
        const ready = await prepare(
          (a) =>
            coachingSomewhere(a) &&
            (!workspaceId || isPO(a) || scoped(a, workspaceId)),
        );
        if (ready.result)
          return { status: ready.result.status } as CatalogResult<{
            options: CatalogExerciseOption[];
            nextCursor: string | null;
          }>;
        const toOptions = (
          rows: unknown,
          kind: 'global' | 'private',
        ): CatalogExerciseOption[] => {
          if (!Array.isArray(rows)) return [];
          return rows.flatMap((entry) => {
            if (!entry || typeof entry !== 'object') return [];
            const row = entry as Record<string, unknown>;
            const payload =
              row.result_payload && typeof row.result_payload === 'object'
                ? (row.result_payload as Record<string, unknown>)
                : null;
            if (!payload || typeof row.result_id !== 'string') return [];
            const effective =
              payload.effective_fields &&
              typeof payload.effective_fields === 'object'
                ? (payload.effective_fields as Record<string, unknown>)
                : null;
            const nameEntry =
              effective?.name && typeof effective.name === 'object'
                ? (effective.name as Record<string, unknown>)
                : null;
            const nameValue =
              nameEntry?.value && typeof nameEntry.value === 'object'
                ? (nameEntry.value as Record<string, unknown>)
                : null;
            // A resolved name is authoritative, including an explicit null
            // Arabic value, so a cleared override does not reappear.
            const en = nameValue
              ? typeof nameValue.name_en === 'string'
                ? nameValue.name_en
                : undefined
              : typeof payload.name_en === 'string'
                ? payload.name_en
                : undefined;
            const ar = nameValue
              ? typeof nameValue.name_ar === 'string'
                ? nameValue.name_ar
                : undefined
              : typeof payload.name_ar === 'string'
                ? payload.name_ar
                : undefined;
            if (!en && !ar) return [];
            return [
              {
                id: row.result_id,
                kind,
                names: { ...(en ? { en } : {}), ...(ar ? { ar } : {}) },
              },
            ];
          });
        };
        const limit = 50;
        const cursor = input.cursor ?? null;
        let source: 'global' | 'private' = 'global';
        let sourceCursor: string | null = null;
        if (cursor) {
          const match = /^(g|w):([0-9a-f-]+)$/i.exec(cursor);
          if (!match || !isUuidV4(match[2])) return { status: 'invalid' };
          source = match[1]!.toLowerCase() === 'g' ? 'global' : 'private';
          sourceCursor = match[2]!;
          if (source === 'private' && !workspaceId)
            return { status: 'invalid' };
        }
        const searchPage = async (
          kind: 'exercise' | 'workspace_exercise',
          pageCursor: string | null,
          pageLimit: number,
        ) =>
          rpc<unknown>(ready.client!, 'catalog_search', {
            kind,
            query: input.query ?? '',
            filters: { page_size: pageLimit },
            cursor: pageCursor,
            workspace_id: workspaceId,
          });
        const pageOptions: CatalogExerciseOption[] = [];
        let nextCursor: string | null = null;
        if (source === 'global') {
          const globals = await searchPage('exercise', sourceCursor, limit);
          if (globals.status !== 'ok') return { status: globals.status };
          if (!Array.isArray(globals.data)) return { status: 'unavailable' };
          pageOptions.push(...toOptions(globals.data, 'global'));
          const lastGlobal = globals.data.at(-1) as
            { result_id?: string } | undefined;
          if (globals.data.length === limit) {
            if (!isUuidV4(lastGlobal?.result_id))
              return { status: 'unavailable' };
            nextCursor = `g:${lastGlobal.result_id}`;
          } else if (workspaceId) {
            const remaining = limit - globals.data.length;
            const privates = await searchPage(
              'workspace_exercise',
              null,
              remaining,
            );
            if (privates.status !== 'ok') return { status: privates.status };
            if (!Array.isArray(privates.data)) return { status: 'unavailable' };
            pageOptions.push(...toOptions(privates.data, 'private'));
            const lastPrivate = privates.data.at(-1) as
              { result_id?: string } | undefined;
            if (privates.data.length === remaining && remaining > 0) {
              if (!isUuidV4(lastPrivate?.result_id))
                return { status: 'unavailable' };
              nextCursor = `w:${lastPrivate.result_id}`;
            }
          }
        } else {
          const privates = await searchPage(
            'workspace_exercise',
            sourceCursor,
            limit,
          );
          if (privates.status !== 'ok') return { status: privates.status };
          if (!Array.isArray(privates.data)) return { status: 'unavailable' };
          pageOptions.push(...toOptions(privates.data, 'private'));
          const lastPrivate = privates.data.at(-1) as
            { result_id?: string } | undefined;
          if (privates.data.length === limit) {
            if (!isUuidV4(lastPrivate?.result_id))
              return { status: 'unavailable' };
            nextCursor = `w:${lastPrivate.result_id}`;
          }
        }

        // Selected values are resolved by exact ID in the same authorized
        // workspace scope. This keeps selections visible outside the query or
        // current result page without loading the full catalog.
        const selectedOptions: CatalogExerciseOption[] = [];
        const selectedIds = [...new Set(input.selectedIds ?? [])];
        if (selectedIds.length > 3) return { status: 'invalid' };
        for (const selected of selectedIds) {
          const match = /^(g|w):([0-9a-f-]+)$/i.exec(selected);
          if (!match || !isUuidV4(match[2])) return { status: 'invalid' };
          const kind = match[1]!.toLowerCase() === 'g' ? 'global' : 'private';
          if (kind === 'private' && !workspaceId) continue;
          const detail = await rpc<unknown>(
            ready.client!,
            kind === 'global'
              ? 'catalog_exercise_detail'
              : 'catalog_workspace_exercise_detail',
            kind === 'global'
              ? { p_exercise_id: match[2], p_workspace_id: workspaceId }
              : { p_exercise_id: match[2], p_workspace_id: workspaceId },
          );
          if (detail.status !== 'ok' || !Array.isArray(detail.data)) continue;
          selectedOptions.push(
            ...toOptions(
              detail.data.map((row) => {
                const item = row as Record<string, unknown>;
                const payload = item.payload as
                  Record<string, unknown> | undefined;
                return {
                  result_id: item.requested_id ?? item.exercise_id ?? match[2],
                  result_payload: {
                    ...(payload ?? {}),
                    name_en: item.name_en,
                    name_ar: item.name_ar,
                  },
                };
              }),
              kind,
            ),
          );
        }
        const options = [...selectedOptions, ...pageOptions].filter(
          (option) => option.id !== input.excludeId,
        );
        const unique = new Map<string, CatalogExerciseOption>();
        for (const option of options)
          unique.set(`${option.kind}:${option.id}`, option);
        return {
          status: 'ok',
          data: { options: [...unique.values()], nextCursor },
        };
      })();
    },
    createFood: (i: CatalogFoodMutation) =>
      mutate(
        i,
        operationNames.createFood,
        (a) => isPO(a) || (!!i.workspaceId && scoped(a, i.workspaceId)),
        (x) => ({
          p_operation_key: x.operationKey,
          p_origin_workspace_id: x.workspaceId ?? null,
          p_request: x.request,
          p_alternatives: (i.alternatives ?? []).map((alternative) => ({
            alternative_food_id: alternative.foodId,
            alternative_version: alternative.version,
            source_portion: alternative.sourcePortion,
            alternative_portion: alternative.alternativePortion,
          })),
        }),
      ),
    versionFood: async (i: CatalogFoodMutation): Promise<CatalogResult> => {
      const ready = await prepare(
        (a) =>
          isPO(a) ||
          (a.role !== null &&
            a.role !== 'sales' &&
            !!a.activeWorkspaceIds.length),
      );
      if (ready.result) return ready.result;
      if (!keyValid(i.operationKey)) return { status: 'invalid' };
      if (!isPO(ready.actor!) && i.id) {
        try {
          const ownership = (await ready.client!.rpc(
            'catalog_can_version_food',
            { p_food_id: i.id },
          )) as RpcResult<boolean>;
          if (ownership.error) return { status: mapError(ownership.error) };
          if (!ownership.data) return { status: 'not_permitted' };
        } catch {
          return { status: 'unavailable' };
        }
      } else if (!isPO(ready.actor!)) return { status: 'not_permitted' };
      return rpc(ready.client!, operationNames.versionFood, {
        p_food_id: i.id,
        p_expected_version: i.expectedVersion,
        p_operation_key: i.operationKey,
        p_request: i.request,
        p_alternatives: (i.alternatives ?? []).map((alternative) => ({
          alternative_food_id: alternative.foodId,
          alternative_version: alternative.version,
          source_portion: alternative.sourcePortion,
          alternative_portion: alternative.alternativePortion,
        })),
      });
    },
    transitionFood: (i: CatalogMutation) =>
      mutate(i, operationNames.transitionFood, isPO, (x) => ({
        p_food_id: x.id,
        p_expected_revision: x.expectedVersion,
        p_transition: x.transition,
        p_operation_key: x.operationKey,
      })),
    mergeFood: (i: CatalogMutation) =>
      mutate(i, operationNames.mergeFood, isPO, (x) => ({
        p_source_id: x.id,
        p_target_id: x.targetId,
        p_expected_source_revision: x.expectedVersion,
        p_operation_key: x.operationKey,
      })),
  };
}

const catalog = createCatalogServer({
  session: createSessionClient,
  actor: loadSessionActor,
});
export const {
  authoringWorkspaces,
  foodDuplicateCandidates,
  search,
  workspaceLibrary,
  exerciseDetail,
  createExercise,
  versionExercise,
  transitionExercise,
  removeWorkspaceExercise,
  mergeExercise,
  writeWorkspaceExercise,
  writeVariation,
  writeExerciseOverride,
  exerciseOverrideVersion,
  exerciseVariationEditorState,
  alternativePickerOptions,
  transitionVariation,
  createFood,
  versionFood,
  transitionFood,
  mergeFood,
} = catalog;
