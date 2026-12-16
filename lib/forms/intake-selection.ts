import type { SupabaseClient } from '@supabase/supabase-js';

/** ARCH-003: maps `public.select_intake_form` results to the staff-facing states. */
export type IntakeSelectionStatus =
  | 'assigned'
  | 'waiting_for_approval'
  | 'conflict'
  | 'not_found'
  | 'unavailable';

const KNOWN: ReadonlySet<string> = new Set<IntakeSelectionStatus>([
  'assigned',
  'waiting_for_approval',
  'conflict',
  'not_found',
  'unavailable',
]);

export function mapIntakeSelectionResult(
  data: unknown,
  error: unknown,
): IntakeSelectionStatus {
  if (error || data === null || typeof data !== 'object') return 'unavailable';
  const status = (data as { status?: unknown }).status;
  return typeof status === 'string' && KNOWN.has(status)
    ? (status as IntakeSelectionStatus)
    : 'unavailable';
}

export type IntakeFormOption = {
  id: string;
  title: { en: string; ar: string };
  revision: number;
};

export type CurrentIntakeSelection = {
  formId: string;
  versionNumber: number;
  state: IntakeSelectionStatus;
};

export type ReadIntakeSelectionResult =
  | {
      status: 'ok';
      selection: CurrentIntakeSelection | null;
      assignable: { formId: string; versionNumber: number }[];
    }
  | { status: 'not_found' | 'unavailable' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).sort().join(',') === [...keys].sort().join(',');
}

function isSelectionStatus(value: unknown): value is IntakeSelectionStatus {
  return typeof value === 'string' && KNOWN.has(value as IntakeSelectionStatus);
}

function isVersion(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}

/** Reads the selected intake form and the currently assignable published versions. */
export async function readIntakeSelection(
  session: SupabaseClient,
  workspaceId: string,
  clientId: string,
): Promise<ReadIntakeSelectionResult> {
  try {
    const { data, error } = await session.rpc('read_intake_selection', {
      p_workspace_id: workspaceId,
      p_client_id: clientId,
    });
    if (error || !isRecord(data) || typeof data.status !== 'string')
      return { status: 'unavailable' };
    if (data.status === 'not_found' && hasExactKeys(data, ['status']))
      return { status: 'not_found' };
    if (
      data.status !== 'ok' ||
      !hasExactKeys(data, ['status', 'selection', 'assignable']) ||
      !Array.isArray(data.assignable)
    )
      return { status: 'unavailable' };

    let selection: CurrentIntakeSelection | null = null;
    if (data.selection !== null) {
      if (
        !isRecord(data.selection) ||
        !hasExactKeys(data.selection, ['formId', 'versionNumber', 'state']) ||
        typeof data.selection.formId !== 'string' ||
        !isVersion(data.selection.versionNumber) ||
        !isSelectionStatus(data.selection.state) ||
        !['assigned', 'waiting_for_approval'].includes(data.selection.state)
      )
        return { status: 'unavailable' };
      selection = {
        formId: data.selection.formId,
        versionNumber: data.selection.versionNumber,
        state: data.selection.state,
      };
    }

    const assignable: { formId: string; versionNumber: number }[] = [];
    for (const item of data.assignable) {
      if (
        !isRecord(item) ||
        !hasExactKeys(item, ['formId', 'versionNumber']) ||
        typeof item.formId !== 'string' ||
        !isVersion(item.versionNumber)
      )
        return { status: 'unavailable' };
      assignable.push({
        formId: item.formId,
        versionNumber: item.versionNumber,
      });
    }
    return { status: 'ok', selection, assignable };
  } catch {
    return { status: 'unavailable' };
  }
}
