import 'server-only';
import { workspaceLibrary } from '../../lib/catalog/server';
import {
  parseWorkoutReference,
  type WorkoutExerciseReference,
} from '../../lib/workout-planner/document';

export type WorkoutLabExercise = {
  label: string;
  value: string;
  reference: WorkoutExerciseReference;
};

export async function readWorkoutLabExercises(
  workspaceId: string,
  locale: 'en' | 'ar',
  query = '',
) {
  const result = await workspaceLibrary({ workspaceId, query, limit: 20 });
  if (result.status !== 'ok' || !Array.isArray(result.data)) return null;
  return result.data.flatMap((row): WorkoutLabExercise[] => {
    const payload = row?.result_payload;
    const name = payload?.effective_fields?.name?.value ?? payload;
    const label = name?.[`name_${locale}`] || name?.name_en || name?.name_ar;
    if (typeof label !== 'string') return [];
    try {
      const reference = parseWorkoutReference(
        row.result_kind === 'private'
          ? {
              source: 'workspace_private',
              identity_id: row.result_id,
              version: row.result_version,
              workspace_id: workspaceId,
            }
          : {
              source: 'global',
              identity_id: row.result_id,
              version: row.result_version,
              ...(Number.isInteger(payload.override_version) &&
              payload.override_version > 0
                ? {
                    overrideVersion: payload.override_version,
                    overrideWorkspaceId: workspaceId,
                  }
                : {}),
            },
      );
      return [{ value: row.result_id, label, reference }];
    } catch {
      return [];
    }
  });
}
