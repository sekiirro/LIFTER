import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authorize, type Actor } from '../auth/authorize';
import { buildWorkoutWorkbook } from '../workout-planner/excel-export';
import { loadAuthorizedWorkoutExportPayload } from '../workout-planner/export-reader';
import {
  readNutritionExport,
  buildNutritionWorkbook,
} from '../plans/nutrition/export';
import type { Locale } from '../design/preferences';
import { recordWorkoutExportAudit } from '../workout-planner/export-audit';

export type ClientBulkExportRequest = {
  workspaceId: string;
  clientIds: string[];
  kind: 'workout' | 'nutrition' | 'both';
  format: 'pdf' | 'excel' | 'both';
  locale: Locale;
};
export type ClientBulkExportItem = {
  clientId: string;
  kind: 'workout' | 'nutrition';
  outcome: 'success' | 'denied' | 'no_published_revision';
  printTabUrl?: string;
  excelDownloadHandle?: {
    fileName: string;
    contentType: string;
    contentBase64: string;
  };
};
export type ClientBulkExportResult =
  | { status: 'ok'; results: ClientBulkExportItem[] }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export function parseClientBulkExportRequest(
  value: unknown,
): ClientBulkExportRequest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (
    Object.keys(input).sort().join('|') !==
      'clientIds|format|kind|locale|workspaceId' ||
    typeof input.workspaceId !== 'string' ||
    !UUID.test(input.workspaceId) ||
    !Array.isArray(input.clientIds) ||
    input.clientIds.length < 1 ||
    input.clientIds.length > 50 ||
    input.clientIds.some((id) => typeof id !== 'string' || !UUID.test(id)) ||
    new Set(input.clientIds).size !== input.clientIds.length ||
    !['workout', 'nutrition', 'both'].includes(input.kind as string) ||
    !['pdf', 'excel', 'both'].includes(input.format as string) ||
    (input.locale !== 'en' && input.locale !== 'ar')
  )
    return null;
  return input as ClientBulkExportRequest;
}

async function deniedAudit(
  client: SupabaseClient,
  planId: string | null,
  kind: 'workout' | 'nutrition',
  format: 'pdf' | 'excel',
): Promise<void> {
  if (kind === 'workout') {
    await recordWorkoutExportAudit(client, {
      workspaceId: null,
      planId,
      revisionId: null,
      format,
      outcome: 'denied',
      reason: 'not_found',
    });
    return;
  }
  const { error } = await client.rpc('record_nutrition_export_audit', {
    p_workspace_id: null,
    p_plan_id: planId,
    p_revision_id: null,
    p_outcome: 'denied',
    p_reason: 'not_found',
  });
  if (error) throw new Error('Nutrition export audit failed');
}

async function excelHandle(
  workbook: { xlsx: { writeBuffer(): Promise<ArrayBuffer | Uint8Array> } },
  fileName: string,
) {
  const bytes = await workbook.xlsx.writeBuffer();
  const buffer =
    bytes instanceof ArrayBuffer
      ? Buffer.from(new Uint8Array(bytes))
      : Buffer.from(bytes);
  return {
    fileName,
    contentType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    contentBase64: buffer.toString('base64'),
  };
}

export async function exportSelectedClients(
  client: SupabaseClient,
  actor: Actor,
  value: unknown,
): Promise<ClientBulkExportResult> {
  const request = parseClientBulkExportRequest(value);
  if (!request) return { status: 'invalid_input' };
  if (!authorize(actor, 'coaching_work', request.workspaceId))
    return { status: 'not_permitted' };
  const scope = await client.rpc('staff_authorized_export_client_ids', {
    p_workspace_id: request.workspaceId,
    p_client_ids: request.clientIds,
  });
  if (scope.error)
    return scope.error.code === '42501'
      ? { status: 'not_permitted' }
      : { status: 'unavailable' };
  if (
    !Array.isArray(scope.data) ||
    scope.data.some((id) => typeof id !== 'string' || !UUID.test(id))
  )
    return { status: 'unavailable' };
  const authorizedClientIds = new Set(scope.data);
  const kinds =
    request.kind === 'both'
      ? (['workout', 'nutrition'] as const)
      : ([request.kind] as const);
  const formats =
    request.format === 'both'
      ? (['pdf', 'excel'] as const)
      : ([request.format] as const);
  const results: ClientBulkExportItem[] = [];

  for (const clientId of request.clientIds) {
    if (!authorizedClientIds.has(clientId)) {
      for (const kind of kinds) {
        try {
          for (const format of formats)
            await deniedAudit(client, null, kind, format);
        } catch {
          return { status: 'unavailable' };
        }
        results.push({ clientId, kind, outcome: 'denied' });
      }
      continue;
    }
    const rootsResult = await client
      .from('plan_roots')
      .select('id,plan_kind,created_at')
      .eq('workspace_id', request.workspaceId)
      .eq('client_id', clientId)
      .in('plan_kind', [...kinds])
      .order('created_at', { ascending: false });
    if (rootsResult.error) return { status: 'unavailable' };
    const roots = rootsResult.data ?? [];

    for (const kind of kinds) {
      const root = roots.find((item) => item.plan_kind === kind);
      if (!root) {
        try {
          for (const format of formats)
            await deniedAudit(client, null, kind, format);
        } catch {
          return { status: 'unavailable' };
        }
        results.push({
          clientId,
          kind,
          outcome: 'no_published_revision',
        });
        continue;
      }
      const revisionResult = await client
        .from('plan_revisions')
        .select('id,revision_number')
        .eq('workspace_id', request.workspaceId)
        .eq('plan_id', root.id)
        .eq('plan_kind', kind)
        .order('revision_number', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (revisionResult.error) return { status: 'unavailable' };
      const revision = revisionResult.data;
      if (!revision) {
        try {
          for (const format of formats)
            await deniedAudit(client, root.id, kind, format);
        } catch {
          return { status: 'unavailable' };
        }
        results.push({ clientId, kind, outcome: 'no_published_revision' });
        continue;
      }

      const item: ClientBulkExportItem = { clientId, kind, outcome: 'success' };
      for (const format of formats) {
        if (kind === 'workout') {
          const exported = await loadAuthorizedWorkoutExportPayload({
            client,
            actor,
            revisionId: revision.id,
            locale: request.locale,
            format,
          });
          if (!exported.ok) {
            item.outcome = 'denied';
            continue;
          }
          if (format === 'pdf')
            item.printTabUrl = `/workouts/print?revision=${encodeURIComponent(revision.id)}&locale=${request.locale}`;
          else {
            const workbook = buildWorkoutWorkbook(
              exported.payload,
              request.locale,
            );
            item.excelDownloadHandle = await excelHandle(
              workbook,
              `client-${clientId}-workout-r${revision.revision_number}.xlsx`,
            );
          }
        } else {
          const role =
            actor.role === 'platform_owner'
              ? 'PO'
              : actor.role === 'workspace_owner'
                ? 'WO'
                : actor.role === 'trainer'
                  ? 'Trainer'
                  : 'unaffiliated';
          const exported = await readNutritionExport({
            client,
            planId: root.id,
            revisionId: revision.id,
            actor: {
              userId: actor.userId,
              role,
              workspaceRelation: actor.activeWorkspaceIds.includes(
                request.workspaceId,
              )
                ? 'own'
                : 'foreign',
              coachingWork: authorize(
                actor,
                'coaching_work',
                request.workspaceId,
              ),
              membershipRevoked: false,
            },
          });
          if (!exported.success) {
            item.outcome = 'denied';
            continue;
          }
          if (format === 'pdf')
            item.printTabUrl = `/nutrition/print?plan=${encodeURIComponent(root.id)}&revision=${encodeURIComponent(revision.id)}&locale=${request.locale}`;
          else
            item.excelDownloadHandle = await excelHandle(
              await buildNutritionWorkbook(exported.projection, request.locale),
              `client-${clientId}-nutrition-r${revision.revision_number}.xlsx`,
            );
        }
      }
      results.push(item);
    }
  }
  return { status: 'ok', results };
}
