import 'server-only';
import { cookies } from 'next/headers';
import { LOCALE_COOKIE, parseLocale } from '../design/preferences';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import { normalizePhone } from './phone';
import { parseManualClientRequest } from './manual-create-contract';

export type ManualClientResult =
  | { status: 'ok'; clientId: string }
  | { status: 'not_permitted' | 'invalid_input' | 'unavailable' }
  /** `field` is set only when the database names the colliding identity. */
  | { status: 'duplicate'; field?: 'phone' | 'email' | 'username' };

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function createManualClient(
  input: unknown,
): Promise<ManualClientResult> {
  try {
    const actor = await getActor();
    const raw = record(input);
    if (
      !actor ||
      (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner') ||
      !raw ||
      typeof raw.workspaceId !== 'string' ||
      !authorize(actor, 'approve_registration', raw.workspaceId)
    )
      return { status: 'not_permitted' };

    const data = { ...raw };
    if (
      data.fields &&
      typeof data.fields === 'object' &&
      !Array.isArray(data.fields)
    ) {
      const rawFields = data.fields as Record<string, unknown>;
      data.fields = {
        ...rawFields,
        phone: normalizePhone(rawFields.phone),
      };
    }
    const request = parseManualClientRequest(data);
    if (!request) return { status: 'invalid_input' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    let locale: 'en' | 'ar' | undefined =
      raw.locale === 'en' || raw.locale === 'ar' ? raw.locale : undefined;
    if (!locale) {
      try {
        const store = await cookies();
        const rawCookie = store.get(LOCALE_COOKIE)?.value;
        if (rawCookie === 'en' || rawCookie === 'ar') {
          locale = parseLocale(rawCookie);
        }
      } catch {
        locale = undefined;
      }
    }
    const result = await client.rpc('manual_client_create', {
      request: {
        workspace_id: request.workspaceId,
        package_version_id: request.packageVersionId,
        fields: {
          name: request.fields.name,
          date_of_birth: request.fields.dateOfBirth,
          username: request.fields.username,
          telegram_username: request.fields.telegramUsername,
          email: request.fields.email,
          phone: request.fields.phone,
          password: request.fields.password,
          ...(locale ? { locale } : {}),
        },
        installments:
          request.installments?.map((row) => ({
            seq: row.seq,
            amount_minor: row.amountMinor,
            due_offset_days: row.dueOffsetDays,
          })) ?? null,
      },
    });
    if (result.error) return { status: 'unavailable' };
    const response = record(result.data);
    if (response?.status === 'ok' && typeof response.client_id === 'string')
      return { status: 'ok', clientId: response.client_id };
    if (response?.status === 'not_permitted')
      return { status: 'not_permitted' };
    if (response?.status === 'duplicate') {
      const raw = String(response.field ?? response.reason ?? '').replace(
        /^duplicate_/,
        '',
      );
      return raw === 'phone' || raw === 'email' || raw === 'username'
        ? { status: 'duplicate', field: raw }
        : { status: 'duplicate' };
    }
    if (response?.status === 'invalid_input')
      return { status: 'invalid_input' };
    return { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}
