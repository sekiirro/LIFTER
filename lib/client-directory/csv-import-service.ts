import 'server-only';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import { createManualClient } from '../client-accounts/manual-create';
import { parseClientCsv, type ParsedClientCsvRow } from './csv-import';

export type ClientCsvPreviewResult =
  | {
      status: 'ok';
      validRowCount: number;
      invalidRowCount: number;
      rows: Array<{ rowNumber: number; valid: boolean; errors: string[] }>;
    }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' };
export type ClientCsvCommitResult =
  | {
      status: 'ok';
      rows: Array<{
        rowNumber: number;
        status: string;
        clientId?: string;
        errors?: string[];
      }>;
    }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' };

function request(
  input: unknown,
): { workspaceId: string; csvText: string } | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).sort().join('|') !== 'csvText|workspaceId' ||
    typeof value.workspaceId !== 'string' ||
    typeof value.csvText !== 'string'
  )
    return null;
  return { workspaceId: value.workspaceId, csvText: value.csvText };
}

function fieldErrors(rows: ParsedClientCsvRow[]) {
  return rows.map(({ rowNumber, errors }) => ({
    rowNumber,
    valid: errors.length === 0,
    errors,
  }));
}

async function validateRows(
  workspaceId: string,
  rows: ParsedClientCsvRow[],
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
) {
  const candidates = rows
    .filter((row) => row.errors.length === 0)
    .map((row) => ({
      row_number: row.rowNumber,
      package_version_id: row.packageVersionId,
      email: row.fields.email.trim().toLowerCase(),
      phone: row.fields.phone,
      username: row.fields.username.normalize('NFKC').trim().toLowerCase(),
      telegram_username: row.fields.telegramUsername.trim(),
      installments: row.installments,
    }));
  if (candidates.length === 0) return fieldErrors(rows);
  const { data, error } = await client.rpc('preview_manual_client_import', {
    p_workspace_id: workspaceId,
    p_rows: candidates,
  });
  if (error) return null;
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    (data as Record<string, unknown>).status !== 'ok' ||
    !Array.isArray((data as Record<string, unknown>).rows)
  )
    return null;
  const byNumber = new Map<number, string[]>();
  for (const value of (data as { rows: unknown[] }).rows) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return null;
    const item = value as Record<string, unknown>;
    if (
      !Number.isSafeInteger(item.row_number) ||
      !Array.isArray(item.errors) ||
      item.errors.some((entry) => typeof entry !== 'string')
    )
      return null;
    byNumber.set(item.row_number as number, item.errors as string[]);
  }
  return rows.map((row) => {
    const errors = [...row.errors, ...(byNumber.get(row.rowNumber) ?? [])];
    return {
      rowNumber: row.rowNumber,
      valid: errors.length === 0,
      errors: [...new Set(errors)],
    };
  });
}

async function authorizedRequest(input: unknown) {
  const parsed = request(input);
  if (!parsed) return { status: 'invalid_input' as const };
  const actor = await getActor();
  if (
    !actor ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner') ||
    !authorize(actor, 'approve_registration', parsed.workspaceId)
  )
    return { status: 'not_permitted' as const };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' as const };
  const csv = parseClientCsv(parsed.csvText);
  if (!csv) return { status: 'invalid_input' as const };
  const validation = await validateRows(parsed.workspaceId, csv.rows, client);
  if (!validation) return { status: 'unavailable' as const };
  return { status: 'ok' as const, parsed, rows: csv.rows, validation };
}

export async function previewClientCsv(
  input: unknown,
): Promise<ClientCsvPreviewResult> {
  const result = await authorizedRequest(input);
  if (result.status !== 'ok') return result;
  const validRowCount = result.validation.filter((row) => row.valid).length;
  return {
    status: 'ok',
    validRowCount,
    invalidRowCount: result.validation.length - validRowCount,
    rows: result.validation,
  };
}

/** Per-row continuation; every row calls the existing audited manual-create path. */
export async function commitClientCsv(
  input: unknown,
): Promise<ClientCsvCommitResult> {
  const result = await authorizedRequest(input);
  if (result.status !== 'ok') return result;
  const byNumber = new Map(
    result.validation.map((row) => [row.rowNumber, row]),
  );
  const outcomes: Array<{
    rowNumber: number;
    status: string;
    clientId?: string;
    errors?: string[];
  }> = [];
  for (const row of result.rows) {
    const validation = byNumber.get(row.rowNumber);
    if (!validation?.valid) {
      outcomes.push({
        rowNumber: row.rowNumber,
        status: 'invalid',
        errors: validation?.errors ?? ['row:invalid'],
      });
      continue;
    }
    const created = await createManualClient({
      workspaceId: result.parsed.workspaceId,
      packageVersionId: row.packageVersionId,
      fields: { ...row.fields, phone: row.phoneInput },
      installments: row.installments,
    });
    outcomes.push(
      created.status === 'ok'
        ? {
            rowNumber: row.rowNumber,
            status: 'created',
            clientId: created.clientId,
          }
        : { rowNumber: row.rowNumber, status: created.status },
    );
  }
  return { status: 'ok', rows: outcomes };
}
